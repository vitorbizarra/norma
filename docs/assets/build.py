"""Generates the README images that are not screenshots.

    python docs/assets/build.py

- banner.png and pages.png: composed from the real pages in pages/, rendered by
  Chrome or Edge (set CHROME to use another browser);
- flow-<lang>-<theme>.svg: how a document becomes a PDF or a Word file.
"""
import os
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ICON = (HERE / "../../app-icon.svg").resolve().as_uri()
FONT = "'Segoe UI', system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif"


def page(name: str) -> str:
    return (HERE / "pages" / f"{name}.png").as_uri()


# ------------------------------------------------------------ PNG images

BASE = f"""<!doctype html><meta charset="utf-8"><style>
*{{box-sizing:border-box;margin:0}}
body{{font-family:{FONT};color:#1a1a1a;overflow:hidden}}
.frame{{position:relative;background:#ededeb;overflow:hidden}}
.sheet{{display:block;background:#fff;border:1px solid #cfcfca}}
</style>"""

BANNER = BASE + f"""<style>
.frame{{width:1280px;height:360px}}
.brand{{position:absolute;left:88px;top:0;height:360px;display:flex;align-items:center;gap:28px}}
.brand img{{width:104px}}
.brand span{{font-size:84px;font-weight:650;letter-spacing:-.03em}}
.fan .sheet{{position:absolute;width:300px;top:52px}}
</style><div class="frame">
<div class="brand"><img src="{ICON}"><span>Norma</span></div>
<div class="fan">
<img class="sheet" style="left:600px" src="{page('cover')}">
<img class="sheet" style="left:756px;top:84px" src="{page('toc')}">
<img class="sheet" style="left:912px;top:116px" src="{page('text')}">
</div></div>"""

PAGES = BASE + f"""<style>
.frame{{width:1600px;height:583px;display:flex;gap:28px;padding:36px;align-items:flex-start}}
.sheet{{width:361px}}
</style><div class="frame">
{''.join(f'<img class="sheet" src="{page(n)}">' for n in ('cover', 'toc', 'text', 'references'))}
</div>"""


def browser() -> str:
    options = [
        os.environ.get("CHROME", ""),
        "C:/Program Files/Google/Chrome/Application/chrome.exe",
        "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/usr/bin/google-chrome",
        "/usr/bin/chromium",
    ]
    for path in options:
        if path and Path(path).exists():
            return path
    raise SystemExit("Chrome not found: set the CHROME environment variable.")


def render(name: str, html: str, width: int, height: int, scale: float) -> None:
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        source = Path(tmp) / "page.html"
        source.write_text(html, encoding="utf-8")
        subprocess.run(
            [
                browser(),
                "--headless=new",
                "--hide-scrollbars",
                "--allow-file-access-from-files",
                f"--user-data-dir={tmp}/profile",
                f"--force-device-scale-factor={scale}",
                f"--window-size={width},{height}",
                f"--screenshot={HERE / name}",
                source.as_uri(),
            ],
            check=True,
            stderr=subprocess.DEVNULL,
        )


# ------------------------------------------------------------- Flow (SVG)

THEMES = {
    "light": dict(ink="#1a1a1a", muted="#5f5f5c", line="#cfcfca", fill="#fafaf9", strong="#ededeb"),
    "dark": dict(ink="#e6e6e4", muted="#a5a5a2", line="#4a4a4e", fill="#1b1b1c", strong="#2b2b2d"),
}

TEXT = {
    "en": dict(
        title="How a document becomes a PDF or a Word file",
        editor=("Editor", "you write the text"),
        word_in=("Existing .docx", "imported from Word"),
        model=("Document", "content, no layout"),
        typst=("Typst + ABNT template", "Rust"),
        docx=("Word styles and fields", "TypeScript"),
        pdf=("Preview and PDF", "the same pages"),
        word_out=(".docx", "to keep editing in Word"),
    ),
    "pt-BR": dict(
        title="Como um documento vira PDF ou arquivo do Word",
        editor=("Editor", "você escreve o texto"),
        word_in=(".docx existente", "importado do Word"),
        model=("Documento", "conteúdo, sem layout"),
        typst=("Typst + modelo ABNT", "Rust"),
        docx=("Estilos e campos do Word", "TypeScript"),
        pdf=("Prévia e PDF", "as mesmas páginas"),
        word_out=(".docx", "para continuar no Word"),
    ),
}

W, H, BW, BH = 1040, 250, 206, 72
COLS = (12, 284, 556, 822)
TOP, MID, BOTTOM = 24, 89, 154


def flow(lang: str, theme: str) -> str:
    t, c = TEXT[lang], THEMES[theme]

    def box(x: int, y: int, label: tuple[str, str], strong: bool = False) -> str:
        cx = x + BW / 2
        return (
            f'<rect x="{x}" y="{y}" width="{BW}" height="{BH}" rx="4" fill="{c["strong" if strong else "fill"]}" stroke="{c["line"]}"/>'
            f'<text x="{cx}" y="{y + 32}" text-anchor="middle" font-size="16" font-weight="600" fill="{c["ink"]}">{label[0]}</text>'
            f'<text x="{cx}" y="{y + 53}" text-anchor="middle" font-size="13.5" fill="{c["muted"]}">{label[1]}</text>'
        )

    def arrow(x1: int, y1: int, x2: int, y2: int) -> str:
        mid = (x1 + x2) / 2
        path = f"M{x1} {y1}H{x2 - 7}" if y1 == y2 else f"M{x1} {y1}H{mid}V{y2}H{x2 - 7}"
        return f'<path d="{path}" fill="none" stroke="{c["muted"]}" stroke-width="1.5"/><path d="M{x2 - 9} {y2 - 5}L{x2 - 1} {y2}L{x2 - 9} {y2 + 5}z" fill="{c["muted"]}"/>'

    a, b, d, e = COLS
    top, mid, bottom = (y + BH // 2 for y in (TOP, MID, BOTTOM))
    parts = [
        arrow(a + BW, top, b, mid - 12),
        arrow(a + BW, bottom, b, mid + 12),
        arrow(b + BW, mid - 12, d, top),
        arrow(b + BW, mid + 12, d, bottom),
        arrow(d + BW, top, e, top),
        arrow(d + BW, bottom, e, bottom),
        box(a, TOP, t["editor"]),
        box(a, BOTTOM, t["word_in"]),
        box(b, MID, t["model"], strong=True),
        box(d, TOP, t["typst"]),
        box(d, BOTTOM, t["docx"]),
        box(e, TOP, t["pdf"]),
        box(e, BOTTOM, t["word_out"]),
    ]
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" role="img" font-family="{FONT}">'
        f"<title>{t['title']}</title>{''.join(parts)}</svg>\n"
    )


if __name__ == "__main__":
    render("banner.png", BANNER, 1280, 360, 2)
    render("pages.png", PAGES, 1600, 583, 1.5)
    for lang in TEXT:
        for theme in THEMES:
            (HERE / f"flow-{lang}-{theme}.svg").write_text(flow(lang, theme), encoding="utf-8", newline="\n")
    print("Done. Open every image and check it.")
