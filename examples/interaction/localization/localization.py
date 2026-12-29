""" Demonstrates localization of user-facing text, without any special APIs.

All user-facing text is given as plain strings. Translations are looked up
at render time, using the text itself as a message ID, and switching the
locale updates everything in place. Bokeh's own text (e.g. toolbar tooltips)
is translated using built-in catalogs. Data values are translated only when
opted in with ``localize()``.

.. bokeh-example-metadata::
    :apis: bokeh.models.Localization, bokeh.models.Localize, bokeh.transform.localize
    :keywords: i18n, l10n, localization, translation

"""
from bokeh.io import curdoc, show
from bokeh.layouts import column, row
from bokeh.models import (
    Button,
    CheckboxGroup,
    ColumnDataSource,
    CustomJS,
    Div,
    Localization,
    Select,
    Slider,
    TabPanel,
    Tabs,
    TextInput,
)
from bokeh.plotting import figure
from bokeh.transform import localize

doc = curdoc()
doc.config.localization = Localization(
    locale="en",
    catalogs={
        "pl": {
            "Language": "Język",
            "Name": "Imię",
            "Submit": "Wyślij",
            "Fruit sales": "Sprzedaż owoców",
            "Month": "Miesiąc",
            "Sold units": "Sprzedane sztuki",
            "Sales": "Sprzedaż",
            "Trend": "Trend",
            "apples": "jabłka",
            "pears": "gruszki",
            "plums": "śliwki",
            # scoped key (``name="clear"``), disambiguates the same source text
            "clear.label": "Wyczyść formularz",
            "Your name": "Twoje imię",
            "Quantity": "Ilość",
            "Organic": "Ekologiczne",
            "Local": "Lokalne",
            "Over time": "W czasie",
            "By fruit": "Według owoców",
            "Fruit": "Owoc",
            "Units": "Sztuki",
            "<b>Note:</b> prices include VAT.": "<b>Uwaga:</b> ceny zawierają VAT.",
        },
        "ar": {
            "Language": "اللغة",
            "Name": "الاسم",
            "Submit": "إرسال",
            "Fruit sales": "مبيعات الفاكهة",
            "Month": "الشهر",
            "Sold units": "الوحدات المباعة",
            "Sales": "المبيعات",
            "Trend": "الاتجاه",
            "apples": "تفاح",
            "pears": "كمثرى",
            "plums": "برقوق",
        },
    },
)

source = ColumnDataSource(data=dict(
    x=[1, 2, 3],
    y=[4, 6, 5],
    fruit=["apples", "pears", "plums"],
))

p = figure(title="Fruit sales", height=350, width=500, x_range=(0.5, 3.5), y_range=(0, 8))
p.xaxis.axis_label = "Month"
p.yaxis.axis_label = "Sold units"

p.vbar(x="x", top="y", width=0.6, source=source, legend_label="Sales")
p.line(x="x", y="y", source=source, line_width=2, color="red", legend_label="Trend")
# data is not translated, unless opted in with ``localize()``
p.text(x="x", y="y", text=localize("fruit"), source=source, anchor="bottom_center", y_offset=-5)

# categorical factors are identities (e.g. in ranges), only displayed labels are translated
fruits = ["apples", "pears", "plums"]
by_fruit = figure(
    x_range=fruits, height=350, width=500, title="Fruit sales",
    tooltips=[("Fruit", "@fruit"), ("Units", "@y")],
)
by_fruit.vbar(x="fruit", top="y", width=0.6, source=source)
by_fruit.yaxis.axis_label = "Sold units"

tabs = Tabs(tabs=[
    TabPanel(title="Over time", child=p),
    TabPanel(title="By fruit", child=by_fruit),
])

name = TextInput(title="Name", placeholder="Your name")
quantity = Slider(title="Quantity", start=1, end=10, value=1)
options = CheckboxGroup(labels=["Organic", "Local"])
note = Div(text="<b>Note:</b> prices include VAT.")
submit = Button(label="Submit", button_type="primary")
clear = Button(label="Clear", name="clear")

language = Select(title="Language", value="en", options=[("en", "English"), ("pl", "Polski"), ("ar", "العربية")])
language.js_on_change("value", CustomJS(
    args=dict(localization=doc.config.localization),
    code="localization.locale = this.value",
))

layout = column(language, row(name, quantity, options), row(submit, clear), note, tabs)
doc.add_root(layout)
show(layout)
