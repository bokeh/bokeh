#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Provide a base class for all objects (called Bokeh Models) that can go in
a Bokeh |Document|.

'''
#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

# pyright: reportReturnType=false

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

from typing import (
    TYPE_CHECKING,
    Any,
    Callable,
    Iterator,
    NamedTuple,
    cast,
)

from ..core.has_props import HasProps
from ..util.dataclasses import entries, is_dataclass

if TYPE_CHECKING:
    from ..core.types import ID
    from ..document import Document
    from .model import Model

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'HasDocumentRef',
    'collect_filtered_models',
    'collect_models',
    'get_class',
    'serialized_references',
    'visit_immediate_value_references',
    'visit_value_and_its_immediate_references',
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

class HasDocumentRef:

    _document: Document | None
    _temp_document: Document | None

    def __init__(self, *args: Any, **kw: Any):
        super().__init__(*args, **kw)
        self._document = None
        self._temp_document = None

    @property
    def document(self) -> Document | None:
        ''' The |Document| this model is attached to (can be ``None``)

        '''
        if self._temp_document is not None:
            return self._temp_document
        return self._document

    @document.setter
    def document(self, doc: Document) -> None:
        self._document = doc

def collect_filtered_models(discard: Callable[[Model], bool] | None, *input_values: Any) -> list[Model]:
    ''' Collect a duplicate-free list of all other Bokeh models referred to by
    this model, or by any of its references, etc, unless filtered-out by the
    provided callable.

    Iterate over ``input_values`` and descend through their structure
    collecting all nested ``Models`` on the go.

    Args:
        discard (Callable[[Model], bool]):
            a callable which accepts a *Model* instance as its single argument
            and returns a boolean stating whether to discard the instance. The
            latter means that the instance will not be added to collected
            models nor will its references be explored.

        *input_values (Model):
            Bokeh models to collect other models from

    Returns:
        list(Model)

    '''

    ids: set[ID] = set()
    collected: list[Model] = []
    queued: list[Model] = []

    def queue_one(obj: Model) -> None:
        if obj.id not in ids and not (callable(discard) and discard(obj)):
            queued.append(obj)

    for value in input_values:
        visit_value_and_its_immediate_references(value, queue_one)

    while queued:
        obj = queued.pop(0)
        if obj.id not in ids:
            ids.add(obj.id)
            collected.append(obj)
            visit_immediate_value_references(obj, queue_one)

    return collected

def collect_models(*input_values: Any) -> list[Model]:
    ''' Collect a duplicate-free list of all other Bokeh models referred to by
    this model, or by any of its references, etc.

    Iterate over ``input_values`` and descend through their structure
    collecting all nested ``Models`` on the go. The resulting list is
    duplicate-free based on objects' identifiers.

    Args:
        *input_values (Model):
            Bokeh models to collect other models from

    Returns:
        list[Model] : all models reachable from this one.

    '''
    return collect_filtered_models(None, *input_values)

def get_class(view_model_name: str) -> type[Model]:
    ''' Look up a Bokeh model class, given its view model name.

    Args:
        view_model_name (str) :
            A view model name for a Bokeh model to look up

    Returns:
        Model: the model class corresponding to ``view_model_name``

    Raises:
        KeyError, if the model cannot be found

    Example:

        .. code-block:: python

            >>> from bokeh.model import get_class
            >>> get_class("Range1d")
            <class 'bokeh.models.ranges.Range1d'>

    '''

    # In order to look up from the model catalog that Model maintains, it
    # has to be created first. These imports ensure that all built-in Bokeh
    # models are represented in the catalog.
    from .. import (
        models,  # noqa: F401
        plotting,  # noqa: F401
    )
    from .model import Model

    known_models = Model.model_class_reverse_map
    if view_model_name in known_models:
        return cast(type[Model], known_models[view_model_name])
    else:
        raise KeyError(f"View model name '{view_model_name}' not found")

def serialized_references(model: Model) -> Iterator[tuple[str, Any, list[Model]]]:
    """Yield serialized properties containing immediate model references, including defaults."""
    from ..core.property.any import Any as AnyProperty

    values = model.properties_with_values(include_defaults=True, include_undefined=True)
    reference_properties = model.properties_with_refs()
    for name, prop in model.properties().items():
        if name in values and (name in reference_properties or isinstance(prop, AnyProperty)):
            refs: list[Model] = []
            visit_value_and_its_immediate_references(values[name], refs.append)
            if refs:
                yield name, values[name], refs

def visit_immediate_value_references(
    value: Any, visitor: Callable[[Model], None], containers: list[ContainerContents] | None = None,
) -> None:
    ''' Visit all references to another Model without recursing into any
    of the child Model; may visit the same Model more than once if
    it's referenced more than once. Does not visit the passed-in value.

    Lists and dicts that can change without a notification to this value are
    added to ``containers``, if given: plain ones, and those of other properties.
    The ones inside of a container follow it.

    '''
    if isinstance(value, HasProps):
        for attr in value.properties_with_refs():
            child = getattr(value, attr)
            if containers is not None and type(child) in {list, dict}:
                _visit_container(child, visitor, containers)
            else:
                visit_value_and_its_immediate_references(child, visitor, containers)
    else:
        visit_value_and_its_immediate_references(value, visitor, containers)


class ContainerContents(NamedTuple):
    ''' A list or dict inside of a value, and the models in it. '''
    container: list[Any] | dict[Any, Any]
    models: list[Model]
    # Where the contents of this container end in the list of all containers
    end: int

def _visit_container(
    container: list[Any] | dict[Any, Any], visitor: Callable[[Model], None], containers: list[ContainerContents],
) -> None:
    index = len(containers)
    models: list[Model] = []
    containers.append(ContainerContents(container, models, index))
    visit_value_and_its_immediate_references(container, models.append, containers)
    containers[index] = ContainerContents(container, models, len(containers))
    for model in models:
        visitor(model)

class _FoundReference(Exception):
    pass

def has_immediate_references(value: Any) -> bool:
    ''' Whether a value is or contains a Model, without recursing into Models. '''
    def found(_: Model) -> None:
        raise _FoundReference
    try:
        visit_value_and_its_immediate_references(value, found)
    except _FoundReference:
        return True
    return False

def has_unobserved_containers(value: Any) -> bool:
    ''' Whether a value contains a list or dict that can change without a
    notification, or is a plain one itself.

    '''
    if type(value) in {list, dict}:
        return True
    containers: list[ContainerContents] = []
    visit_value_and_its_immediate_references(value, lambda _: None, containers)
    return bool(containers)

def visit_value_and_its_immediate_references(
    obj: Any, visitor: Callable[[Model], None], containers: list[ContainerContents] | None = None,
) -> None:
    ''' Visit Models, HasProps, and Python containers.

    Recurses down HasProps references and Python containers (does not recurse
    down Model subclasses).

    The ordering in this function is to optimize performance.  We check the
    most common types (int, float, str) first so that we can quickly return in
    the common case.  We avoid isinstance and issubclass checks in a couple
    places with `type` checks because isinstance checks can be slow.
    '''
    from .model import Model

    typ = type(obj)
    if typ in {int, float, str}:  # short circuit on common scalar types
        return
    if typ is list or issubclass(typ, (list, tuple)):  # check common containers
        for item in obj:
            if containers is not None and isinstance(item, (list, dict)):
                _visit_container(item, visitor, containers)
            else:
                visit_value_and_its_immediate_references(item, visitor, containers)
    elif issubclass(typ, dict):
        for key, value in obj.items():
            visit_value_and_its_immediate_references(key, visitor, containers)
            if containers is not None and isinstance(value, (list, dict)):
                _visit_container(value, visitor, containers)
            else:
                visit_value_and_its_immediate_references(value, visitor, containers)
    elif issubclass(typ, HasProps):
        if issubclass(typ, Model):
            visitor(obj)
        else:
            # this isn't a Model, so recurse into it
            visit_immediate_value_references(obj, visitor, containers)
    elif is_dataclass(obj):
        for _, value in entries(obj):
            if containers is not None and isinstance(value, (list, dict)):
                _visit_container(value, visitor, containers)
            else:
                visit_value_and_its_immediate_references(value, visitor, containers)

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
