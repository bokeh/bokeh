Configure graph renderers at construction
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

``GraphRenderer.data_source`` is a ``GraphDataSource`` that pairs its node
and edge sources. The ``node_renderer`` and ``edge_renderer`` properties
are read-only. Pass custom glyph renderers when constructing the graph.

Before:

.. code-block:: python

    graph = GraphRenderer()
    graph.node_renderer = node_renderer
    graph.edge_renderer = edge_renderer

After:

.. code-block:: python

    graph = GraphRenderer(node_renderer=node_renderer, edge_renderer=edge_renderer)

When supplying ``data_source`` explicitly, the renderers must use
``data_source.nodes`` and ``data_source.edges`` respectively. Update the
paired sources through ``graph.data_source.nodes`` and
``graph.data_source.edges``.
