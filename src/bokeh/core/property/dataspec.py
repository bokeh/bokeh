#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
""" Provide the DataSpec properties and helpers.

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

from copy import copy
from typing import (
    TYPE_CHECKING,
    Any,
    Never,
    Self,
    cast,
    overload,
)

from ... import _specs
from ...util.dataclasses import Unspecified
from ...util.serialization import convert_datetime_type, convert_timedelta_type
from .. import enums
from .bases import Property
from .color import ALPHA_DEFAULT_HELP, COLOR_DEFAULT_HELP, Color
from .datetime import Datetime, TimeDelta
from .descriptors import DataSpecPropertyDescriptor
from .either import Either
from .enum import Enum
from .exceptions import PropertyError, ValidationError
from .instance import Instance
from .nothing import Nothing
from .nullable import Nullable
from .primitive import (
    Bool,
    Float,
    Int,
    Null,
    String,
)
from .singletons import Undefined
from .string import Regex
from .struct import Optional, Struct
from .vectorization import (
    Expr,
    Field,
    Value,
    Vectorized,
)
from .visual import (
    CSS_LENGTH_RE,
    DashPattern,
    FontSize,
    HatchPatternType,
    MarkerType,
)

if TYPE_CHECKING:
    from ...core.has_props import HasProps
    from ...document.events import DocumentPatchedEvent
    from .bases import Init, TypeOrInst

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'AlphaSpec',
    'AngleSpec',
    'BoolSpec',
    'ColorSpec',
    'CoordinateSpec',
    'DashPatternSpec',
    'DataSpec',
    'DistanceSpec',
    'FloatSpec',
    'FontSizeSpec',
    'FontStyleSpec',
    'HatchPatternSpec',
    'IntSpec',
    'LineCapSpec',
    'LineJoinSpec',
    'MarkerSpec',
    'NumberSpec',
    'SizeSpec',
    'StringSpec',
    'TextAlignSpec',
    'TextBaselineSpec',
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class DataSpec[GetValue = Any, SetValue = GetValue, Units = Never](
        Either[_specs.SpecValue[GetValue, SetValue], _specs.SpecInput[SetValue, Units]]):
    """ Base class for properties that accept either a fixed value, or a
    string name that references a column in a
    :class:`~bokeh.models.sources.ColumnDataSource`.

    Many Bokeh models have properties that a user might want to set either
    to a single fixed value, or to have the property take values from some
    column in a data source. As a concrete example consider a glyph with
    an ``x`` property for location. We might want to set all the glyphs
    that get drawn to have the same location, say ``x=10``. It would be
    convenient to  just be able to write:

    .. code-block:: python

        glyph.x = 10

    Alternatively, maybe each glyph that gets drawn should have a
    different location, according to the "pressure" column of a data
    source. In this case we would like to be able to write:

    .. code-block:: python

        glyph.x = "pressure"

    Bokeh ``DataSpec`` properties (and subclasses) afford this ease of
    and consistency of expression. Ultimately, all ``DataSpec`` properties
    resolve to dictionary values, with either a ``"value"`` key, or a
    ``"field"`` key, depending on how it is set.

    For instance:

    .. code-block:: python

        glyph.x = 10          # => { 'value': 10 }

        glyph.x = "pressure"  # => { 'field': 'pressure' }

    When these underlying dictionary values are received in
    the browser, BokehJS knows how to interpret them and take the correct,
    expected action (i.e., draw the glyph at ``x=10``, or draw the glyph
    with ``x`` coordinates from the "pressure" column). In this way, both
    use-cases may be expressed easily in python, without having to handle
    anything differently, from the user perspective.

    It is worth noting that ``DataSpec`` properties can also be set directly
    with properly formed dictionary values:

    .. code-block:: python

        glyph.x = { 'value': 10 }         # same as glyph.x = 10

        glyph.x = { 'field': 'pressure' } # same as glyph.x = "pressure"

    Setting the property directly as a dict can be useful in certain
    situations. For instance some ``DataSpec`` subclasses also add a
    ``"units"`` key to the dictionary. This key is often set automatically,
    but the dictionary format provides a direct mechanism to override as
    necessary. Additionally, ``DataSpec`` can have a ``"transform"`` key,
    that specifies a client-side transform that should be applied to any
    fixed or field values before they are uses. As an example, you might want
    to apply a ``Jitter`` transform to the ``x`` values:

    .. code-block:: python

        glyph.x = { 'value': 10, 'transform': Jitter(width=0.4) }

    Note that ``DataSpec`` is not normally useful on its own. Typically,
    a model will define properties using one of the subclasses such
    as :class:`~bokeh.core.properties.NumberSpec` or
    :class:`~bokeh.core.properties.ColorSpec`. For example, a Bokeh
    model with ``x``, ``y`` and ``color`` properties that can handle
    fixed values or columns automatically might look like:

    .. code-block:: python

        class SomeModel(Model):

            x = NumberSpec(default=0, help="docs for x")

            y = NumberSpec(default=0, help="docs for y")

            color = ColorSpec(help="docs for color") # defaults to None

    Type parameters:

    ``GetValue``
        The type of literal values of this property, e.g. ``float``.

    ``SetValue``
        The type of literal values that can be assigned to this property,
        e.g. ``float | datetime``. Defaults to ``GetValue``.

    ``Units``
        The type of units that can be given in assigned values, e.g.
        ``AngleUnitsType``. Defaults to ``Never``, i.e. no units.

    """

    _units_enum: Any | None = None

    # Infer GetValue = SetValue from ``value_type`` when constructing data specs
    # directly, e.g. DataSpec(Float, default=0). Subclasses use the second overload.
    @overload
    def __init__[T](self: DataSpec[T, T], value_type: TypeOrInst[Property[T, Any]], default: Init[_specs.SpecInput[T]], *, help: str | None = ...) -> None: ...
    @overload
    def __init__(self, value_type: TypeOrInst[Property[Any]], default: Init[_specs.SpecInput[SetValue, Units]], *, help: str | None = ...) -> None: ...  # pyright: ignore[reportInvalidTypeVarUse]
    def __init__(self, value_type: TypeOrInst[Property[Any]], default: Init[Any], *, help: str | None = None) -> None:
        super().__init__(
            String,
            value_type,
            Instance(Value),
            Instance(Field),
            Instance(Expr),
            Struct(
                value=value_type,
                transform=Optional(Instance("bokeh.models.transforms.Transform")),
            ),
            Struct(
                field=String,
                transform=Optional(Instance("bokeh.models.transforms.Transform")),
            ),
            Struct(
                expr=Instance("bokeh.models.expressions.Expression"),
                transform=Optional(Instance("bokeh.models.transforms.Transform")),
            ),
            default=default,
            help=help,
        )
        self.value_type: Property[Any] = self._validate_type_param(value_type)
        self.accepts(Instance("bokeh.models.expressions.Expression"), lambda obj: Expr(obj))

    if TYPE_CHECKING:
        # Narrow descriptors of data specs (see Property.__get__()).
        @overload
        def __get__(self, obj: HasProps, owner: type[HasProps] | None) -> _specs.SpecValue[GetValue, SetValue]: ...
        @overload
        def __get__(self, obj: None, owner: type[HasProps] | None) -> DataSpecPropertyDescriptor[
            _specs.SpecValue[GetValue, SetValue], _specs.SpecInput[SetValue, Units]]: ...
        @overload
        def __get__(self, obj: object, owner: type[object] | None) -> Self: ...
        def __get__(self, obj: object, owner: type[object] | None) -> Any: ...

    def transform(self, value: Any) -> Any:
        if isinstance(value, dict):
            if "value" in value:
                return Value(**value)
            if "field" in value:
                return Field(**value)
            if "expr" in value:
                return Expr(**value)

        return super().transform(value)

    def make_descriptor(self, name: str) -> DataSpecPropertyDescriptor[_specs.SpecValue[GetValue, SetValue], _specs.SpecInput[SetValue, Units]]:
        """Return the descriptor used to delegate access to this DataSpec.

        Args:
            name (str) : the name of the property these descriptors are for

        Returns:
            DataSpecPropertyDescriptor
        """
        return DataSpecPropertyDescriptor(name, self)

    def to_serializable(self, obj: HasProps, name: str, val: Any) -> Vectorized:
        # Check for spec type value
        try:
            self.value_type.replace(String, Nothing()).validate(val, False)
            val = Value(val)
        except PropertyError:
            pass

        # Check for data source field name
        if isinstance(val, str):
            val = Field(val)

        if self._units_enum is not None and val.units is Unspecified:
            units_descriptor = obj.lookup(f"{name}_units")
            units = units_descriptor.get_value(obj)
            if units != units_descriptor.property._default:
                val = copy(val)
                val.units = units

        return val

class BoolSpec(DataSpec[_specs.BoolVal, _specs.BoolVal]):
    def __init__(self, default: Init[_specs.BoolSpec], *, help: str | None = None) -> None:
        super().__init__(Bool, default=default, help=help)

class IntSpec(DataSpec[_specs.IntVal, _specs.IntVal]):
    def __init__(self, default: Init[_specs.IntSpec], *, help: str | None = None) -> None:
        super().__init__(Int, default=default, help=help)

class FloatSpec(DataSpec[_specs.FloatVal, _specs.FloatVal]):
    def __init__(self, default: Init[_specs.FloatSpec], *, help: str | None = None) -> None:
        super().__init__(Float, default=default, help=help)

class NumberSpec[GetValue = float, SetValue = _specs.NumberVal, Units = Never](DataSpec[GetValue, SetValue, Units]):
    """ A |DataSpec| property that accepts numeric, datetime, and timedelta fixed values.

    Date and datetime values are converted to milliseconds since the epoch.
    Timedelta values are converted to milliseconds.

    .. code-block:: python

        m.location = 10.3  # value

        m.location = "foo" # field

    """

    # Use default type parameters when constructing number specs directly, e.g.
    # NumberSpec(default=0) is NumberSpec[float, NumberVal] and not NumberSpec[float, int].
    # Subclasses with other type parameters use the second overload.
    @overload
    def __init__(self: NumberSpec[float, _specs.NumberVal, Never], default: Init[_specs.NumberSpec] = ..., *, help: str | None = ...) -> None: ...
    @overload
    def __init__(self, default: Init[_specs.SpecInput[SetValue, Units]] = ..., *, help: str | None = ...) -> None: ...
    def __init__(self, default: Init[Any] = Undefined, *, help: str | None = None) -> None:
        super().__init__(Float, default=default, help=help)
        # Values of numeric specs are floats, though their GetValue can also be nullable.
        number_spec = cast("NumberSpec[float, Any, Any]", self)
        number_spec.accepts(TimeDelta, convert_timedelta_type)
        number_spec.accepts(Datetime, convert_datetime_type)

class AlphaSpec(FloatSpec):

    def __init__(self, default: Init[_specs.AlphaSpec] = 1.0, *, help: str | None = None) -> None:
        help = f"{help or ''}\n{ALPHA_DEFAULT_HELP}"
        super().__init__(default=default, help=help)

class NullStringSpec(DataSpec[_specs.NullStringVal, _specs.NullStringVal]):
    def __init__(self, default: Init[_specs.NullStringSpec] = None, *, help: str | None = None) -> None:
        super().__init__(Nullable(String), default=default, help=help)

class StringSpec(DataSpec[_specs.StringVal, _specs.StringVal]):
    """ A |DataSpec| property that accepts string fixed values.

    Because acceptable fixed values and field names are both strings, it can
    be necessary explicitly to disambiguate these possibilities. By default,
    string values are interpreted as fields, but you can use the |value| function
    to specify that a string is interpreted as a value:

    .. code-block:: python

        m.title = value("foo") # value

        m.title = "foo"        # field

    """
    def __init__(self, default: Init[_specs.StringSpec], *, help: str | None = None) -> None:
        super().__init__(String, default=default, help=help)

class FontSizeSpec(DataSpec[_specs.FontSizeVal, _specs.FontSizeVal]):
    """ A |DataSpec| property that accepts font-size fixed values.

    The ``FontSizeSpec`` property attempts to first interpret string values as
    font sizes (i.e. valid CSS length values). Otherwise, string values are
    interpreted as field names. For example:

    .. code-block:: python

        m.font_size = "13px"  # value

        m.font_size = "1.5em" # value

        m.font_size = "foo"   # field

    A full list of all valid CSS length units can be found here:

    https://drafts.csswg.org/css-values/#lengths

    """

    def __init__(self, default: Init[_specs.FontSizeSpec], *, help: str | None = None) -> None:
        super().__init__(FontSize, default=default, help=help)

    def validate(self, value: Any, detail: bool = True) -> None:
        # We want to preserve existing semantics and be a little more restrictive. This
        # validations makes m.font_size = "" or m.font_size = "6" an error
        super().validate(value, detail)

        if isinstance(value, str):
            if len(value) == 0 or (value[0].isdigit() and not CSS_LENGTH_RE.match(value)):
                msg = "" if not detail else f"{value!r} is not a valid font size value"
                raise ValidationError(msg)

class FontStyleSpec(DataSpec[_specs.FontStyleVal, _specs.FontStyleVal]):
    def __init__(self, default: Init[_specs.FontStyleSpec], *, help: str | None = None) -> None:
        super().__init__(Enum(enums.FontStyle), default=default, help=help)

class TextAlignSpec(DataSpec[_specs.TextAlignVal, _specs.TextAlignVal]):
    def __init__(self, default: Init[_specs.TextAlignSpec], *, help: str | None = None) -> None:
        super().__init__(Enum(enums.TextAlign), default=default, help=help)

class TextBaselineSpec(DataSpec[_specs.TextBaselineVal, _specs.TextBaselineVal]):
    def __init__(self, default: Init[_specs.TextBaselineSpec], *, help: str | None = None) -> None:
        super().__init__(Enum(enums.TextBaseline), default=default, help=help)

class LineJoinSpec(DataSpec[_specs.LineJoinVal, _specs.LineJoinVal]):
    def __init__(self, default: Init[_specs.LineJoinSpec], *, help: str | None = None) -> None:
        super().__init__(Enum(enums.LineJoin), default=default, help=help)

class LineCapSpec(DataSpec[_specs.LineCapVal, _specs.LineCapVal]):
    def __init__(self, default: Init[_specs.LineCapSpec], *, help: str | None = None) -> None:
        super().__init__(Enum(enums.LineCap), default=default, help=help)

class DashPatternSpec(DataSpec[_specs.DashPatternVal, _specs.DashPatternVal]):
    def __init__(self, default: Init[_specs.DashPatternSpec], *, help: str | None = None) -> None:
        super().__init__(DashPattern, default=default, help=help)

class HatchPatternSpec(DataSpec[_specs.HatchPatternVal, _specs.HatchPatternVal]):
    """ A |DataSpec| property that accepts hatch pattern types as fixed values.

    The ``HatchPatternSpec`` property attempts to first interpret string values
    as hatch pattern types. Otherwise, string values are interpreted as field
    names. For example:

    .. code-block:: python

        m.font_size = "."    # value

        m.font_size = "ring" # value

        m.font_size = "foo"  # field

    """

    def __init__(self, default: Init[_specs.HatchPatternSpec], *, help: str | None = None) -> None:
        super().__init__(Nullable(HatchPatternType), default=default, help=help)

class MarkerSpec(DataSpec[_specs.MarkerVal, _specs.MarkerVal]):
    """ A |DataSpec| property that accepts marker types as fixed values.

    The ``MarkerSpec`` property attempts to first interpret string values as
    marker types. Otherwise, string values are interpreted as field names.
    For example:

    .. code-block:: python

        m.font_size = "circle" # value

        m.font_size = "square" # value

        m.font_size = "foo"    # field

    """

    def __init__(self, default: Init[_specs.MarkerSpec], *, help: str | None = None) -> None:
        super().__init__(Either(MarkerType, Regex("^@.*$")), default=default, help=help)

class AngleSpec(NumberSpec[_specs.AngleVal, _specs.AngleVal, enums.AngleUnitsType]):
    """A |DataSpec| property that accepts numeric values with angle units.

    Acceptable values for units are ``"deg"``, ``"rad"``, ``"grad"`` and ``"turn"``.
    A property named ``foo`` must be accompanied by ``foo_units = AngleUnits``.

    """

    _units_alias = "AngleUnits"
    _units_enum = enums.AngleUnits

class CoordinateSpec(NumberSpec[float, _specs.CoordinateVal, enums.CoordinateUnitsType]):
    """A |DataSpec| property that accepts numeric values with coordinate units.

    Acceptable values for units are ``"canvas"``, ``"screen"`` and ``"data"``.
    A property named ``foo`` must be accompanied by ``foo_units = CoordinateUnits``.

    """

    _units_alias = "CoordinateUnits"
    _units_enum = enums.CoordinateUnits

class DistanceSpec[GetValue = float, SetValue = _specs.DistanceVal](NumberSpec[GetValue, SetValue, enums.SpatialUnitsType]):
    """ A |DataSpec| property that accepts numeric fixed values or strings
    that refer to columns in a :class:`~bokeh.models.sources.ColumnDataSource`.
    Acceptable values for units are ``"screen"`` and ``"data"``.
    A property named ``foo`` must be accompanied by ``foo_units = SpatialUnits``.

    """

    _units_alias = "SpatialUnits"
    _units_enum = enums.SpatialUnits

    # See NumberSpec.__init__().
    @overload
    def __init__(self: DistanceSpec[float, _specs.DistanceVal], default: Init[_specs.DistanceSpec] = ..., *, help: str | None = ...) -> None: ...
    @overload
    def __init__(self, default: Init[_specs.SpecInput[SetValue, enums.SpatialUnitsType]] = ..., *, help: str | None = ...) -> None: ...
    def __init__(self, default: Init[Any] = Undefined, *, help: str | None = None) -> None:
        super().__init__(default=default, help=help)

    def prepare_value(self, owner: HasProps | type[HasProps], name: str, value: Any, *, hint: DocumentPatchedEvent | None = None) -> Any:
        try:
            if value < 0:
                raise ValueError("Distances must be positive!")
        except TypeError:
            pass
        return super().prepare_value(owner, name, value, hint=hint)

class NullDistanceSpec(DistanceSpec[float | None, _specs.NullDistanceVal]):

    def __init__(self, default: Init[_specs.NullDistanceSpec] = None, *, help: str | None = None) -> None:
        super().__init__(default=default, help=help)
        self.value_type = Nullable(Float)
        self._type_params = [Null(), *self._type_params]

    def prepare_value(self, owner: HasProps | type[HasProps], name: str, value: Any, *, hint: DocumentPatchedEvent | None = None) -> Any:
        try:
            if value is not None and value < 0:
                raise ValueError("Distances must be positive or None!")
        except TypeError:
            pass
        return super().prepare_value(owner, name, value, hint=hint)

class SizeSpec(NumberSpec[float, _specs.SizeVal]):
    """ A |DataSpec| property that accepts non-negative numeric fixed values
    for size values or strings that refer to columns in a
    :class:`~bokeh.models.sources.ColumnDataSource`.
    """

    def prepare_value(self, owner: HasProps | type[HasProps], name: str, value: Any, *, hint: DocumentPatchedEvent | None = None) -> Any:
        try:
            if value < 0:
                raise ValueError("Screen sizes must be positive")
        except TypeError:
            pass
        return super().prepare_value(owner, name, value, hint=hint)

class ColorSpec(DataSpec[_specs.ColorVal, _specs.ColorVal]):
    """ A |DataSpec| property that accepts |Color| fixed values.

    The ``ColorSpec`` property attempts to first interpret string values as
    colors. Otherwise, string values are interpreted as field names. For
    example:

    .. code-block:: python

        m.color = "#a4225f"   # value (hex color string)

        m.color = "firebrick" # value (named CSS color string)

        m.color = "foo"       # field (named "foo")

    This automatic interpretation can be override using the dict format
    directly, or by using the |field| function:

    .. code-block:: python

        m.color = { "field": "firebrick" } # field (named "firebrick")

        m.color = field("firebrick")       # field (named "firebrick")

    """

    def __init__(self, default: Init[_specs.ColorSpec], *, help: str | None = None) -> None:
        help = f"{help or ''}\n{COLOR_DEFAULT_HELP}"
        super().__init__(Nullable(Color), default=default, help=help)

    @classmethod
    def isconst(cls, val: Any) -> bool:
        """ Whether the value is a string color literal.

        Checks for a well-formed hexadecimal color value or a named color.

        Args:
            val (str) : the value to check

        Returns:
            True, if the value is a string color literal

        """
        return isinstance(val, str) and \
               ((len(val) == 7 and val[0] == "#") or val in enums.NamedColor)

    @classmethod
    def is_color_tuple_shape(cls, val: Any) -> bool:
        """ Whether the value is the correct shape to be a color tuple

        Checks for a 3 or 4-tuple of numbers

        Args:
            val (str) : the value to check

        Returns:
            True, if the value could be a color tuple

        """
        return isinstance(val, tuple) and len(val) in (3, 4) and all(isinstance(v, (float, int)) for v in val)

    def prepare_value(self, owner: HasProps | type[HasProps], name: str, value: Any, *, hint: DocumentPatchedEvent | None = None) -> Any:
        # Some explanation is in order. We want to accept tuples like
        # (12.0, 100.0, 52.0) i.e. that have "float" byte values. The
        # ColorSpec has a transform to adapt values like this to tuples
        # of integers, but Property validation happens before the
        # transform step, so values like that will fail Color validation
        # at this point, since Color is very strict about only accepting
        # tuples of (integer) bytes. This conditions tuple values to only
        # have integer RGB components
        if self.is_color_tuple_shape(value):
            value = tuple(int(v) if i < 3 else v for i, v in enumerate(value))
        return super().prepare_value(owner, name, value, hint=hint)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
