"""Generate the review page for built-in light, dark, and contrast themes.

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
OUTPUTS = ROOT / "outputs"
FAMILIES = ("default", "minimal", "caliber", "carbon", "plum")


def generate() -> None:
    OUTPUTS.mkdir(exist_ok=True)
    roots = make_plots()

    fragment = embed(roots, theme=built_in_themes["default"]).fragment(resources="inline")
    values = {
        "__RESOURCES__": "\n".join(render_resource(asset) for asset in fragment.resources.assets),
        "__TREND__": fragment.divs["trend"],
        "__BARS__": fragment.divs["bars"],
        "__LOAD__": fragment.divs["load"],
        "__RISK__": fragment.divs["risk"],
        "__EMBED_SCRIPT__": fragment.script,
        "__FAMILIES__": json.dumps({name: built_in_themes[name].json for name in FAMILIES}).replace("<", "\\u003c"),
    }
    page = Path(__file__).with_suffix(".html").read_text()
    for placeholder, value in values.items():
        page = page.replace(placeholder, value)
    result = OUTPUTS / "built-in-themes.html"
    result.write_text(page)
    print(result)


if __name__ == "__main__":
    generate()
