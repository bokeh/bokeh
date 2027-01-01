#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
""" Provide special versions of list and dict, that can automatically notify
about changes when used for property values.

Mutations to these values are detected, and the properties owning the
collection is notified of the changes. Consider the following model
definition:

.. code-block:: python

    class SomeModel(Model):

        options = List(String)

If we have an instance of this model, ``m`` then we can set the entire
value of the ``options`` property at once:

.. code-block:: python

    m.options = ["foo", "bar"]

When we do this in the context of a Bokeh server application that is being
viewed in a browser, this change is automatically noticed, and the
corresponding BokehJS property in the browser is synchronized, possibly
causing some change in the visual state of the application in the browser.

But it is also desirable that changes *inside* the ``options`` list also
be detected. That is, the following kinds of operations should also be
automatically synchronized between BokehJS and a Bokeh server:

.. code-block:: python

    m.options.append("baz")

    m.options[2] = "quux"

    m.options.insert(0, "bar")

The classes in this module provide this functionality.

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

import copy
from typing import (
    TYPE_CHECKING,
    Any,
    Callable,
    Iterable,
    MutableSequence,
    Protocol,
    Sequence,
    SupportsIndex,
    cast,
)

import numpy as np

from ...util.warnings import warn
from .singletons import Undefined

if TYPE_CHECKING:
    import numpy.typing as npt

    from ...document import Document
    from ...document.events import DocumentPatchedEvent
    from ...model import Model
    from ...models.sources import ColumnarDataSource
    from ..has_props import HasProps, Setter
    from .descriptors import PropertyDescriptor

class _HasDocument(Protocol):
    document: Document | None

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'PropertyValueColumnData',
    'PropertyValueContainer',
    'PropertyValueDict',
    'PropertyValueList',
    'PropertyValueSet',
    'notify_owner',
)

#----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

def notify_owner[F: Callable[..., Any]](func: F) -> F:
    """ A decorator for mutating methods of property container classes
    that notifies owners of the property container about mutating changes.

    Args:
        func (callable) : the container method to wrap in a notification

    Returns:
        wrapped method

    Examples:

        A ``__setitem__`` could be wrapped like this:

        .. code-block:: python

            # x[i] = y
            @notify_owner
            def __setitem__(self, i, y):
                return super().__setitem__(i, y)

    The returned wrapped method will have a docstring indicating what
    original method it is wrapping.

    """
    def wrapper(self: PropertyValueContainer, *args: Any, **kwargs: Any) -> Any:
        old = self._saved_copy()
        result = func(self, *args, **kwargs)
        self._notify_owners(old)
        return result
    wrapper.__doc__ = f"Container method ``{func.__name__}`` instrumented to notify property owners"
    return cast(F, wrapper)

class PropertyValueContainer:
    """ A base class for property container classes that support change
    notifications on mutating operations.

    This class maintains an internal list of property owners, and also
    provides a private mechanism for methods wrapped with
    :func:`~bokeh.core.property.wrappers.notify_owners` to update
    those owners when mutating changes occur.

    """
    _owners: set[tuple[HasProps, PropertyDescriptor[Any]]]

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        self._owners = set()
        super().__init__(*args, **kwargs)

    def _register_owner(self, owner: HasProps, descriptor: PropertyDescriptor[Any]) -> None:
        self._owners.add((owner, descriptor))

    def _unregister_owner(self, owner: HasProps, descriptor: PropertyDescriptor[Any]) -> None:
        self._owners.discard((owner, descriptor))

    def _notify_owners(self, old: Any, hint: DocumentPatchedEvent | None = None) -> None:
        for (owner, descriptor) in self._owners:
            descriptor._notify_mutated(owner, old, hint=hint)

    def _saved_copy(self) -> Any:
        raise RuntimeError("Subtypes must implement this to make a backup copy")

class PropertyValueList[T](PropertyValueContainer, list[T]):
    """ A list property value container that supports change notifications on
    mutating operations.

    When a Bokeh model has a ``List`` property, the ``PropertyValueLists`` are
    transparently created to wrap those values. These ``PropertyValueList``
    values are subject to normal property validation. If the property type
    ``foo = List(Str)`` then attempting to set ``x.foo[0] = 10`` will raise
    an error.

    Instances of ``PropertyValueList`` can be explicitly created by passing
    any object that the standard list initializer accepts, for example:

    .. code-block:: python

        >>> PropertyValueList([10, 20])
        [10, 20]

        >>> PropertyValueList((10, 20))
        [10, 20]

    The following mutating operations on lists automatically trigger
    notifications:

    .. code-block:: python

        del x[y]
        del x[i:j]
        x += y
        x *= y
        x[i] = y
        x[i:j] = y
        x.append
        x.extend
        x.insert
        x.pop
        x.remove
        x.reverse
        x.sort

    """

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)

    def _saved_copy(self) -> list[T]:
        return list(self)

    # delete x[y]
    @notify_owner
    def __delitem__(self, y: Any) -> None:
        return super().__delitem__(y)

    # x += y
    @notify_owner
    def __iadd__(self, y: Iterable[T]) -> PropertyValueList[T]: # type: ignore[override]
        return super().__iadd__(y)

    # x *= y
    @notify_owner
    def __imul__(self, y: SupportsIndex) -> PropertyValueList[T]:
        return super().__imul__(y)

    # x[i] = y
    @notify_owner
    def __setitem__(self, i: Any, y: Any) -> None:
        return super().__setitem__(i, y)

    @notify_owner
    def append(self, obj: T) -> None:
        return super().append(obj)

    @notify_owner
    def extend(self, iterable: Iterable[T]) -> None:
        return super().extend(iterable)

    @notify_owner
    def insert(self, index: SupportsIndex, obj: T) -> None:
        return super().insert(index, obj)

    @notify_owner
    def pop(self, index: SupportsIndex = -1) -> T:
        return super().pop(index)

    @notify_owner
    def remove(self, obj: T) -> None:
        return super().remove(obj)

    @notify_owner
    def reverse(self) -> None:
        return super().reverse()

    @notify_owner
    def sort(self, **kwargs: Any) -> None:
        return super().sort(**kwargs)

class PropertyValueSet[T](PropertyValueContainer, set[T]):
    """ A list property value container that supports change notifications on
    mutating operations.

    """

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)

    def _saved_copy(self) -> set[T]:
        return set(self)

    @notify_owner
    def add(self, element: T) -> None:
        super().add(element)

    @notify_owner
    def difference_update(self, *s: Iterable[Any]) -> None:
        super().difference_update(*s)

    @notify_owner
    def discard(self, element: object) -> None:
        super().discard(cast(T, element))

    @notify_owner
    def intersection_update(self, *s: Iterable[Any]) -> None:
        super().intersection_update(*s)

    @notify_owner
    def remove(self, element: T) -> None:
        super().discard(element)

    @notify_owner
    def symmetric_difference_update(self, s: Iterable[T]) -> None:
        super().symmetric_difference_update(s)

    @notify_owner
    def update(self, *s: Iterable[T]) -> None:
        super().update(*s)

class PropertyValueDict[T_Val](PropertyValueContainer, dict[str, T_Val]):
    """ A dict property value container that supports change notifications on
    mutating operations.

    When a Bokeh model has a ``List`` property, the ``PropertyValueLists`` are
    transparently created to wrap those values. These ``PropertyValueList``
    values are subject to normal property validation. If the property type
    ``foo = Dict(Str, Str)`` then attempting to set ``x.foo['bar'] = 10`` will
    raise an error.

    Instances of ``PropertyValueDict`` can be explicitly created by passing
    any object that the standard dict initializer accepts, for example:

    .. code-block:: python

        >>> PropertyValueDict(dict(a=10, b=20))
        {'a': 10, 'b': 20}

        >>> PropertyValueDict(a=10, b=20)
        {'a': 10, 'b': 20}

        >>> PropertyValueDict([('a', 10), ['b', 20]])
        {'a': 10, 'b': 20}

    The following mutating operations on dicts automatically trigger
    notifications:

    .. code-block:: python

        del x[y]
        x[i] = y
        x.clear
        x.pop
        x.popitem
        x.setdefault
        x.update

    """
    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)

    def _saved_copy(self) -> dict[str, T_Val]:
        return dict(self)

    # delete x[y]
    @notify_owner
    def __delitem__(self, y: str) -> None:
        return super().__delitem__(y)

    # x[i] = y
    @notify_owner
    def __setitem__(self, i: str, y: T_Val) -> None:
        return super().__setitem__(i, y)

    @notify_owner
    def clear(self) -> None:
        return super().clear()

    @notify_owner
    def pop(self, *args: Any) -> T_Val:
        return super().pop(*args)

    @notify_owner
    def popitem(self) -> tuple[str, T_Val]:
        return super().popitem()

    @notify_owner
    def setdefault(self, *args: Any) -> T_Val:
        return super().setdefault(*args)

    @notify_owner
    def update(self, *args: Any, **kwargs: T_Val) -> None:
        return super().update(*args, **kwargs)

class PropertyValueColumnData(PropertyValueDict[Sequence[Any] | np.ndarray[Any, Any]]):
    """ A property value container for ColumnData that supports change
    notifications on mutating operations.

    This property value container affords specialized code paths for
    updating the .data dictionary for ColumnDataSource. When possible,
    more efficient ColumnDataChangedEvent hints are generated to perform
    the updates:

    .. code-block:: python

        x[i] = y
        x.update

    """

    _stream_buffers: dict[str, tuple[npt.NDArray[Any], int, int]]

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self._stream_buffers = {}

    # x[i] = y
    # don't wrap with notify_owner --- notifies owners explicitly
    def __setitem__(self, i: str, y: Sequence[Any] | np.ndarray[Any, Any]) -> None:
        return self.update([(i, y)])

    def __copy__(self) -> PropertyValueColumnData:
        return PropertyValueColumnData(dict(self))

    def __deepcopy__(self, memo: dict[Any, Any]) -> PropertyValueColumnData:
        return PropertyValueColumnData(copy.deepcopy(dict(self), memo))

    # don't wrap with notify_owner --- notifies owners explicitly
    def update(self, *args: Any, **kwargs: Sequence[Any] | np.ndarray[Any, Any]) -> None:
        old = self._saved_copy()

        # call dict.update directly, bypass wrapped version on base class
        result = dict.update(self, *args, **kwargs)

        from ...document.events import ColumnDataChangedEvent

        # Grab keys to update according to  Python docstring for update([E, ]**F)
        #
        # If E is present and has a .keys() method, then does:  for k in E: D[k] = E[k]
        # If E is present and lacks a .keys() method, then does:  for k, v in E: D[k] = v
        # In either case, this is followed by: for k in F:  D[k] = F[k]
        cols = set(kwargs.keys())
        if len(args) == 1:
            E = args[0]
            if hasattr(E, 'keys'):
                cols |= set(E.keys())
            else:
                cols |= { x[0] for x in E }

        for col in cols:
            self._stream_buffers.pop(col, None)

        # we must loop ourselves here instead of calling _notify_owners
        # because the hint is customized for each owner separately
        for (owner, descriptor) in self._owners:
            model = cast(_HasDocument, owner)
            hint = ColumnDataChangedEvent(cast("Document", model.document), cast("Model", owner), "data", cols=list(cols))
            descriptor._notify_mutated(owner, old, hint=hint)

        return result

    def _stream_ndarray(self, k: str, old_seq: Any, new_seq: Any, rollover: int | None) -> npt.NDArray[Any]:
        # Special case for streaming with empty arrays, to allow this:
        #
        # data_source = ColumnDataSource(data={"DateTime": []})
        # data_source.stream({"DateTime": np.array([np.datetime64("now")]))
        #
        # See https://github.com/bokeh/bokeh/issues/14004.
        if len(old_seq) == 0:
            self._stream_buffers.pop(k, None)
            seq: npt.NDArray[Any] = new_seq
            if rollover is not None and len(seq) > rollover:
                seq = seq[len(seq) - rollover:]
            return seq

        if len(new_seq) == 0:
            seq = old_seq
            if rollover is not None and len(seq) > rollover:
                seq = seq[len(seq) - rollover:]
                entry = self._stream_buffers.get(k)
                if entry is not None and isinstance(old_seq, np.ndarray) and old_seq.base is entry[0]:
                    buf, _start, end = entry
                    self._stream_buffers[k] = (buf, end - rollover, end)
            return seq

        old_arr = np.asarray(old_seq)
        new_arr = np.asarray(new_seq)
        if (
            old_arr.ndim != 1
            or new_arr.ndim != 1
            or isinstance(old_seq, np.ma.MaskedArray)
            or isinstance(new_seq, np.ma.MaskedArray)
        ):
            self._stream_buffers.pop(k, None)
            seq = np.append(old_seq, new_seq)
            if rollover is not None and len(seq) > rollover:
                seq = seq[len(seq) - rollover:]
            return seq

        m = len(new_arr)
        target_dtype = np.result_type(old_arr.dtype, new_arr.dtype)

        entry = self._stream_buffers.get(k)
        if (
            entry is not None
            and isinstance(old_seq, np.ndarray)
            and old_seq.base is entry[0]
            and old_seq.shape == (entry[2] - entry[1],)
            and entry[0].dtype == target_dtype
            and entry[2] + m <= len(entry[0])
        ):
            buf, start, end = entry
            buf[end:end + m] = new_arr
            end += m
            if rollover is not None and end - start > rollover:
                start = end - rollover
            self._stream_buffers[k] = (buf, start, end)
            return buf[start:end]

        n = len(old_arr)
        total = n + m
        if rollover is not None:
            if rollover <= 0:
                self._stream_buffers.pop(k, None)
                return np.empty(0, dtype=target_dtype)
            kept_total = min(total, rollover)
        else:
            kept_total = total

        capacity = kept_total + max(kept_total >> 3, m, 16)
        buf = np.empty(capacity, dtype=target_dtype)
        if m >= kept_total:
            buf[:kept_total] = new_arr[m - kept_total:]
        else:
            kept_old = kept_total - m
            buf[:kept_old] = old_arr[n - kept_old:]
            buf[kept_old:kept_total] = new_arr

        self._stream_buffers[k] = (buf, 0, kept_total)
        return buf[:kept_total]

    # don't wrap with notify_owner --- notifies owners explicitly
    def _stream(self, doc: Document, source: ColumnarDataSource, new_data: dict[str, Any],
            rollover: int | None = None, setter: Setter | None = None) -> None:
        """ Internal implementation to handle special-casing stream events
        on ``ColumnDataSource`` columns.

        Normally any changes to the ``.data`` dict attribute on a
        ``ColumnDataSource`` triggers a notification, causing all of the data
        to be synchronized between server and clients.

        The ``.stream`` method on column data sources exists to provide a
        more efficient way to perform streaming (i.e. append-only) updates
        to a data source, without having to perform a full synchronization,
        which would needlessly re-send all the data.

        To accomplish this, this function bypasses the wrapped methods on
        ``PropertyValueDict`` and uses the unwrapped versions on the dict
        superclass directly. It then explicitly makes a notification, adding
        a special ``ColumnsStreamedEvent`` hint to the message containing
        only the small streamed data that BokehJS needs in order to
        efficiently synchronize.

        .. warning::
            This function assumes the integrity of ``new_data`` has already
            been verified.

        """
        # Retaining complete old columns would defeat incremental streaming.
        for k in new_data:
            old_seq: Any = self[k]
            new_seq: Any = new_data[k]

            if isinstance(old_seq, np.ndarray) or isinstance(new_seq, np.ndarray):
                arr = self._stream_ndarray(k, old_seq, new_seq, rollover)

                # call dict.__setitem__ directly, bypass wrapped version on base class
                dict.__setitem__(self, k, arr)
            else:
                def apply_rollover(seq: MutableSequence[Any]) -> None:
                    if rollover is not None and len(seq) > rollover:
                        del seq[:len(seq) - rollover]

                if isinstance(old_seq, MutableSequence):
                    seq = old_seq
                    seq.extend(new_seq)
                    apply_rollover(seq)
                else:
                    seq = [*old_seq, *new_seq]
                    apply_rollover(seq)
                    dict.__setitem__(self, k, seq)

        from ...document.events import ColumnsStreamedEvent
        self._notify_owners(Undefined, hint=ColumnsStreamedEvent(doc, source, "data", new_data, rollover, setter))

    # don't wrap with notify_owner --- notifies owners explicitly
    def _patch(self, doc: Document, source: ColumnarDataSource, patches: Any, setter: Setter | None = None) -> None:
        """ Internal implementation to handle special-casing patch events
        on ``ColumnDataSource`` columns.

        Normally any changes to the ``.data`` dict attribute on a
        ``ColumnDataSource`` triggers a notification, causing all of the data
        to be synchronized between server and clients.

        The ``.patch`` method on column data sources exists to provide a
        more efficient way to perform patching (i.e. random access) updates
        to a data source, without having to perform a full synchronization,
        which would needlessly re-send all the data.

        To accomplish this, this function bypasses the wrapped methods on
        ``PropertyValueDict`` and uses the unwrapped versions on the dict
        superclass directly. It then explicitly makes a notification, adding
        a special ``ColumnsPatchedEvent`` hint to the message containing
        only the small patched data that BokehJS needs in order to efficiently
        synchronize.

        .. warning::
            This function assumes the integrity of ``patches`` has already
            been verified.

        """
        # Retaining complete old columns would defeat incremental patching.
        for name, patch in patches.items():
            array: Any = self[name]

            # The generic type of PropertyValueColumnData doesn't respect
            # the implementation of validation in Seq(), so this first
            # type check is necessary.
            if isinstance(array, Sequence):
                if not isinstance(array, MutableSequence):
                    warn(f"attempted to patch an immutable sequence of type {type(array).__qualname__}")
                    continue
            elif isinstance(array, np.ndarray):
                if not array.flags.writeable:
                    warn("attempted to patch an immutable numpy array (flags.writable is False)")
                    continue
            # No else: branch here, because there is no universal type check
            # for mutable container like objects that Seq() permits, so
            # let's try our luck and if it doesn't work out, then the whole
            # patch gets discarded.

            for ind, value in patch:
                if isinstance(ind, np.integer):
                    ind = int(ind)
                if isinstance(ind, (int, slice)):
                    array[ind] = value
                else:
                    i, j = ind[0], tuple(ind[1:])
                    shape = array[i][j].shape
                    reshaped = np.asarray(value).reshape(shape)
                    array[i][j] = reshaped

        from ...document.events import ColumnsPatchedEvent
        self._notify_owners(Undefined, hint=ColumnsPatchedEvent(doc, source, "data", patches, setter))

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
