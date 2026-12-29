#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
"""

"""

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

# Standard library imports
from typing import Any

# Bokeh imports
from ...core.enums import enumeration
from ...core.property._sphinx import property_link, register_type_link, type_link
from ...core.property.any import AnyRef
from ...core.property.bases import SingleParameterizedProperty
from ...core.property.container import Dict, Seq
from ...core.property.either import Either
from ...core.property.exceptions import ValidationError
from ...core.property.instance import Instance
from ...core.property.nullable import Nullable
from ...core.property.primitive import Bool, Int, String
from ...core.property.required import Required
from ...model import Model
from ..callbacks import Callback, CustomJS
from .ui_element import UIElement

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    "KeyBinding",
    "KeyboardShortcuts",
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

UpperKey = enumeration(
  "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M",
  "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z",
  "~", "!", "@", "#", "$", "%", "^", "&", "*", "(", ")", "_", "+",
  "{", "}", "|", ":", "\"", "<", ">", "?",
)

LowerKey = enumeration(
  "a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m",
  "n", "o", "p", "q", "r", "s", "t", "u", "v", "w", "x", "y", "z",
  "`", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "=",
  "[", "]", "\\", ";", "'", ",", ".", "/",
)

PrintableKey = enumeration(*UpperKey, *LowerKey)

WhitespaceKey = enumeration("Enter", "Tab", "Space", " ")

UIKey = enumeration("Escape")

NavigationKey = enumeration("ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp", "End", "Home", "PageDown", "PageUp")

EditingKey = enumeration("Backspace", "Delete", "Insert")

FunctionKey = enumeration("F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12")

Key = enumeration(*PrintableKey, *WhitespaceKey, *UIKey, *NavigationKey, *EditingKey, *FunctionKey)

ModifierKey = enumeration("Mod", "Ctrl", "Shift", "Alt", "Meta")

def _parse(key_combination: str) -> tuple[str, list[str]] | None:
    """ Splits a key combination into its key and modifiers, or returns
    ``None`` if it isn't valid. Mirrors ``parse()`` in BokehJS.
    """
    *modifiers, key = key_combination.split("+")
    # the last part is the key itself, e.g. "+" in "Ctrl++"
    if key == "" and modifiers and modifiers[-1] == "":
        modifiers.pop()
        key = "+"
    if key not in Key:
        return None
    if any(modifier not in ModifierKey for modifier in modifiers) or len(set(modifiers)) != len(modifiers):
        return None
    return key, modifiers

class KeyCombination(String):
    """ A key combination, i.e. a key with optional modifiers joined with
    ``+``, e.g. ``"s"``, ``"Mod+s"``, ``"Ctrl+Shift+ArrowLeft"`` or ``"Ctrl++"``.

    ``Mod`` is the platform's primary modifier, i.e. Meta (Command) on macOS
    and Ctrl elsewhere. Upper-like keys (e.g. ``"S"`` or ``"?"``) imply Shift.
    """

    def validate(self, value: Any, detail: bool = True) -> None:
        super().validate(value, detail)

        if _parse(value) is None:
            msg = "" if not detail else f"expected a key combination, e.g. 'Mod+Shift+s', got {value!r}"
            raise ValidationError(msg)

@register_type_link(KeyCombination)
def _sphinx_type_key_combination(obj: KeyCombination) -> str:
    return property_link(String())

def _has_modifier(key_combination: str) -> bool:
    parsed = _parse(key_combination)
    return parsed is not None and any(modifier != "Shift" for modifier in parsed[1])

class KeySequence(SingleParameterizedProperty[list[str]]):
    """ A sequence of key combinations.

    A sequence of more than one key combination must start with a key
    combination with a (non-Shift) modifier, e.g. ``["Mod+a", "p"]``.
    Sequences starting with plain keys would take over typing (e.g.
    ``["g", "g"]``) and are reserved for modal key bindings.
    """

    def __init__(self, *, help: str | None = None) -> None:
        super().__init__(Seq(KeyCombination), help=help)

    def validate(self, value: Any, detail: bool = True) -> None:
        super().validate(value, detail)

        if len(value) > 1 and not _has_modifier(value[0]):
            msg = "" if not detail else f"key sequence must start with a non-Shift modifier, got {value!r}"
            raise ValidationError(msg)

@register_type_link(KeySequence)
def _sphinx_type_key_sequence(obj: KeySequence) -> str:
    return type_link(obj.type_param)

class KeyBinding(Model):
    """ Associates a key or a sequence of keys with a command or an action.

    A binding either references a named command (e.g. ``"zoom_in"`` or
    ``"pan"``), optionally with arguments, or provides an ad-hoc ``action``.
    If both are provided, ``action`` takes precedence.
    """

    description = Nullable(String, default=None, help="""
    Descriptive explanation of the binding.

    If not provided, the description of the referenced command is used.
    """)

    keys = Required(Either(KeyCombination, KeySequence), help="""
    A single key combination or a sequence of key combinations.

    A key combination is a key with optional modifiers joined with ``+``, e.g.
    ``"s"``, ``"Mod+s"``, ``"Ctrl+Shift+ArrowLeft"`` or ``"Ctrl++"``. ``Mod``
    is the platform's primary modifier, i.e. Meta (Command) on macOS and Ctrl
    elsewhere, so prefer it over Ctrl or Meta. Upper-like keys (e.g. ``"S"``
    or ``"?"``) imply Shift.

    A sequence must start with a key combination with a (non-Shift) modifier,
    e.g. ``["Mod+a", "p"]``.

    Some key combinations, e.g. ``"Mod+w"`` (closing a tab), are reserved by
    browsers and won't work. In text inputs, key combinations used for editing
    text (e.g. ``"Mod+c"``) aren't dispatched to key bindings.
    """)

    command = Nullable(String, default=None, help="""
    Name of the command to execute.
    """)

    args = Dict(String, AnyRef, default={}, help="""
    Arguments to pass to the command.
    """)

    when = Nullable(Instance(CustomJS), default=None, help="""
    A callback determining when a binding is active or not.

    The callback is executed synchronously and must return a boolean. If it
    returns ``False``, the binding is skipped, allowing other bindings of the
    same keys to be considered.
    """)

    action = Nullable(Instance(Callback), default=None, help="""
    An ad-hoc action to execute instead of a command.

    The callback is executed with the plot (or document) the binding belongs
    to as ``cb_obj`` and without ``cb_data``, so callbacks that depend on
    event data (e.g. ``OpenURL``) aren't useful here.
    """)

    priority = Int(default=0, help="""
    Determines which binding to choose when there are multiple competing ones.

    A binding with higher priority wins. Bindings with equal priority are
    tried in the order they were registered.
    """)

class KeyboardShortcuts(UIElement):
    """ Displays key bindings available in a UI element.

    This includes key bindings defined on the element itself, provided by its
    components (e.g. plot's tools), and global key bindings defined on the
    element's document.
    """

    source = Required(Instance(UIElement), help="""
    The UI element (e.g. a plot) whose key bindings are displayed.
    """)

    editable = Bool(default=False, help="""
    Whether key bindings can be changed in the UI.

    .. note::
        This is not supported yet.
    """)

    platform_specific = Bool(default=False, help="""
    Whether to show keys with the platform's names, i.e. Ctrl or Command in
    place of ``Mod``, and on macOS with its symbols, e.g. ``⌥⇧⌘S``.
    """)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
