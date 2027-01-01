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
from typing import Any

import pytest

from bokeh.core.has_props import HasProps
from bokeh.core.properties import (
    Bool,
    Dict,
    Int,
    Interval,
    List,
    Regex,
    String,
)
from bokeh.core.property.bases import Property
from bokeh.core.property.wrappers import PropertyValueDict, PropertyValueList
from tests.support.util.api import verify_all

from _util_property import _TestHasProps, _TestModel

# Module under test
import bokeh.core.property.either as bcpe # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

ALL = (
    'Either',
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------


class Test_Either:
    def test_init(self) -> None:
        with pytest.raises(TypeError):
            bcpe.Either() # type: ignore

    def test_valid(self) -> None:
        prop = bcpe.Either(Interval(Int, 0, 100), Regex("^x*$"), List(Int))

        assert prop.is_valid(0)
        assert prop.is_valid(1)

        assert prop.is_valid("")
        assert prop.is_valid("xxx")
        assert prop.is_valid([])
        assert prop.is_valid([1, 2, 3])
        assert prop.is_valid(100)

    def test_invalid(self) -> None:
        prop = bcpe.Either(Interval(Int, 0, 100), Regex("^x*$"), List(Int))

        assert not prop.is_valid(None)

        assert not prop.is_valid(False)
        assert not prop.is_valid(True)

        assert not prop.is_valid(0.0)
        assert not prop.is_valid(1.0)
        assert not prop.is_valid(1.0+1.0j)

        assert not prop.is_valid(())
        assert not prop.is_valid({})
        assert not prop.is_valid(_TestHasProps())
        assert not prop.is_valid(_TestModel())

        assert not prop.is_valid(-100)

        assert not prop.is_valid("yyy")

        assert not prop.is_valid([1, 2, ""])

    def test_has_ref(self) -> None:
        prop = bcpe.Either(Int, Int)
        assert not prop.has_ref

    def test_str(self) -> None:
        prop = bcpe.Either(Int, Int)
        assert str(prop) == "Either(Int, Int)"

    def test_wrap(self) -> None:
        prop = bcpe.Either(List(Int), Dict(String, Int))
        wrapped = prop.wrap([10, 20])
        assert isinstance(wrapped, PropertyValueList)
        assert prop.wrap(wrapped) is wrapped

        wrapped = prop.wrap({"foo": 10})
        assert isinstance(wrapped, PropertyValueDict)
        assert prop.wrap(wrapped) is wrapped

    def test_matches_requires_same_type_param(self) -> None:
        prop = bcpe.Either(Int, Bool)
        assert prop.matches(1, 1)
        assert not prop.matches(1, True)
        assert not prop.matches(True, 1)
        assert prop.matches(True, True)

    def test_matches_short_circuits_unequal_values(self) -> None:
        class FailingProperty(Property[Any]):
            def validate(self, value: Any, detail: bool = True) -> None:
                raise AssertionError("should not validate unequal values")

        prop = bcpe.Either(FailingProperty, Int)
        assert not prop.matches(1, "foo")
        assert not prop.matches((0, 10), (0, 20))

    def test_preserves_value_type(self) -> None:
        class Model(HasProps):
            value = bcpe.Either(Int, Bool, default=True)

        model = Model()
        model.value = 1
        assert model.value == 1
        assert type(model.value) is int

        model.value = False
        assert model.value is False

        model = Model(value=1)
        assert model.value == 1
        assert type(model.value) is int

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------

Test___all__ = verify_all(bcpe, ALL)
