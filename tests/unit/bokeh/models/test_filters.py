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

# Module under test
import bokeh.models.filters as bmf # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

def test_Filter_set_operators() -> None:
    f0 = ~bmf.BooleanFilter()
    assert isinstance(f0, bmf.InversionFilter)

    f1 = bmf.BooleanFilter() & bmf.IndexFilter()
    assert isinstance(f1, bmf.IntersectionFilter)
    assert len(f1.operands) == 2

    f2 = bmf.BooleanFilter() | bmf.IndexFilter()
    assert isinstance(f2, bmf.UnionFilter)
    assert len(f2.operands) == 2

    f3 = bmf.BooleanFilter() - bmf.IndexFilter()
    assert isinstance(f3, bmf.DifferenceFilter)
    assert len(f3.operands) == 2

    f4 = bmf.BooleanFilter() ^ bmf.IndexFilter()
    assert isinstance(f4, bmf.SymmetricDifferenceFilter)
    assert len(f4.operands) == 2

def test_GroupFilter_all_value() -> None:
    f0 = bmf.GroupFilter("region", "North")
    assert f0.all_value is None

    f1 = bmf.GroupFilter(field_name="region", group="All", all_value="All")
    assert f1.group == f1.all_value == "All"

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
