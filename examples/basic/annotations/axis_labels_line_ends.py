''' Animate data-attached labels at the ends of three lines.

.. bokeh-example-metadata::
    :title: Line-end axis labels
    :keywords: annotations, axes, labels, lines
    :apis: bokeh.models.GlyphRenderer.add_axis_labels
    :example-ref: ug_basic_annotations_axis_labels_line_ends
    :gallery: Three colored curves with matching labels along the right frame edge.

'''

import numpy as np

from bokeh.events import DocumentReady
from bokeh.io import curdoc, show
from bokeh.models import ColumnDataSource, CustomJS
from bokeh.plotting import figure

centers = [3.3, 2.5, 1.7]
colors = ["#3573a3", "#2b8a65", "#c45f53"]
xs = np.linspace(0, 4, 81)

source = ColumnDataSource(dict(
    xs=[xs]*3,
    ys=[center + 0.30*np.sin(1.6*xs + 0.7*j) + 0.15*np.sin(4*xs + j)
        for j, center in enumerate(centers)],
    series=["North", "Central", "South"],
    color=colors,
))

plot = figure(width=560, height=400, x_range=(0, 4.05), y_range=(0.8, 4.1),
              title="Line-end axis labels", tools="", toolbar_location=None,
              min_border_left=55, min_border_right=80)
paths = plot.multi_line(xs="xs", ys="ys", source=source, line_width=3, line_color="color")

paths.add_axis_labels(at="end", side="right", template="@series", color="color",
                      avoid_overlap=True, padding=0, background_fill_color=None,
                      text_font_style="bold")

curdoc().js_on_event(DocumentReady, CustomJS(args=dict(source=source, xs=xs, centers=centers), code="""
    function animate(now) {
        if (source.document == null) return
        const phase = now*Math.PI/3000
        source.data = {...source.data, ys: centers.map((center, j) => xs.map((x) =>
            center + 0.30*Math.sin(1.6*x + 0.7*j + phase) + 0.15*Math.sin(4*x + j - 0.3*phase)
        ))}
        requestAnimationFrame(animate)
    }
    requestAnimationFrame(animate)
"""))

show(plot)
