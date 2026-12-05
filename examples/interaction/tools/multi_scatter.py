''' Link monitoring sites to their irregular readings using one shared source.

.. bokeh-example-metadata::
    :title: Linked monitoring sites and grouped readings
    :keywords: multiscatter, grouped markers, linked selection, time series, canvas, webgl
    :categories: interaction/tools, topics/timeseries
    :apis: bokeh.plotting.figure.multi_scatter, bokeh.models.ColumnDataSource, bokeh.models.HoverTool
    :gallery: Purple, green and orange monitoring sites linked to matching groups of readings.
'''

from bokeh.layouts import column, row
from bokeh.models import ColumnDataSource, Div, HoverTool
from bokeh.plotting import figure, show

source = ColumnDataSource(data=dict(
    name=["North marsh", "South meadow", "Hill station"],
    habitat=["Reedbed", "Grassland", "Woodland"],
    easting=[1, 4, 7], northing=[5, 2, 6],
    hours=[[0, 1, 3, 5, 8], [0, 2, 4, 6, 8], [1, 2, 5, 7]],
    temperature=[[14, 15, 18, 17, 15], [16, 19, 22, 21, 18], [12, 14, 17, 13]],
    color=["#7c3aed", "#15803d", "#c2410c"],
    marker=["circle", "diamond", "square"],
))

sites = figure(width=360, height=350, title="Monitoring sites", x_range=(0, 8), y_range=(0, 8),
               x_axis_label="Local easting (km)", y_axis_label="Local northing (km)", tools="tap,box_select,reset")
site_renderer = sites.scatter("easting", "northing", source=source, size=22, color="color", marker="marker",
                              line_color="white", line_width=2, nonselection_alpha=0.15)
plots = [sites]
for backend in ("canvas", "webgl"):
    p = figure(width=400, height=350, title=f"Irregular readings · {backend}", x_range=(-0.5, 8.5), y_range=(10, 24),
               x_axis_label="Hours after sunrise", y_axis_label="Air temperature (°C)",
               output_backend=backend, tools="tap,box_select,reset")
    renderer = p.multi_scatter("hours", "temperature", source=source, size=17, color="color", marker="marker",
                               line_color="white", line_width=1.5, nonselection_alpha=0.15)
    p.add_tools(HoverTool(renderers=[renderer], tooltips=[("Site", "@name"), ("Habitat", "@habitat")]))
    plots.append(p)
sites.add_tools(HoverTool(renderers=[site_renderer], tooltips=[("Site", "@name"), ("Habitat", "@habitat")]))
for p in plots:
    p.grid.grid_line_alpha = 0.2

layout = column(Div(text="""
<h2>One site, many readings, one source row</h2>
<p>Tap a monitoring site or any of its readings. All readings from that site are
selected across Canvas and WebGL. Hover a reading for its site's metadata.</p>
<p><code>scatter()</code> uses the flat location columns. <code>multi_scatter()</code>
uses the nested reading columns from the same ColumnDataSource.</p>
""", width=1160), row(*plots))
show(layout)
