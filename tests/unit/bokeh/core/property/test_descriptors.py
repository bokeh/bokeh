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
import gc
import typing as tp
from dataclasses import dataclass
from types import SimpleNamespace
from unittest.mock import (
    ANY,
    MagicMock,
    call,
    patch,
)

import pytest

from bokeh.core.properties import (
    Alias,
    Any,
    DeprecatedAlias,
    Int,
    List,
    Nullable,
    Readonly,
    Required,
)
from bokeh.document import Document
from bokeh.model import Model
from bokeh.models import Div
from bokeh.plotting import figure
from tests.support.util.api import verify_all

# Module under test
import bokeh.core.property.descriptors as bcpd # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

ALL = (
    'AliasPropertyDescriptor',
    'ColumnDataPropertyDescriptor',
    'DataSpecPropertyDescriptor',
    'DeprecatedAliasPropertyDescriptor',
    'PropertyDescriptor',
    'UnsetValueError',
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------
class Foo:
    def prepare_value(self, owner, name, value):
        return value

class Test_PropertyDescriptor:

    def test___init__(self) -> None:
        class Foo:
            '''doc'''
            pass
        f = Foo()
        d = bcpd.PropertyDescriptor("foo", f)
        assert d.name == "foo"
        assert d.property == f
        assert d.__doc__ == f.__doc__

    def test___str__(self) -> None:
        f = Foo()
        d = bcpd.PropertyDescriptor("foo", f)
        assert str(d) == str(f)

    @patch('bokeh.core.property.descriptors.PropertyDescriptor._get')
    @patch('bokeh.core.property.descriptors.PropertyDescriptor._set')
    def test_set_from_json(self, mock_set: MagicMock, mock_get: MagicMock) -> None:
        f = Foo()
        d = bcpd.PropertyDescriptor("foo", f)
        d.set_from_json(f, "bar")
        assert mock_get.mock_calls == [call(f)]
        assert mock_set.mock_calls == [call(f, mock_get(), 'bar', setter=None)]

    def test___get__improper(self) -> None:
        f = Foo()
        d = bcpd.PropertyDescriptor("foo", f)
        with pytest.raises(ValueError) as e:
            d.__get__(None, None)
        assert str(e.value).endswith("both 'obj' and 'owner' are None, don't know what to do")

    def test___set__improper(self) -> None:
        f = Foo()
        d = bcpd.PropertyDescriptor("foo", f)
        with pytest.raises(RuntimeError) as e:
            d.__set__("junk", None)
        assert str(e.value).endswith("Cannot set a property value 'foo' on a str instance before HasProps.__init__")

    def test___delete__(self) -> None:
        class Foo(Model):
            foo = Nullable(Int())
            bar = List(Int, default=[10])
            baz = Int(default=20)
            quux = List(Int, default=[30])
        f = Foo()
        f.foo
        bar_default = f.bar
        f.baz
        f.quux

        calls: list[str] = []

        def cb(attr: str, old: tp.Any, new: tp.Any) -> None:
            calls.append(attr)

        for name in ['foo', 'bar', 'baz', 'quux']:
            f.on_change(name, cb)

        assert f._property_values == {}
        assert f._materialized_defaults == dict(
            bar=[10],
            quux=[30],
        )

        del f.foo
        assert f._property_values == {}
        assert f._materialized_defaults == dict(
            bar=[10],
            quux=[30],
        )
        assert calls == []

        f.baz = 50

        assert f.baz == 50
        assert f._materialized_defaults == dict(
            bar=[10],
            quux=[30],
        )
        assert calls == ['baz']

        del f.baz
        assert f.baz == 20
        assert f._materialized_defaults == dict(
            bar=[10],
            quux=[30],
        )
        assert calls == ['baz', 'baz']

        del f.bar
        assert f._property_values == {}
        assert f._materialized_defaults == dict(
            quux=[30],
        )
        assert calls == ['baz', 'baz']

        bar_default.append(70)
        assert calls == ['baz', 'baz']

        f.bar = [60]
        assert f.bar == [60]
        assert f._materialized_defaults == dict(
            quux=[30],
        )
        assert calls == ['baz', 'baz', 'bar']

        del f.bar
        assert f.bar == [10]
        assert f._materialized_defaults == dict(
            bar=[10],
            quux=[30],
        )
        assert calls == ['baz', 'baz', 'bar', 'bar']

        del f.quux
        assert f._materialized_defaults == dict(
            bar=[10],
        )
        assert calls == ['baz', 'baz', 'bar', 'bar']

    def test___delete___resets_materialized_callable_default(self) -> None:
        calls = 0

        def default() -> object:
            nonlocal calls
            calls += 1
            return object()

        class Foo(Model):
            value = Any(default=default)

        f = Foo()
        first = f.value

        del f.value

        assert "value" not in f._materialized_defaults
        assert f.value is not first
        assert calls == 2

    def test___delete___retains_new_materialized_default(self) -> None:
        defaults: list[list[int]] = []

        def default() -> list[int]:
            value: list[int] = []
            defaults.append(value)
            return value

        class Foo(Model):
            values = List(Int, default=default)

        f = Foo(values=[10])
        observed: list[list[int]] = []
        f.on_change("values", lambda attr, old, new: observed.append(new))
        initial_default_count = len(defaults)

        del f.values

        assert len(defaults) == initial_default_count + 1
        assert observed == [f.values]
        assert observed[0] is f.values

    def test___delete___readonly(self) -> None:
        class Foo(Model):
            value = Readonly(Int, default=10)

        f = Foo()

        with pytest.raises(RuntimeError, match=r"Foo\.value is a readonly property"):
            del f.value

    def test___delete___required_is_atomic(self) -> None:
        class Foo(Model):
            value = Required(Int)

        f = Foo(value=10)

        with pytest.raises(bcpd.UnsetValueError, match="doesn't have a default"):
            del f.value

        assert f.value == 10
        assert f._property_values == {"value": 10}

    def test_explicit_default_survives_theme_12658(self) -> None:
        doc = Document()
        doc.theme = "dark_minimal"

        p = figure()
        p.line([1, 2, 3], [1, 2, 3])
        p.grid.grid_line_alpha = 1.0

        doc.add_root(p)

        assert p.xgrid.grid_line_alpha == 1.0
        assert p.xgrid.properties_with_values(include_defaults=False)["grid_line_alpha"] == 1.0

    def test_explicit_default_recorded_without_change_event_12658(self) -> None:
        class Foo(Model):
            value = Int(default=10)

        f = Foo()
        calls: list[tuple[str, tp.Any, tp.Any]] = []
        f.on_change("value", lambda attr, old, new: calls.append((attr, old, new)))

        f.value = 10

        assert f._property_values == {"value": 10}
        assert calls == []

    def test_explicit_default_container_unregisters_previous_default_12658(self) -> None:
        class Foo(Model):
            values = List(Int, default=[1, 2])

        f = Foo()
        default_values = f.values
        calls: list[str] = []
        f.on_change("values", lambda attr, old, new: calls.append(attr))

        f.values = [1, 2]
        default_values.append(3)

        assert f.values == [1, 2]
        assert f._property_values == {"values": [1, 2]}
        assert calls == []

    def test_class_default(self) -> None:
        result = {}
        class Foo:
            def themed_default(*args, **kw):
                result['called'] = True
        f = Foo()
        f.readonly = "stuff"
        d = bcpd.PropertyDescriptor("foo", f)
        d.class_default(d)
        assert result['called']

    def test_serialized(self) -> None:
        class Foo:
            pass

        f = Foo()
        f.serialized = "stuff"
        d = bcpd.PropertyDescriptor("foo", f)
        assert d.serialized == "stuff"

    def test_readonly(self) -> None:
        class Foo:
            pass

        f = Foo()
        f.readonly = "stuff"
        d = bcpd.PropertyDescriptor("foo", f)
        assert d.readonly == "stuff"

    def test_has_ref(self) -> None:
        class Foo:
            pass

        f = Foo()
        f.has_ref = "stuff"
        d = bcpd.PropertyDescriptor("foo", f)
        assert d.has_ref == "stuff"

    @patch('bokeh.core.property.descriptors.PropertyDescriptor._trigger')
    def test__trigger(self, mock_trigger: MagicMock) -> None:
        class Foo:
            _property_values = dict(foo=10, bar=20)

        class Match:
            def matches(*args, **kw): return True

        class NoMatch:
            def matches(*args, **kw): return False
        m = Match()
        nm = NoMatch()
        d1 = bcpd.PropertyDescriptor("foo", m)
        d2 = bcpd.PropertyDescriptor("bar", nm)

        d1.trigger_if_changed(Foo, "junk")
        assert not mock_trigger.called

        d2.trigger_if_changed(Foo, "junk")
        assert mock_trigger.called


class Test_AliasDescriptor:
    def test___init__(self) -> None:
        f = Alias("bar")
        d = bcpd.AliasPropertyDescriptor("foo", f)
        assert d.name == "foo"
        assert d.aliased_name == "bar"
        assert d.property == f
        assert d.__doc__ == "This is a compatibility alias for the 'bar' property."

    def test_values(self) -> None:
        class Some(Model):
            p0 = Int(default=17)
            p1 = Alias("p0")

        obj = Some()

        assert Some.lookup("p1").instance_default(obj) == 17
        assert obj.p0 == 17
        assert obj.p1 == 17

        obj.p0 = 18
        assert obj.p0 == 18
        assert obj.p1 == 18

        obj.p1 = 19
        assert obj.p0 == 19
        assert obj.p1 == 19

class Test_DeprecatedAliasDescriptor:
    def test___init__(self) -> None:
        f = DeprecatedAlias("bar", since=(3, 1, 0))
        d = bcpd.DeprecatedAliasPropertyDescriptor("foo", f)
        assert d.name == "foo"
        assert d.aliased_name == "bar"
        assert d.property == f
        assert d.__doc__ == """\
This is a backwards compatibility alias for the 'bar' property.

.. note::
    Property 'foo' was deprecated in Bokeh 3.1.0 and will be removed
    in the future. Update your code to use 'bar' instead.
"""

    @patch("warnings.warn")
    def test_warns(self, mock_warn: MagicMock) -> None:
        class Some(Model):
            p0 = Int(default=17)
            p1 = DeprecatedAlias("p0", since=(3, 1, 0))

        obj = Some()

        assert obj.p0 == 17
        assert not mock_warn.called

        assert obj.p1 == 17
        mock_warn.assert_called_once_with(
            "'p1' was deprecated in Bokeh 3.1.0 and will be removed, use 'p0' instead.",
            DeprecationWarning,
            skip_file_prefixes=ANY,
        )
        mock_warn.reset_mock()

        obj.p0 = 18
        assert not mock_warn.called

        obj.p1 = 19
        mock_warn.assert_called_once_with(
            "'p1' was deprecated in Bokeh 3.1.0 and will be removed, use 'p0' instead.",
            DeprecationWarning,
            skip_file_prefixes=ANY,
        )
        mock_warn.reset_mock()

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

@dataclass
class _Pair:
    first: tp.Any
    second: tp.Any

class _Unvisited(list[tp.Any]):
    def __iter__(self) -> tp.Iterator[tp.Any]:
        raise AssertionError("visited after the model was found")

class Test__value_has_ref:

    def _cases(self) -> list[tuple[tp.Any, bool]]:
        cyclic: list[tp.Any] = [1]
        cyclic.append(cyclic)
        shared = [1, 2]
        return [
            (1, False),
            ("a", False),
            (None, False),
            (Div(), True),
            ([1, [2, (3, {4})]], False),
            ([1, [2, (3, Div())]], True),
            ({"a": [1, 2]}, False),
            ({"a": [1, Div()]}, True),
            ({Div(): 1}, True),
            (SimpleNamespace(a=1, b=[2]), False),
            (SimpleNamespace(a=1, b=[Div()]), True),
            (_Pair(1, [2]), False),
            (_Pair(1, {"x": Div()}), True),
            (_Pair, False),
            (cyclic, False),
            ([shared, shared, Div()], True),
        ]

    def test_result(self) -> None:
        for value, expected in self._cases():
            assert bcpd._value_has_ref(value) is expected, value

    def test_stops_at_first_model(self) -> None:
        assert bcpd._value_has_ref([Div(), _Unvisited()]) is True
        assert bcpd._value_has_ref({"a": Div(), "b": _Unvisited()}) is True
        assert bcpd._value_has_ref(_Pair([Div()], _Unvisited())) is True
        pair = _Pair(Div(), 1)
        del pair.second
        assert bcpd._value_has_ref(pair) is True

    def test_leaves_no_garbage(self) -> None:
        cases = self._cases()
        gc.collect()
        gc.disable()
        try:
            for value, _ in cases:
                bcpd._value_has_ref(value)
            assert gc.collect() == 0
        finally:
            gc.enable()

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------

Test___all__ = verify_all(bcpd, ALL)
