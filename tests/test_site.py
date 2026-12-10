"""La página en español es una copia traducida de la inglesa (la de la raíz): app.js busca los mismos ids en las dos."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

SITE = Path(__file__).resolve().parents[1] / "site"


def ids(path: Path) -> list[str]:
    return re.findall(r'\bid="([^"]+)"', path.read_text(encoding="utf-8"))


def test_spanish_page_has_the_same_ids():
    assert ids(SITE / "es" / "index.html") == ids(SITE / "index.html")


def test_spanish_page_loads_shared_files_from_the_root():
    html = (SITE / "es" / "index.html").read_text(encoding="utf-8")
    assert '<html lang="es-AR">' in html and '<base href="../">' in html


@pytest.mark.skipif(not shutil.which("node"), reason="hace falta node")
def test_search_uses_the_same_plural_rule_as_the_export():
    # si difieren, el buscador dice "casi no aparece" de palabras que sí están en words.json
    from radar.export import stem
    rule = re.search(r"^const stem = .*;", (SITE / "app.js").read_text(encoding="utf-8"), re.M).group(0)
    words = ["agents", "llms", "class", "gas", "is", "models", "process", "ss", "datasets"]
    js = subprocess.run(["node", "-e", f"{rule}\nconsole.log(JSON.stringify({json.dumps(words)}.map(stem)))"],
                        capture_output=True, text=True, check=True).stdout
    assert json.loads(js) == [stem(w) for w in words]


def test_old_english_address_goes_to_the_root():
    assert 'url=../"' in (SITE / "en" / "index.html").read_text(encoding="utf-8")
