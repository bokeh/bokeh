''' Attach a marker, text label, and axis value to one moving path midpoint.

.. bokeh-example-metadata::
    :title: Path-attached axis labels
    :keywords: annotations, axes, labels, lines, path markings
    :apis: bokeh.models.GlyphRenderer.add_axis_labels, bokeh.models.GlyphRenderer.add_labels, bokeh.models.GlyphRenderer.add_path_marking
    :example-ref: ug_basic_annotations_axis_labels_paths
    :gallery: A purple curve with a midpoint marker, text label, and matching axis value.

'''

from math import sin

from bokeh.events import DocumentReady
from bokeh.io import curdoc, show
from bokeh.models import ColumnDataSource, CustomJS, ScatterMarking
from bokeh.plotting import figure

xs = [i/8 for i in range(81)]
source = ColumnDataSource(dict(x=xs, y=[2.5 + sin(0.8*x) + 0.35*sin(2*x) for x in xs],
                               name=["Midpoint"]*len(xs)))

plot = figure(width=560, height=400, x_range=(0, 10), y_range=(0.5, 4.5),
              title="A dot, label, and axis value at one path midpoint",
              tools="", toolbar_location=None, min_border_left=55, min_border_right=80)
line = plot.line(x="x", y="y", source=source, line_width=3, line_color="#7256a8")

line.add_path_marking(ScatterMarking(marker="circle", size=12, fill_color="#e58a38",
                                    line_color="white", line_width=2), at=0.5)

line.add_labels("name", at=0.5, x_offset=45, text_color="#5b428d",
                background_fill_color="white")

line.add_axis_labels(at=0.5, side="right", template="$value{0.00}",
                     formatters={"$value": "numeral"}, color=line.glyph.line_color,
                     background_fill_color="#eee8f8")

curdoc().js_on_event(DocumentReady, CustomJS(args=dict(source=source, xs=xs), code="""
    function animate(now) {
        if (source.document == null) return
        const phase = now*Math.PI/3000
        source.data = {...source.data, y: xs.map((x) =>
            2.5 + Math.sin(0.8*x + phase) + 0.35*Math.sin(2*x - phase/2)
        )}
        requestAnimationFrame(animate)
    }
    requestAnimationFrame(animate)
"""))

show(plot)
