#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
""" Provide ``Nullable`` property. """

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

from typing import TYPE_CHECKING, Any

from ._sphinx import register_type_link, type_link
from .bases import Property, SingleParameterizedProperty
from .exceptions import PropertyError, ValidationError
from .singletons import Undefined

if TYPE_CHECKING:
    from collections.abc import Iterable

    from ...document.events import DocumentPatchedEvent
    from ..has_props import HasProps
    from .bases import Init, TypeOrInst
    from .dataspec import DataSpec
    from .descriptors import DataSpecPropertyDescriptor
    from .vectorization import Vectorized

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    "Nullable",
    "NullableSpec",
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class Nullable[GetType, SetType = GetType](SingleParameterizedProperty[GetType | None, SetType | None]):
    """ A property accepting ``None`` or a value of some other type.

    Wrapping a |DataSpec| makes its values nullable, including literal values,
    source column entries and expression results. Field and expression specs
    and transforms retain their usual meaning. For example:

    .. code-block:: python

        angle = Nullable(AngleSpec)
        angle_units = AngleUnits

    ``None`` remains ``null`` during JavaScript materialization, including
    unit conversion. Transforms receive nullable input and are responsible
    for handling it. The consuming model defines what a null value means.

    Already-nullable specs such as ``ColorSpec`` retain their existing null
    representation, including transparent color encoding in BokehJS.
    """

    def __new__(
        cls,
        type_param: TypeOrInst[Property[GetType, SetType]] | None = None,
        *,
        default: Init[SetType | None] = None,
        help: str | None = None,
    ) -> Nullable[GetType, SetType]:
        if cls is Nullable:
            from .dataspec import DataSpec
            param_type = type_param if isinstance(type_param, type) else type(type_param)
            if issubclass(param_type, (DataSpec, NullableSpec)):
                return object.__new__(NullableSpec)
        return object.__new__(cls)

    def __init__(self, type_param: TypeOrInst[Property[GetType, SetType]], *, default: Init[SetType | None] = None, help: str | None = None) -> None:
        super().__init__(type_param, default=default, help=help)

    def __str__(self) -> str:
        return f"Nullable({self.type_param})"

    def replace(self, old: type[Property[Any]], new: Property[Any]) -> Property[Any]:
        if old is Nullable or old is type(self):
            return new
        return Nullable(self.type_param.replace(old, new))

    def transform(self, value: object) -> GetType | None:
        return None if value is None else super().transform(value)

    def wrap(self, value: GetType | None) -> GetType | None:
        return None if value is None else super().wrap(value)

    def validate(self, value: object, detail: bool = True) -> None:
        if value is None:
            return

        try:
            super().validate(value, detail=False)
        except PropertyError:
            pass
        else:
            return

        msg = "" if not detail else f"expected either None or a value of type {self.type_param}, got {value!r}"
        raise ValidationError(msg)


class NullableSpec[GetType, SetType = GetType](Nullable[GetType, SetType]):
    """ A nullable wrapper preserving a DataSpec's specialized behavior.

    Use ``Nullable(spec)`` to select the appropriate wrapper automatically.
    Direct construction requires a DataSpec. Instances also satisfy
    ``isinstance(prop, Nullable)``.

    ``type_param`` holds a nullable copy of the spec. The original spec
    can still be used independently.
    """

    if TYPE_CHECKING:
        @property
        def type_param(self) -> DataSpec: ...

    def __init__(self, type_param: TypeOrInst[Property[GetType, SetType]], *, default: Init[SetType | None] = None, help: str | None = None) -> None:
        super().__init__(type_param, default=default, help=help)
        spec = self.type_param
        spec._default = default
        spec._help = self._help
        spec.__doc__ = self.__doc__
        self.alternatives.extend(spec.alternatives)
        self.assertions.extend(spec.assertions)
        spec.alternatives = self.alternatives
        spec.assertions = self.assertions

    @staticmethod
    def _validate_type_param(type_param: object, *, help_allowed: bool = False) -> DataSpec:
        from .dataspec import DataSpec
        if isinstance(type_param, type) and issubclass(type_param, Property):
            type_param = type_param(default=Undefined)
        elif isinstance(type_param, NullableSpec):
            type_param = type_param.type_param
        if not isinstance(type_param, DataSpec):
            raise TypeError("NullableSpec requires a DataSpec. Use Nullable(...) for ordinary properties")
        return type_param._make_nullable()

    def make_descriptor(self, name: str) -> DataSpecPropertyDescriptor:
        descriptor = self.type_param.make_descriptor(name)
        descriptor.property = self
        descriptor.__doc__ = self.__doc__
        return descriptor

    @property
    def _units_enum(self) -> Iterable[str] | None:
        return self.type_param._units_enum

    @property
    def _units_alias(self) -> str:
        return self.type_param._units_alias

    @property
    def value_type(self) -> Property[Any]:
        return self.type_param.value_type

    def to_serializable(self, obj: HasProps, name: str, val: object) -> Vectorized:
        return self.type_param.to_serializable(obj, name, val)

    def prepare_value(self, owner: HasProps | type[HasProps], name: str, value: object, *, hint: DocumentPatchedEvent | None = None) -> GetType | None:
        return self.type_param.prepare_value(owner, name, value, hint=hint)

    def transform(self, value: object) -> GetType | None:
        return self.type_param.transform(value)

    def wrap(self, value: GetType | None) -> GetType | None:
        return self.type_param.wrap(value)

    def validate(self, value: object, detail: bool = True) -> None:
        self.type_param.validate(value, detail=detail)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------

@register_type_link(Nullable)
@register_type_link(NullableSpec)
def _sphinx_type_link(obj: SingleParameterizedProperty[Any]) -> str:
    return f":class:`~bokeh.core.properties.Nullable`\\ ({type_link(obj.type_param)})"
