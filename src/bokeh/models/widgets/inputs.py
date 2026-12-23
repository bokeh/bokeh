#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Various kinds of input widgets and form controls.

'''

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

# pyright: reportAbstractUsage=false

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

from sys import float_info

from ...core.enums import LightDarkControl, SearchButton, SearchStrategy
from ...core.has_props import HasProps, abstract
from ...core.property.any import AnyRef
from ...core.property.auto import Auto
from ...core.property.color import Color, ColorHex
from ...core.property.container import (
    Dict,
    List,
    Seq,
    Tuple,
)
from ...core.property.either import Either
from ...core.property.enum import Enum
from ...core.property.instance import Instance
from ...core.property.nullable import Nullable
from ...core.property.numeric import Interval, NonNegative, Positive
from ...core.property.override import Override
from ...core.property.primitive import (
    Bool,
    Int,
    Null,
    Num,
    String,
)
from ...core.property.readonly import Readonly
from ...core.property.required import Required
from ...core.property_aliases import IconLike
from ...core.validation import error
from ...core.validation.errors import LIGHT_DARK_WITHOUT_ICONS_AND_LABELS
from ...events import ModelEvent
from ..callbacks import CustomJS
from ..dom import HTML
from ..formatters import TickFormatter
from ..ui import Tooltip
from .completions import CompletionsProvider
from .widget import Widget

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'AutocompleteInput',
    'Checkbox',
    'PaletteSelect',
    'ColorPicker',
    'FileInput',
    'InputWidget',
    'MultiChoice',
    'MultiSelect',
    'NumericInput',
    'LightDark',
    'PasswordInput',
    'Select',
    'Spinner',
    'Switch',
    'TextAreaInput',
    'TextInput',
)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

@abstract
class InputWidget(Widget):
    ''' Abstract base class for input widgets.

    '''

    title = Either(String, Instance(HTML), default="", help="""
    Widget's label.
    """)

    description = Nullable(Either(String, Instance(Tooltip)), default=None, help="""
    Either a plain text or a tooltip with a rich HTML description of the function of this widget.
    """)

    prefix = Nullable(String, help="""
    An optional string prefix to display before the input. This is useful to
    indicate e.g. a variable the entered value will be assigned to.
    """)

    suffix = Nullable(String, help="""
    An optional string suffix to display after the input. This is useful to
    indicate e.g. the units of measurement of the entered value.
    """)

@abstract
class CompletionsCommon(HasProps):
    ''' Common properties of models offering completions, e.g.
    :class:`~bokeh.models.AutocompleteInput` and
    :class:`~bokeh.models.StringEditor`.

    '''

    completions = Either(List(String), Instance(CompletionsProvider), Instance(CustomJS), default=[], help="""
    A list of completion strings, which are offered to the user while typing,
    or a provider of them, e.g. :class:`~bokeh.models.DataSourceCompletions`,
    or a ``CustomJS`` callback providing them, e.g. computed or fetched from a
    server.

    The callback is called whenever completions are offered, with the widget
    as ``obj`` (``cb_obj``) and with ``data`` (``cb_data``) containing:

    * ``term``: the typed text
    * ``options``: the search options, i.e. ``case_sensitive``,
      ``ignore_diacritics``, ``search_strategy`` and ``max_completions``
    * ``signal``: an ``AbortSignal``, which is aborted when the completions are
      no longer needed, e.g. to cancel a ``fetch()``

    It returns an array of strings, which are then filtered and ordered like a
    fixed list, i.e. all search options apply. Alternatively, it returns
    ``{completions, filtered: true}``, if the completions are already filtered
    and ordered (e.g. by a server, which may apply the search options), which
    are then offered as they are. A promise of either is also accepted. At most
    ``max_completions`` completions are offered, even if more are provided.

    Example:

    .. code-block:: python

        completions = CustomJS(code='''
            export default async function(args, obj, {term, options, signal}) {
                const params = new URLSearchParams({term, limit: options.max_completions ?? 100})
                const response = await fetch(`/cities?${params}`, {signal})
                return {completions: await response.json(), filtered: true}
            }
        ''')

    """)

    max_completions = Nullable(Positive(Int), help="""
    Optional maximum number of completions displayed.
    """)

    min_characters = NonNegative(Int, default=2, help="""
    The number of characters a user must type before completions are presented.
    """)

    case_sensitive = Bool(default=False, help="""
    Enable or disable case sensitivity.
    """)

    ignore_diacritics = Bool(default=True, help="""
    Whether letters without diacritics match letters with diacritics, e.g.
    ``"Lodz"`` matches ``"Łódź"``. This works one way: typed letters with
    diacritics match only the same letters, e.g. ``"Łodz"`` doesn't match
    ``"Lodz"``.

    With ``search_strategy="regex"``, a completion matches if the regular
    expression matches the completion or the completion without diacritics.
    """)

    search_strategy = Enum(SearchStrategy, default="includes", help="""
    Define how to search the list of completion strings. The default option
    ``"includes"`` means that the user's text can match any substring of a
    completion string. Using ``"starts_with"`` means that the user's text must
    match the start of a completion string, and ``"ends_with"`` means that it
    must match the end of a completion string.

    Using ``"regex"`` means that the user's text is a JavaScript regular
    expression, which has to match any substring of a completion string (use
    ``^`` and ``$`` to anchor it). Text that isn't a valid regular expression
    (e.g. while it is being typed) is matched like with ``"includes"``.

    Using ``"fuzzy"`` means that the characters of the user's text must appear
    in a completion string in the same order, but not necessarily next to each
    other, e.g. ``"sf"`` matches ``"San Francisco"``. Completion strings are
    then ordered from the best match to the worst, preferring matches at the
    starts of words and of consecutive characters. Other strategies preserve
    the order of completion strings.

    Matching respects ``case_sensitive`` with all strategies.
    """)

    dropdown_button = Bool(default=False, help="""
    Whether to show a button that toggles the list of completions, which shows
    completions matching the text typed so far, regardless of ``min_characters``.
    """)

    search_buttons = List(Enum(SearchButton), default=["case_sensitive", "search_strategy"], help="""
    Buttons to show in the input box, in the given order, which let users
    switch search options, similarly to search boxes of code editors:

    * ``"case_sensitive"`` switches ``case_sensitive``
    * ``"ignore_diacritics"`` switches ``ignore_diacritics``
    * ``"search_strategy"`` cycles through search strategies (``search_strategy``)

    These buttons update the respective properties. By default, the
    ``"case_sensitive"`` and ``"search_strategy"`` buttons are shown. ``True``
    shows all buttons and ``False`` none.

    Press Right at the end of the text to move to the buttons, Left and Right to
    move between them, and Enter or Space to use one. Left moves back from the
    first button to the text. The list of completions stays open and follows
    the changes. Tab always moves to another input.

    There are also keyboard shortcuts, for use in the input: ``Alt+C``
    switches case sensitivity, ``Alt+D`` switches ignoring diacritics, and
    ``Alt+S`` and ``Shift+Alt+S`` cycle through search strategies forwards and
    backwards (like clicking and Shift-clicking the button). These shortcuts
    work if any of the buttons is shown, also for options without a button.
    Only the left Alt key counts, because the right one (AltGr) is used to type
    characters on many keyboard layouts.

    On macOS, where Option (Alt) alone is used to type characters, the
    shortcuts are ``Option+Command+C``, ``Option+Command+A`` (because
    ``Option+Command+D`` shows and hides the Dock), and ``Option+Command+S``
    and ``Shift+Option+Command+S``. Buttons show the shortcuts of the platform
    in their tooltips.
    """).accepts(Bool, lambda value: list(SearchButton) if value else [])

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

# TODO mark this as a one way event from server to client
class ClearInput(ModelEvent):
    """
    Notifies the input widget that its input/value needs to be cleared.

    This is specially useful for widgets whose value can't be simply cleared by
    assigning to ``value`` (or equivalent) property.

    """
    event_name = "clear_input"

    def __init__(self, model: InputWidget) -> None:
        if not isinstance(model, InputWidget):
            raise ValueError(f"{self.__class__.__name__} event only applies to input models, i.e. instances of bokeh.models.widgets.InputWidget")
        super().__init__(model=model)

class FileInput(InputWidget):
    ''' Present a file-chooser dialog to users and return the contents of the
    selected files.

    Files can also be dropped onto the widget, in which case only files
    matching ``accept`` are loaded (and only the first one, unless ``multiple``
    is set). Directories can only be chosen with the file-chooser dialog.

    When files are loaded, the ``filename``, ``value``, and
    ``mime_type`` properties are updated. Cancelling the file-chooser
    dialog without changing the selection leaves the loaded data
    unchanged. The Clear button explicitly resets these properties.
    '''

    value = Readonly(Either(String, List(String)), help='''
    The base64-encoded contents of the file or files that were loaded.

    If `multiple` is set to False (default), this value is a single string with the contents
    of the single file that was chosen.

    If `multiple` is True, this value is a list of strings, each containing the contents of
    one of the multiple files that were chosen.

    The sequence of files is given by the list of filenames (see below)
    ''')

    mime_type = Readonly(Either(String, List(String)), help='''
    The mime-type of the file or files that were loaded.

    If `multiple` is set to False (default), this value is a single string with the
    mime-type of the single file that was chosen.

    If `multiple` is True, this value is a list of strings, each containing the
    mime-type of one of the multiple files that were chosen.

    The sequence of files is given by the list of filename (see below)
    ''')

    filename = Readonly(Either(String, List(String)), help='''
    The name(s) of the file or files that were loaded.

    If `multiple` is set to False (default), this value is a single string with the
    name of the single file that was chosen.

    If `multiple` is True, this value is a list of strings, each containing the
    name of one of the multiple files that were chosen.

    This list provides the sequence of files for the respective lists in value and mime-type

    .. note::
        The full file path is not included since browsers will not provide
        access to that information for security reasons.
    ''')

    accept = Either(String, List(String), default="", help="""
    Comma-separated list of standard HTML file input filters that restrict what
    files the user can pick from. Values can be:

    `<file extension>`:
        Specific file extension(s) (e.g: .gif, .jpg, .png, .doc) are pickable

    `audio/*`:
        all sound files are pickable

    `video/*`:
        all video files are pickable

    `image/*`:
        all image files are pickable

    `<media type>`:
        A valid `IANA Media Type`_, with no parameters.

    .. _IANA Media Type: https://www.iana.org/assignments/media-types/media-types.xhtml

    .. note::
        A bug in some versions of Chrome on macOS Big Sur may limit
        how you can set a file input filter for those users. In those cases,
        it is impossible to limit the user's selection to specific file
        extensions - instead, the browser will limit users to predefined sets of
        file types, such as ``Text/*`` or ``Image/*``. See :bokeh-issue:`10888`
        for more information.
    """)

    multiple = Bool(default=False, help="""
    set multiple=False (default) for single file selection, set multiple=True if
    selection of more than one file at a time should be possible.
    """)

    directory = Bool(default=False, help="""
    Whether to allow selection of directories instead of files.

    The filename will be relative paths to the uploaded directory.

    .. note::
        When a directory is uploaded it will give add a confirmation pop up.
        The confirmation pop up cannot be disabled, as this is a security feature
        in the browser.

    .. note::
        The `accept` parameter only works with file extension.
        When using `accept` with `directory`, the number of files
        reported will be the total amount of files, not the filtered.
    """)


    def clear(self) -> None:
        """ Clear the contents of this file input widget.

        """
        doc = self.document
        if doc is not None:
            doc.callbacks.send_event(ClearInput(self))

class NumericInput(InputWidget):
    ''' Numeric input widget.

    '''

    value = Either(Null, Num, Int, help="""
    Initial or entered value.

    Change events are triggered whenever <enter> is pressed.
    """)

    low = Either(Null, Num, Int, help="""
    Optional lowest allowable value.
    """)

    high = Either(Null, Num, Int, help="""
    Optional highest allowable value.
    """)

    placeholder = String(default="", help="""
    Placeholder for empty input field.
    """)

    mode = Enum("int", "float", help="""
    Define the type of number which can be enter in the input

    example
    mode int: 1, -1, 156
    mode float: 1, -1.2, 1.1e-25
    """)

    format = Either(Null, String, Instance(TickFormatter), help="""
    """)


class Spinner(NumericInput):
    ''' Numeric Spinner input widget.

    '''

    _committed_callback_properties = frozenset({"value"})

    _mode = Override(NumericInput.mode, default="float")

    step = Interval(Num, start=1e-16, end=float_info.max, default=1, help="""
    The step added or subtracted to the current value.
    """)

    page_step_multiplier = Interval(Num, start=0, end=float_info.max, default=10, help="""
    Defines the multiplication factor applied to step when the page up and page
    down keys are pressed.
    """)

    wheel_wait = Either(Int, Num, default=100, help="""
    Defines the debounce time in ms before committing a value changed with the
    mouse wheel.
    """)

@abstract
class ToggleInput(Widget):
    """ Base class for toggleable (boolean) input widgets. """

    active = Nullable(Bool, default=False, help="""
    The state of the widget.
    """)

    label = String(default="", help="""
    The label next to the input.
    """)

    tri_state = Bool(default=False, help="""
    Allow handle of third intermediate state of the widget (``active = None``).
    """)

class Checkbox(ToggleInput):
    """ A checkbox widget. """

class Switch(ToggleInput):
    """ A checkbox-like widget. """

    on_icon = Nullable(IconLike, default=None, help="""
    Icon to represent widget on state (``active = True``).
    """)

    off_icon = Nullable(IconLike, default=None, help="""
    Icon to represent widget off state (``active = False``).
    """)

    indeterminate_icon = Nullable(IconLike, default=None, help="""
    Icon to represent widget indeterminate state (``active = None``).
    """)

class LightDark(Widget):
    """ A widget to switch between light, dark and system color schemes.

    The color scheme is stored in the document's configuration (see
    ``Document.config.color_scheme``), which is the source of truth. This
    widget displays it and updates it when interacted with. To set the
    initial color scheme or to react to its changes, use the document's
    configuration, e.g.:

    .. code-block:: python

        doc.config.color_scheme = "dark"
        doc.config.on_change("color_scheme", callback)

    """

    control = Enum(LightDarkControl, default="button_group", help="""
    The control used to display and change the color scheme.

    Supported controls:

    * ``"button_group"`` - a group of three buttons, one per color scheme, with
      the current one selected
    * ``"switch"`` - a switch with three positions
    * ``"toggle"`` - a single button showing the current color scheme, which
      advances to the next one when clicked
    * ``"dropdown"`` - a button showing the current color scheme, which opens
      a list of color schemes to choose from
    """)

    show_icons = Either(Bool, Auto, default="auto", help="""
    Whether to show icons of color schemes.

    If ``"auto"``, then icons are shown by all controls.
    """)

    show_labels = Either(Bool, Auto, default="auto", help="""
    Whether to show labels of color schemes.

    If ``"auto"``, then labels are shown only by the ``"dropdown"`` control.
    Labels are used as accessible names and tooltips when they aren't shown.
    """)

    light_icon = Nullable(IconLike, default="light_theme", help="""
    The icon representing the light color scheme.
    """)

    dark_icon = Nullable(IconLike, default="dark_theme", help="""
    The icon representing the dark color scheme.
    """)

    system_icon = Nullable(IconLike, default="system_theme", help="""
    The icon representing the system color scheme.
    """)

    light_label = String(default="Light", help="""
    The label of the light color scheme.
    """)

    dark_label = String(default="Dark", help="""
    The label of the dark color scheme.
    """)

    system_label = String(default="System", help="""
    The label of the system color scheme.
    """)

    @error(LIGHT_DARK_WITHOUT_ICONS_AND_LABELS)
    def _check_icons_and_labels(self) -> str | None:
        if self.control == "switch":
            return None
        # Resolve "auto" the same way as LightDarkView does in bokehjs.
        show_icons = True if self.show_icons == "auto" else self.show_icons
        show_labels = self.control == "dropdown" if self.show_labels == "auto" else self.show_labels
        if not show_icons and not show_labels:
            return f"{self!s} with control={self.control!r}"
        return None

class TextLikeInput(InputWidget):
    ''' Base class for text-like input widgets.

    '''

    value = String(default="", help="""
    Initial or entered text value.

    Change events are triggered whenever <enter> is pressed.
    """)

    # TODO replace this with callback policies on ``value`` (like sliders) or
    # with a keystroke event. Both are more efficient, because they are only
    # delivered when subscribed.
    value_input = Readonly(String, default="", help="""
    Current text of the input, as it's being typed.

    Change events are triggered whenever any update happens, i.e. on every
    keypress. This property is set by the widget and can't be modified.
    """)

    placeholder = String(default="", help="""
    Placeholder for empty input field.
    """)

    max_length = Nullable(Int, help="""
    Max count of characters in field
    """)

class TextInput(TextLikeInput):
    ''' Single-line input widget.

    '''

class TextAreaInput(TextLikeInput):
    ''' Multi-line input widget.

    '''

    cols = Int(default=20, help="""
    Specifies the width of the text area (in average character width). Default: 20
    """)

    rows = Int(default=2, help="""
    Specifies the height of the text area (in lines). Default: 2
    """)

    _max_length = Override(TextLikeInput.max_length, default=500)


class PasswordInput(TextInput):
    ''' Single-line password input widget.

    This widget hides the input value so that it is not visible in the browser.

    .. warning::
        Secure transmission of the password to Bokeh server application code
        requires configuring the server for SSL (i.e. HTTPS) termination.

    '''


class AutocompleteInput(TextInput, CompletionsCommon):
    ''' Single-line input widget with auto-completion.

    '''

    restrict = Bool(default=True, help="""
    Set to False in order to allow users to enter text that is not present in the list of completion strings.

    With True, pressing Enter or leaving the input uses the highlighted
    completion, which is the one equal to the typed text, or the first one if
    there's none, unless another was chosen. With False, the typed text is kept,
    unless a completion was chosen with arrow keys or the mouse.

    Clearing the input clears the value, also when restricted to completions.
    """)

Options = List(Either(String, Tuple(AnyRef, String)))
OptionsGroups = Dict(String, Options)

NotSelected = "" # TODO symbol

class Select(InputWidget):
    ''' Single-select widget.

    '''

    options = Either(Options, OptionsGroups, help="""
    Available selection options.

    Options may be provided either as a list of possible string values, which
    also act as options' labels, or as a list of tuples, each of the form
    ``(value, label)``, where ``value`` can be of any type, not necessarily
    a string. In the latter case, the visible widget text for each value will
    be corresponding given label.

    Option groupings can be provided by supplying a dictionary object whose
    values are in the aforementioned list format.
    """).accepts(List(Either(Null, String)), lambda v: [ NotSelected if item is None else item for item in v ])

    value = AnyRef(default=NotSelected, help="""
    Initial or selected value.
    """).accepts(Null, lambda _: NotSelected)

class MultiSelect(InputWidget):
    ''' Multi-select widget.

    '''

    options = List(Either(String, Tuple(String, String)), help="""
    Available selection options. Options may be provided either as a list of
    possible string values, or as a list of tuples, each of the form
    ``(value, label)``. In the latter case, the visible widget text for each
    value will be corresponding given label.
    """)

    value = List(String, help="""
    Initial or selected values.
    """)

    size = Int(default=4, help="""
    The number of visible options in the dropdown list. (This uses the
    ``select`` HTML element's ``size`` attribute. Some browsers might not
    show less than 3 options.)
    """)


class MultiChoice(InputWidget):
    ''' MultiChoice widget.

    '''

    options = List(Either(String, Tuple(String, String)), help="""
    Available selection options. Options may be provided either as a list of
    possible string values, or as a list of tuples, each of the form
    ``(value, label)``. In the latter case, the visible widget text for each
    value will be corresponding given label.
    """)

    value = List(String, help="""
    Initial or selected values.
    """)

    delete_button = Bool(default=True, help="""
    Whether to add a button to remove a selected option.
    """)

    max_items = Nullable(Int, help="""
    The maximum number of items that can be selected.
    """)

    option_limit = Nullable(Int, help="""
    The maximum number of options listed in the dropdown menu. If ``None``,
    all options are listed.
    """)

    search_option_limit = Nullable(Int, help="""
    The maximum number of options listed in the dropdown menu, when a search
    string was entered. If ``None``, all matching options are listed.
    """)

    placeholder = Nullable(String, help="""
    A string that is displayed if no item is selected.
    """)

    solid = Bool(default=True, help="""
    Specify whether the choices should be solidly filled.
    """)

    hide_selected = Bool(default=True, help="""
    Whether to hide selected options from the dropdown menu. Otherwise selected
    options are listed with a checkmark and clicking them removes them from the
    selection.
    """)

class ColorPicker(InputWidget):
    ''' Color picker widget.

    '''

    color = ColorHex(default='#000000', help="""
    The initial color of the picked color (named or hexadecimal)
    """)

class PaletteSelect(InputWidget):
    ''' Color palette select widget.

    '''

    value = Required(String, help="""
    The name of the initial or selected color palette.
    """)

    items = Required(Seq(Tuple(String, Seq(Color))), help="""
    A selection of named color palettes to choose from.
    """)

    swatch_width = NonNegative(Int, default=100, help="""
    The width of the UI element showing the preview of a palette, in pixels.
    """)

    swatch_height = Either(Auto, NonNegative(Int), default="auto", help="""
    The height of the UI element showing the preview of a palette, either in
    pixels or automatically adjusted.
    """)

    ncols = Positive(Int, default=1, help="""
    The number of columns to split the display of the palettes into.
    """)

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
