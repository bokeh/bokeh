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
from bokeh.models import KeyBinding


@pytest.mark.parametrize("keys", ["g", ["g"], ["Ctrl+a", "p"], ["Alt+g", "g", "h"], ["Meta+g", "G"], ["Ctrl++", "x"]])
def test_KeyBinding_accepts_keys(keys: str | list[str]) -> None:
    assert KeyBinding(keys=keys).keys == keys


@pytest.mark.parametrize("keys", [["g", "g"], ["Shift+g", "g"], ["G", "g"], ["+", "x"]])
def test_KeyBinding_rejects_sequences_starting_without_modifier(keys: list[str]) -> None:
    with pytest.raises(ValueError):
        KeyBinding(keys=keys)
