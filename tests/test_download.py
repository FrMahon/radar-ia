import gzip
import http.client
import io
import urllib.request
from datetime import date

import pytest

from radar import hf, raw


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
