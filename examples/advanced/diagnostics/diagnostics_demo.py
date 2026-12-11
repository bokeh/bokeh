""" Demonstrate how Bokeh points errors and validation issues at user code.

This script is deliberately broken. Every block is labelled FEATURE (what
``bokeh.core.diagnostics`` does) or ROUGH EDGE (what it doesn't do well yet).

Run it in one of three ways:

.. code-block:: sh

    # raise mode: stops at the first error, which has a note pointing at the code
    python diagnostics_demo.py

    # collect mode: reports everything at show(), then raises DiagnosticsError
    BOKEH_ERROR_MODE=collect python diagnostics_demo.py

    # reports everything after the script finishes, exit status 1
    bokeh check diagnostics_demo.py

Add ``--crash`` to see an unrelated failure after errors were deferred.

"""
import sys

from widgets_helper import make_controls, make_header

from bokeh.io import show
from bokeh.layouts import column, row
from bokeh.models import ColumnDataSource, HoverTool
from bokeh.plotting import figure

# FEATURE: highlight narrowed to the keyword argument, in a multi-line call.
# ROUGH EDGE: the message names the internal FigureOptions class, not figure().
p = figure(
    title="Température °C — weekly",
    x_axis_label="day",
    x_range="monday..sunday",
    height=300,
)

# FEATURE: the rejected value isn't stored; the default is kept and code continues.
p.width = "full"
print(f"p.width fell back to {p.width}", file=sys.stderr)

# FEATURE: unicode before the error; byte offsets are converted to characters.
p.title.text_font_size = "größer"

# FEATURE: an unknown property with suggestions, reported once although it's
# applied to the glyph, nonselection_glyph, hover_glyph and muted_glyph.
src = ColumnDataSource(data=dict(day=list(range(7)), temp=[3, 5, 4, 6, 8, 7, 9]))
p.line("day", "temp", source=src, line_widht=3)

# ROUGH EDGE: the validation check (BAD_COLUMN_NAME) can't say which property is
# wrong, so the whole call is underlined and the note repeats model reprs.
p.scatter("day", "temp", source=src, color="tomato-ish", size=8)

# ROUGH EDGE: properties passed through **kwargs can't be narrowed to a keyword,
# so the whole call is underlined.
style = dict(line_color="navy", line_alpha=1.5)
p.line("day", "temp", source=src, **style)

# FEATURE: assignment through a splattable list (p.xaxis) to several axes, reported once.
p.xaxis.major_label_orientation = "diagonal"

# FEATURE: a model created inside a helper module; the location is in that file.
# ROUGH EDGE: a loop creates several sliders on one line, so they can't be told
# apart: "param 0" and "param 1" have different bad values but one location.
controls = make_controls(2)
header = make_header("<b>Weather</b>")

# FEATURE: a tool with a bad value, set after creation.
hover = HoverTool(tooltips=[("temp", "@temp")])
hover.mode = "nearest"
p.add_tools(hover)

# FEATURE: validation warnings point at where the models were created.
empty = figure(title="Nothing here yet", height=200)  # W-1000 MISSING_RENDERERS
spacer = row()                                      # W-1002 EMPTY_LAYOUT

if "--crash" in sys.argv:
    # FEATURE: an unrelated crash after deferred errors; the report is printed first.
    # ROUGH EDGE: in a plain run the crash comes from a value that was rejected
    # earlier (p.width is now the default, not a string), and the note can only
    # say "may be a consequence".
    p.width.upper()

# ROUGH EDGE: in collect mode (not `bokeh check`) the DiagnosticsError traceback
# lists Bokeh-internal frames from show() down to Document.validate().
show(column(header, *controls, p, empty, spacer))
