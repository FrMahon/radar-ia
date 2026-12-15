"""Pipeline de punta a punta sobre datos sintéticos: crudo → SQLite → marts → controles → JSON."""
import json
from datetime import date, timedelta
from pathlib import Path

import pytest

from radar.export import export
from radar.raw import write_jsonl_gz
from radar.warehouse import connect, load, run_checks, transform

MONDAY = date(2026, 10, 5)


def paper(pid, day, title, version=1):
    return {"id": pid, "version": version, "title": title, "abstract": "Some abstract.",
            "published": f"{day}T10:00:00Z", "primary_category": "cs.CL", "categories": ["cs.CL"], "n_authors": 3}


def model(mid, task="text-generation"):
    return {"id": mid, "likes": 10, "downloads": 100, "trendingScore": 5, "pipeline_tag": task,
            "createdAt": "2026-11-01T00:00:00.000Z"}


@pytest.fixture
def raw(tmp_path):
    raw = tmp_path / "raw"
    # 8 semanas completas, 4 papers por semana; "agentes" crece de 1 de 4 a 3 de 4.
    for week in range(8):
        day = MONDAY + timedelta(weeks=week)
        agents = 1 if week < 4 else 3
        rows = [paper(f"{week}.{i}", day, "An LLM agent" if i < agents else "A diffusion model") for i in range(4)]
        write_jsonl_gz(raw / "arxiv" / f"{day}.jsonl.gz", rows)
    # el domingo de la última semana: cierra la cobertura y trae una versión nueva de un paper repetido
    last = MONDAY + timedelta(weeks=7, days=6)
    write_jsonl_gz(raw / "arxiv" / f"{last}.jsonl.gz", [paper("7.0", MONDAY + timedelta(weeks=7), "An LLM agent", version=2)])
    write_jsonl_gz(raw / "hf" / "2026-11-19.jsonl.gz", [{"rank": 1, **model("a/x")}, {"rank": 2, **model("b/y")}])
    write_jsonl_gz(raw / "hf" / "2026-11-20.jsonl.gz",
                   [{"rank": 1, **model("b/y")}, {"rank": 2, **model("c/z", "text-to-image")}, {"rank": 3, **model("a/x")}])
    return raw


@pytest.fixture
def con(raw, tmp_path):
    con = connect(tmp_path / "w.db")
    load(con, raw)
    transform(con)
    return con


def test_staging_keeps_latest_version_once(con):
    assert con.execute("SELECT count(*) FROM stg_papers").fetchone()[0] == 32
    assert con.execute("SELECT version FROM stg_papers WHERE paper_id = '7.0'").fetchone()[0] == 2


def test_weekly_share_and_growth(con):
    shares = con.execute("SELECT week, share FROM mart_weekly_topics WHERE topic_id = 'agentes' ORDER BY week").fetchall()
    assert len(shares) == 8
    assert shares[0] == (str(MONDAY), 0.25) and shares[-1][1] == 0.75
    growth = con.execute("SELECT share_start, share_end, change FROM mart_topic_growth WHERE topic_id = 'agentes'").fetchone()
    assert growth == (0.25, 0.75, 0.5)


def test_regex_tagging_uses_word_boundaries(con):
    # "agent" etiqueta; "diffusion" no se cuela en agentes
    assert con.execute("SELECT count(*) FROM fct_paper_topics WHERE topic_id = 'agentes'").fetchone()[0] == 16
    assert con.execute("SELECT count(*) FROM fct_paper_topics WHERE topic_id = 'difusion'").fetchone()[0] == 16


def test_hf_movers_compare_with_previous_snapshot(con):
    rows = con.execute("SELECT model_id, rank, previous_rank, days_trending FROM mart_hf_today ORDER BY rank").fetchall()
    assert rows == [("b/y", 1, 2, 2), ("c/z", 2, None, 1), ("a/x", 3, 1, 2)]


def test_checks_pass_on_clean_data(con):
    results = {c["name"]: c for c in run_checks(con)}
    assert all(c["passed"] for c in results.values() if c["severity"] == "error")
    assert results["unique_paper"]["description"] == "Ningún estudio está repetido"


def test_checks_catch_duplicate_rank(con):
    con.execute("INSERT INTO stg_hf_trending (snapshot_date, rank, model_id) VALUES ('2026-11-20', 1, 'd/w')")
    failing = {c["name"] for c in run_checks(con) if not c["passed"]}
    assert "hf_unique_rank" in failing


def test_export_writes_dashboard_json(con, tmp_path):
    out = tmp_path / "site"
    export(con, out, run_checks(con), seconds=1.0)
    radar = json.loads((out / "radar.json").read_text(encoding="utf-8"))
    assert radar["papers_total"] == 32
    assert radar["topics"][0]["id"] in {"agentes", "difusion"}
    assert {"week", "topic", "share"} <= set(radar["weekly"][0])
    papers = json.loads((out / "papers.json").read_text(encoding="utf-8"))
    assert len(papers) == 4 and ["agentes"] in [p["topics"] for p in papers]
    words = json.loads((out / "words.json").read_text(encoding="utf-8"))
    assert words["weeks"] == sorted({w["week"] for w in radar["weekly"]})
    assert all(len(c) == len(words["weeks"]) for c in words["words"].values())


def test_word_trends_counts_each_paper_once_and_merges_plurals():
    import sqlite3
    from radar.export import stem, word_trends
    con = sqlite3.connect(":memory:")
    con.executescript("""
        CREATE TABLE mart_weekly_topics (week TEXT);
        INSERT INTO mart_weekly_topics VALUES ('2026-11-02'), ('2026-11-09');
        CREATE TABLE stg_papers (week TEXT, title TEXT);
        INSERT INTO stg_papers VALUES ('2026-11-02', 'Agents and agent tools'), ('2026-11-09', 'LLM agents'),
                                      ('2026-10-26', 'Agents outside the window');""")
    words = word_trends(con, min_papers=1)
    assert words["words"]["agent"] == [1, 1]
    assert words["words"]["llm"] == [0, 1]
    assert (stem("class"), stem("gas"), stem("LLMs".lower())) == ("class", "gas", "llm")


def test_build_blocks_publication_when_a_check_fails(raw, tmp_path):
    from radar.cli import cmd_build
    write_jsonl_gz(raw / "hf" / "2026-11-21.jsonl.gz", [{"rank": 1, **model("a/x")}, {"rank": 1, **model("b/y")}])
    out = tmp_path / "site"
    assert cmd_build(raw.parent, out) == 1
    assert not (out / "radar.json").exists()


def test_build_blocks_publication_without_papers(tmp_path):
    from radar.cli import cmd_build
    write_jsonl_gz(tmp_path / "raw" / "hf" / "2026-11-20.jsonl.gz", [{"rank": 1, **model("a/x")}])
    assert cmd_build(tmp_path, tmp_path / "site") == 1


def test_build_blocks_publication_with_less_than_8_full_weeks(tmp_path):
    from radar.cli import cmd_build
    for n in range(7 * 7):  # 7 semanas completas: todavía no alcanza para publicar
        day = MONDAY + timedelta(days=n)
        write_jsonl_gz(tmp_path / "raw" / "arxiv" / f"{day}.jsonl.gz", [paper(f"p{n}", day, "An LLM agent")])
    assert cmd_build(tmp_path, tmp_path / "site") == 1


@pytest.mark.parametrize("topic, title, tagged", [
    ("seguridad", "Robust Safety Alignment for Reasoning Models", True),
    ("seguridad", "Rethinking LLM Alignment", True),
    ("seguridad", "Exposing Alignment-Faking Models", True),
    ("seguridad", "Emergent Misalignment after Fine-Tuning", True),
    ("seguridad", "Cross-Modal Feature Alignment for Satellite Images", False),
    ("seguridad", "Thai Alignment of Parallel Corpora", False),
    ("seguridad", "Shortcut Sensitivity in Agent-Safety Evaluations", True),
    ("seguridad", "Towards Safer Computer-Use Agents", True),
    ("seguridad", "Bypassing Multi-Scanner AI Guardrails", True),
    ("seguridad", "Backdooring Sparse Autoencoders", True),
    ("seguridad", "Deception by Omission in Language Models", True),
    ("seguridad", "Online Learning for Safety-Critical Control Systems", False),
    ("rag", "Fine-Grained Image Retrieval", True),
    ("rag", "Language-Aware Grasp Re-Ranking", True),
    ("rag", "GraphRAG for Knowledge Graph Question Answering", True),
    ("rag", "Citation Credit in Agentic Search", True),
    ("rag", "Neural Architecture Search for Tiny Devices", False),
    ("rag", "Drag-Based Editing of Photos", False),
    ("seguridad", "Occupational Safety Analysis from Accident Reports", False),
    ("seguridad", "Assessing the Critical View of Safety in Surgery", False),
    ("seguridad", "Aviation Safety Event Classification", False),
    ("imagen", "Fine-Grained Image Editing", True),
    ("imagen", "Open-Vocabulary Semantic Segmentation", True),
    ("imagen", "Imagination in Language Agents", False),
    ("video", "Long Videos without Memory", True),
    ("video", "Fine-Grained Image Editing", False),
    ("escenas3d", "3D Gaussian Splatting for Driving Scenes", True),
    ("escenas3d", "Fine-Grained Image Editing", False),
    ("refuerzo", "Offline Reinforcement Learning with GRPO", True),
    ("refuerzo", "Reinforcement of Beliefs in Social Networks", False),
    ("medicina", "Clinical Notes Summarization for Patient Care", True),
    ("medicina", "Detecting Lung Cancer in CT Scans", True),
    ("medicina", "Healthy Skepticism in Language Models", False),
    ("grafos", "Graph Neural Networks for Molecules", True),
    ("grafos", "Paragraph Segmentation in Legal Text", False),
    ("multimodal", "Adapting Open-Weight MLLMs to Microscopy", True),
    ("multimodal", "Aligning Token Pruning with Stage-wise Roles in LVLMs", True),
    ("multimodal", "What Makes an Efficient VLA?", True),
    ("multimodal", "Pruning LLMs without Retraining", False),
    ("audio", "Low-Latency Voice Assistants", True),
    ("audio", "Deterministic Prompting for Low-Resource Greek TTS", True),
    ("audio", "Second-Order Pattern Recognition in Speaker Recognition", True),
    ("audio", "Dialects of Native Speakers in Text Corpora", False),
])
def test_topic_rules(tmp_path, topic, title, tagged):
    write_jsonl_gz(tmp_path / "arxiv" / f"{MONDAY}.jsonl.gz", [paper("1", MONDAY, title)])
    con = connect(tmp_path / "w.db")
    load(con, tmp_path)
    transform(con)
    assert bool(con.execute("SELECT 1 FROM fct_paper_topics WHERE topic_id = ?", (topic,)).fetchone()) == tagged


def test_every_topic_has_english_text_and_icon(con):
    site = Path(__file__).resolve().parents[1] / "site"
    app = (site / "app.js").read_text(encoding="utf-8")
    css = (site / "styles.css").read_text(encoding="utf-8")
    for (topic,) in con.execute("SELECT topic_id FROM dim_topics"):
        assert f"\n  {topic}: [" in app, topic
        assert f'[data-topic="{topic}"]' in css, topic


def test_build_publishes_clean_data_despite_warnings(raw, tmp_path):
    from radar.cli import cmd_build
    out = tmp_path / "site"
    assert cmd_build(raw.parent, out) == 0
    radar = json.loads((out / "radar.json").read_text(encoding="utf-8"))
    assert any(not c["passed"] for c in radar["pipeline"]["checks"])  # datos viejos: avisa, no frena
    # los campos que lee app.js: renombrar uno rompe la página sin romper el pipeline
    assert {"rank", "model_id", "task", "likes", "previous_rank", "previous_date", "days_trending"} <= set(radar["hf"][0])
    assert {"id", "name", "description", "share_start", "share_end", "change"} <= set(radar["topics"][0])
    assert {"week", "topic", "papers", "total", "share"} <= set(radar["weekly"][0])
    papers = json.loads((out / "papers.json").read_text(encoding="utf-8"))
    assert {"id", "title", "date", "topics"} <= set(papers[0])


def test_complete_paper_check_needs_a_title_but_not_an_abstract(con):
    def failing():
        return next(c["failing_rows"] for c in run_checks(con) if c["name"] == "complete_paper")

    con.execute("UPDATE stg_papers SET abstract = '' WHERE paper_id = '0.0'")
    assert failing() == 0  # la página no usa el resumen: no puede frenar la publicación
    con.execute("UPDATE stg_papers SET title = '' WHERE paper_id = '0.0'")
    assert failing() == 1
