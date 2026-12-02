''' Add custom key bindings to a plot and to its document, and list all key
bindings available in the plot next to it.

The plot's bindings show the different kinds of bindings:

* an ad-hoc action (``Ctrl+B``)
* named commands with arguments (vim-style ``h``, ``j``, ``k`` and ``l`` keys
  for panning)
* a key sequence (``Ctrl+K r`` to reset the plot)
* an action with arguments (``t`` to toggle the visibility of circles)
* a binding active only under a condition (``Delete`` removes selected circles,
  if there are any)

The document's bindings apply to all plots in the document.

.. bokeh-example-metadata::
    :title: Key bindings
    :keywords: key, binding, keyboard, shortcut
    :apis: bokeh.layouts.row, bokeh.models.CustomJS, bokeh.models.KeyBinding, bokeh.models.KeyboardShortcuts, bokeh.plotting.figure.circle
'''

import numpy as np

from bokeh.io import curdoc
from bokeh.layouts import row
from bokeh.models import ColumnDataSource, CustomJS, KeyBinding, KeyboardShortcuts
from bokeh.plotting import figure, show

N = 4000
x = np.random.random(size=N) * 100
y = np.random.random(size=N) * 100
radii = np.random.random(size=N) * 1.5
colors = [f"#{int(r):02x}{int(g):02x}96" for r, g in zip(50+2*x, 30+2*y)]

source = ColumnDataSource(data=dict(x=x, y=y, radius=radii, fill_color=colors))

TOOLS="hover,crosshair,pan,wheel_zoom,zoom_in,zoom_out,box_zoom,undo,redo,reset,tap,save,box_select,poly_select,lasso_select,examine,fullscreen,help"

p = figure(tools=TOOLS)

circles = p.circle("x", "y", radius="radius", fill_color="fill_color", fill_alpha=0.6, line_color=None, source=source)

p.key_bindings = [
    KeyBinding(
        description="Do something",
        keys="Ctrl+b",
        action=CustomJS(code="export default () => alert('doing something')"),
    ),
    # bindings to tools' commands, e.g. "pan" provided by PanTool
    KeyBinding(description="Pan left",  keys="h", command="pan", args=dict(direction="left")),
    KeyBinding(description="Pan down",  keys="j", command="pan", args=dict(direction="down")),
    KeyBinding(description="Pan up",    keys="k", command="pan", args=dict(direction="up")),
    KeyBinding(description="Pan right", keys="l", command="pan", args=dict(direction="right")),
    KeyBinding(keys=["Ctrl+k", "r"], command="reset"),
    KeyBinding(
        description="Toggle visibility of circles",
        keys="t",
        action=CustomJS(args=dict(circles=circles), code="""
export default ({circles}) => {
  circles.visible = !circles.visible
}
"""),
    ),
    KeyBinding(
        description="Remove selected circles",
        keys="Delete",
        when=CustomJS(args=dict(source=source), code="""
export default ({source}) => source.selected.indices.length != 0
"""),
        action=CustomJS(args=dict(source=source), code="""
export default ({source}) => {
  const selected = new Set(source.selected.indices)
  const data = {}
  for (const [name, column] of Object.entries(source.data)) {
    data[name] = Array.from(column).filter((_, i) => !selected.has(i))
  }
  source.selected.indices = []
  source.data = data
}
"""),
    ),
]

doc = curdoc()

# global bindings, available in all plots of this document
doc.config.key_bindings = [
    KeyBinding(
        description="Say hello from the document",
        keys="Ctrl+Alt+h",
        action=CustomJS(code="export default () => alert('hello from the document')"),
    ),
    KeyBinding(
        description="Show the number of document's roots",
        keys=["Ctrl+k", "d"],
        action=CustomJS(code="export default (_args, doc) => alert(`document has ${doc.roots().length} root(s)`)"),
    ),
]

# limit the height to the plot's, so that a long list of key bindings scrolls
shortcuts = KeyboardShortcuts(source=p, styles={"max-height": f"{p.height}px"})

layout = row(p, shortcuts)

# document's configuration (including key bindings) is used only when showing its roots
doc.add_root(layout)
show(layout)
