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
from ..sources import GraphDataSource, IndexedDataSource
from .attached_labels import AttachedLabels, AttachedLabelsOptions
from .glyph_renderer import GlyphRenderer
from .renderer import DataRenderer, _DataRendererInit

__all__ = ("GraphRenderer",)

type GraphNodeRenderer[S: IndexedDataSource = IndexedDataSource] = GlyphRenderer[XYGlyph, S]
type GraphEdgeRenderer[S: IndexedDataSource = IndexedDataSource] = GlyphRenderer[MultiLine | Patches | Segment | Bezier, S]

class _GraphRendererInit(_DataRendererInit, total=False):
    data_source: GraphDataSource
    layout_provider: LayoutProvider
    node_renderer: GraphNodeRenderer
    edge_renderer: GraphEdgeRenderer
    selection_policy: GraphHitTestPolicy
    inspection_policy: GraphHitTestPolicy

class GraphRenderer(DataRenderer):
    def add_node_labels(self, text: str | VectorLike[str | None] | None,
        **kwargs: Unpack[AttachedLabelsOptions]) -> AttachedLabels: ...

    def add_edge_labels(self, text: str | VectorLike[str | None] | None,
        **kwargs: Unpack[AttachedLabelsOptions]) -> AttachedLabels: ...

    def __init__(self, **kwargs: Unpack[_GraphRendererInit]) -> None: ...

    data_source: GraphDataSource = ...
    layout_provider: LayoutProvider = ...
    node_renderer: GraphNodeRenderer = ...
    edge_renderer: GraphEdgeRenderer = ...
    selection_policy: GraphHitTestPolicy = ...
    inspection_policy: GraphHitTestPolicy = ...
