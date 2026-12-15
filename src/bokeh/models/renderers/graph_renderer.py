#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
'''

'''
#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

# pyright: reportAbstractUsage=false, reportArgumentType=false, reportAttributeAccessIssue=false

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

# Standard library imports
from math import isfinite
from typing import TYPE_CHECKING, Any, Unpack

# Bokeh imports
from ...core.property.instance import Instance, InstanceDefault
from ...core.property.primitive import Bool
from ...core.property.readonly import Readonly
from ...core.validation import error
from ...core.validation.errors import INVALID_PROPERTY_VALUE, MALFORMED_GRAPH_SOURCE
from ..glyphs import (
    Bezier,
    MultiLine,
    Patches,
    Scatter,
    Segment,
)
from ..graphs import GraphHitTestPolicy, LayoutProvider, NodesOnly
from ..sources import (
    ColumnDataSource,
    GraphDataSource,
    IndexedDataSource,
    _default_graph_edges,
    _default_graph_nodes,
)
from .attached_labels import AttachedLabels
from .glyph_renderer import GlyphRenderer
from .renderer import DataRenderer

if TYPE_CHECKING:
    from ..._specs import VectorLike
    from .attached_labels import AttachedLabelsOptions

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    "GraphRenderer",
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

def _default_node_renderer(source: IndexedDataSource | None = None) -> GlyphRenderer:
    return GlyphRenderer(glyph=Scatter(), data_source=_default_graph_nodes() if source is None else source)

def _default_edge_renderer(source: IndexedDataSource | None = None) -> GlyphRenderer:
    return GlyphRenderer(glyph=MultiLine(), data_source=_default_graph_edges() if source is None else source)

class GraphRenderer(DataRenderer):
    ''' Render graph nodes and edges from a coupled ``GraphDataSource``.

    The node and edge glyph renderers remain independently configurable, but
    their data sources are bound to ``data_source.nodes`` and
    ``data_source.edges`` respectively.
    '''

    def add_node_labels(self, text: str | VectorLike[str | None] | None, **kwargs: Unpack[AttachedLabelsOptions]) -> AttachedLabels:
        """Attach labels from the node source to the node glyphs.

        Labels follow node positions and accept the same offsets and styles as
        :meth:`~bokeh.models.GlyphRenderer.add_labels`. See
        :ref:`ug_basic_annotations_attached_options` for all options and
        :ref:`ug_topics_graph_edge_labels` for graph examples.
        """
        return self.node_renderer.add_labels(text, **kwargs)

    def add_edge_labels(self, text: str | VectorLike[str | None] | None, **kwargs: Unpack[AttachedLabelsOptions]) -> AttachedLabels:
        """Attach labels from the edge source at a named or fractional path position.

        Fractions measure distance along the mapped screen path. Labels default
        to the middle of the edge and stay horizontal unless orientation="path"
        is requested. Offsets and styles are the same as for
        :meth:`~bokeh.models.GlyphRenderer.add_labels`. See
        :ref:`ug_basic_annotations_attached_options` for all options and
        :ref:`ug_topics_graph_edge_labels` for path placement examples.
        """
        if not isinstance(self.edge_renderer.glyph, (MultiLine, Segment, Bezier)):
            raise ValueError("add_edge_labels() requires MultiLine, Segment or Bezier edges")
        kwargs.setdefault("at", "middle")
        return self.edge_renderer.add_labels(text, **kwargs)

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        node_size = kwargs.pop("node_size", None)
        edge_gap = kwargs.pop("edge_gap", 0)
        data_source = kwargs.get("data_source")
        node_renderer = kwargs.get("node_renderer")
        edge_renderer = kwargs.get("edge_renderer")

        if data_source is None:
            node_source = node_renderer.data_source if node_renderer is not None else None
            edge_source = edge_renderer.data_source if edge_renderer is not None else None
            data_source = GraphDataSource(nodes=node_source, edges=edge_source)

        if node_renderer is None:
            node_renderer = _default_node_renderer(data_source.nodes)
        elif node_renderer.data_source is not data_source.nodes:
            raise ValueError("GraphRenderer node_renderer and data_source must use the same node source")

        if edge_renderer is None:
            edge_renderer = _default_edge_renderer(data_source.edges)
        elif edge_renderer.data_source is not data_source.edges:
            raise ValueError("GraphRenderer edge_renderer and data_source must use the same edge source")

        kwargs.setdefault("directed", data_source.directed)
        kwargs.update(data_source=data_source, node_renderer=node_renderer, edge_renderer=edge_renderer)
        super().__init__(*args, **kwargs)
        if node_size is not None:
            if not isinstance(self.node_renderer.glyph, Scatter):
                raise ValueError("node_size requires a Scatter node glyph")
            self.node_renderer.glyph.size = node_size
        if self.directed:
            self.add_directed_edges(gap=edge_gap)

    def add_directed_edges(self, *, gap: float = 0) -> None:
        """Add directed edge heads and trim supported node boundaries."""
        from ..annotations.arrows import NormalHead
        from ..graphics import ScatterMarking

        if not isfinite(gap) or gap < 0:
            raise ValueError("gap must be nonnegative")

        edge = self.edge_renderer
        if not isinstance(edge.glyph, (MultiLine, Segment, Bezier)):
            raise ValueError("add_directed_edges() requires MultiLine, Segment or Bezier edges")
        if any(marking.node_boundary != "none" for marking in edge.glyph.path_markings):
            raise ValueError("directed edge markings are already configured")
        start = edge.add_path_marking(ScatterMarking(size=0), at="start", inset=gap)
        start.node_boundary = "start"
        end = edge.add_path_marking(NormalHead(size=12, line_color=None,
            inherit_visuals=["fill_color", "fill_alpha"]), at="end",
            inset=gap)
        end.node_boundary = "end"
        self.directed = True

    directed = Bool(default=False, help="""
    Add arrowheads and trim edges at supported node boundaries.
    """)

    @error(MALFORMED_GRAPH_SOURCE)
    def _check_malformed_graph_source(self):
        missing = []
        node_source = self.data_source.nodes
        edge_source = self.data_source.edges
        if self.node_renderer.data_source is not node_source or self.edge_renderer.data_source is not edge_source:
            return f"Graph renderer sources must match GraphDataSource.nodes and GraphDataSource.edges [{self}]"
        if isinstance(node_source, ColumnDataSource) and "index" not in node_source.column_names:
            missing.append("Field 'index' is missing in GraphDataSource.nodes")
        if isinstance(edge_source, ColumnDataSource) and "start" not in edge_source.column_names:
            missing.append("Field 'start' is missing in GraphDataSource.edges")
        if isinstance(edge_source, ColumnDataSource) and "end" not in edge_source.column_names:
            missing.append("Field 'end' is missing in GraphDataSource.edges")
        if missing:
            return " ,".join(missing) + f" [{self}]"

    @error(INVALID_PROPERTY_VALUE)
    def _check_edge_glyph(self):
        glyph = self.edge_renderer.glyph
        if not isinstance(glyph, (MultiLine, Patches, Segment, Bezier)):
            return f"Graph edge glyph must be MultiLine, Patches, Segment, or Bezier [{self}]"

    @error(MALFORMED_GRAPH_SOURCE)
    def _check_bezier_controls(self):
        source = self.edge_renderer.data_source
        if isinstance(self.edge_renderer.glyph, Bezier) and isinstance(source, ColumnDataSource):
            data = source.data
            names = ("cx0", "cy0", "cx1", "cy1")
            if any(name in data for name in names):
                count = len(data.get("start", []))
                if any(name not in data or len(data[name]) != count for name in names):
                    return f"Bezier graph edges require four control columns with one value per edge [{self}]"

    data_source = Readonly(Instance(GraphDataSource), default=InstanceDefault(GraphDataSource), help="""
    A topology-aware source coupling the graph's node and edge data sources.
    """)

    layout_provider = Instance(LayoutProvider, help="""
    An instance of a ``LayoutProvider`` that supplies the layout of the network
    graph in cartesian space.
    """)

    node_renderer = Readonly(Instance(GlyphRenderer), default=_default_node_renderer, help="""
    Instance of a ``GlyphRenderer`` containing an ``XYGlyph`` that will be rendered
    as the graph nodes.
    """)

    edge_renderer = Readonly(Instance(GlyphRenderer), default=_default_edge_renderer, help="""
    Instance of a ``GlyphRenderer`` containing a ``MultiLine``, ``Patches``, ``Segment``, or ``Bezier`` glyph that will be
    rendered as the graph edges. Segment endpoints follow the layout's edge paths.
    Bezier controls may be supplied in ``cx0``, ``cy0``, ``cx1``, and ``cy1``
    edge-source columns. Without those columns, Bezier edges are straight.
    """)

    selection_policy = Instance(GraphHitTestPolicy, default=InstanceDefault(NodesOnly), help="""
    An instance of a ``GraphHitTestPolicy`` that provides the logic for selection
    of graph components.
    """)

    inspection_policy = Instance(GraphHitTestPolicy, default=InstanceDefault(NodesOnly), help="""
    An instance of a ``GraphHitTestPolicy`` that provides the logic for inspection
    of graph components.
    """)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
