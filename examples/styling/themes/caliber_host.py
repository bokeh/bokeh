"""Generate a Caliber theme with direct host CSS variable bindings.

.. bokeh-example-metadata::
    :no-render:
"""

from __future__ import annotations

import json
from pathlib import Path

from proto_theme import make_plots

from bokeh.embed import embed
from bokeh.embed._output import render_resource
from bokeh.themes import built_in_themes

ROOT = Path(__file__).resolve().parents[3]
OUTPUT = ROOT / "outputs" / "caliber-host.html"


def generate() -> None:
    OUTPUT.parent.mkdir(exist_ok=True)
    (OUTPUT.parent / "caliber-theme.json").write_text(
        json.dumps(built_in_themes["caliber"].json, indent=2),
    )
    roots = make_plots()

    host = {"variables": {
        "surface": "--app-panel", "text": "--app-text", "muted-text": "--app-muted",
        "border": "--app-border", "grid": "--app-grid", "accent": "--app-accent",
        "series-observed": "--app-observed", "series-forecast": "--app-forecast",
    }}
    fragment = embed(roots, theme="caliber", host_theme=host).fragment(resources="inline")
    values = {
        "__RESOURCES__": "\n".join(render_resource(asset) for asset in fragment.resources.assets),
        "__TREND__": fragment.divs["trend"],
        "__BARS__": fragment.divs["bars"],
        "__LOAD__": fragment.divs["load"],
        "__RISK__": fragment.divs["risk"],
        "__EMBED_SCRIPT__": fragment.script,
        "__HOST_DEFINITION__": json.dumps(host, indent=2).replace("<", "\\u003c"),
    }
    page = Path(__file__).with_suffix(".html").read_text()
    for placeholder, value in values.items():
        page = page.replace(placeholder, value)
    OUTPUT.write_text(page)
    print(OUTPUT)


if __name__ == "__main__":
    generate()
