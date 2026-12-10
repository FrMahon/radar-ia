import gzip
import http.client
import io
import urllib.request
from datetime import date

import pytest

from radar import arxiv, cli, hf, raw


@pytest.mark.parametrize("error", [ConnectionResetError(), http.client.IncompleteRead(b"")])
def test_get_retries_when_the_connection_is_cut(monkeypatch, error):
    answers = [error, io.BytesIO(b"ok")]

    def fake_urlopen(req, timeout):
        answer = answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)
    assert raw.get("https://example.org", wait=0) == b"ok"


@pytest.mark.parametrize("body, failed, saved", [(b"[]", 1, False), (b'[{"id": "a/x"}]', 0, True)])
def test_hf_snapshot_is_saved_only_when_it_has_models(tmp_path, monkeypatch, body, failed, saved):
    fetch = hf.fetch_trending
    monkeypatch.setattr(hf, "fetch_trending", lambda: fetch(get=lambda url: body))
    today = date(2026, 12, 8)
    assert hf.extract(tmp_path, today, log=lambda *_: None) == failed
    path = tmp_path / "hf" / f"{today}.jsonl.gz"
    assert path.exists() == saved
    if saved:
        assert '"rank": 1' in gzip.decompress(path.read_bytes()).decode()


def test_extract_takes_the_hf_snapshot_first_and_reports_failures(tmp_path, monkeypatch):
    # la foto no se puede volver a bajar: no espera a la descarga larga de arXiv
    calls = []
    monkeypatch.delenv("RADAR_SKIP_ARXIV", raising=False)
    monkeypatch.setattr(hf, "extract", lambda *a, **k: calls.append("hf") or 0)
    monkeypatch.setattr(arxiv, "extract", lambda *a, **k: calls.append("arxiv") or 2)
    assert cli.main(["extract", "--data", str(tmp_path)]) == 1  # sin error, nadie se entera de la falla
    assert calls == ["hf", "arxiv"]
    # un push no vuelve a bajar arXiv, pero la foto del día se saca igual
    calls.clear()
    monkeypatch.setenv("RADAR_SKIP_ARXIV", "1")
    assert cli.main(["extract", "--data", str(tmp_path)]) == 0
    assert calls == ["hf"]


def test_hf_snapshot_drops_repeated_models():
    # un modelo repetido rompe el control hf_unique_rank y, ya guardada la foto, trabaría la publicación
    models = hf.fetch_trending(get=lambda url: b'[{"id": "a/x"}, {"id": "b/y"}, {"id": "a/x"}, {"id": "c/z"}]')
    assert [(m["rank"], m["id"]) for m in models] == [(1, "a/x"), (2, "b/y"), (3, "c/z")]
