''' Suggest completions when editing table cells and in a text input.

Double-click a cell in the "City" column to edit it. Type to filter the
suggestions, or press the down arrow (or the toggle button) to show all of
them. Use the arrow keys and Enter, or the mouse, to choose a suggestion,
and Enter again to commit the edit. Escape closes the suggestions first and
cancels the edit second. The "Notes" column has no suggestions.

The buttons next to the text input switch its case sensitivity (Aa) and
whether suggestions start with ([…) or include ([…]) the typed text.

.. bokeh-example-metadata::
    :title: Data table completions
    :keywords: autocomplete, completions, data, table, editor, input
    :apis: bokeh.models.AutocompleteInput, bokeh.models.DataTable, bokeh.models.StringEditor, bokeh.models.TableColumn
'''

from bokeh.io import show
from bokeh.layouts import column, row
from bokeh.models import (
    AutocompleteInput,
    BuiltinIcon,
    ColumnDataSource,
    CustomJS,
    DataTable,
    Div,
    StringEditor,
    TableColumn,
    Toggle,
)

cities = [
    "Amsterdam", "Athens", "Austin", "Berlin", "Boston", "Buenos Aires",
    "Cairo", "Chicago", "Denver", "Dublin", "Lisbon", "London", "Los Angeles",
    "Madrid", "Mexico City", "Montreal", "Paris", "Prague", "Rome",
    "San Antonio", "San Diego", "San Francisco", "San Jose", "Santa Fe",
    "Santiago", "Seattle", "Sydney", "Tokyo", "Toronto", "Warsaw",
]

# Enough rows for the table to scroll, to check that the suggestions follow the cell.
n = 25
source = ColumnDataSource(data=dict(
    city=[cities[(7*i) % len(cities)] for i in range(n)],
    notes=["" for _ in range(n)],
))

columns = [
    TableColumn(field="city", title="City", editor=StringEditor(completions=cities)),
    TableColumn(field="notes", title="Notes", editor=StringEditor()),
]
table = DataTable(source=source, columns=columns, editable=True, width=500, height=300)

auto_complete = AutocompleteInput(
    title="City (AutocompleteInput):",
    completions=cities,
    min_characters=1,
    case_sensitive=False,
    search_strategy="includes",
    width=300,
)

icon_size = "1.2em"

case_sensitive = Toggle(
    label="",
    icon=BuiltinIcon(icon_name="letter-case", size=icon_size),
    active=auto_complete.case_sensitive,
    align="end",
)
case_sensitive.js_link("active", auto_complete, "case_sensitive")

# The icon shows the current strategy: "[…" for starts with and "[…]" for includes.
strategy_icons = dict(starts_with="brackets-contain-start", includes="brackets-contain")
includes = Toggle(
    label="",
    icon=BuiltinIcon(icon_name=strategy_icons[auto_complete.search_strategy], size=icon_size),
    active=auto_complete.search_strategy == "includes",
    align="end",
)
includes.js_on_change("active", CustomJS(args=dict(input=auto_complete, icons=strategy_icons), code="""
    input.search_strategy = cb_obj.active ? "includes" : "starts_with"
    cb_obj.icon.icon_name = icons[input.search_strategy]
"""))

log = Div(text="Edits will be listed here.")

# Table edits patch the data source.
source.js_on_change("patching", CustomJS(args=dict(log=log), code="""
    log.text = `Cities: ${cb_obj.data.city.join(", ")}`
"""))
auto_complete.js_on_change("value", CustomJS(args=dict(log=log), code="""
    log.text = `AutocompleteInput value: ${cb_obj.value}`
"""))

show(column(row(auto_complete, case_sensitive, includes), table, log))
