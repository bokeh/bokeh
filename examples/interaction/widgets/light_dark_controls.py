''' Change the color scheme with any of the controls of the LightDark widget.

.. bokeh-example-metadata::
    :title: Light and dark color scheme controls
    :keywords: light, dark, color scheme
    :apis: bokeh.models.LightDark, bokeh.models.Div
'''

from bokeh.io import show
from bokeh.layouts import column, row
from bokeh.models import Div, LightDark

# All widgets display and change the same color scheme, i.e. the one of
# the document they belong to, so they are always in sync.
controls = [
    ("switch", LightDark(control="switch")),
    ("toggle", LightDark(control="toggle")),
    ("button_group", LightDark(control="button_group")),
    ("dropdown", LightDark(control="dropdown")),
]

layout = column(
    [row([Div(text=f"<code>{name}</code>", width=120, align="center"), widget]) for name, widget in controls],
    stylesheets=[
        ":host { background-color: var(--background-color); color: var(--color); padding: 10px; }",
    ],
)

show(layout)
