''' Add translation capabilities for ``TextLike`` based text.

.. bokeh-example-metadata::
    :title: i18n
    :keywords: i18n
'''

from i18n import I18n
from translatable_text import TranslatableText

from bokeh.io import show
from bokeh.layouts import column
from bokeh.models import Button, CustomJS, Legend, LegendItem, Title
from bokeh.plotting import figure

locales_codes = ["en", "es-CO", "pl-PL", "fr-FR", "de-DE", "hi-IN", "pt-BR", "ar"]
i18n = I18n(
    locale="en",
    locales_codes=locales_codes,
    translations={
        "en": {
            "plot": { "title": "Multiline colors plot (EN)" },
            "Available colors": "Available colors",
        },
        "es-CO": {
            "plot": {"title": "Gráfico multilínea de colores (ES-CO)" },
            "Available colors": "Colores disponibles",
        },
        "pl-PL": {
            "plot": {"title": "Paleta kolorów wieloliniowa (PL-PL)" },
            "Available colors": "",
        },
        "fr-FR": {
            "plot": {"title": "Graphique multiligne en couleur (FR-FR)" },
            "Available colors": "",
        },
        "de-DE": {
            "plot": {"title": "Mehrfarbiges Mehrlinien-Diagramm (DE-DE)" },
            "Available colors": "",
        },
        "hi-IN": {
            "plot": {"title": "बहु-पंक्ति रंग चार्ट (HI-IN)" },
            "Available colors": "",
        },
        "pt-BR": {
            "plot": {"title": "Gráfico multilinha colorido (PT-BR)" },
            "Available colors": "",
        },
        "ar": {
            "plot": {"title": "مخطط ألوان متعدد الخطوط (AR)" },
            "Available colors": "",
        },
    },
    languages=[
        ("English", "en"),
        ("Español (CO)", "es-CO"),
        ("Polski (PL)", "pl-PL"),
        ("Français (FR)", "fr-FR"),
        ("Deutsch (DE)", "de-DE"),
        ("हिन्दी", "hi-IN"),
        ("Português (BR)", "pt-BR"),
        ("اَلْعَرَبِيَّةُ", "ar"),
    ],
    source_language="en",
    auto_t_enabled=True,
)

p = figure(title=Title(text=TranslatableText(text="plot.title", i18n=i18n)))
p.xaxis.axis_label = TranslatableText(text="X-Axis", i18n=i18n)
p.yaxis.axis_label = TranslatableText(text="Y-Axis", i18n=i18n)

r = p.multi_line([[1,2,3], [1,2,3], [3,2,1]], [[1,3,2], [3,4,3], [3,2,1]],
                 color=["orange", "red", "blue"], line_width=4)

legend = Legend(
    items=[
        LegendItem(label="orange", renderers=[r], index=0),
        LegendItem(label="red", renderers=[r], index=1),
        LegendItem(label="blue", renderers=[r], index=2),
    ],
    title="Available colors",
)
p.add_layout(legend)

button = Button(label="Change to a random language!")
button.js_on_event(
    "button_click",
    CustomJS(
        args=dict(i18n=i18n, p=p),
        code=f"""
    const available_locales = {locales_codes}
    const locale_selection = available_locales[Math.floor(Math.random() * available_locales.length)]

    i18n.locale = locale_selection
    """,
    ),
)

show(column(button, p))
