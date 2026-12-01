''' Label graph nodes and edges with values from their data sources.

.. bokeh-example-metadata::
    :title: Graph node and edge labels
    :keywords: graph, nodes, edges, labels
    :apis: bokeh.models.GraphRenderer.add_node_labels, bokeh.models.GraphRenderer.add_edge_labels
    :refs: :ref:`ug_topics_graph`
    :example-ref: ug_topics_graph_edge_labels
    :gallery: A small network with node names and weights beside each edge.

'''
from bokeh.layouts import column
from bokeh.models import (
    CustomJS,
    GraphRenderer,
    MultiLine,
    Scatter,
    Slider,
    StaticLayoutProvider,
)
from bokeh.plotting import figure, show

layout = StaticLayoutProvider(graph_layout={0: (0, 1), 1: (2, 2), 2: (2, 0), 3: (4, 1)})
graph = GraphRenderer(layout_provider=layout)
graph.data_source.nodes.data = dict(index=[0, 1, 2, 3], name=["Source", "North", "South", "Target"])
graph.node_renderer.glyph = Scatter(size=24, fill_color="#3174ad", line_color="white")
graph.add_node_labels("name", y_offset=20, text_font_size="10px", text_color="#526776")
edge_renderer = graph.edge_renderer
graph.data_source.edges.data = dict(
    start=[0, 0, 1, 2], end=[1, 2, 3, 3], weight=["3", "5", "2", "4"],
    label_offset=[24, -24, 24, -24],
)
edge_renderer.glyph = MultiLine(line_color="#668098", line_width=3)
graph.add_edge_labels(
    "weight", normal_offset="label_offset",
    text_font_size="15px", text_font_style="bold", text_color="#263849",
)

plot = figure(width=520, height=300, x_range=(-0.5, 4.5), y_range=(-0.5, 2.5),
              title="Edge weights", toolbar_location=None)
plot.axis.visible = False
plot.grid.visible = False
plot.renderers.append(graph)
shift = Slider(title="Move the right-hand nodes", start=-0.4, end=0.4, step=0.05, value=0)
shift.js_on_change("value", CustomJS(args=dict(layout=layout, source=graph.data_source.edges), code="""
    const offset = cb_obj.value
    layout.graph_layout = new Map([
        [0, [0, 1]], [1, [2, 2 + offset]], [2, [2, offset]], [3, [4, 1 + offset]],
    ])
    source.patch({weight: [[0, (3 + offset).toFixed(2)]]})
"""))
show(column(shift, plot))
