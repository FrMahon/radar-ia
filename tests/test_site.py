"""La página en inglés es una copia traducida de la española: app.js busca los mismos ids en las dos."""
import re
from pathlib import Path

SITE = Path(__file__).resolve().parents[1] / "site"


def ids(path: Path) -> list[str]:
    return re.findall(r'\bid="([^"]+)"', path.read_text(encoding="utf-8"))


def test_english_page_has_the_same_ids():
    assert ids(SITE / "en" / "index.html") == ids(SITE / "index.html")


def test_english_page_loads_shared_files_from_the_root():
    html = (SITE / "en" / "index.html").read_text(encoding="utf-8")
    assert '<html lang="en">' in html and '<base href="../">' in html
