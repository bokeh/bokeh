#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
""" Provide base classes for the Bokeh property system.

.. note::
    These classes form part of the very low-level machinery that implements
    the Bokeh model and property system. It is unlikely that any of these
    classes or their methods will be applicable to any standard usage or to
    anyone who is not directly developing on Bokeh's own infrastructure.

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

from collections.abc import Mapping
from contextvars import ContextVar
from copy import copy
from typing import (
    TYPE_CHECKING,
    Any,
    Callable,
    ClassVar,
    Self,
    cast,
    overload,
)

from ...util.dependencies import uses_pandas
from ._sphinx import property_link, register_type_link, type_link
from .descriptors import AliasPropertyDescriptor, PropertyDescriptor
from .exceptions import PropertyError, ValidationError
from .singletons import (
    Undefined,
    UndefinedType,
    _NotGiven,
    _NotGivenType,
)

if TYPE_CHECKING:
    import numpy.typing as npt

    from ...document.events import DocumentPatchedEvent
    from ..has_props import HasProps

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'ContainerProperty',
    'PrimitiveProperty',
    'Property',
    'validation_on',
)

_validation_default: bool = True
_validation_override: ContextVar[bool | None] = ContextVar("property_validation", default=None)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

type TypeOrInst[T] = type[T] | T

# Callable defaults (e.g. ``lambda: []`` or ``InstanceDefault(Model)``) are
# evaluated for every instance of a model.
type Init[T] = T | Callable[[], T] | UndefinedType | _NotGivenType

type ModelInit[T] = T | _NotGivenType

# An alternative type accepted by a property and its converter (see Property.accepts())
type Alternative[T] = tuple[Property[Any], Callable[[Any], T]]

# A predicate a property's value must satisfy and an error message or handler (see Property.asserts())
type Assertion[T] = tuple[bool | Callable[[HasProps, T], bool], str | Callable[[HasProps, str, T], None]]

class Property[GetType = Any, SetType = GetType]:
    """ Base class for Bokeh property instances, which can be added to Bokeh
    Models.

    Args:
        default (obj, optional) :
            A default value for attributes created from this property to have.

        help (str or None, optional) :
            A documentation string for this property. (default: None)

    Type parameters:

    ``GetType``
        The type of values of this property, e.g. ``list[int]``.

    ``SetType``
        The type of values that can be assigned to this property, e.g.
        ``Sequence[int]``, which includes values accepted by the property
        and converted to ``GetType``. Defaults to ``GetType``.

    """

    _readonly: ClassVar[bool] = False
    _serialized: ClassVar[bool] = True

    _self_serialized: bool

    alternatives: list[Alternative[GetType]]
    assertions: list[Assertion[GetType]]

    def __set_name__(self, owner: type[Any], name: str) -> None:
        own_properties = owner.__dict__.get("__properties__")
        if not isinstance(own_properties, dict):
            own_properties = {}
            setattr(owner, "__properties__", own_properties)

        descriptor = self.make_descriptor(name)
        setattr(owner, name, descriptor)
        own_properties[name] = descriptor.property

    # Infer GetType = SetType from ``default`` when constructing properties directly, e.g.
    # Property(default=1). Subclasses with distinct GetType and SetType use the second overload.
    @overload
    def __init__[T](self: Property[T, T], *, default: Init[T] = ..., help: str | None = ...) -> None: ...
    @overload
    def __init__(self, *, default: Init[SetType] = ..., help: str | None = ...) -> None: ...
    def __init__(self, *, default: Init[Any] = _NotGiven, help: str | None = None) -> None:
        default = default if default is not _NotGiven else Undefined

        if self._serialized:
            self._self_serialized = not (self.readonly and default is Undefined)
        else:
            self._self_serialized = False

        self._default = default
        self._help = help
        self.__doc__ = help

        self._init_constraints()

    def _init_constraints(self) -> None:
        """ Initialize this property's alternatives and assertions.

        Subclasses that don't call ``Property.__init__()`` must call this instead.
        Assigning these attributes in a subclass's own ``__init__()`` would make
        them members of that subclass with inferred types, which type checkers
        (e.g. ``pyright --verifytypes``) consider ambiguous overrides of the
        declarations above.

        """
        self.alternatives = []
        self.assertions = []

    if TYPE_CHECKING:
        # Properties are replaced with descriptors in ``__set_name__``, so
        # declare the descriptor protocol here, for the benefit of type
        # checkers, to make property values typed on class instances.
        #
        # The last overload covers properties held by non-HasProps objects,
        # e.g. ``Nullable.type_param`` or ``AliasPropertyDescriptor.alias``.
        # Such properties are never bound to a class at runtime, but type
        # checkers may still apply the descriptor protocol to them (mypy
        # does so for ``@property`` getters returning a descriptor).

        @overload
        def __get__(self, obj: HasProps, owner: type[HasProps] | None) -> GetType: ...
        @overload
        def __get__(self, obj: None, owner: type[HasProps] | None) -> PropertyDescriptor[GetType, SetType]: ...
        @overload
        def __get__(self, obj: object, owner: type[object] | None) -> Self: ...
        def __get__(self, obj: object, owner: type[object] | None) -> GetType | PropertyDescriptor[GetType, SetType] | Self: ...

        def __set__(self, obj: HasProps, value: SetType) -> None: ...

    @property
    def default(self) -> Init[SetType]:
        return self._default

    @property
    def help(self) -> str | None:
        return self._help

    def __str__(self) -> str:
        return self.__class__.__name__

    def __repr__(self) -> str:
        return str(self)

    def __call__(self, *, default: Init[SetType] = _NotGiven, help: str | None = None) -> Property[GetType, SetType]:
        """ Clone this property and allow to override ``default`` and ``help``. """
        default = self._default if default is _NotGiven else default
        help = self._help if help is None else help
        prop = cast("Property[GetType, SetType]", self.__class__(default=default, help=help))
        prop.alternatives = list(self.alternatives)
        prop.assertions = list(self.assertions)
        return prop

    def __eq__(self, other: object) -> bool:
        if isinstance(other, self.__class__):
            return (
                self._default == other._default and
                self._help == other._help and
                self.alternatives == other.alternatives and
                self.assertions == other.assertions
            )
        else:
            return False

    def make_descriptor(self, name: str) -> PropertyDescriptor[GetType, SetType] | AliasPropertyDescriptor[GetType, SetType]:
        """Return the descriptor used to delegate access to this property.

        Args:
            name (str) : the name of the property these descriptors are for

        Returns:
            PropertyDescriptor
        """
        return PropertyDescriptor(name, self)

    def _needs_materialized_default(self) -> bool:
        """Whether this property may need a per-instance default value.

        Callable defaults are generated on demand and retained on the
        instance.

        """
        return callable(self._default)

    @classmethod
    def _copy_default(cls, default: Init[Any], *, no_eval: bool = False) -> Any:
        """ Return a copy of the default, or a new value if the default
        is specified by a function.

        """
        if not callable(default):
            return copy(default)
        else:
            if no_eval:
                return default
            return default()

    def _raw_default(self, *, no_eval: bool = False) -> Any:
        """ Return the untransformed default value.

        The raw_default() needs to be validated and transformed by
        prepare_value() before use, and may also be replaced later by
        subclass overrides or by themes.

        """
        return self._copy_default(self._default, no_eval=no_eval)

    def themed_default(self, cls: type[HasProps], name: str, theme_overrides: dict[str, Any] | None, *, no_eval: bool = False) -> Any:
        """ The default, transformed by prepare_value() and the theme overrides.

        """
        overrides: Mapping[str, Any]
        if theme_overrides is None or name not in theme_overrides:
            overrides = cls._overridden_defaults()
        else:
            overrides = theme_overrides

        if name in overrides:
            default = self._copy_default(overrides[name], no_eval=no_eval)
        else:
            default = self._raw_default(no_eval=no_eval)
        return self.prepare_value(cls, name, default)

    @property
    def serialized(self) -> bool:
        """ Whether the property should be serialized when serializing an object.

        This would be False for a "virtual" or "convenience" property that duplicates
        information already available in other properties, for example.
        """
        return self._self_serialized

    @property
    def readonly(self) -> bool:
        """ Whether this property is read-only.

        Read-only properties may only be modified by the client (i.e., by BokehJS
        in the browser).

        """
        return self._readonly

    def matches(self, new: GetType, old: GetType) -> bool:
        """ Whether two parameters match values.

        If either ``new`` or ``old`` is a NumPy array or Pandas Series or Index,
        then the result of ``np.array_equal`` will determine if the values match.

        Otherwise, the result of standard Python equality will be returned.

        Returns:
            True, if new and old match, False otherwise

        """
        import numpy as np

        if isinstance(new, np.ndarray) or isinstance(old, np.ndarray):
            if new is old and isinstance(new, np.ndarray) and new.dtype.kind not in ("f", "c", "O", "M", "m"):
                return True
            return np.array_equal(cast("npt.ArrayLike", new), cast("npt.ArrayLike", old))

        if uses_pandas(new) or uses_pandas(old):
            import pandas as pd
            from pandas.api.extensions import ExtensionArray

            pandas_types = (pd.Index, pd.Series, ExtensionArray)
            if isinstance(new, pandas_types) or isinstance(old, pandas_types):
                return np.array_equal(cast("npt.ArrayLike", new), cast("npt.ArrayLike", old))

        try:
            # this handles the special but common case where there is a dict with array
            # or series as values (e.g. the .data property of a ColumnDataSource)
            if isinstance(new, dict) and isinstance(old, dict):
                if new.keys() != old.keys():
                    return False
                return all(self.matches(new[k], old[k]) for k in new)

            # FYI Numpy can erroneously raise a warning about elementwise
            # comparison here when a timedelta is compared to another scalar.
            # https://github.com/numpy/numpy/issues/10095
            # bool() is to handle when new and old cannot be compared
            # and raises TypeError, an example of this is pd.NA
            return bool(new == old)

        # if the comparison fails for some reason, just punt and return no-match
        except (ValueError, TypeError):
            return False

    def transform(self, value: Any) -> GetType:
        """ Change the value into the canonical format for this property.

        Args:
            value (obj) : the value to apply transformation to.

        Returns:
            obj: transformed value

        """
        return value

    def validate(self, value: Any, detail: bool = True) -> None:
        """ Determine whether we can set this property from this value.

        Validation happens before transform()

        Args:
            value (obj) : the value to validate against this property type
            detail (bool, optional) : whether to construct detailed exceptions

                Generating detailed type validation error messages can be
                expensive. When doing type checks internally that will not
                escape exceptions to users, these messages can be skipped
                by setting this value to False (default: True)

        Returns:
            None

        Raises:
            ValidationError if the value is not valid for this property type

        """
        pass

    def is_valid(self, value: Any) -> bool:
        """ Whether the value passes validation

        Args:
            value (obj) : the value to validate against this property type

        Returns:
            True if valid, False otherwise

        """
        try:
            if validation_on():
                self.validate(value, False)
        except PropertyError:
            return False
        else:
            return True

    def wrap(self, value: GetType) -> GetType:
        """ Some property types need to wrap their values in special containers, etc.

        """
        return value

    def _hinted_value(self, value: Any, hint: DocumentPatchedEvent | None) -> Any:
        return value

    def prepare_value(self, owner: HasProps | type[HasProps], name: str, value: Any, *, hint: DocumentPatchedEvent | None = None) -> GetType:
        from ..has_props import HasProps

        if value is Undefined:
            if isinstance(owner, HasProps):
                raise PropertyError(f"can't set {owner}.{name} to Undefined")
            return cast(GetType, value)

        error = None
        try:
            if validation_on():
                hinted_value = self._hinted_value(value, hint)
                self.validate(hinted_value)
        except PropertyError as e:
            for tp, converter in self.alternatives:
                if tp.is_valid(value):
                    value = converter(value)
                    break
            else:
                error = e

        if error is None:
            value = self.transform(value)
        else:
            obj_repr = owner if isinstance(owner, HasProps) else owner.__name__
            raise ValidationError(f"failed to validate {obj_repr}.{name}: {error}")

        if isinstance(owner, HasProps):
            obj = owner

            for fn, msg_or_fn in self.assertions:
                if isinstance(fn, bool):
                    result = fn
                else:
                    result = fn(obj, value)

                assert isinstance(result, bool)

                if not result:
                    if isinstance(msg_or_fn, str):
                        raise ValidationError(msg_or_fn)
                    else:
                        msg_or_fn(obj, name, value)

        return self.wrap(value)

    @property
    def has_ref(self) -> bool:
        return False

    def accepts[AcceptsType](
        self,
        tp: TypeOrInst[Property[Any, AcceptsType]],
        converter: Callable[[AcceptsType], GetType],
    ) -> Property[GetType, SetType | AcceptsType]:
        """ Declare that other types may be converted to this property type.

        Args:
            tp (Property) :
                A type that may be converted automatically to this property
                type.

            converter (callable) :
                A function accepting ``value`` to perform conversion of the
                value to this property type.

        Returns:
            self, with values accepted by ``tp`` added to its assignment type

        """

        tp = ParameterizedProperty._validate_type_param(tp)
        self.alternatives.append((tp, converter))
        return cast("Property[GetType, SetType | AcceptsType]", self)

    def asserts(
        self, fn: Callable[[HasProps, GetType], bool],
        msg_or_fn: str | Callable[[HasProps, str, GetType], None],
    ) -> Property[GetType, SetType]:
        """ Assert that prepared values satisfy given conditions.

        Assertions are intended in enforce conditions beyond simple value
        type validation. For instance, this method can be use to assert that
        the columns of a ``ColumnDataSource`` all collectively have the same
        length at all times.

        Args:
            fn (callable) :
                A function accepting ``(obj, value)`` that returns True if the value
                passes the assertion, or False otherwise.

            msg_or_fn (str or callable) :
                A message to print in case the assertion fails, or a function
                accepting ``(obj, name, value)`` to call in in case the assertion
                fails.

        Returns:
            self

        """
        self.assertions.append((fn, msg_or_fn))
        return self

    def replace(self, old: type[Property[Any]], new: Property[Any]) -> Property[Any]:
        if self.__class__ == old:
            return new
        else:
            return self

class ParameterizedProperty[GetType = Any, SetType = GetType](Property[GetType, SetType]):
    """ A base class for Properties that have type parameters, e.g. ``List(String)``.

    """

    _type_params: list[Property[Any]]

    def __init__(self, *type_params: TypeOrInst[Property[Any]], default: Init[SetType] = _NotGiven, help: str | None = None) -> None:
        _type_params = [ self._validate_type_param(param) for param in type_params ]
        default = default if default is not _NotGiven else _type_params[0]._raw_default()
        self._type_params = _type_params
        super().__init__(default=default, help=help)

    def __str__(self) -> str:
        class_name = self.__class__.__name__
        item_types = ", ".join(str(x) for x in self.type_params)
        return f"{class_name}({item_types})"

    def __call__(self, *, default: Init[SetType] = _NotGiven, help: str | None = None) -> ParameterizedProperty[GetType, SetType]:
        """ Clone this property and allow to override ``default`` and ``help``. """
        default = self._default if default is _NotGiven else default
        help = self._help if help is None else help
        prop = self.__class__(*self.type_params, default=default, help=help)
        prop.alternatives = list(self.alternatives)
        prop.assertions = list(self.assertions)
        return prop

    def __eq__(self, other: object) -> bool:
        if isinstance(other, self.__class__):
            return super().__eq__(other) and self.type_params == other.type_params
        else:
            return False

    @staticmethod
    def _validate_type_param(type_param: Any, *, help_allowed: bool = False) -> Property[Any]:
        if isinstance(type_param, type):
            if issubclass(type_param, Property):
                return type_param()
            else:
                type_param = type_param.__name__
        elif isinstance(type_param, Property):
            if type_param._help is not None and not help_allowed:
                raise ValueError("setting 'help' on type parameters doesn't make sense")

            return type_param

        raise ValueError(f"expected a Property as type parameter, got {type_param}")

    @property
    def type_params(self) -> list[Property[Any]]:
        return self._type_params

    @property
    def has_ref(self) -> bool:
        return any(type_param.has_ref for type_param in self.type_params)

    def _needs_materialized_default(self) -> bool:
        return super()._needs_materialized_default() or \
            any(type_param._needs_materialized_default() for type_param in self.type_params)

    def replace(self, old: type[Property[Any]], new: Property[Any]) -> Property[Any]:
        if self.__class__ == old:
            return new
        else:
            params = [ type_param.replace(old, new) for type_param in self.type_params ]
            return self.__class__(*params)

class SingleParameterizedProperty[GetType = Any, SetType = GetType](ParameterizedProperty[GetType, SetType]):
    """ A parameterized property with a single type parameter. """

    @property
    def type_param(self) -> Property[GetType, SetType]:
        return self._type_params[0]

    def __init__(self, type_param: TypeOrInst[Property[Any]], *, default: Init[SetType] = _NotGiven, help: str | None = None):
        super().__init__(type_param, default=default, help=help)

    def validate(self, value: Any, detail: bool = True) -> None:
        super().validate(value, detail=detail)
        self.type_param.validate(value, detail=detail)

    def transform(self, value: Any) -> GetType:
        return self.type_param.transform(value)

    def wrap(self, value: GetType) -> GetType:
        return self.type_param.wrap(value)

class PrimitiveProperty[GetType = Any, SetType = GetType](Property[GetType, SetType]):
    """ A base class for simple property types.

    Subclasses should define a class attribute ``_underlying_type`` that is
    a tuple of acceptable type values for the property.

    Example:

        A trivial version of a ``Float`` property might look like:

        .. code-block:: python

            class Float(PrimitiveProperty):
                _underlying_type = (numbers.Real,)

    """

    _underlying_type: ClassVar[tuple[type[Any], ...]]
    _not_underlying_type: ClassVar[tuple[type[Any], ...]] = ()

    def validate(self, value: Any, detail: bool = True) -> None:
        super().validate(value, detail)

        if isinstance(value, self._underlying_type) and not isinstance(value, self._not_underlying_type):
            return

        if not detail:
            raise ValidationError("")

        from ...util.strings import nice_join

        expected_type = nice_join([ cls.__name__ for cls in self._underlying_type ])
        msg = f"expected a value of type {expected_type}, got {value} of type {type(value).__name__}"
        raise ValidationError(msg)

class ContainerProperty[GetType = Any, SetType = GetType](ParameterizedProperty[GetType, SetType]):
    """ A base class for Container-like type properties.

    """

    def _needs_materialized_default(self) -> bool:
        # all containers are mutable, so the default can be modified
        return self._default is not Undefined

def validation_on() -> bool:
    """ Check the context-local override or the process-wide validation default.

    Returns:
        bool

    """
    override = _validation_override.get()
    return _validation_default if override is None else override

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------

@register_type_link(SingleParameterizedProperty)
def _sphinx_type(obj: SingleParameterizedProperty[Any]) -> str:
    return f"{property_link(obj)}({type_link(obj.type_param)})"
