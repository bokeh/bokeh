''' A plot title with interactively configurable properties.

The title is rendered as a DOM element, thus its text can be selected, copied
and searched for. Press the export button to compare the plot with an image of
it, the same as created with the save tool.

'''
from typing import Any

from bokeh.io import show
from bokeh.layouts import column, row
from bokeh.models import (
    Button,
    ColorPicker,
    CustomJS,
    Div,
    Plot,
    Select,
    Slider,
    Switch,
    Tabs,
    TextAreaInput,
    Title,
    Widget,
)
from bokeh.plotting import figure

title = Title(
    text="Edit, select\nor save me",
    text_font_size="20px",
    background_fill_color="lightsteelblue",
    border_line_color="steelblue",
    padding=5,
)

plot = figure(width=450, height=350, title=title, toolbar_location=None)
plot.scatter([1, 2, 3, 4, 5], [2, 5, 4, 6, 7], size=10)
# MathJax is only included when there's any math text initially, so these labels
# also allow to use math text in the title later on
plot.xaxis.axis_label = r"$$x$$"
plot.yaxis.axis_label = r"$$f(x)$$"

OUTLINES = [("", "none"), "black", "white", "firebrick"]
HATCHES = [("", "none"), ("/", "diagonal"), ("x", "cross"), (".", "dot"), ("-", "horizontal line"), ("|", "vertical line")]

defaults: list[tuple[Widget, str, Any]] = []

def linked(widget: Widget, attr: str, *, target: Plot | Title = title, trigger: str = "value", value: str | None = None) -> Widget:
    widget.js_on_change(trigger, CustomJS(
        args=dict(target=target),
        code=f"target.{attr} = {value or f'this.{trigger}'}",
    ))
    defaults.append((widget, trigger, getattr(widget, trigger)))
    return widget

text_input = linked(TextAreaInput(title="Text (use $$...$$ for math text):", value=title.text, rows=2, sizing_mode="stretch_width"), "text")
# `value` is only updated when leaving the input, so also follow the text as it's being typed
text_input.js_on_change("value_input", CustomJS(args=dict(title=title), code="title.text = this.value_input"))

text_tab = column(
    text_input,
    linked(Select(title="Font:", options=["helvetica", "times", "courier"], value=title.text_font), "text_font"),
    linked(Select(title="Font style:", options=["normal", "italic", "bold", "bold italic"], value=title.text_font_style), "text_font_style"),
    linked(Slider(title="Font size", start=8, end=40, value=20), "text_font_size", value="`${this.value}px`"),
    linked(Slider(title="Line height", start=0.5, end=3, step=0.1, value=title.text_line_height), "text_line_height"),
    linked(Select(title="Align lines:", options=["left", "center", "right"], value=title.text_align), "text_align"),
    linked(ColorPicker(title="Color:", color=title.text_color), "text_color", trigger="color"),
    linked(Select(title="Outline:", options=OUTLINES, value=""), "text_outline_color", value="this.value || null"),
)

layout_tab = column(
    linked(Select(title="Location:", options=["above", "below", "left", "right"], value=plot.title_location), "title_location", target=plot),
    linked(Select(title="Align:", options=["left", "center", "right"], value=title.align), "align"),
    linked(Slider(title="Offset", start=-50, end=50, value=title.offset), "offset"),
    linked(Slider(title="Standoff", start=0, end=50, value=title.standoff), "standoff"),
    row(Div(text="Visible:"), linked(Switch(active=title.visible), "visible", trigger="active")),
)

box_tab = column(
    linked(Slider(title="Padding", start=0, end=30, value=title.padding), "padding"),
    linked(Slider(title="Corner radius", start=0, end=30, value=title.border_radius), "border_radius"),
    linked(ColorPicker(title="Background:", color=title.background_fill_color), "background_fill_color", trigger="color"),
    linked(Slider(title="Background alpha", start=0, end=1, step=0.05, value=title.background_fill_alpha), "background_fill_alpha"),
)

border_tab = column(
    linked(ColorPicker(title="Border:", color=title.border_line_color), "border_line_color", trigger="color"),
    linked(Slider(title="Border width", start=0, end=10, value=title.border_line_width), "border_line_width"),
    linked(Select(title="Border dash:", options=["solid", "dashed", "dotted"], value="solid"), "border_line_dash"),
    linked(Select(title="Hatch:", options=HATCHES, value=""), "background_hatch_pattern", value="this.value || null"),
    linked(ColorPicker(title="Hatch color:", color=title.background_hatch_color), "background_hatch_color", trigger="color"),
    linked(Slider(title="Hatch scale", start=4, end=30, value=title.background_hatch_scale), "background_hatch_scale"),
)

controls = Tabs(width=330, tabs=[
    ("Text", text_tab),
    ("Layout", layout_tab),
    ("Box", box_tab),
    ("Border and hatch", border_tab),
])

reset = Button(label="Reset to defaults")
reset.js_on_click(CustomJS(args=dict(defaults=defaults), code="""
for (const [widget, attr, value] of defaults) {
  widget[attr] = value
}
"""))

exported = Div(text="<i>Press the button to export the plot.</i>", width=450, height=350)
export = Button(label="Export and compare", button_type="primary")
export.js_on_click(CustomJS(args=dict(plot=plot, exported=exported), code="""
const {canvas} = Bokeh.index.find_one(plot).export("png")
exported.text = `<img src="${canvas.toDataURL()}" style="width: 100%">`
"""))

show(row(controls, column(plot, row(export, reset)), exported, spacing=16))
