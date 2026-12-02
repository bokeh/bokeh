.. _ug_styling_localization:

Localization
============

Bokeh can display user-facing text in the language of its viewers. This covers
the text you provide, e.g. button labels, titles, axis labels and tooltips, and
Bokeh's own text, e.g. toolbar tooltips, dialogs and messages of widgets.

Text stays plain strings. Each string is its own message ID, which is looked up
in translation catalogs when the text is displayed. Text without a translation
is displayed as is, so an existing application doesn't need any changes to
become translatable, and you can translate it gradually.

.. bokeh-plot:: __REPO__/examples/interaction/localization/localization.py
    :source-position: below

.. _ug_styling_localization_enabling:

Enabling localization
---------------------

Localization is configured per document with a
:class:`~bokeh.models.Localization` model in ``Document.config.localization``.
It's off by default, i.e. all text is displayed verbatim:

.. code-block:: python

    from bokeh.io import curdoc
    from bokeh.models import Localization

    curdoc().config.localization = Localization(
        locale="pl",
        catalogs={
            "pl": {
                "Submit": "Wyślij",
                "Sold units": "Sprzedane sztuki",
            },
        },
    )

``locale``
    The locale to display, e.g. ``"pl"`` or ``"pl-PL"``. If ``None``, the
    locale of the browser is used.

``fallback``
    Locales to try, in order, when a message has no translation in ``locale``.

``catalogs``
    Translations, given as one mapping from message IDs to translated text per
    locale.

Because localization is per document, documents with different locales can be
embedded in the same page.

.. _ug_styling_localization_lookup:

Looking up translations
-----------------------

For each piece of text, Bokeh tries these locales in order:

1. ``locale``, followed by its language, e.g. ``"pl-PL"`` and then ``"pl"``,
2. the locales in ``fallback``, each also followed by its language.

In each locale, your catalog is tried first, and then Bokeh's built-in catalog
(see :ref:`ug_styling_localization_builtin`). If no locale has a translation,
the text is displayed as is.

The same source text may need different translations in different places, e.g.
"Clear" can mean clearing a form or clearing a selection. To disambiguate, set
the model's ``name`` and use a scoped key ``"<name>.<property>"``, which takes
precedence over the source text:

.. code-block:: python

    clear = Button(label="Clear", name="clear_form")

    Localization(locale="pl", catalogs={
        "pl": {
            "Clear": "Wyczyść",
            "clear_form.label": "Wyczyść formularz",
        },
    })

To find text that isn't translated yet, set the BokehJS log level to
``"debug"`` in the browser's console (``Bokeh.set_log_level("debug")``). Each
missing translation is then logged once.

.. _ug_styling_localization_files:

Loading catalogs from files
---------------------------

Catalogs can be kept in JSON files, one per locale, named after their locale:

.. code-block:: json

    {
        "Submit": "Wyślij",
        "Sold units": "Sprzedane sztuki"
    }

Use :meth:`Localization.from_files() <bokeh.models.Localization.from_files>`
to load them:

.. code-block:: python

    curdoc().config.localization = Localization.from_files(
        "locales/pl.json",
        "locales/de.json",
        locale=None,  # follow the browser
        fallback=["en"],
    )

.. _ug_styling_localization_data:

Translating data
----------------

Data values aren't translated by default, because they often coincide with
messages, e.g. a month "May" or a person's name. To translate a column, e.g.
for the text of a ``Text`` glyph or for a legend field, use
:func:`~bokeh.transform.localize`:

.. code-block:: python

    from bokeh.transform import localize

    p.text(x="x", y="y", text=localize("fruit"), source=source)

Use ``localize(field, context="fruit")`` to look up ``"fruit.<value>"`` before
the value itself, analogously to scoped keys.

Categorical factors are translated only where they are displayed, e.g. in tick
labels of a categorical axis. Their values are identities, so ranges, mappers
and selections keep using the original values.

.. _ug_styling_localization_switching:

Switching the locale
--------------------

Changing ``locale`` or ``catalogs`` updates all displayed text in place,
including Bokeh's own text. With ``CustomJS``, a language switcher is a few
lines:

.. code-block:: python

    language = Select(
        title="Language",
        value="en",
        options=[("en", "English"), ("pl", "Polski")],
    )
    language.js_on_change("value", CustomJS(
        args=dict(localization=curdoc().config.localization),
        code="localization.locale = this.value",
    ))

In a Bokeh server application, you can also change it in a Python callback,
e.g. ``doc.config.localization.locale = "pl"``.

.. _ug_styling_localization_builtin:

Bokeh's own text
----------------

Bokeh comes with built-in catalogs for its own text, currently for Polish
(``"pl"``). Entries in your catalogs take precedence, so you can also override
built-in translations, or translate Bokeh's text to locales that have no
built-in catalog.

Some of Bokeh's messages contain ``{name}`` placeholders, e.g.
``"{count} files"`` of ``FileInput``. Keep the placeholders in translations,
and numbers are formatted according to the locale. Messages with a ``count``
can be translated with plural forms, which are selected according to the
locale's plural rules:

.. code-block:: python

    Localization(locale="pl", catalogs={
        "pl": {
            "{count} files": {
                "few": "{count} pliki",
                "many": "{count} plików",
                "other": "{count} pliku",
            },
        },
    })

The available forms are ``zero``, ``one``, ``two``, ``few``, ``many`` and
``other``. Which forms a language uses is described in the `Unicode plural
rules`_.

.. _ug_styling_localization_limitations:

Limitations
-----------

* Right-to-left languages are displayed with left-to-right layout.
* Tick labels and other formatted numbers and dates aren't localized. Use the
  formatters' own options, e.g. ``NumeralTickFormatter(language=...)``.

.. _Unicode plural rules: https://www.unicode.org/cldr/charts/latest/supplemental/language_plural_rules.html
