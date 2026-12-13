''' Suggest completions when editing table cells and in a text input.

Double-click a cell in the "City" column to edit it. Type to filter the
suggestions, or press the down arrow (or the toggle button) to show all of
them. Use the arrow keys and Enter, or the mouse, to choose a suggestion,
and Enter again to commit the edit. Escape closes the suggestions first and
cancels the edit second. The "Notes" column has no suggestions. Letters
without diacritics match letters with them, e.g. "lodz" suggests "Łódź".

The buttons inside the text input and the "City" cells switch case
sensitivity (Aa, Alt+C) and diacritics sensitivity (áa, Alt+D), and cycle
through search strategies (Alt+S): suggestions include ([…]), start with ([…)
or end with (…]) the typed text, match it as a regular expression (ab+), or
include its letters in the same order, best matches first ([~], e.g. "sf"
suggests "Santa Fe" and "San Francisco").

.. bokeh-example-metadata::
    :title: Data table completions
    :keywords: autocomplete, completions, data, table, editor, input
    :apis: bokeh.models.AutocompleteInput, bokeh.models.DataTable, bokeh.models.StringEditor, bokeh.models.TableColumn
'''

from bokeh.io import show
from bokeh.layouts import column
from bokeh.models import (
    AutocompleteInput,
    ColumnDataSource,
    CustomJS,
    DataTable,
    Div,
    StringEditor,
    TableColumn,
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
    TableColumn(field="city", title="City", editor=StringEditor(completions=cities, search_buttons=True)),
    TableColumn(field="notes", title="Notes", editor=StringEditor()),
]
table = DataTable(source=source, columns=columns, editable=True, width=500, height=300)

auto_complete = AutocompleteInput(
    title="City (AutocompleteInput):",
    completions=cities,
    min_characters=1,
    case_sensitive=False,
    search_buttons=True,
    width=300,
)

log = Div(text="Edits will be listed here.")

# Table edits patch the data source.
source.js_on_change("patching", CustomJS(args=dict(log=log), code="""
    log.text = `Cities: ${cb_obj.data.city.join(", ")}`
"""))
auto_complete.js_on_change("value", CustomJS(args=dict(log=log), code="""
    log.text = `AutocompleteInput value: ${cb_obj.value}`
"""))

show(column(auto_complete, table, log))
