.. _ug_interaction_completions:

Completions
===========

Two widgets suggest completions while the user types: |AutocompleteInput|, a
text input, and |StringEditor|, which edits text cells of a |DataTable|. Both
offer the same options, and get their completions either from a fixed list or
from a provider, e.g. computed from a data source or fetched from a server.

.. bokeh-plot:: __REPO__/examples/interaction/widgets/data_table_completions.py
    :source-position: below

.. _ug_interaction_completions_matching:

Matching completions
--------------------

Completions are matched against the typed text, given these options:

``search_strategy``
    How the typed text matches a completion:

    * ``"includes"`` (default): the completion contains the typed text.
    * ``"starts_with"``: the completion starts with the typed text.
    * ``"ends_with"``: the completion ends with the typed text.
    * ``"regex"``: the typed text is a regular expression, which matches a part
      of the completion. Until it's a valid expression (e.g. while typing
      ``"(a|b)"``), it's matched like ``"includes"``.
    * ``"fuzzy"``: the letters of the typed text appear in the completion in
      the same order, e.g. ``"sf"`` matches ``"San Francisco"``. Completions
      are ordered from the best match to the worst, e.g. preferring matches at
      starts of words.

    With the other strategies, completions keep their order.

``case_sensitive``
    Whether letters must match in case (``False`` by default).

``ignore_diacritics``
    Whether letters without diacritics match letters with them, e.g.
    ``"Lodz"`` matches ``"Łódź"`` (``True`` by default). This works one way:
    typed letters with diacritics match only the same letters.

``min_characters``
    The number of characters to type before completions are offered (``2`` by
    default, ``0`` in |StringEditor|).

``max_completions``
    The maximum number of offered completions, or ``None`` for all of them.

The matched part of each completion is highlighted in the list.

.. _ug_interaction_completions_ui:

Buttons and keyboard
--------------------

Use :kbd:`Down` and :kbd:`Up` to highlight a completion, and :kbd:`Enter` or
the mouse to choose it. :kbd:`Down` also shows completions when there are none
shown, e.g. all of them before anything was typed. :kbd:`Escape` hides the
completions, and cancels the edit of a table cell when pressed again.

``dropdown_button`` adds a button showing all completions (``True`` by default
in |StringEditor|).

``search_buttons`` adds buttons to the input, which switch the search options:

=========================  ===============================================  ===========================================================
Button (option)            Shortcut                                         Shortcut on macOS
=========================  ===============================================  ===========================================================
``"case_sensitive"``       :kbd:`Alt+C`                                     :kbd:`Option+Command+C`
``"ignore_diacritics"``    :kbd:`Alt+D`                                     :kbd:`Option+Command+A`
``"search_strategy"``      :kbd:`Alt+S`, or :kbd:`Shift+Alt+S` backwards     :kbd:`Option+Command+S`, or :kbd:`Shift+Option+Command+S` backwards
=========================  ===============================================  ===========================================================

Buttons are shown in the given order. By default, |AutocompleteInput| shows
the buttons for ``case_sensitive`` and ``search_strategy``, and |StringEditor|
shows no buttons, to keep its input wide enough for table cells. Use ``True``
for all buttons and ``False`` for none. Shortcuts work whenever any button is
shown, also for options without a button, and are shown in the tooltips of the
buttons.

The buttons can be used without shortcuts as well. Press :kbd:`Right` at the end
of the text to move to the buttons, :kbd:`Left` and :kbd:`Right` to move between
them, and :kbd:`Enter` or :kbd:`Space` to use one. The completions stay shown and
follow the changes. :kbd:`Left` moves back from the first button to the text, and
:kbd:`Down` to the completions. :kbd:`Tab` always moves to another input or table
cell.

Only the left :kbd:`Alt` key counts, because the right one (:kbd:`AltGr`) is
used to type characters on many keyboard layouts, e.g. :kbd:`AltGr+S` types
"ś" in Polish. On macOS, :kbd:`Option` alone types characters too, so
shortcuts use :kbd:`Option+Command` there, and :kbd:`Option+Command+A`
switches ignoring diacritics, because :kbd:`Option+Command+D` shows and hides
the Dock.

.. bokeh-plot:: __REPO__/examples/interaction/widgets/autocompleteinput.py
    :source-position: below

.. _ug_interaction_completions_values:

Values of AutocompleteInput
---------------------------

``value_input`` follows the text of |AutocompleteInput| as the user types,
while ``value`` is set when a completion is chosen. With ``restrict=True``
(default), ``value`` is always one of the completions, or empty when the input
is cleared. With ``restrict=False``, any text can be committed with
:kbd:`Enter` or by leaving the input. In this case no completion is highlighted
at first, and the typed text is kept, unless a completion was chosen with
:kbd:`Down` and :kbd:`Up`, or by clicking it.

.. _ug_interaction_completions_providers:

Providers of completions
------------------------

``completions`` is a list of strings, or one of the following providers. A
provider is called whenever completions are offered, given the typed text and
the search options.

DataSourceCompletions
~~~~~~~~~~~~~~~~~~~~~

:class:`~bokeh.models.DataSourceCompletions` provides the distinct values of a
column of a data source, in the order of their first occurrence, converted to
strings, excluding missing values and empty strings. These are computed from the current data,
so completions follow changes of the data source, e.g. edits of a table:

.. code-block:: python

    source = ColumnDataSource(data=dict(city=["Kraków", "Łódź", "Kraków"]))
    city_input = AutocompleteInput(
        completions=DataSourceCompletions(source=source, column="city"),
    )

In the example at the top, the text input suggests the cities in the table,
while the cell editor suggests world cities.

URLCompletions
~~~~~~~~~~~~~~

:class:`~bokeh.models.URLCompletions` fetches completions from an HTTP endpoint.
It works with both |AutocompleteInput| and |StringEditor|, including a Bokeh
application mounted in an ASGI app:

.. code-block:: python

    cities = URLCompletions(url="/complete")
    city_input = AutocompleteInput(completions=cities, min_characters=1)
    city_editor = StringEditor(completions=cities)

The endpoint receives the typed text in ``term``, plus ``case_sensitive``,
``ignore_diacritics`` and ``search_strategy`` query parameters. It also receives
``max_completions`` when set. Return a JSON array of strings, filtered and
ordered for those options. The widget limits the number displayed, but the
endpoint should also limit its response, especially for an empty ``term`` when
the table editor opens or the dropdown button is used.

Requests for nonempty text are delayed by 200 milliseconds by default. Set
``delay`` to change this. Empty text is requested immediately. Set
``filtered=False`` on the provider if the endpoint returns unfiltered strings.
The widget then filters them and does not send ``max_completions`` to the endpoint.

Relative URLs are resolved against the page containing the widget. An endpoint
on another origin must allow browser CORS requests. Requests for superseded
text are cancelled with an ``AbortSignal``.

CustomJS
~~~~~~~~

A :class:`~bokeh.models.CustomJS` callback can provide completions, e.g.
computed from other models or fetched from a server. It's called with the
widget as ``obj`` (``cb_obj``), and ``data`` (``cb_data``) containing:

* ``term``: the typed text,
* ``options``: the search options, i.e. ``case_sensitive``,
  ``ignore_diacritics``, ``search_strategy`` and ``max_completions``,
* ``signal``: an ``AbortSignal``, which is aborted when the completions are no
  longer needed, i.e. when the user types more, presses :kbd:`Escape` or leaves
  the input.

It returns either:

* an array of strings, which are then filtered and ordered given the search
  options, like a fixed list, or
* ``{completions, filtered: true}``, if the completions are already filtered
  and ordered, e.g. by a server, which are then offered as they are,

or a promise of either. At most ``max_completions`` completions are offered,
even if a callback provides more. Results of calls that are no longer needed
are ignored, so callbacks don't have to handle these themselves, though they
should pass ``signal`` along to cancel work, e.g. ``fetch(url, {signal})``.
When a callback takes more than a moment, a progress line runs along the
bottom of the input until completions are provided.

Callbacks also get ``utils.delay(ms, signal)`` in their context, which returns
a promise resolved after ``ms`` milliseconds, or rejected when ``signal`` is
aborted. Waiting a moment before an expensive operation avoids starting it for
every key press, e.g. with an ES module callback:

.. code-block:: python

    completions = CustomJS(code="""
        export default async function(args, obj, {term, options, signal}, {utils}) {
            await utils.delay(200, signal)  // rejects, if the user types more meanwhile
            const params = new URLSearchParams({term, limit: options.max_completions ?? 100})
            const response = await fetch(`/cities?${params}`, {signal})
            return {completions: await response.json(), filtered: true}
        }
    """)

The following example simulates a slow server with an adjustable latency, and
logs requests and their cancellations:

.. bokeh-plot:: __REPO__/examples/interaction/widgets/autocompleteinput_customjs.py
    :source-position: below

See :ref:`ug_interaction_js_callbacks` for more about ``CustomJS`` callbacks.

.. _ug_interaction_completions_filtered:

Filtered completions
~~~~~~~~~~~~~~~~~~~~

Providers decide whether their completions are already filtered, as described
for ``CustomJS`` callbacks above. Provider models (subclasses of
:class:`~bokeh.models.CompletionsProvider`) also have a ``filtered`` property,
which overrides this when set: ``True`` offers provided completions as they are
(though at most ``max_completions`` of them), e.g. completions from a server
which filters them, but returns them in a format of its own, and ``False``
always filters provided completions.

.. _ug_interaction_completions_custom:

Custom providers
~~~~~~~~~~~~~~~~

To reuse a provider, implement it as a subclass of
:class:`~bokeh.models.CompletionsProvider` in an extension (see
:ref:`ug_advanced_extensions`). Its BokehJS model implements ``provide(term,
options, signal)``, which returns completions in the same forms as ``CustomJS``
callbacks, i.e. an array or any other iterable of strings, or ``{completions,
filtered}``, or a promise of either, and the widget handles filtering,
highlighting, cancellation and the progress line in the same way.

The following example suggests email addresses given a typed user name and a
list of domains, which the widget then filters, e.g. ``"jan@p"`` suggests
``"jan@posteo.de"`` and ``"jan@proton.me"``. Such completions depend on the
typed text, so they can't be given as a fixed list:

.. bokeh-plot:: __REPO__/examples/advanced/extensions/completions_provider.py
    :source-position: below

.. |AutocompleteInput| replace:: :class:`~bokeh.models.AutocompleteInput`
.. |DataTable|         replace:: :class:`~bokeh.models.DataTable`
.. |StringEditor|      replace:: :class:`~bokeh.models.StringEditor`
