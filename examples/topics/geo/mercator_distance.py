''' Drag points to measure a path in Web Mercator coordinates.

.. bokeh-example-metadata::
    :title: Measure a path in Web Mercator
    :keywords: geo, distance, Web Mercator, CustomJS, CustomJSHover
    :apis: bokeh.models.CustomJS, bokeh.models.CustomJSHover, bokeh.models.PointDrawTool
    :refs: :ref:`ug_topics_geo_callbacks`

'''
from bokeh.events import DocumentReady
from bokeh.models import (
    ColumnDataSource,
    CustomJS,
    CustomJSHover,
    GlyphRenderer,
    HoverTool,
    PointDrawTool,
)
from bokeh.plotting import curdoc, figure, show

# Web Mercator coordinates in meters, near 60 degrees north.
source = ColumnDataSource(dict(x=[-200_000, 0, 200_000], y=[8_300_000, 8_500_000, 8_300_000]))
p = figure(width=600, height=360, tools=[], title="Measure a path",
           x_range=(-300_000, 300_000), y_range=(8_240_000, 8_560_000),
           x_axis_type="mercator", y_axis_type="mercator",
           x_axis_label="Longitude", y_axis_label="Latitude")
p.line("x", "y", source=source, line_width=3)
points: GlyphRenderer = p.scatter("x", "y", source=source, size=16, color="#d95f02", line_color="white")

draw = PointDrawTool(renderers=[points], add=False)
p.add_tools(draw)
p.toolbar.active_drag = draw

measure = CustomJS(args=dict(source=source, title=p.title), code="""
    const {x, y} = source.data
    let meters = 0
    for (let i = 1; i < x.length; i++) {
        meters += Bokeh.geo.mercator_distance(x[i-1], y[i-1], x[i], y[i])
    }
    title.text = `Ground distance ≈ ${(meters/1000).toFixed(1)} km  ·  Drag a point to change the path`
""")
curdoc().js_on_event(DocumentReady, measure)
source.js_on_change("change", measure)

position = CustomJSHover(code="""
    const {snap_x, snap_y} = special_vars
    const [lon, lat] = Bokeh.geo.from_mercator(snap_x, snap_y)
    return `${lon.toFixed(2)}°, ${lat.toFixed(2)}°`
""")
p.add_tools(HoverTool(renderers=[points], tooltips=[("Lon, lat", "$snap_x{custom}")],
                      formatters={"$snap_x": position}))

show(p)
