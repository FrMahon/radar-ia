from datetime import date

import pytest

from radar import arxiv

FEED = """<?xml version='1.0' encoding='UTF-8'?>
<feed xmlns:opensearch="http://a9.com/-/spec/opensearch/1.1/" xmlns:arxiv="http://arxiv.org/schemas/atom" xmlns="http://www.w3.org/2005/Atom">
  <opensearch:totalResults>{total}</opensearch:totalResults>
  {entries}
</feed>"""

ENTRY = """<entry>
    <id>http://arxiv.org/abs/{id}v{v}</id>
    <title>A tool-using
      agent</title>
    <summary>  We build an
      agent. </summary>
    <published>2026-11-10T13:09:11Z</published>
    <category term="cs.CL" scheme="http://arxiv.org/schemas/atom"/>
    <category term="cs.AI" scheme="http://arxiv.org/schemas/atom"/>
    <arxiv:primary_category term="cs.CL"/>
    <author><name>A</name></author><author><name>B</name></author>
  </entry>"""


def feed(total, ids):
    return FEED.format(total=total, entries="".join(ENTRY.format(id=i, v=2) for i in ids)).encode()


def test_parse_feed_normalizes_fields():
    total, papers = arxiv.parse_feed(feed(1, ["2611.14039"]))
    assert total == 1
    assert papers == [{
        "id": "2611.14039", "version": 2, "title": "A tool-using agent", "abstract": "We build an agent.",
        "published": "2026-11-10T13:09:11Z", "primary_category": "cs.CL",
        "categories": ["cs.CL", "cs.AI"], "n_authors": 2,
    }]


def test_parse_feed_raises_on_api_error():
    error = FEED.format(total=1, entries="<entry><id>http://arxiv.org/api/errors#bad</id><summary>bad query</summary></entry>")
    with pytest.raises(RuntimeError, match="bad query"):
        arxiv.parse_feed(error.encode())


def test_fetch_day_pages_and_retries_empty_page():
    responses = [feed(3, ["1", "2"]), feed(3, []), feed(3, ["3"])]  # la segunda página llega vacía una vez
    urls = []

    def fake_get(url):
        urls.append(url)
        return responses.pop(0)

    papers = arxiv.fetch_day(date(2026, 11, 10), get=fake_get, pause=0, page=2)
    assert sorted(p["id"] for p in papers) == ["1", "2", "3"]
    assert "submittedDate" in urls[0] and "start=2" in urls[1]


def test_fetch_day_raises_when_a_page_comes_short():
    responses = [feed(4, ["1"]), feed(4, ["3", "4"])]  # falta el "2": guardado así, no se volvería a pedir
    with pytest.raises(RuntimeError, match="3 de 4"):
        arxiv.fetch_day(date(2026, 11, 10), get=lambda url: responses.pop(0), pause=0, page=2)


def test_fetch_day_retries_a_later_page_that_reports_no_results():
    responses = [feed(4, ["1", "2"]), feed(0, []), feed(4, ["3", "4"])]
    papers = arxiv.fetch_day(date(2026, 11, 10), get=lambda url: responses.pop(0), pause=0, page=2)
    assert len(papers) == 4


def test_fetch_day_accepts_a_day_without_papers():
    assert arxiv.fetch_day(date(2026, 11, 10), get=lambda url: feed(0, []), pause=0) == []


def test_days_to_fetch_fills_gaps_and_refreshes_recent_days():
    today = date(2026, 11, 20)
    existing = {date(2026, 11, d) for d in range(10, 20)}  # 10 al 19 ya bajados
    days = arxiv.days_to_fetch(existing, today, window=12, refresh=3)
    assert days == [date(2026, 11, 19), date(2026, 11, 18), date(2026, 11, 17), date(2026, 11, 9), date(2026, 11, 8)]


def test_extract_prunes_only_days_outside_the_window(tmp_path, monkeypatch):
    from radar.raw import write_jsonl_gz
    today = date(2026, 11, 20)
    raw = tmp_path / "raw"
    for name in ("2026-08-01", "2026-11-10"):  # 111 días atrás (fuera) y 10 días atrás (dentro)
        write_jsonl_gz(raw / "arxiv" / f"{name}.jsonl.gz", [{"id": name}])
    monkeypatch.setattr(arxiv, "fetch_day", lambda day: [])  # sin red; un día vacío no se escribe
    arxiv.extract(raw, today, window=84, log=lambda *_: None)
    assert sorted(p.name for p in (raw / "arxiv").iterdir()) == ["2026-11-10.jsonl.gz"]


@pytest.mark.parametrize("fetched, saved", [(1, 2), (3, 3)])
def test_extract_does_not_overwrite_a_day_with_fewer_papers(tmp_path, monkeypatch, fetched, saved):
    # arXiv a veces informa un total más bajo: una respuesta incompleta no pisa un día bueno
    from radar.raw import read_lines, write_jsonl_gz
    today = date(2026, 11, 20)
    path = tmp_path / "arxiv" / "2026-11-19.jsonl.gz"
    write_jsonl_gz(path, [{"id": "a"}, {"id": "b"}])
    monkeypatch.setattr(arxiv, "fetch_day", lambda day: [{"id": str(i)} for i in range(fetched)])
    arxiv.extract(tmp_path, today, window=1, log=lambda *_: None)
    assert len(list(read_lines(path))) == saved


@pytest.mark.parametrize("empty_days, broken_day, failed", [
    (84, None, 1),  # arXiv responde bien pero sin nada: sin contarlo, la página se congela en silencio
    (3, None, 0),   # los últimos días todavía sin publicar son normales
    (0, 2, 1),      # un día con error se cuenta y no frena al resto
])
def test_extract_reports_failures_and_stale_data(tmp_path, monkeypatch, empty_days, broken_day, failed):
    today = date(2026, 11, 20)

    def fake_fetch(day):
        age = (today - day).days
        if age == broken_day:
            raise RuntimeError("sin respuesta")
        return [] if age <= empty_days else [{"id": str(day)}]

    monkeypatch.setattr(arxiv, "fetch_day", fake_fetch)
    assert arxiv.extract(tmp_path, today, log=lambda *_: None) == failed
