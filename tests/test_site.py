"""La página en español es una copia traducida de la inglesa (la de la raíz): app.js busca los mismos ids en las dos."""
import re
from pathlib import Path

SITE = Path(__file__).resolve().parents[1] / "site"


def ids(path: Path) -> list[str]:
    return re.findall(r'\bid="([^"]+)"', path.read_text(encoding="utf-8"))


def test_spanish_page_has_the_same_ids():
    assert ids(SITE / "es" / "index.html") == ids(SITE / "index.html")


def test_spanish_page_loads_shared_files_from_the_root():
    html = (SITE / "es" / "index.html").read_text(encoding="utf-8")
    assert '<html lang="es-AR">' in html and '<base href="../">' in html


def test_old_english_address_goes_to_the_root():
    assert 'url=../"' in (SITE / "en" / "index.html").read_text(encoding="utf-8")
