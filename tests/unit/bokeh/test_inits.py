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
from importlib.util import find_spec
from typing import get_type_hints, is_typeddict

import pytest

# Module under test
import bokeh.inits as bi # isort:skip

#-----------------------------------------------------------------------------
# Tests
#-----------------------------------------------------------------------------

@pytest.mark.parametrize("name", bi.__all__)
def test_typed_dicts_have_resolvable_type_hints(name: str) -> None:
    typed_dict = getattr(bi, name)
    assert is_typeddict(typed_dict)
    try:
        get_type_hints(typed_dict)
    except NameError:
        # Types from optional dependencies (e.g. pandas) resolve only if they are installed.
        if find_spec("pandas") is None:
            pytest.skip("pandas is not installed")
        raise

def test_typed_dicts_inherit_properties() -> None:
    assert {"name", "tags", "syncable"} <= bi.ModelInit.__optional_keys__
    assert {"name", "source_scale", "target_scale"} <= bi.CompositeScaleInit.__optional_keys__
    assert bi.CompositeScaleInit.__required_keys__ == frozenset()

#-----------------------------------------------------------------------------
# Support
#-----------------------------------------------------------------------------
