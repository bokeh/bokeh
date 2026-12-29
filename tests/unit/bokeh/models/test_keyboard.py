#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
from __future__ import annotations

# External imports
import pytest

# Bokeh imports
from bokeh.models import Div, KeyBinding, KeyboardShortcuts


@pytest.mark.parametrize("keys", [
    "g",
    "Mod+s",
    "Alt+Ctrl+s",
    "Ctrl++",
    "Space",
    "Mod+Shift+ArrowLeft",
    ["g"],
    ["Mod+a", "p"],
    ["Alt+g", "g", "h"],
    ["Meta+g", "G"],
    ["Ctrl++", "x"],
])
def test_KeyBinding_accepts_keys(keys: str | list[str]) -> None:
    assert KeyBinding(keys=keys).keys == keys


@pytest.mark.parametrize("keys", [
    "",
    "Ctrl+",
    "ctrl+s",
    "Ctrl+Ctrl+s",
    "Hyper+s",
    "Ctrl+nope",
    "Ctrl",
    ["Mod+a", "nope"],
])
def test_KeyBinding_rejects_invalid_key_combinations(keys: str | list[str]) -> None:
    with pytest.raises(ValueError):
        KeyBinding(keys=keys)


@pytest.mark.parametrize("keys", [["g", "g"], ["Shift+g", "g"], ["G", "g"], ["+", "x"]])
def test_KeyBinding_rejects_sequences_starting_without_modifier(keys: list[str]) -> None:
    with pytest.raises(ValueError):
        KeyBinding(keys=keys)


def test_KeyboardShortcuts_platform_specific() -> None:
    assert KeyboardShortcuts(source=Div()).platform_specific is False
    assert KeyboardShortcuts(source=Div(), platform_specific=True).platform_specific is True
