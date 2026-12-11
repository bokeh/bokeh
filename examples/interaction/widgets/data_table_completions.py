''' Suggest completions when editing table cells and in a text input.

Double-click a cell in the "City" column to edit it. Type to filter the
suggestions, or press the down arrow (or the toggle button) to show all of
them. Use the arrow keys and Enter, or the mouse, to choose a suggestion,
and Enter again to commit the edit. Escape closes the suggestions first and
cancels the edit second. The "Notes" column has no suggestions. Letters
without diacritics match letters with them, e.g. "lodz" suggests "Łódź".

The buttons next to the text input switch its case sensitivity (Aa) and cycle
through its search strategies: suggestions start with ([…), end with (…]) or
include ([…]) the typed text, match it as a regular expression (ab+), or
include its letters in the same order, best matches first ([~], e.g. "sf"
suggests "Santa Fe" and "San Francisco").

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
    Button,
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
    "Cairo", "Chicago", "Denver", "Dublin", "Gdańsk", "Kraków", "Lisbon",
    "London", "Los Angeles", "Łódź", "Madrid", "Malmö", "Mexico City",
    "Montréal", "Paris", "Prague", "Reykjavík", "Rome", "San Antonio",
    "San Diego", "San Francisco", "San Jose", "Santa Fe", "Santiago",
    "São Paulo", "Seattle", "Sydney", "Tokyo", "Toronto", "Warsaw", "Zürich",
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
    ignore_diacritics=True,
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

# The icon shows the current strategy: "[…" for starts with, "…]" for ends with,
# "[…]" for includes, "ab+" for regular expressions and "[~]" for fuzzy
# matching. Clicking cycles through them.
strategy_icons = {
    "starts_with": "brackets-contain-start",
    "ends_with": "brackets-contain-end",
    "includes": "brackets-contain",
    "regex": "text-regex-plus",
    "fuzzy": "brackets-contain-tilde",
}
strategy = Button(
    label="",
    icon=BuiltinIcon(icon_name=strategy_icons[auto_complete.search_strategy], size=icon_size),
    align="end",
)
strategy.js_on_event("button_click", CustomJS(args=dict(input=auto_complete, icons=strategy_icons), code="""
    const strategies = Object.keys(icons)
    const i = strategies.indexOf(input.search_strategy)
    input.search_strategy = strategies[(i + 1) % strategies.length]
    cb_obj.origin.icon.icon_name = icons[input.search_strategy]
"""))

log = Div(text="Edits will be listed here.")

# Table edits patch the data source.
source.js_on_change("patching", CustomJS(args=dict(log=log), code="""
    log.text = `Cities: ${cb_obj.data.city.join(", ")}`
"""))
auto_complete.js_on_change("value", CustomJS(args=dict(log=log), code="""
    log.text = `AutocompleteInput value: ${cb_obj.value}`
"""))

show(column(row(auto_complete, case_sensitive, strategy), table, log))
