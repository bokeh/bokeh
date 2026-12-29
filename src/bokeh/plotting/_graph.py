#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

# Standard library imports
from typing import TYPE_CHECKING, Any, Mapping

# Bokeh imports
from ..core.property.vectorization import Field, Value, field
from ..models.glyphs import Circle, MultiLine, Scatter
from ..models.graphs import LayoutProvider, StaticLayoutProvider
from ..models.renderers import GlyphRenderer, GraphRenderer
from ..models.sources import ColumnDataSource, GraphDataSource
from ._renderer import make_glyph, pop_visuals

if TYPE_CHECKING:
    from ..models.glyph import Glyph
    from ._renderer import Attrs

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'get_graph_kwargs',
    'make_graph_renderer',
)

RENDERER_ARGS = ['name', 'level', 'visible', 'x_range_name', 'y_range_name',
                 'selection_policy', 'inspection_policy']

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

def make_graph_renderer(data_source: GraphDataSource, layout: LayoutProvider | Mapping[Any, Any], *,
                        edge_gap: float = 0, arrowheads: bool | None = None, **kwargs: Any) -> GraphRenderer:
    layout_provider = layout if isinstance(layout, LayoutProvider) else StaticLayoutProvider(graph_layout=dict(layout))
    graph_kwargs = get_graph_kwargs(data_source, **kwargs)
    return GraphRenderer(layout_provider=layout_provider, edge_gap=edge_gap,
                         arrowheads=data_source.directed if arrowheads is None else arrowheads, **graph_kwargs)

def get_graph_kwargs(data_source: GraphDataSource, **kwargs: Any) -> dict[str, Any]:
    node_source = data_source.nodes
    edge_source = data_source.edges

    marker = kwargs.pop('node_marker', None)
    marker_type: type[Scatter | Circle] = Scatter
    if isinstance(marker, dict) and 'field' in marker:
        marker = Field(**marker)
    elif isinstance(marker, dict) and 'value' in marker:
        marker = Value(**marker)

    if isinstance(marker, Field):
        kwargs['node_marker'] = marker
    elif isinstance(marker, str) and isinstance(node_source, ColumnDataSource) and marker in node_source.data:
        kwargs['node_marker'] = field(marker)
    else:
        marker_value = marker.value if isinstance(marker, Value) else marker

        if marker_value is None or marker_value == "circle":
            if "node_radius" in kwargs:
                if "node_size" in kwargs:
                    raise ValueError("node_size requires a Scatter node glyph")
                marker_type = Circle
            else:
                marker_type = Scatter
        else:
            kwargs["node_marker"] = marker

    ## node stuff
    node_visuals = pop_visuals(marker_type, kwargs, prefix="node_", use_model_defaults=True)

    if any(x.startswith('node_selection_') for x in kwargs):
        snode_visuals = pop_visuals(marker_type, kwargs, prefix="node_selection_", defaults=node_visuals, use_model_defaults=True)
    else:
        snode_visuals = None

    if any(x.startswith('node_hover_') for x in kwargs):
        hnode_visuals = pop_visuals(marker_type, kwargs, prefix="node_hover_", defaults=node_visuals, use_model_defaults=True)
    else:
        hnode_visuals = None

    mnode_visuals = pop_visuals(marker_type, kwargs, prefix="node_muted_", defaults=node_visuals,
                               override_defaults={'alpha':0.2}, use_model_defaults=True)

    nsnode_visuals = pop_visuals(marker_type, kwargs, prefix="node_nonselection_", defaults=node_visuals, use_model_defaults=True)

    ## edge stuff
    edge_visuals = pop_visuals(MultiLine, kwargs, prefix="edge_", use_model_defaults=True)

    if any(x.startswith('edge_selection_') for x in kwargs):
        sedge_visuals = pop_visuals(MultiLine, kwargs, prefix="edge_selection_", defaults=edge_visuals, use_model_defaults=True)
    else:
        sedge_visuals = None

    if any(x.startswith('edge_hover_') for x in kwargs):
        hedge_visuals = pop_visuals(MultiLine, kwargs, prefix="edge_hover_", defaults=edge_visuals, use_model_defaults=True)
    else:
        hedge_visuals = None

    medge_visuals = pop_visuals(MultiLine, kwargs, prefix="edge_muted_", defaults=edge_visuals,
                               override_defaults={'alpha':0.2}, use_model_defaults=True)

    nsedge_visuals = pop_visuals(MultiLine, kwargs, prefix="edge_nonselection_", defaults=edge_visuals, use_model_defaults=True)

    ## node stuff
    node_kwargs = _prefixed_kwargs(marker_type, kwargs, "node_")

    node_glyph = make_glyph(marker_type, node_kwargs, node_visuals)
    nsnode_glyph = make_glyph(marker_type, node_kwargs, nsnode_visuals)
    snode_glyph = make_glyph(marker_type, node_kwargs, snode_visuals)
    hnode_glyph = make_glyph(marker_type, node_kwargs, hnode_visuals)
    mnode_glyph = make_glyph(marker_type, node_kwargs, mnode_visuals)
    assert node_glyph is not None

    node_renderer = GlyphRenderer(
        data_source=node_source,
        glyph=node_glyph,
        selection_glyph=snode_glyph or "auto",
        nonselection_glyph=nsnode_glyph or "auto",
        hover_glyph=hnode_glyph,
        muted_glyph=mnode_glyph or "auto",
    )

    ## edge stuff
    edge_kwargs = _prefixed_kwargs(MultiLine, kwargs, "edge_")

    edge_glyph = make_glyph(MultiLine, edge_kwargs, edge_visuals)
    nsedge_glyph = make_glyph(MultiLine, edge_kwargs, nsedge_visuals)
    sedge_glyph = make_glyph(MultiLine, edge_kwargs, sedge_visuals)
    hedge_glyph = make_glyph(MultiLine, edge_kwargs, hedge_visuals)
    medge_glyph = make_glyph(MultiLine, edge_kwargs, medge_visuals)
    assert edge_glyph is not None

    edge_renderer = GlyphRenderer(
        data_source=edge_source,
        glyph=edge_glyph,
        selection_glyph=sedge_glyph or "auto",
        nonselection_glyph=nsedge_glyph or "auto",
        hover_glyph=hedge_glyph,
        muted_glyph=medge_glyph or "auto",
    )

    renderer_kwargs = {attr: kwargs.pop(attr) for attr in RENDERER_ARGS if attr in kwargs}

    renderer_kwargs["node_renderer"] = node_renderer
    renderer_kwargs["edge_renderer"] = edge_renderer
    renderer_kwargs["data_source"] = data_source

    return renderer_kwargs

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

def _prefixed_kwargs(glyphclass: type[Glyph], kwargs: Attrs, prefix: str) -> Attrs:
    ''' Collect ``prefix``-ed keyword arguments that name properties of
    ``glyphclass``, with the prefix removed. Other arguments are ignored.

    '''
    properties = glyphclass.properties()
    result: Attrs = {}
    for key, value in kwargs.items():
        if key.startswith(prefix) and (name := key.removeprefix(prefix)) in properties:
            result[name] = value
    return result

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
