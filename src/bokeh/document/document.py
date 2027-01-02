#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Provide the ``Document`` class, which is a container for Bokeh Models to
be reflected to the client side BokehJS library.

As a concrete example, consider a column layout with ``Slider`` and ``Select``
widgets, and a plot with some tools, an axis and grid, and a glyph renderer
for circles. A simplified representation of this document might look like the
figure below:

.. figure:: /_images/document.svg
    :align: center
    :width: 65%

    A Bokeh Document is a collection of Bokeh Models (e.g. plots, tools,
    glyphs, etc.) that can be serialized as a single collection.

'''

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

import gc
import weakref
from collections import deque
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from json import loads
from typing import (
    TYPE_CHECKING,
    Any,
    Callable,
    Iterable,
    Iterator,
    Literal,
    overload,
)

from jinja2 import Template

from .. import __version__
from ..core.enums import HoldPolicyType
from ..core.has_props import (
    _data_model_bases,
    _data_models_in_dependency_order,
    _is_registrable,
    is_DataModel,
)
from ..core.query import find, is_single_string_selector
from ..core.serialization import (
    Deserializer,
    Serialized,
    Serializer,
    UnknownReferenceError,
    collect_model_types,
    collect_serialized_models,
)
from ..core.templates import FILE
from ..core.validation import check_integrity, process_validation_issues
from ..models.callbacks import Callback as JSEventCallback
from ..themes import (
    Theme,
    ThemeLike,
    built_in_themes,
    default as default_theme,
)
from ..util.serialization import make_id
from .callbacks import (
    Callback,
    DocumentCallbackManager,
    EventCallback,
    MessageCallback,
)
from .config import DocumentConfig
from .events import (
    DocumentPatchedEvent,
    RootAddedEvent,
    RootRemovedEvent,
    TitleChangedEvent,
)
from .models import DocumentModelManager
from .modules import DocumentModuleManager

if TYPE_CHECKING:
    from ..application.application import SessionContext, SessionDestroyedCallback
    from ..core.has_props import HasProps, Setter
    from ..core.query import SelectorType
    from ..core.serialization import DecompressionBudget
    from ..core.types import ID
    from ..events import Event
    from ..model import Model
    from ..server.callbacks import (
        NextTickCallback,
        PeriodicCallback,
        SessionCallback,
        TimeoutCallback,
    )
    from .events import DocumentChangeCallback
    from .json import DocJson, PatchJson
    from .locking import LockedCallback, LockedCallbackPolicy

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

DEFAULT_TITLE = "Bokeh Application"
# The default of a data model can need another definition, and so on. Stop if a default defines a new class each time.
_MAX_DEFINITION_PASSES = 10

type ModelIDPolicy = Literal["always", "minimal"]

__all__ = (
    'Document',
)

def _no_op_callback() -> None:
    pass

def _models_with_ids(values: Iterable[Any]) -> set[Model]:
    '''Return reached models whose identity is required by sharing or cycles.

    The traversal follows model references through nested containers. It only
    classifies the supplied document graph. Callers cannot use the result to
    introduce an otherwise unreachable model into serialized output.
    '''
    from ..model.util import serialized_references, visit_immediate_value_references

    counts: dict[Model, int] = {}
    children: dict[Model, list[Model]] = {}

    def count(model: Model) -> None:
        counts[model] = counts.get(model, 0) + 1

    for value in values:
        visit_immediate_value_references(value, count)

    queue = deque(counts)
    seen: set[Model] = set()
    while queue:
        model = queue.popleft()
        if model in seen:
            continue

        seen.add(model)
        refs = [ref for _, _, group in serialized_references(model) for ref in group]
        children[model] = refs
        for ref in refs:
            counts[ref] = counts.get(ref, 0) + 1
            queue.append(ref)

    cyclic: set[Model] = set()
    stack: list[Model] = []
    visiting: set[Model] = set()
    visited: set[Model] = set()

    def visit(model: Model) -> None:
        if model in visiting:
            index = stack.index(model)
            cyclic.update(stack[index:])
            return
        if model in visited:
            return

        visiting.add(model)
        stack.append(model)
        for ref in children.get(model, []):
            visit(ref)
        stack.pop()
        visiting.remove(model)
        visited.add(model)

    for model in list(counts):
        visit(model)

    return {model for model, count in counts.items() if count > 1} | cyclic

@dataclass(slots=True)
class _SerializationModelCapture:
    document: Document
    model_objects: set[HasProps] = field(default_factory=set)
    model_types: set[type[HasProps]] = field(default_factory=set)
    captured: bool = False

_SERIALIZATION_MODEL_CAPTURE: ContextVar[_SerializationModelCapture | None] = ContextVar(
    "_SERIALIZATION_MODEL_CAPTURE", default=None,
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

class Document:
    ''' The basic unit of serialization for Bokeh.

    Document instances collect Bokeh models (e.g. plots, layouts, widgets,
    etc.) so that they may be reflected into the BokehJS client runtime.
    Because models may refer to other models (e.g., a plot *has* a list of
    renderers), it is not generally useful or meaningful to convert individual
    models to JSON. Accordingly,  the ``Document`` is thus the smallest unit
    of serialization for Bokeh.

    '''

    callbacks: DocumentCallbackManager
    models: DocumentModelManager
    modules: DocumentModuleManager

    _config: DocumentConfig
    _roots: list[Model]
    _theme: Theme
    _title: str
    _template: Template
    _session_context: weakref.ReferenceType[SessionContext] | None
    _template_variables: dict[str, Any]

    def __init__(self, *, theme: Theme = default_theme, title: str = DEFAULT_TITLE) -> None:
        self._config = DocumentConfig()
        self._roots = []
        self._template = FILE
        self._template_variables = {}
        self._theme = theme
        self._title = title # avoid triggering title event

        self._session_context = None

        self.callbacks = DocumentCallbackManager(self)
        self.models = DocumentModelManager(self)
        self.modules = DocumentModuleManager(self)

        self.models.recompute()
        self.models.flush_synced()

    # Properties --------------------------------------------------------------

    @property
    def config(self) -> DocumentConfig:
        ''' A configuration of this document.

        '''
        return self._config

    @property
    def roots(self) -> list[Model]:
        ''' A list of all the root models in this document.

        '''
        return list(self._roots)

    @property
    def _all_roots(self) -> list[Model]:
        ''' A list of all models that anchor the document's model graph.

        Unlike :attr:`roots`, this includes models owned by the document that
        aren't user-visible roots.

        '''
        return [*self._roots, self._config]

    @property
    def session_callbacks(self) -> list[SessionCallback]:
        ''' A list of all the session callbacks for this document.

        '''
        return self.callbacks.session_callbacks

    @property
    def session_destroyed_callbacks(self) -> set[SessionDestroyedCallback]:
        ''' A list of all the on_session_destroyed callbacks for this document.

        '''
        return self.callbacks.session_destroyed_callbacks

    @session_destroyed_callbacks.setter
    def session_destroyed_callbacks(self, callbacks: set[SessionDestroyedCallback]) -> None:
        self.callbacks.session_destroyed_callbacks = callbacks

    @property
    def session_context(self) -> SessionContext | None:
        ''' The ``SessionContext`` for this document.

        '''
        return self._session_context() if self._session_context is not None else None

    @property
    def template(self) -> Template:
        ''' A Jinja2 template to use for rendering this document.

        '''
        return self._template

    @template.setter
    def template(self, template: Template) -> None:
        if not isinstance(template, (Template, str)):
            raise ValueError("document template must be Jinja2 template or a string")
        self._template = template

    @property
    def template_variables(self) -> dict[str, Any]:
        ''' A dictionary of template variables to pass when rendering
        ``self.template``.

        '''
        return self._template_variables

    @property
    def theme(self) -> Theme:
        ''' The current ``Theme`` instance affecting models in this Document.

        Setting this to ``None`` sets the default theme. (i.e this property
        never returns ``None``.)

        Changing theme may trigger model change events on the models in the
        document if the theme modifies any model properties.

        '''
        return self._theme

    @theme.setter
    def theme(self, theme: ThemeLike | None) -> None:
        theme = default_theme if theme is None else theme

        if isinstance(theme, str):
            try:
                theme = built_in_themes[theme]
            except KeyError:
                from ..util.strings import nice_join

                raise ValueError(f"{theme} is not a built-in theme. Available themes are {nice_join(built_in_themes)}")

        if not isinstance(theme, Theme):
            raise ValueError("Theme must be a string or an instance of the Theme class")

        if self._theme is theme:
            return

        self._theme = theme

        for model in self.models:
            self._theme.apply_to_model(model)

    @property
    def title(self) -> str:
        ''' A title for this document.

        This title will be set on standalone HTML documents, but not when a
        server embed is mounted into an existing host page.

        Returns:
            The document title.

        '''
        return self._title

    @title.setter
    def title(self, title: str) -> None:
        self.set_title(title)

    # Public methods ----------------------------------------------------------

    def add_next_tick_callback(self, callback: Callback) -> NextTickCallback:
        ''' Add callback to be invoked once on the next tick of the event loop.

        Args:
            callback (callable) :
                A callback function to execute on the next tick.

        Returns:
            NextTickCallback : can be used with ``remove_next_tick_callback``

        .. note::
            Next tick callbacks only work within the context of a Bokeh server
            session. This function will no effect when Bokeh outputs to
            standalone HTML or Jupyter notebook cells.

        '''
        from ..server.callbacks import NextTickCallback
        cb = NextTickCallback(callback=_no_op_callback, callback_id=make_id())
        return self.callbacks.add_session_callback(cb, callback, one_shot=True)

    @overload
    def locked_callback[**P](self, callback: Callable[P, Any], *, policy: LockedCallbackPolicy = "every") -> LockedCallback[P]: ...

    @overload
    def locked_callback[**P](self, callback: None = None, *, policy: LockedCallbackPolicy = "every") -> Callable[[Callable[P, Any]], LockedCallback[P]]: ...

    def locked_callback[**P](
        self, callback: Callable[P, Any] | None = None, *, policy: LockedCallbackPolicy = "every",
    ) -> LockedCallback[P] | Callable[[Callable[P, Any]], LockedCallback[P]]:
        ''' Decorate a callback to safely update this document from any thread.

        The decorated function schedules its work on this document's server
        session and executes with the document lock held. Calls return
        immediately instead of returning the wrapped function's result.

        Parentheses are optional when using the default policy. That is,
        ``@doc.locked_callback`` and ``@doc.locked_callback()`` are equivalent.

        Args:
            callback (callable, optional):
                The function to decorate when this method is used without
                parentheses.

            policy (``"every"`` or ``"latest"``, optional):
                With ``"every"``, invoke the callback once for every call, in
                order. With ``"latest"``, keep at most one waiting invocation,
                replacing its arguments with those from the most recent call.

        Returns:
            A decorator that produces a
            :class:`~bokeh.document.locking.LockedCallback`.

        Example:

            .. code-block:: python

                @curdoc().locked_callback(policy="latest")
                def update(value):
                    source.data = value

                @curdoc().locked_callback
                def notify(value):
                    status.text = value

                # Safe to call from another thread:
                update(new_data)

        .. note::
            Locked callbacks require a Bokeh server session and are closed
            automatically when that session is destroyed.

        '''
        from .locking import LockedCallback

        if callback is not None:
            return LockedCallback(self, callback, policy=policy)

        def decorator(callback: Callable[P, Any]) -> LockedCallback[P]:
            return LockedCallback(self, callback, policy=policy)

        return decorator

    def add_periodic_callback(self, callback: Callback, period_milliseconds: int) -> PeriodicCallback:
        ''' Add a callback to be invoked on a session periodically.

        Args:
            callback (callable) :
                A callback function to execute periodically

            period_milliseconds (int) :
                Number of milliseconds between each callback execution.

        Returns:
            PeriodicCallback : can be used with ``remove_periodic_callback``

        .. note::
            Periodic callbacks only work within the context of a Bokeh server
            session. This function will no effect when Bokeh outputs to
            standalone HTML or Jupyter notebook cells.

        '''
        from ..server.callbacks import PeriodicCallback
        cb = PeriodicCallback(callback=_no_op_callback, period=period_milliseconds, callback_id=make_id())
        return self.callbacks.add_session_callback(cb, callback, one_shot=False)

    def add_root(self, model: Model) -> None:
        ''' Add a model as a root of this Document.

        Any changes to this model (including to other models referred to
        by it) will trigger ``on_change`` callbacks registered on this
        document.

        Args:
            model (Model) :
                The model to add as a root of this document.

        '''
        self._add_root(model)

    def _add_root(self, model: Model, *, setter: Setter | None = None) -> None:
        if model in self._roots:
            return

        with self.models.freeze():
            self._roots.append(model)

        self.callbacks.trigger_on_change(RootAddedEvent(self, model, setter))

    def add_timeout_callback(self, callback: Callback, timeout_milliseconds: int) -> TimeoutCallback:
        ''' Add callback to be invoked once, after a specified timeout passes.

        Args:
            callback (callable) :
                A callback function to execute after timeout

            timeout_milliseconds (int) :
                Number of milliseconds before callback execution.

        Returns:
            TimeoutCallback : can be used with ``remove_timeout_callback``

        .. note::
            Timeout callbacks only work within the context of a Bokeh server
            session. This function will no effect when Bokeh outputs to
            standalone HTML or Jupyter notebook cells.

        '''
        from ..server.callbacks import TimeoutCallback
        cb = TimeoutCallback(callback=_no_op_callback, timeout=timeout_milliseconds, callback_id=make_id())
        return self.callbacks.add_session_callback(cb, callback, one_shot=True)

    def apply_json_patch(self, patch_json: PatchJson | Serialized[PatchJson]) -> None:
        ''' Apply a JSON patch object and process any resulting events.

        Args:
            patch_json (JSON-data) :
                The JSON-object containing the patch to apply.

        Returns:
            None

        '''
        self._apply_json_patch(patch_json)

    def _apply_json_patch(self, patch_json: PatchJson | Serialized[PatchJson], *, setter: Setter | None = None,
            decompression_budget: DecompressionBudget | None = None) -> None:
        deserializer = Deserializer(list(self.models), setter=setter, decompression_budget=decompression_budget)

        try:
            patch: PatchJson = deserializer.deserialize(patch_json)
        except UnknownReferenceError as error:
            if self.models.seen(error.id):
                logging.debug(f"""\
Dropping a patch because it contains a previously known reference (id={error.id!r}). \
Most of the time this is harmless and usually a result of updating a model on one \
side of a communications channel while it was being removed on the other end.\
""")
                return
            else:
                raise

        events = patch["events"]
        assert isinstance(events, list) # list[DocumentPatched]

        for event in events:
            # TODO: assert isinstance(event, DocumentPatchedEvent)
            DocumentPatchedEvent.handle_event(self, event, setter)

        self.models.flush_synced(lambda model: not deserializer.has_ref(model))

    def clear(self) -> None:
        ''' Remove all content from the document but do not reset title.

        Returns:
            None

        '''
        with self.models.freeze():
            while len(self._roots) > 0:
                r = next(iter(self._roots))
                self.remove_root(r)

    def destroy(self, session: Any) -> None:
        self.remove_on_change(session)
        del self._roots
        del self._theme
        del self._template
        self._session_context = None

        self.callbacks.destroy()
        self.models.destroy()
        self.modules.destroy()

        # TODO (bev) ideally this should not be needed, but removing it will probably
        # require converting all Model back-references to Document to be weakrefs
        gc.collect()

    @classmethod
    def from_json(cls, doc_json: DocJson | Serialized[DocJson], *,
            decompression_budget: DecompressionBudget | None = None) -> Document:
        ''' Load a document from JSON.

        doc_json (JSON-data) :
            A JSON-encoded document to create a new Document from.

        decompression_budget (DecompressionBudget or None, optional) :
            Resource accounting for incoming server messages.

        Returns:
            Document :

        '''
        # TODO add support for deserialization of model definitions
        if isinstance(doc_json, Serialized):
            doc_json.content["defs"] = []
        else:
            doc_json["defs"] = []

        deserializer = Deserializer(decompression_budget=decompression_budget)
        doc_struct = deserializer.deserialize(doc_json)

        config = doc_struct["config"]
        roots = doc_struct["roots"]
        title = doc_struct["title"]

        doc = Document()
        doc._set_config(config)

        for root in roots:
            doc.add_root(root)

        doc.title = title
        return doc

    @classmethod
    def from_json_string(cls, json: str) -> Document:
        ''' Load a document from JSON.

        json (str) :
            A string with a JSON-encoded document to create a new Document
            from.

        Returns:
            Document :

        '''
        json_parsed = loads(json)
        return cls.from_json(json_parsed)

    def get_model_by_id(self, model_id: ID) -> Model | None:
        ''' Find the model for the given ID in this document, or ``None`` if it
        is not found.

        Args:
            model_id (str) : The ID of the model to search for

        Returns:
            Model or None

        '''
        return self.models.get_by_id(model_id)

    def get_model_by_name(self, name: str) -> Model | None:
        ''' Find the model for the given name in this document, or ``None`` if
        it is not found.

        Args:
            name (str) : The name of the model to search for

        Returns:
            Model or None

        '''
        return self.models.get_one_by_name(name)

    def hold(self, policy: HoldPolicyType = "combine") -> None:
        ''' Activate a document hold.

        While a hold is active, no model changes will be applied, or trigger
        callbacks. Once ``unhold`` is called, the events collected during the
        hold will be applied according to the hold policy.

        Args:
            policy ('combine' or 'collect', optional):
                Whether events collected during a hold should attempt to be
                combined (default: 'combine')

                When set to ``'collect'`` all events will be collected and
                replayed in order as-is when ``unhold`` is called.

                When set to ``'combine'`` Bokeh will attempt to combine
                compatible events together. Typically, different events that
                change the same property on the same mode can be combined.
                For example, if the following sequence occurs:

                .. code-block:: python

                    doc.hold('combine')
                    slider.value = 10
                    slider.value = 11
                    slider.value = 12

                Then only *one* callback, for the last ``slider.value = 12``
                will be triggered.

        Returns:
            None

        .. note::
            ``hold`` only applies to document change events, i.e. setting
            properties on models. It does not apply to events such as
            ``ButtonClick``, etc.

        '''
        self.callbacks.hold(policy)

    def on_change(self, *callbacks: DocumentChangeCallback) -> None:
        ''' Provide callbacks to invoke if the document or any Model reachable
        from its roots changes.

        '''
        self.callbacks.on_change(*callbacks)

    def on_change_dispatch_to(self, receiver: Any) -> None:
        '''

        '''
        self.callbacks.on_change_dispatch_to(receiver)

    def on_event(self, event: str | type[Event], *callbacks: EventCallback) -> None:
        ''' Provide callbacks to invoke if a bokeh event is received.

        '''
        self.callbacks.on_event(event, *callbacks)

    def js_on_event(self, event: str | type[Event], *callbacks: JSEventCallback) -> None:
        ''' Provide JS callbacks to invoke if a bokeh event is received.

        '''
        self.callbacks.js_on_event(event, *callbacks)

    def on_message(self, msg_type: str, *callbacks: MessageCallback) -> None:
        '''

        '''
        self.callbacks.on_message(msg_type, *callbacks)

    def on_session_destroyed(self, *callbacks: SessionDestroyedCallback) -> None:
        ''' Provide callbacks to invoke when the session serving the Document
        is destroyed

        '''
        self.callbacks.on_session_destroyed(*callbacks)

    def remove_next_tick_callback(self, callback_obj: NextTickCallback) -> None:
        ''' Remove a callback added earlier with ``add_next_tick_callback``.

        Args:
            callback_obj : a value returned from ``add_next_tick_callback``

        Returns:
            None

        Raises:
            ValueError, if the callback was never added or has already been run or removed

        '''
        self.callbacks.remove_session_callback(callback_obj)

    def remove_on_change(self, *callbacks: Any) -> None:
        ''' Remove a callback added earlier with ``on_change``.

        Raises:
            KeyError, if the callback was never added

        '''
        self.callbacks.remove_on_change(*callbacks)

    def remove_on_message(self, msg_type: str, callback: MessageCallback) -> None:
        '''

        '''
        self.callbacks.remove_on_message(msg_type, callback)

    def remove_periodic_callback(self, callback_obj: PeriodicCallback) -> None:
        ''' Remove a callback added earlier with ``add_periodic_callback``

        Args:
            callback_obj : a value returned from ``add_periodic_callback``

        Returns:
            None

        Raises:
            ValueError, if the callback was never added or has already been removed

        '''
        self.callbacks.remove_session_callback(callback_obj)

    def remove_root(self, model: Model) -> None:
        ''' Remove a model as root model from this Document.

        Changes to this model may still trigger ``on_change`` callbacks
        on this document, if the model is still referred to by other
        root models.

        Args:
            model (Model) :
                The model to add as a root of this document.

        '''
        self._remove_root(model)

    def _remove_root(self, model: Model, *, setter: Setter | None = None) -> None:
        if model not in self._roots:
            return

        with self.models.freeze():
            self._roots.remove(model)

        self.callbacks.trigger_on_change(RootRemovedEvent(self, model, setter))

    def remove_timeout_callback(self, callback_obj: TimeoutCallback) -> None:
        ''' Remove a callback added earlier with ``add_timeout_callback``.

        Args:
            callback_obj : a value returned from ``add_timeout_callback``

        Returns:
            None

        Raises:
            ValueError, if the callback was never added or has already been run or removed

        '''
        self.callbacks.remove_session_callback(callback_obj)

    def replace_with_json(self, json: DocJson | Serialized[DocJson], *,
            decompression_budget: DecompressionBudget | None = None) -> None:
        ''' Overwrite everything in this document with the JSON-encoded
        document.

        json (JSON-data) :
            A JSON-encoded document to overwrite this one.

        decompression_budget (DecompressionBudget or None, optional) :
            Resource accounting for incoming server messages.

        Returns:
            None

        '''
        replacement = self.from_json(json, decompression_budget=decompression_budget)
        replacement._destructively_move(self)

    def select(self, selector: SelectorType) -> Iterable[Model]:
        ''' Query this document for objects that match the given selector.

        Args:
            selector (JSON-like query dictionary) : you can query by type or by
                name, e.g. ``{"type": HoverTool}``, ``{"name": "mycircle"}``

        Returns:
            seq[Model]

        '''
        if is_single_string_selector(selector, 'name'):
            # special-case optimization for by-name query
            return self.models.get_all_by_name(selector['name'])

        return find(self.models, selector)

    def select_one(self, selector: SelectorType) -> Model | None:
        ''' Query this document for objects that match the given selector.
        Raises an error if more than one object is found.  Returns
        single matching object, or None if nothing is found

        Args:
            selector (JSON-like query dictionary) : you can query by type or by
                name, e.g. ``{"type": HoverTool}``, ``{"name": "mycircle"}``

        Returns:
            Model or None

        '''
        result = list(self.select(selector))
        if len(result) > 1:
            raise ValueError(f"Found more than one model matching {selector}: {result!r}")
        if len(result) == 0:
            return None
        return result[0]

    def set_select(self, selector: SelectorType | type[Model], updates: dict[str, Any]) -> None:
        ''' Update objects that match a given selector with the specified
        attribute/value updates.

        Args:
            selector (JSON-like query dictionary) : you can query by type or by
                name,i e.g. ``{"type": HoverTool}``, ``{"name": "mycircle"}``
            updates (dict) : new values to set

        Returns:
            None

        '''
        from ..model import Model

        if isinstance(selector, type) and issubclass(selector, Model):
            selector = {"type": selector}
        for obj in self.select(selector):
            for key, val in updates.items():
                setattr(obj, key, val)

    def set_title(self, title: str) -> None:
        self._set_title(title)

    def _set_title(self, title: str, *, setter: Setter | None = None) -> None:
        '''

        '''
        if title is None:
            raise ValueError("Document title may not be None")
        if self._title != title:
            self._title = title
            self.callbacks.trigger_on_change(TitleChangedEvent(self, title, setter))

    @overload
    def to_json(self, *, deferred: Literal[True] = ...) -> Serialized[DocJson]: ...
    @overload
    def to_json(self, *, deferred: Literal[False]) -> DocJson: ...
    @overload
    def to_json(self, *, deferred: bool) -> DocJson | Serialized[DocJson]: ...

    def to_json(self, *, deferred: bool = True) -> DocJson | Serialized[DocJson]:
        ''' Convert this document to a serialized representation.

        .. note::
            Despite the name, the default return value is **not** directly
            JSON-serializable. With ``deferred=True`` (the default), any binary
            buffers are kept as references and the result is a ``Serialized``
            wrapper, so e.g. ``json.dumps(doc.to_json())`` will raise
            ``TypeError``. To obtain a JSON *string*, pass the result to
            ``bokeh.core.json_encoder.serialize_json``. Alternatively, pass
            ``deferred=False`` to inline any binary buffers as base64 and return
            a plain ``dict`` that is directly JSON-serializable.

        Args:
            deferred (bool) :
                If ``True`` (default), encode binary buffers lazily as
                references and return a ``Serialized`` wrapper. If ``False``,
                encode buffers immediately as inline base64 and return a plain
                ``DocJson`` dict that is directly JSON-serializable.

        Returns:
            Serialized[DocJson] | DocJson

        '''
        return self._to_json(deferred=deferred)

    @overload
    def to_static_json(self, *, deferred: Literal[True] = ...,
            models_with_ids: Iterable[Model] = ...) -> Serialized[DocJson]: ...
    @overload
    def to_static_json(self, *, deferred: Literal[False],
            models_with_ids: Iterable[Model] = ...) -> DocJson: ...
    @overload
    def to_static_json(self, *, deferred: bool,
            models_with_ids: Iterable[Model] = ...) -> DocJson | Serialized[DocJson]: ...

    def to_static_json(self, *, deferred: bool = True,
            models_with_ids: Iterable[Model] = ()) -> DocJson | Serialized[DocJson]:
        ''' Convert this document for inclusion in a static embed payload.

        Static payloads use graph-minimal model IDs. Anonymous models omit
        their construction-time IDs, while shared and cyclic models retain the
        IDs needed to reconstruct object identity. Any ID in the payload is a
        graph or runtime reconstruction detail, not a durable browser address.
        ``models_with_ids`` is reserved for model identities referenced outside
        the serialized graph.

        Embed roots should be addressed by logical key and their ordinal in
        ``Document.roots``. A root ID must not be retained solely to find its
        mount target. Canonical documents and live protocol messages must use
        :meth:`to_json` instead.

        Args:
            deferred (bool) :
                Whether binary buffers are returned separately. This has the
                same meaning as in :meth:`to_json`.

            models_with_ids (Iterable[Model]) :
                Additional models whose IDs cross an external boundary.

        Returns:
            Serialized[DocJson] | DocJson

        '''
        return self._to_json(
            deferred=deferred,
            model_ids="minimal",
            extra_models_with_ids=models_with_ids,
        )

    def _data_models(self, used: Iterable[type[HasProps]],
            registered_model_types: Iterable[type[HasProps]] | None = None) -> list[type[HasProps]]:
        ''' The data models to define for clients: the registered ones, without those of other sessions that aren't used. '''
        from ..model import Model

        # The registry is shared by all sessions of a server, but each one defines its own copy of an app's models.
        # Other sessions can open and close meanwhile, so get the modules before the models that they register and remove.
        foreign = self.modules.foreign_modules() if self.session_context is not None else frozenset()
        registered = [
            model for model in (Model.model_class_reverse_map.values() if registered_model_types is None else registered_model_types)
            if is_DataModel(model)
        ]
        own = list(self.modules.data_models())
        # Several classes can have the same name, e.g. if a notebook cell runs again. Clients know only one of them, and
        # the newest ones belong together. A class that isn't registered any more was defined by a session that closed.
        by_name = {model.__qualified_model__: model for model in [*registered, *own]}

        data_models: dict[str, type[HasProps]] = {}
        remaining = [
            *(model for model in registered if model.__module__ not in foreign),
            *own,
            *(model for model in used if is_DataModel(model) and _is_registrable(model)),
        ]
        while remaining:
            model = remaining.pop()
            name = model.__qualified_model__
            if name not in data_models:
                data_models[name] = model = by_name.get(name, model)
                remaining.extend(base for base in _data_model_bases(model) if is_DataModel(base))
        # Clients decode defaults while they define models, so the class of a default has to come before the model that has
        # it. As it also had to exist before, this is the order in which the classes were registered.
        return _data_models_in_dependency_order(sorted(data_models.values(), key=lambda model: model._registry_position))

    def _serialization_inputs(self, registered_model_types: Iterable[type[HasProps]] | None = None) -> tuple[
        list[type[HasProps]], DocumentConfig, list[Model], dict[str, list[JSEventCallback]],
    ]:
        data_models = self._data_models(dict.fromkeys(type(model) for model in self.models), registered_model_types)
        return data_models, self._config, self._roots, self.callbacks.js_event_callbacks

    def serialization_model_types(self,
            registered_model_types: Iterable[type[HasProps]] | None = None) -> tuple[type[HasProps], ...]:
        '''Inspect model classes required by this document's serialized content.

        Include global DataModel definitions, their defaults and property kinds,
        configuration, roots, and JavaScript callbacks. Unlike ``to_json()``,
        this inspection does not flush synchronized model state. For a live
        session, call it while holding the session's document lock.
        '''
        return collect_model_types(*self._serialization_inputs(registered_model_types))

    def _serialization_models(self,
            registered_model_types: Iterable[type[HasProps]] | None = None) -> tuple[tuple[HasProps, ...], tuple[type[HasProps], ...]]:
        '''Inspect model instances and classes required by serialized content.'''
        return collect_serialized_models(*self._serialization_inputs(registered_model_types))

    @contextmanager
    def _capture_serialization_models(self) -> Iterator[_SerializationModelCapture]:
        capture = _SerializationModelCapture(document=self)
        token = _SERIALIZATION_MODEL_CAPTURE.set(capture)
        try:
            yield capture
        finally:
            _SERIALIZATION_MODEL_CAPTURE.reset(token)

    @overload
    def _to_json(self, *, deferred: Literal[True] = ..., model_ids: ModelIDPolicy = ...,
            extra_models_with_ids: Iterable[Model] = ...) -> Serialized[DocJson]: ...
    @overload
    def _to_json(self, *, deferred: Literal[False], model_ids: ModelIDPolicy = ...,
            extra_models_with_ids: Iterable[Model] = ...) -> DocJson: ...
    @overload
    def _to_json(self, *, deferred: bool, model_ids: ModelIDPolicy = ...,
            extra_models_with_ids: Iterable[Model] = ...) -> DocJson | Serialized[DocJson]: ...

    def _to_json(self, *, deferred: bool = True, model_ids: ModelIDPolicy = "always",
            extra_models_with_ids: Iterable[Model] = ()) -> DocJson | Serialized[DocJson]:
        from .json import DocJson

        data_models, configuration, roots, callbacks = self._serialization_inputs()

        models_with_ids = (
            _models_with_ids([configuration, roots, callbacks]) | set(extra_models_with_ids)
        ) if model_ids == "minimal" else set()
        capture = _SERIALIZATION_MODEL_CAPTURE.get()
        capture_models = capture is not None and capture.document is self
        passes = 0
        while True:
            passes += 1
            serializer = Serializer(
                deferred=deferred,
                models_with_ids=models_with_ids if model_ids == "minimal" else None,
                compact=model_ids == "minimal",
                collect_models=capture_models,
            )
            defs = serializer.encode(data_models)
            config = serializer.encode(configuration)
            encoded_roots = serializer.encode(roots)
            encoded_callbacks = serializer.encode(callbacks)
            # The document doesn't know models inside of untyped properties, or the defaults of data models
            names = {model.__qualified_model__ for model in data_models}
            missing = [
                model for model in serializer.instance_types
                if is_DataModel(model) and _is_registrable(model) and model.__qualified_model__ not in names
            ]
            if not missing or passes == _MAX_DEFINITION_PASSES:
                break
            data_models = self._data_models([*data_models, *missing])

        doc_json = DocJson(
            version=__version__,
            title=self.title,
            config=config,
            roots=encoded_roots,
        )

        if data_models:
            doc_json["defs"] = defs
        if callbacks:
            doc_json["callbacks"] = encoded_callbacks

        self.models.flush_synced()

        if capture_models:
            assert capture is not None
            capture.model_objects.update(serializer.collected_model_objects)
            capture.model_types.update(serializer.collected_model_types)
            capture.captured = True

        if deferred:
            return Serialized(doc_json, buffers=serializer.buffers)
        else:
            return doc_json

    def unhold(self) -> None:
        ''' Turn off any active document hold and apply any collected events.

        Returns:
            None

        '''
        self.callbacks.unhold()

    def validate(self) -> None:
        ''' Perform integrity checks on the modes in this document.

        Returns:
            None

        '''
        for r in self.roots:
            refs = r.references()
            issues = check_integrity(refs)

            process_validation_issues(issues)

    # Private methods ---------------------------------------------------------

    def _set_config(self, config: DocumentConfig) -> None:
        if self._config is config:
            return

        with self.models.freeze():
            self._config = config

    def _destructively_move(self, dest_doc: Document) -> None:
        ''' Move all data in this doc to the dest_doc, leaving this doc empty.

        Args:
            dest_doc (Document) :
                The Bokeh document to populate with data from this one

        Returns:
            None

        '''

        if dest_doc is self:
            raise RuntimeError("Attempted to overwrite a document with itself")

        dest_doc.clear()
        # we have to remove ALL roots before adding any
        # to the new doc or else models referenced from multiple
        # roots could be in both docs at once, which isn't allowed.
        config = self.config
        roots: list[Model] = []

        with self.models.freeze():
            while self.roots:
                root = next(iter(self.roots))
                self.remove_root(root)
                roots.append(root)
            self._config = DocumentConfig()

        for root in roots:
            if root.document is not None:
                raise RuntimeError(f"Somehow we didn't detach {root!r}")

        if set(self.models) != self.config.references():
            raise RuntimeError(
                f"_all_models still had unexpected models in it: {self.models!r}",
            )

        dest_doc._set_config(config)

        for root in roots:
            dest_doc.add_root(root)

        dest_doc.title = self.title

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
