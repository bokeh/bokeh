#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------
import sys
from subprocess import run
from typing import TypeAliasType

# Module under test
import bokeh._types as bt # isort:skip

#-----------------------------------------------------------------------------
# Tests
#-----------------------------------------------------------------------------

def test_aliases() -> None:
    aliases = {name for name, value in vars(bt).items() if isinstance(value, TypeAliasType)}
    assert {"NonNegative", "TextLike", "Datetime", "Color", "FontSize", "CoordinateLike"} <= aliases

def test_import_does_not_import_models() -> None:
    code = "import sys, bokeh._types; print('bokeh.models' in sys.modules)"
    result = run([sys.executable, "-c", code], capture_output=True, text=True, check=True)
    assert result.stdout.strip() == "False"

#-----------------------------------------------------------------------------
# Support
#-----------------------------------------------------------------------------
