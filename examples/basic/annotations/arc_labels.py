''' Place upright labels along an arc with adjustable normal offsets.

.. bokeh-example-metadata::
    :title: Arc labels
    :keywords: annotations, labels, arc, rotation
    :apis: bokeh.models.GlyphRenderer.add_labels
    :example-ref: ug_basic_annotations_attached
    :gallery: Labels following a circular arc at fractional path positions.

'''
from math import pi

from bokeh.core.properties import value
from bokeh.layouts import column, row
from bokeh.models import ColumnDataSource, CustomJS, Div, Slider, Toggle
from bokeh.plotting import figure, show

source = ColumnDataSource(dict(x=[0], y=[0], radius=[1.6], start=[20*pi/180], end=[270*pi/180]))
plot = figure(width=480, height=480, x_range=(-2.8, 2.8), y_range=(-2.8, 2.8),
              toolbar_location=None, title="Labels along an arc")
plot.axes.visible = False
plot.grids.visible = False
plot.outline_line_color = "#e2e8f0"
arcs = plot.arc(x="x", y="y", radius="radius", start_angle="start", end_angle="end",
                source=source, line_color="#668098", line_width=4)
labels = [
    arcs.add_labels(value(text), at=at, orientation="path", normal_offset=-24,
                    text_font_size="11pt", text_font_style="bold", text_color="#263849")
    for text, at in [("25%", 0.25), ("Midpoint", "middle"), ("75%", 0.75)]
]

orientation = Toggle(label="Follow arc direction", active=True, width=220)
orientation.js_on_change("active", CustomJS(args=dict(labels=labels), code="""
    for (const label of labels) {
        label.orientation = cb_obj.active ? "path" : "screen"
    }
"""))
sweep = Slider(title="Sweep (degrees)", start=30, end=330, step=5, value=250, width=220)
sweep.js_on_change("value", CustomJS(args=dict(source=source), code="""
    source.patch({end: [[0, (20 + cb_obj.value)*Math.PI/180]]})
"""))
radius = Slider(title="Radius (data units)", start=0.6, end=1.8, step=0.05, value=1.6, width=220)
radius.js_on_change("value", CustomJS(args=dict(source=source), code="""
    source.patch({radius: [[0, cb_obj.value]]})
"""))
gap = Slider(title="Normal offset (pixels)", start=-45, end=35, step=1, value=-24, width=220)
gap.js_on_change("value", CustomJS(args=dict(labels=labels), code="""
    for (const label of labels) {
        label.normal_offset = cb_obj.value
    }
"""))
controls = column(
    Div(text="<b>Arc labels</b><p>25%, midpoint and 75% of the directed sweep. Text stays upright.</p>", width=220),
    orientation, sweep, radius, gap,
    Div(text="Negative normal offsets move outside this arc. Positive offsets move inside.", width=220),
    width=240, spacing=15,
)
show(row(plot, controls, spacing=20))
