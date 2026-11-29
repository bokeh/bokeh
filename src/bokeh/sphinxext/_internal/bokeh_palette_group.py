# -----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
# -----------------------------------------------------------------------------
""" Generate visual representations of palettes in Bokeh palette groups.

The ``bokeh.palettes`` modules expose attributes such as ``mpl``, ``brewer``,
and ``d3`` that provide groups of palettes. The ``bokeh-palette-group``
directive accepts the name of one of these groups, and generates a visual
matrix of colors for every palette in the group.

As an example, the following usage of the directive:

.. code-block:: rest

    .. bokeh-palette-group:: mpl

Generates the output:

-----

.. bokeh-palette-group:: mpl

"""

# -----------------------------------------------------------------------------
# Boilerplate
# -----------------------------------------------------------------------------
from __future__ import annotations

import logging  # isort:skip

log = logging.getLogger(__name__)

# -----------------------------------------------------------------------------
# Imports
# -----------------------------------------------------------------------------

from typing import Any

from docutils import nodes
from docutils.parsers.rst import Directive
from sphinx.errors import SphinxError

import bokeh.palettes as bp

from . import PARALLEL_SAFE, SphinxParallelSpec
from .bokeh_markdown import MARKDOWN_FORMAT
from .bokeh_palette import SMALL_PALETTE_LIMIT
from .templates import PALETTE_GROUP_DETAIL

# -----------------------------------------------------------------------------
# Globals and constants
# -----------------------------------------------------------------------------

__all__ = (
    "bokeh_palette_group",
    "BokehPaletteGroupDirective",
    "setup",
)

# -----------------------------------------------------------------------------
# General API
# -----------------------------------------------------------------------------

# -----------------------------------------------------------------------------
# Dev API
# -----------------------------------------------------------------------------


class bokeh_palette_group(nodes.General, nodes.Element):

    @staticmethod
    def visit_html(visitor: Any, node: Any) -> None:
        visitor.body.append('<div class="container-fluid"><div class="row">')
        group = getattr(bp, node["group"], None)
        if not isinstance(group, dict):
            group_name = node["group"]
            raise SphinxError(f"invalid palette group name {group_name}")
        names = sorted(group)
        for name in names:
            palettes = group[name]
            numbers = [x for x in sorted(palettes) if x < SMALL_PALETTE_LIMIT]
            html = PALETTE_GROUP_DETAIL.render(name=name, numbers=numbers, palettes=palettes)
            visitor.body.append(html)
        visitor.body.append("</div></div>")
        raise nodes.SkipNode

    html = visit_html.__func__, None # type: ignore[attr-defined]

    @staticmethod
    def visit_markdown(visitor: Any, node: Any) -> None:
        visitor.add(_palette_group_markdown(node["group"]), prefix_eol=2, suffix_eol=2)
        raise nodes.SkipNode

    markdown = visit_markdown.__func__, None # type: ignore[attr-defined]


class BokehPaletteGroupDirective(Directive):

    has_content = False
    required_arguments = 1

    def run(self) -> list[Any]:
        node = bokeh_palette_group()
        node["group"] = self.arguments[0]
        return [node]


def setup(app: Any) -> SphinxParallelSpec:
    """ Required Sphinx extension setup function. """
    app.add_node(bokeh_palette_group, html=bokeh_palette_group.html, **{MARKDOWN_FORMAT: bokeh_palette_group.markdown})
    app.add_directive("bokeh-palette-group", BokehPaletteGroupDirective)

    return PARALLEL_SAFE

# -----------------------------------------------------------------------------
# Private API
# -----------------------------------------------------------------------------


def _palette_group(group_name: str) -> dict[str, dict[int, Any]]:
    group = getattr(bp, group_name, None)
    if not isinstance(group, dict):
        raise SphinxError(f"invalid palette group name {group_name}")
    return group


def _palette_name(group_name: str, name: str, size: int) -> str:
    # The name under which bokeh.palettes has this palette, for a reader to
    # copy. Most names are the name of the palette followed by the size, like
    # "Viridis11". Some have an underscore in between, like "Category20_20".
    palette = _palette_group(group_name)[name][size]
    for candidate in (f"{name}{size}", f"{name}_{size}"):
        if getattr(bp, candidate, None) is palette:
            return candidate
    return f"{group_name}[{name!r}][{size}]"


def _palette_group_markdown(group_name: str) -> str:
    # One line per palette. The line lists all sizes of the palette, including
    # the large ones that the HTML version leaves out. A reader of the HTML page
    # sees the large palettes elsewhere on the page, but an agent that reads only
    # this line would conclude that the palette has no large sizes.
    #
    # The colors are those of the largest small size. A palette that has only
    # large sizes is listed without colors, so that no palette is missing.
    lines = []
    for name, palettes in sorted(_palette_group(group_name).items()):
        sizes = ", ".join(str(number) for number in sorted(palettes))
        line = f"* **{name}** (sizes: {sizes})."
        small = [x for x in sorted(palettes) if x < SMALL_PALETTE_LIMIT]
        if small:
            colors = ", ".join(f"`{color}`" for color in palettes[small[-1]])
            line += f" {_palette_name(group_name, name, small[-1])}: {colors}"
        lines.append(line)
    return "\n".join(lines)

# -----------------------------------------------------------------------------
# Code
# -----------------------------------------------------------------------------
