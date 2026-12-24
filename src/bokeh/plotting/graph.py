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

from inspect import signature
from typing import (
    TYPE_CHECKING,
    Any,
    Callable,
    Literal,
    Mapping,
)

from ..models.renderers import GraphRenderer
from ..models.sources import GraphDataSource
from ._graph import make_graph_renderer

if TYPE_CHECKING:
    import networkx as nx

    from ..models.graphs import NodePosition

    type GraphLayout = Mapping[Any, NodePosition]
    type LayoutFunction = GraphLayout | Callable[..., GraphLayout]

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    "from_networkx",
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

def from_networkx(graph: nx.Graph[Any], layout_function: LayoutFunction, *,
        directed: Literal[False, "auto"] = "auto", node_size: Any = None,
        edge_gap: float = 0, arrowheads: bool | None = None,
        layout_kwargs: Mapping[str, Any] | None = None,
        **kwargs: Any) -> GraphRenderer:
        '''
        Generate a ``GraphRenderer`` from a ``networkx.Graph`` object and networkx
        layout function. ``node_`` and ``edge_`` keyword arguments style the
        graph. Other keyword arguments are passed to the layout function.
        ``layout_kwargs`` can supply additional layout arguments.
        Use it for a layout argument named ``node_size`` because that name
        styles the node glyph in this function.
        Directed edges are inferred from the NetworkX graph. A directed graph
        can be rendered without arrowheads using ``arrowheads=False``. Passing
        ``directed=False`` changes the graph source topology. Undirected
        graphs cannot be made directed. Edges are trimmed around ``Scatter``
        and ``Circle`` nodes, including vectorized sizes and data-unit radii.
        Built-in noncircular markers use an enclosing circular bound.
        ``node_size`` may be a fixed screen-pixel size or a node attribute name.

        Only two-dimensional layouts are supported.

        Args:
            graph (networkx.Graph) : a networkx graph to render
            layout_function (function or dict) : a networkx layout function or mapping of node keys to positions.
                The position is a two element sequence containing the x and y coordinate.

        Returns:
            instance (GraphRenderer)

        .. note::
            Node and edge attributes may be lists or tuples. However, a given
            attribute must either have *all* lists or tuple values, or *all*
            scalar values, for nodes or edges it is defined on.

        .. warning::
            Node attributes labeled 'index' and edge attributes labeled 'start' or 'end' are ignored.
            If you want to convert these attributes, please re-label them to other names.

        Raises:
            ValueError

        '''

        source = GraphDataSource.from_networkx(graph, directed=directed)
        style_kwargs = {key: kwargs.pop(key) for key in list(kwargs) if key.startswith(("node_", "edge_"))}
        if node_size is not None:
            style_kwargs["node_size"] = node_size

        if callable(layout_function):
            layout_arguments = {**kwargs, **(layout_kwargs or {})}
            try:
                accepted = dict(signature(layout_function).parameters)
            except (TypeError, ValueError):
                accepted = {}
            for key, value in style_kwargs.items():
                if key == "node_size":
                    continue
                if key in accepted and key not in layout_arguments:
                    layout_arguments[key] = value
            graph_layout = layout_function(graph, **layout_arguments)
        else:
            graph_layout = layout_function

            node_keys = graph.nodes()
            if set(node_keys) != set(layout_function.keys()):
                from ..util.warnings import warn

                warn("Node keys in 'layout_function' don't match node keys in the graph. "
                     "These nodes may not be displayed correctly.")

        return make_graph_renderer(source, graph_layout, edge_gap=edge_gap,
                                   arrowheads=arrowheads, **style_kwargs)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
