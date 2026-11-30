''' A toolbar whose active tools are read and set from Python. Click the pan,
box zoom or wheel zoom button in the toolbar, and the ``active_drag`` and
``active_scroll`` values below the plot follow. The buttons set
``active_drag`` from Python, and the toolbar activates that tool.

.. bokeh-example-metadata::
    :title: Toolbar active tools
    :keywords: toolbar, active_drag, active_scroll, tools
    :apis: bokeh.models.Toolbar, bokeh.models.Button, bokeh.models.Div, bokeh.plotting.figure
'''
import numpy as np

from bokeh.io import curdoc
from bokeh.layouts import column, row
from bokeh.models import BoxZoomTool, Button, Div, PanTool, ResetTool, WheelZoomTool
from bokeh.plotting import figure

x = np.linspace(0, 4*np.pi, 100)
y = np.sin(x)

pan = PanTool()
box_zoom = BoxZoomTool()
wheel_zoom = WheelZoomTool()

p = figure(width=600, height=400, tools=[pan, box_zoom, wheel_zoom, ResetTool()],
           active_drag=pan, active_scroll=None)
p.line(x, y, line_width=2)
p.scatter(x[::5], y[::5], size=8, color="red", alpha=0.6)

def name(tool):
    return tool if tool is None or isinstance(tool, str) else tool.__class__.__name__

status = Div()

def show_active(attr, old, new):
    status.text = f"active_drag: {name(p.toolbar.active_drag)}<br>active_scroll: {name(p.toolbar.active_scroll)}"

p.toolbar.on_change("active_drag", show_active)
p.toolbar.on_change("active_scroll", show_active)
show_active("active_drag", None, p.toolbar.active_drag)

def set_active_drag(tool):
    def callback():
        p.toolbar.active_drag = tool
    return callback

buttons = []
for label, tool in [("Pan", pan), ("Box zoom", box_zoom), ("No drag tool", None)]:
    button = Button(label=label, width=120)
    button.on_click(set_active_drag(tool))
    buttons.append(button)

curdoc().add_root(column(p, row(*buttons), status))
