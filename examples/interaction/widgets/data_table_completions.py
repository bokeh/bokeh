''' Suggest completions in a text input filtering a table, and when editing
cells of the table.

The table lists trips. Type in the text input to get suggestions of the cities
in the table (with ``DataSourceCompletions``), and choose one to show only the
trips to that city. Clear the input to show all trips again.

Double-click a cell in the "City" column to change the city of a trip, with
suggestions of world cities, at first starting with the typed text. Use the
button inside the cell (or a shortcut, see below) to change the search strategy.
Letters without diacritics match letters with them, e.g. "lodz" suggests "Łódź".
Use the arrow keys and Enter, or the mouse, to choose a suggestion, and Enter
again to commit the edit. Escape closes the suggestions first and cancels the
edit second. Changed cities are suggested in the text input.

The buttons inside the text input switch case sensitivity (Aa, Alt+C) and
ignoring diacritics (áa, Alt+D), and cycle through search strategies (Alt+S),
with Option+Command+C, A and S on macOS:
suggestions include ([…]), start with ([…) or end with (…]) the typed text,
match it as a regular expression (ab+), or include its letters in the same
order, best matches first ([~]).

.. bokeh-example-metadata::
    :title: Data table completions
    :keywords: autocomplete, completions, data, table, editor, input, filter
    :apis: bokeh.models.AutocompleteInput, bokeh.models.BooleanFilter, bokeh.models.CheckboxEditor, bokeh.models.DataSourceCompletions,
        bokeh.models.DataTable, bokeh.models.IndexedSubset, bokeh.models.StringEditor, bokeh.models.TableColumn
    :sampledata: world_cities
    :gallery: A text input above a table of trips, suggesting Santa Fe, San Francisco, São Paulo, and Santiago for the typed text "sa".
'''

from bokeh.io import show
from bokeh.layouts import column
from bokeh.models import (
    AutocompleteInput,
    BooleanFilter,
    BooleanFormatter,
    CheckboxEditor,
    ColumnDataSource,
    CustomJS,
    DataSourceCompletions,
    DataTable,
    IndexedSubset,
    IntEditor,
    StringEditor,
    TableColumn,
)
from bokeh.sampledata.world_cities import data

world_cities = data["name"].drop_duplicates().tolist()

destinations = [
    "Kraków", "Łódź", "Gdańsk", "Wrocław", "Malmö", "Zürich", "São Paulo",
    "Montréal", "Reykjavík", "San Francisco", "Santa Fe", "Santiago", "Paris",
    "Prague", "Tokyo", "Lisbon", "Köln", "Bogotá",
]

# Enough trips for some cities to repeat, and for the table to scroll.
n = 30
source = ColumnDataSource(data=dict(
    city=[destinations[(5*i) % len(destinations)] for i in range(n)],
    year=[2018 + (3*i) % 8 for i in range(n)],
    visited=[i % 4 != 0 for i in range(n)],
))

trips_filter = BooleanFilter()
view = IndexedSubset(filter=trips_filter)

columns = [
    TableColumn(field="city", title="City", editor=StringEditor(
        completions=world_cities,
        search_strategy="starts_with",
        search_buttons=["search_strategy"],
        max_completions=50,
    )),
    TableColumn(field="year", title="Year", editor=IntEditor()),
    TableColumn(field="visited", title="Visited", formatter=BooleanFormatter(), editor=CheckboxEditor()),
]
table = DataTable(source=source, view=view, columns=columns, editable=True, width=500, height=300)

city_input = AutocompleteInput(
    title="Show trips to:",
    placeholder="All cities",
    completions=DataSourceCompletions(source=source, column="city"),
    min_characters=1,
    search_buttons=True,
    width=300,
)

# Show only the trips to the chosen city, also after cities in the table change,
# or all trips when the input is cleared.
filter_trips = CustomJS(args=dict(city_input=city_input, source=source, trips_filter=trips_filter), code="""
    const {value} = city_input
    trips_filter.booleans = value == "" ? null : Array.from(source.data.city, (city) => city == value)
""")
city_input.js_on_change("value", filter_trips)
source.js_on_change("patching", filter_trips)

show(column(city_input, table))
