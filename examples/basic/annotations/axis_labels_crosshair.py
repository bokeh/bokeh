''' Show numeric and datetime values where a crosshair meets the axes.

.. bokeh-example-metadata::
    :title: Crosshair axis readouts
    :keywords: annotations, axes, crosshair, datetime
    :apis: bokeh.models.CrosshairTool.add_axis_labels
    :example-ref: ug_basic_annotations_axis_labels_crosshair
    :gallery: A time series with a crosshair and dark numeric and datetime axis readouts.

'''

from datetime import UTC, datetime, timedelta
from math import sin

from bokeh.models import ColumnDataSource, CrosshairTool
from bokeh.plotting import figure, show

start = datetime(2026, 1, 1, tzinfo=UTC)
times = [start + timedelta(hours=6*i) for i in range(21)]
values = [3 + 0.8*sin(0.45*i) + 0.25*sin(1.3*i) for i in range(len(times))]
source = ColumnDataSource(dict(x=times, y=values))

plot = figure(width=560, height=400, x_axis_type="datetime", x_range=(times[0], times[-1]),
              y_range=(0, 6), title="Numeric and datetime crosshair readouts",
              tools="", toolbar_location="above", min_border_left=55, min_border_right=80)
plot.toolbar.logo = None
plot.toolbar.css_variables = {"--bokeh-color-scheme": "light", "--bokeh-icon-color": "#425466"}
plot.line(x="x", y="y", source=source, line_width=3, color="#bc6b37")

crosshair = CrosshairTool()

crosshair.add_axis_labels(axis=plot.xaxis, template="$value{%F}",
                          formatters={"$value": "datetime"})
crosshair.add_axis_labels(axis=plot.yaxis, template="$value{0.0}",
                          formatters={"$value": "numeral"})

plot.add_tools(crosshair)

show(plot)
