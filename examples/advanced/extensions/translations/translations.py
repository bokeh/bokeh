''' Add translation capabilities for ``TextLike`` based text.

.. bokeh-example-metadata::
    :title: i18n
    :keywords: i18n
'''

from i18n import I18n
from language_dropdown import LanguageDropdown
from translatable_text import TranslatableText

from bokeh.io import show
from bokeh.layouts import column
from bokeh.models import Label, Legend, LegendItem, Title
from bokeh.plotting import figure

locales_codes = ["en", "es-CO", "pl-PL", "fr-FR", "de-DE", "hi-IN", "pt-BR", "ar"]
i18n = I18n(
    locale="en",
    locales_codes=locales_codes,
    translations={
        "en": {
            "plot": { "title": "Multiline colors plot (EN)" },
            "A translatable label": "A translatable label",
        },
        "es-CO": {
            "plot": {"title": "Gráfico multilínea de colores (ES-CO)" },
            "A translatable label": "Una etiqueta traducible",
        },
        "pl-PL": {
            "plot": {"title": "Paleta kolorów wieloliniowa (PL-PL)" },
        },
        "fr-FR": {
            "plot": {"title": "Graphique multiligne en couleur (FR-FR)" },
        },
        "de-DE": {
            "plot": {"title": "Mehrfarbiges Mehrlinien-Diagramm (DE-DE)" },
        },
        "hi-IN": {
            "plot": {"title": "बहु-पंक्ति रंग चार्ट (HI-IN)" },
        },
        "pt-BR": {
            "plot": {"title": "Gráfico multilinha colorido (PT-BR)" },
        },
        "ar": {
            "plot": {"title": "مخطط ألوان متعدد الخطوط (AR)" },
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

translatable_label = Label(
    x=2.2,
    y=1.5,
    text=TranslatableText(text="A translatable label", i18n=i18n),
)
p.add_layout(translatable_label)

language_dropdown = LanguageDropdown(i18n=i18n)

show(column(language_dropdown, p))
