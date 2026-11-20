# Radar de IA: what is AI research about, week by week?

**English** · [Español](README.es.md)

[![pipeline](https://github.com/FrMahon/radar-ia/actions/workflows/pipeline.yml/badge.svg)](https://github.com/FrMahon/radar-ia/actions/workflows/pipeline.yml)
[![live dashboard](https://img.shields.io/badge/dashboard-live-c41e3a)](https://frmahon.github.io/radar-ia/en/)
![python](https://img.shields.io/badge/python-3.10%2B-blue)
![dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)
[![license](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

A daily data pipeline that reads every new AI paper on arXiv and the top 100 trending models on Hugging Face, and turns them into a dashboard that answers: **which topics are gaining ground, which are fading, and which models are taking off right now?**

**[Open the dashboard →](https://frmahon.github.io/radar-ia/en/)** Guess which topic grew the most, search how often any word shows up in paper titles week by week, and filter today's trending models by task.

![Dashboard screenshot](docs/captura.png)

- **Zero dependencies.** Python standard library and SQLite only. The full run peaks at about 26 MB of RAM.
- **Real data engineering, small enough to read in an afternoon.** Raw layer → SQL staging → topics → marts, plus data-quality checks that block publishing when they fail.
- **Free to run forever.** GitHub Actions runs it every morning and publishes to GitHub Pages. No servers, no API keys.

## Quick start

```bash
git clone https://github.com/FrMahon/radar-ia && cd radar-ia
pip install -e ".[dev]"
radar run                              # first run downloads 12 weeks of papers (~10 min)
python -m http.server -d site 8000     # open http://localhost:8000
```

`radar extract` and `radar build` run each half separately. `pytest -q` runs the tests.

## How it works

```
arXiv API ─────┐                               ┌─ staging ─ topics ─ marts ─┐
               ├─> raw (JSONL.gz per day) ───> │           SQLite           │ ─> checks ─> JSON ─> GitHub Pages
Hugging Face ──┘                               └────────────────────────────┘
```

| Step | What it does | Where |
|---|---|---|
| Extract | Pulls each day's papers from cs.AI, cs.CL, cs.LG and cs.CV (12-week window, respecting arXiv's one request every 3 s) and a daily snapshot of Hugging Face's top 100. Incremental: only fetches missing days, and re-fetches the last week because arXiv publishes with a delay. | `src/radar/arxiv.py`, `src/radar/hf.py` |
| Raw layer | One compressed JSONL file per day and source, written atomically. It's the source of truth: the warehouse is rebuilt from it on every run. | `data/raw/` |
| Staging | Types and cleans with SQL; one row per paper (latest version) and one per model per snapshot. | `src/radar/sql/10_staging.sql` |
| Topics | 10-topic taxonomy tagged by regular expressions on the title, using a `REGEXP` function registered in SQLite from Python. Abstracts are ignored: almost all of them mention "benchmark" or "agent" in passing, which inflates topics. | `src/radar/sql/20_topics.sql` |
| Marts | Weekly share per topic (full weeks only), change over the period, and model ranking moves. | `src/radar/sql/30_marts.sql` |
| Checks | Each check is a `SELECT` that returns the rows that break it: uniqueness, completeness, referential integrity, ranges, volume gaps and freshness. If one fails, nothing is published. | `src/radar/sql/checks/` |
| Publish | Exports three small JSON files (topics, this week's papers, weekly word counts for the search); GitHub Actions publishes the static page every day. | `src/radar/export.py`, `site/`, `.github/workflows/pipeline.yml` |

### Design decisions

- **Where each dataset lives.** arXiv can be downloaded again, so it lives in the GitHub Actions cache (if it's evicted, the pipeline rebuilds it). Hugging Face snapshots can't be recovered later, so they're versioned in the repo.
- **Rules, not a model, for topics.** Fast, cheap and explainable; the trade-off is missing papers that describe a topic in other words. A natural next step is an embeddings classifier.
- **Full weeks only.** The chart drops a partial first or last week so it doesn't look like a drop.

## Fork it

The topics are plain regular expressions in [`20_topics.sql`](src/radar/sql/20_topics.sql), and the arXiv categories are in [`arxiv.py`](src/radar/arxiv.py). Change them, fork the repo, enable Pages (Settings → Pages → Source: GitHub Actions) and you get your own daily radar for any field on arXiv.

If you find it useful, a ⭐ helps others find it.

## Sources

- [arXiv API](https://info.arxiv.org/help/api/index.html). Thank you to arXiv for use of its open access interoperability.
- [Hugging Face Hub API](https://huggingface.co/docs/hub/api), public endpoint of models sorted by trending.

## License

[MIT](LICENSE)
