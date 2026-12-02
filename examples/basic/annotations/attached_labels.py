''' Label bars and scatter points as the data changes.

.. bokeh-example-metadata::
    :title: Attached glyph labels
    :keywords: annotations, labels, bar chart, scatter
    :apis: bokeh.models.GlyphRenderer.add_labels
    :example-ref: ug_basic_annotations_attached
    :gallery: Blue bars with numeric labels following their value ends.

'''

from bokeh.core.properties import value
from bokeh.io import show
from bokeh.layouts import column
from bokeh.models import ColumnDataSource, CustomJS, Slider
from bokeh.plotting import figure

totals = [3, 5, 4, 7, 5]
source = ColumnDataSource(dict(x=list(range(5)), height=totals, total=list(map(str, totals))))
plot = figure(width=550, height=310, y_range=(0, 12), title="Quarterly totals")
bars = plot.vbar(x="x", top="height", width=0.6, source=source, color="#5083a6")
bars.add_labels("total")

multiplier = Slider(title="Scale totals", start=0.5, end=1.4, step=0.1, value=1)
multiplier.js_on_change("value", CustomJS(args=dict(source=source, totals=totals), code="""
    const height = totals.map((total) => total * cb_obj.value)
    source.data = {...source.data, height, total: height.map((value) => value.toFixed(1))}
"""))

points = ColumnDataSource(dict(x=[1, 2, 3, 1.5, 5], y=[2, 4, 3, 6.5, 2.5], size=[10, 10, 22, 10, 10]))
scatter_plot = figure(width=550, height=250, x_range=(0, 7), y_range=(0, 8),
                      title="Field observations")
scatter = scatter_plot.scatter(x="x", y="y", source=points, size="size", color="#5083a6")
scatter.add_labels(value("Station C"), rows=[2], x_offset=42, y_offset=40)

position = Slider(title="Move Station C", start=-1, end=1.5, step=0.1, value=0)
position.js_on_change("value", CustomJS(args=dict(points=points), code="""
    const offset = cb_obj.value
    points.patch({x: [[2, 3 + offset]], y: [[2, 3 + offset]]})
"""))

show(column(multiplier, plot, position, scatter_plot))
