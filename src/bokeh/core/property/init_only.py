#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
""" Provide properties that can only be assigned during initialization. """

from __future__ import annotations

from numbers import Real
from typing import TYPE_CHECKING, Any, Never

from ._sphinx import property_link, register_type_link, type_link
from .descriptors import PropertyDescriptor
from .primitive import bokeh_bool_types
from .readonly import Readonly

if TYPE_CHECKING:
    from ..has_props import HasProps, Setter

__all__ = ("InitOnly",)


class InitOnly[GetType](Readonly[GetType]):
    """ A serialized property assigned during construction or deserialization.

    A JSON patch can repeat a string, number or boolean by value. Models,
    containers and binary buffers must retain their identity.

    Applying a theme that supplies this property raises ``RuntimeError``.
    """

    @property
    def serialized(self) -> bool:
        return True

    def make_descriptor(self, name: str) -> PropertyDescriptor[GetType, Never]:
        return _InitOnlyDescriptor(name, self)

    def matches(self, new: GetType, old: GetType) -> bool:
        if new is old:
            return True
        return _comparable_scalars(new, old) and super().matches(new, old)


class _InitOnlyDescriptor[GetType](PropertyDescriptor[GetType, Never]):

    def initialize_from_json(self, obj: HasProps, value: Any, *, setter: Setter | None = None) -> None:
        super().set_from_json(obj, value, setter=setter)

    def set_from_json(self, obj: HasProps, value: Any, *, setter: Setter | None = None) -> None:
        if not self.property.matches(value, self._get(obj)):
            raise RuntimeError(f"{obj.__class__.__name__}.{self.name} can only be set during initialization")


def _comparable_scalars(left: Any, right: Any) -> bool:
    if isinstance(left, str):
        return isinstance(right, str)
    # Python equates True with 1, but JSON distinguishes booleans from numbers.
    left_bool = isinstance(left, bokeh_bool_types)
    right_bool = isinstance(right, bokeh_bool_types)
    if left_bool or right_bool:
        return left_bool and right_bool
    return isinstance(left, Real) and isinstance(right, Real)


@register_type_link(InitOnly)
def _sphinx_type_link(obj: InitOnly[Any]) -> str:
    return f"{property_link(obj)}({type_link(obj.type_param)})"
