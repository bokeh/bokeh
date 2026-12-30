''' Combine lines and markers for irregular time series with one source row per station.

.. bokeh-example-metadata::
    :title: MultiLine with grouped markers
    :keywords: multiline, multiscatter, time series, grouped markers, linked selection
    :categories: basic/lines, topics/timeseries
    :apis: bokeh.plotting.figure.multi_line, bokeh.plotting.figure.multi_scatter, bokeh.models.ColumnDataSource
    :gallery: Three river-level traces with matching colored markers at irregular sampling times.
'''

from bokeh.layouts import column
from bokeh.models import BoxSelectTool, ColumnDataSource, HoverTool, TapTool
from bokeh.models.widgets import Div
from bokeh.plotting import figure, show

# Illustrative observations with different sampling times at each station.
source = ColumnDataSource(dict(
    station=["Upstream", "Town bridge", "Estuary"],
    hours=[[0, 2, 5, 8, 11, 15, 20, 24], [0, 3, 6, 10, 14, 18, 24], [0, 4, 9, 13, 17, 21, 24]],
    level=[[0.8, 0.9, 1.5, 2.6, 3.1, 2.2, 1.3, 1.0],
           [0.6, 0.6, 0.9, 1.8, 2.7, 2.3, 1.2],
           [0.4, 0.5, 0.7, 1.1, 1.9, 1.7, 1.0]],
    color=["#7c3aed", "#15803d", "#c2410c"],
    marker=["circle", "diamond", "square"],
))

tap = TapTool()
box = BoxSelectTool(greedy=True)
plot = figure(width=800, height=430, title="A flood wave moving downstream",
              x_axis_label="Hours after rainfall began", y_axis_label="River level above baseline (m)",
              x_range=(-1, 25), y_range=(0, 3.5), tools=[tap, box, "reset"])
plot.multi_line("hours", "level", source=source, line_color="color", line_width=3,
                nonselection_alpha=0.12, legend_field="station")
markers = plot.multi_scatter("hours", "level", source=source, color="color", marker="marker", size=13,
                             line_color="white", line_width=1.5, nonselection_alpha=0.12, legend_field="station")
tap.renderers = [markers]
box.renderers = [markers]
plot.add_tools(HoverTool(renderers=[markers], tooltips=[("Station", "@station")]))
plot.grid.grid_line_alpha = 0.2
plot.legend.location = "top_right"
plot.legend.title = "River stations"

layout = column(Div(text="""
<p>Tap a marker or box-select a few observations to highlight the station's
entire line and all its markers. Hover a marker for its station name.</p>
<p><code>multi_line()</code> and <code>multi_scatter()</code> share the same nested
coordinate columns, per-station styles and selection. No callbacks are needed.</p>
""", width=800), plot)
show(layout)
