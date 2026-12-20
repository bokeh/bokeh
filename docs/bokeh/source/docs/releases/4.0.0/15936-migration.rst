Update input completions and custom editors
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

References: `#15025 <https://github.com/bokeh/bokeh/pull/15025>`__

* ``AutocompleteInput.search_strategy`` now defaults to ``"includes"``
  instead of ``"starts_with"``, so completions match the typed text anywhere,
  not only at their start. Set ``search_strategy="starts_with"`` to keep the
  previous behavior.
* Completions of :class:`~bokeh.models.AutocompleteInput` ignore case and
  diacritics by default. Set ``case_sensitive=True`` and
  ``ignore_diacritics=False`` to keep the previous behavior.
* Clearing :class:`~bokeh.models.AutocompleteInput` clears its ``value``, also
  with ``restrict=True``, and choosing a completion updates ``value_input`` as
  well.
* :class:`~bokeh.models.AutocompleteInput` with ``restrict=False`` keeps the
  typed text when pressing ``Enter`` or leaving the input, instead of replacing
  it with the first completion, unless a completion was chosen with arrow keys
  or the mouse.
* :class:`~bokeh.models.AutocompleteInput` shows buttons for switching
  ``case_sensitive`` and ``search_strategy`` by default, which take some of
  the width of the input. Set ``search_buttons=False`` to hide them.
* The button showing the password of :class:`~bokeh.models.PasswordInput` is
  no longer reachable with ``Tab``. Use ``Right`` at the end of the password to
  move to it, or ``Alt+S`` (``Option+Command+S`` on macOS) instead. The button
  is slightly wider and appears pressed while the password is shown.
* Text of input widgets uses the font of the widget, i.e. ``--bokeh-font-size``
  (12px by default) and the font family of the theme, instead of the
  browser's default font of form controls. Inputs without a fixed width are
  narrower and the height of multiline inputs, e.g.
  :class:`~bokeh.models.TextAreaInput` and
  :class:`~bokeh.models.MultiSelect`, changed. ``prefix`` and ``suffix`` are
  centered vertically.
* In BokehJS, input widgets render with virtual DOM.
  This only affects extensions and custom stylesheets:

  - Views derived from ``InputWidgetView`` implement ``component()`` and use
    ``_input_layout()`` to render the title, the description and a box with
    prefix and suffix, in place of ``render()``, ``input_el``, ``title_el``
    and ``group_el``. See ``examples/advanced/extensions/ion_range_slider.ts``.
  - Parts of the layout (e.g. ``_input_layout()`` and ``_title_el()``) are
    function components bound to the view with ``@bind`` (from
    ``core/class``). Overrides of such methods have to be decorated with
    ``@bind`` as well, otherwise they lose their ``this`` when rendered.
  - ``InputWidgetView``'s ``title`` and ``description`` were replaced by the
    ``computed_title`` and ``computed_description`` signals.
  - Text inputs set ``value`` and ``value_input`` in their own event
    handlers. They no longer call ``change_input()``, and
    ``TextLikeInputView.change_input_value()`` was removed.
  - Removed ``NumericInputView``'s ``value`` getter and
    ``set_input_filter()``, ``SpinnerView``'s ``btn_up_el``,
    ``btn_down_el``, ``wrapper_el`` and ``buttons()``, and
    ``PasswordInputView.toggle_el``.
  - Input boxes consist of ``.bk-outer``, ``.bk-prefix``, ``.bk-inner`` and
    ``.bk-suffix`` elements, and ``.bk-input`` no longer has a border or a
    background, so style the box via ``.bk-outer``.
  - Removed the ``.bk-input-container``, ``.bk-input-prefix``,
    ``.bk-input-suffix`` and ``.bk-spin-wrapper`` classes, and the
    ``--input-min-height`` and ``--file*`` (e.g. ``--file-border``) CSS
    variables. ``FileInput`` is styled like other inputs.
  - The ``models/widgets/multiselect`` module was renamed to
    ``models/widgets/multi_select``.
* In BokehJS, ``AutocompleteInputView`` renders its input and the list of
  completions with the ``Combobox`` component from
  ``models/widgets/completions``. ``compute_completions()`` was removed, use
  ``filter_completions()`` from that module instead. The methods managing the
  list, i.e. ``_menu()``, ``_toggle_menu()``, ``_show_menu()``,
  ``_hide_menu()``, ``_bump_hover()``, ``_option_id()`` and ``_focus_in()``,
  were removed as well.
* In BokehJS, cell editors render with virtual DOM. This only affects
  extensions and custom stylesheets:

  - Views derived from ``CellEditorView`` implement ``input(props)``, which
    returns the editor's input element as a virtual DOM node given ``props``,
    in place of ``_createInput()``. ``disableNavigation()`` was removed, as
    ``props`` keep the arrow and page keys in the editor.
  - Inputs of editors are rendered in a ``.bk-cell-editor-content`` element,
    which replaces the ``.bk-cell-editor-completion`` class.
