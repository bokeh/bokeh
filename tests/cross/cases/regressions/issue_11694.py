# https://github.com/bokeh/bokeh/issues/11694

from bokeh.models import CustomJS, XYPlot

plot = XYPlot()
plot.js_on_event("tap", CustomJS(args=dict(data=dict(id="1000")), code=""))
output = plot
