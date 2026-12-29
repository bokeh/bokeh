Update input widgets and custom input views
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Set a text input's ``value`` to change its displayed text. Remove assignments
to the now-read-only ``value_input``, which records what the user types.

Before:

.. code-block:: python

    text_input.value_input = "new text"

After:

.. code-block:: python

    text_input.value = "new text"

In ``ValueSubmit`` callbacks, treat ``event.value`` as a string. Convert it
if your application needs a number. For ``NumericInput`` and ``Spinner``,
it contains the committed value after clamping to ``low`` and ``high``.
Validate bounds yourself if you relied on ``NumericInput`` raising an error
for ``low > high``. It now warns instead.

For ``MultiChoice``, set an explicit ``search_option_limit`` if you relied
on the previous four-result limit. ``None`` now means unlimited results.
Adjust application searches that relied on fuzzy matching. Searches now
match substrings of labels and values without regard to case. Give each
option a unique value, and do not use duplicate selections to represent
multiple records. Use ``hide_selected=False`` to keep selected options
visible in the menu.

If a control must remain enabled, place it outside disabled ancestor layouts.
Ancestor disabling now applies consistently to sliders, checkbox and radio
groups, split dropdown toggles, and nested group-box checkboxes.

For custom BokehJS input views:

* Replace DOM construction in ``render()`` with ``component()`` and
  ``_input_layout()``. Remove dependencies on ``input_el``, ``title_el``,
  and ``group_el``. Use
  ``examples/advanced/extensions/ion_range_slider.ts`` as a working example.
* Decorate overridden function components such as ``_input_layout()`` and
  ``_title_el()`` with ``@bind`` from ``core/class`` to retain ``this``.
* Read ``computed_title`` and ``computed_description`` signals instead of
  the removed view ``title`` and ``description`` fields.
* Move input-event handling out of ``change_input()`` and
  ``TextLikeInputView.change_input_value()`` into your own handlers.
* Remove dependencies on ``NumericInputView.value`` and
  ``set_input_filter()``, ``SpinnerView.btn_up_el``, ``btn_down_el``,
  ``wrapper_el`` and ``buttons()``, ``PasswordInputView.toggle_el``, and
  ``MultiChoiceView.choice_el``. Render custom controls through components.
* Rename imports from ``models/widgets/multiselect`` to
  ``models/widgets/multi_select``.
* Read the preact signal ``DOMView.is_disabled`` instead of the removed
  ``LayoutDOMView.disabled`` signal. Override ``is_self_disabled`` to
  define a view's own disabled state.

For custom stylesheets, retarget input borders and backgrounds from
``.bk-input`` to ``.bk-outer``. Use ``.bk-prefix``, ``.bk-inner``, and
``.bk-suffix`` for the remaining parts. Replace removed
``.bk-input-container``, ``.bk-input-prefix``, ``.bk-input-suffix``, and
``.bk-spin-wrapper`` selectors, ``--input-min-height`` and ``--file*``
variables, and Choices.js ``.choices__*`` selectors with selectors for the
new widget elements. Style ``FileInput`` using the common input styles.
