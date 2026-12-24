#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from typing import Unpack

from ..._specs import VectorLike
from ..glyph import XYGlyph
from ..glyphs import (
    Bezier,
    MultiLine,
    Patches,
    Segment,
)
from ..graphs import GraphHitTestPolicy, LayoutProvider
from ..sources import GraphDataSource
from .attached_labels import AttachedLabels, AttachedLabelsOptions
from .glyph_renderer import GlyphRenderer
from .renderer import DataRenderer, _DataRendererInit

class _GraphRendererInit(_DataRendererInit, total=False):
    data_source: GraphDataSource
    layout_provider: LayoutProvider
    node_renderer: GlyphRenderer[XYGlyph]
    edge_renderer: GlyphRenderer[MultiLine | Patches | Segment | Bezier]
    selection_policy: GraphHitTestPolicy
    inspection_policy: GraphHitTestPolicy
    arrowheads: bool
    edge_gap: float

class GraphRenderer(DataRenderer):
    def add_node_labels(self, text: str | VectorLike[str | None] | None,
        **kwargs: Unpack[AttachedLabelsOptions]) -> AttachedLabels: ...

    def add_edge_labels(self, text: str | VectorLike[str | None] | None,
        **kwargs: Unpack[AttachedLabelsOptions]) -> AttachedLabels: ...

    def __init__(self, **kwargs: Unpack[_GraphRendererInit]) -> None: ...

    data_source: GraphDataSource = ...
    layout_provider: LayoutProvider = ...
    node_renderer: GlyphRenderer[XYGlyph] = ...
    edge_renderer: GlyphRenderer[MultiLine | Patches | Segment | Bezier] = ...
    selection_policy: GraphHitTestPolicy = ...
    inspection_policy: GraphHitTestPolicy = ...
    arrowheads: bool = ...
    edge_gap: float = ...
