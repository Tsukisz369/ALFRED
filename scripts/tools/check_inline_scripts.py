from html.parser import HTMLParser
from pathlib import Path
import subprocess
import tempfile

class Scripts(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_script = False
        self.current = []
        self.items = []
    def handle_starttag(self, tag, attrs):
        if tag.lower() == "script":
            self.in_script = True
            self.current = []
    def handle_data(self, data):
        if self.in_script:
            self.current.append(data)
    def handle_endtag(self, tag):
        if tag.lower() == "script" and self.in_script:
            self.items.append("".join(self.current))
            self.in_script = False

files = sorted(Path("public").glob("*.html"))
if not files:
    raise SystemExit("Nenhuma página HTML encontrada em public/.")

for html in files:
    parser = Scripts()
    parser.feed(html.read_text(encoding="utf-8"))
    for number, source in enumerate(parser.items, 1):
        if not source.strip():
            continue
        with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8") as f:
            f.write(source)
            f.flush()
            subprocess.run(["node", "--check", f.name], check=True)
    print(f"OK: {html} ({len(parser.items)} bloco(s) de script)")
