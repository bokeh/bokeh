#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Encapsulate the management of Document models with a DocumentModelManager
class.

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

import contextlib
import weakref
from collections import Counter, deque
from typing import (
    TYPE_CHECKING,
    Any,
    Callable,
    Generator,
    Iterable,
    Iterator,
)

from ..core.property.descriptors import PropertyDescriptor
from ..core.property.wrappers import PropertyValueContainer
from ..model import Model
from ..model.util import (
    can_get_models,
    has_immediate_references,
    has_unobserved_containers,
    visit_immediate_value_references,
)
from ..util.datatypes import MultiValuedDict

if TYPE_CHECKING:
    from ..core.types import ID
    from .document import Document

    type _Container = list[Any] | dict[Any, Any]
    # Lists and dicts together with the models that were in them
    type _Watched = list[tuple[_Container, list[Model]]]

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'DocumentModelManager',
)

# A theme that sets a model hands out a new copy of it on every access, so
# walking the whole graph again may find new models forever.
_MAX_WALKS = 10

# Values with more lists and dicts than this are data, not options or arguments
_MAX_DATA_CONTAINERS = 1000

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class DocumentModelManager:
    ''' Manage and provide access to all of the models that belong to a Bokeh
    Document.

    The set of "all models" means specifically all the models reachable from
    references from a Document's roots.

    The manager remembers the immediate references it counted for each model.
    Notifications can overlap or repeat, so only the difference between those
    references and the current ones changes the counts.

    '''

    _document : weakref.ReferenceType[Document]
    _freeze_count: int
    _models: dict[ID, Model]
    _new_models: set[Model]
    _models_by_name: MultiValuedDict[str, Model]
    _indexed_names: dict[ID, str]
    _seen_model_ids: set[ID] = set()
    _refcounts: Counter[ID] | None
    _counted_roots: list[Model]
    _counted_models: dict[ID, Model]
    _outgoing: dict[ID, list[Model]]
    _dirty: set[Model]
    # Models with plain lists or dicts of models, which can change without a notification
    _unobserved: dict[Model, _Watched]
    # Models with new plain lists or dicts of data that clients didn't get yet
    _unsent: set[Model]
    _known_to_clients: bool
    _updating: bool
    _nested_updates: int

    def __init__(self, document: Document):
        '''

        Args:
            document (Document): A Document to manage models for
                A weak reference to the Document will be retained

        '''
        self._document = weakref.ref(document)
        self._freeze_count = 0
        self._models = {}
        self._models_by_name = MultiValuedDict()
        self._indexed_names = {}
        self._new_models = set()
        self._seen_model_ids = set()
        self._refcounts = None
        self._counted_roots = []
        self._counted_models = {}
        self._outgoing = {}
        self._dirty = set()
        self._unobserved = {}
        self._unsent = set()
        self._known_to_clients = False
        self._updating = False
        self._nested_updates = 0

    def __len__(self) -> int:
        return len(self._models)

    def __getitem__(self, id: ID) -> Model:
        return self._models[id]

    def __setitem__(self, id: ID, model: Model) -> None:
        self._models[id] = model
        self._discard_refcounts()

    def __contains__(self, id: ID) -> bool:
        return id in self._models

    def __iter__(self) -> Iterator[Model]:
        # Callers may change the document while iterating, e.g. to apply a theme
        return iter(list(self._models.values()))

    def destroy(self) -> None:
        ''' Clean up references to the Documents models

        '''

        # probably better to implement a destroy protocol on models to
        # untangle everything, then the collect below might not be needed
        for m in self._models.values():
            m.destroy()

        del self._models
        del self._models_by_name
        self._indexed_names.clear()
        self._new_models.clear()
        self._unsent.clear()
        self._discard_refcounts()

    @contextlib.contextmanager
    def freeze(self) -> Generator[None]:
        ''' Defer expensive model recomputation until intermediate updates are
        complete.

        Making updates to the model graph might trigger events that cause more
        updates. This context manager can be used to prevent expensive model
        recomputation from happening until all events have finished and the
        Document state is quiescent.

        Example:

        .. code-block:: python

            with models.freeze():
                # updates that might change the model graph, that might trigger
                # updates that change the model graph, etc. Recomputation will
                # happen once at the end.

        '''
        self._push_freeze()
        try:
            yield
        finally:
            self._pop_freeze()

    def get_all_by_name(self, name: str) -> list[Model]:
        ''' Find all the models for this Document with a given name.

        Args:
            name (str) : the name of a model to search for

        Returns
            A list of models

        '''
        return self._models_by_name.get_all(name)

    def get_by_id(self, id: ID) -> Model | None:
        ''' Find the model for this Document with a given ID.

        Args:
            id (ID) : model ID to search for
                If no model with the given ID exists, returns None

        Return:
            a Model or None

        '''
        return self._models.get(id, None)

    def get_one_by_name(self, name: str) -> Model | None:
        ''' Find a single model for this Document with a given name.

        If multiple models are found with the name, an error is raised.

        Args:
            name (str) : the name of a model to search for

        Returns
            A model with the given name, or None

        '''
        return self._models_by_name.get_one(name, f"Found more than one model named '{name}'")

    @property
    def synced_references(self) -> set[Model]:
        return set(model for model in self._models.values() if model not in self._new_models)

    def flush_synced(self, is_still_new: Callable[[Model], bool] | None = None) -> None:
        ''' Clean up transient state of the document's models. '''
        if is_still_new is None:
            self._new_models.clear()
            self._unsent.clear()
        else:
            self._new_models = set(new_model for new_model in self._new_models if is_still_new(new_model))

    def mark_published(self, changed: set[Model], is_published: Callable[[Model], bool]) -> None:
        ''' Look at models with plain lists or dicts of data one last time when the
        next references change, because their current state was sent to a client.

        Args:
            changed (set[Model]) : models whose changes were sent

            is_published (Callable[[Model], bool]) : whether clients know a model

        '''
        for model in list(self._unsent):
            if model in changed or (model in self._new_models and is_published(model)):
                self._unsent.discard(model)
                self.mark_changed(model)

    def mark_unsent(self, model: Model) -> None:
        ''' Note that a property changed that clients don't know about yet. '''
        self.mark_changed(model)
        if self._known_to_clients:
            self._unsent.add(model)

    def invalidate(self) -> None:
        ''' Recompute the set of all models, if not currently frozen

        Returns:
            None

        '''
        self._discard_refcounts()
        if self._freeze_count == 0:  # only recompute when completely unfrozen
            self.recompute()

    def mark_changed(self, model: Model) -> None:
        ''' Note that a model's references changed. '''
        if self._models.get(model.id) is model:
            self._dirty.add(model)

    def update_changed(self) -> None:
        ''' Reconcile the marked models now or when the manager thaws. '''
        if self._dirty and self._freeze_count == 0:
            self._update()

    def references_changed(self, model: Model) -> None:
        ''' Reconcile a model's references now or when the manager thaws. '''
        self.mark_changed(model)
        self.update_changed()

    def prepare_for_clients(self) -> None:
        ''' Take in changes without a notification, for example to a plain
        list, before the first client gets to know the document.

        Later on, clients don't hear about such changes either.

        '''
        if not self._known_to_clients and self._freeze_count == 0:
            self.recompute()
            self._known_to_clients = True

    def recompute(self) -> None:
        ''' Recompute the set of all models based on references reachable from
        the Document's current roots.

        This computation can be expensive. Use ``freeze`` to wrap operations
        that update the model object graph to avoid over-recomputation

        .. note::
            Any models that remove during recomputation will be noted as
            "previously seen"

        '''
        self._discard_refcounts()
        self._update()

    # XXX (bev) In theory, this is a potential issue for long-running apps that
    # update the model graph continuously, since this set of "seen" model ids can
    # grow without bound.
    def seen(self, id: ID) -> bool:
        ''' Report whether a model id has ever previously belonged to this
        Document.

        Args:
            id (ID) : the model id of a model to check

        Returns:
            bool

        '''
        return id in self._seen_model_ids

    def update_name(self, model: Model, old_name: str | None, new_name: str | None) -> None:
        ''' Update the name for a model.

        .. note::
            This function and the internal name mapping exist to support
            optimizing the common case of name lookup for models. Keeping a
            dedicated name index is faster than using generic ``bokeh.query``
            functions with a name selector

        Args:
            model (Model) : a model to update the name for

            old_name(str, None) : a previous name for the model, or None

            new_name(str, None) : a new name for the model, or None

        Returns:
            None

        '''
        if self._models.get(model.id) is model:
            self._unindex_name(model)
            self._index_name(model, new_name)

    def _push_freeze(self) -> None:
        self._freeze_count += 1

    def _pop_freeze(self) -> None:
        self._freeze_count -= 1
        if self._freeze_count == 0:
            if self._refcounts is None:
                self.recompute()
            else:
                self._update()

    def _discard_refcounts(self) -> None:
        self._refcounts = None
        self._counted_roots = []
        self._counted_models = {}
        self._outgoing.clear()
        self._unobserved.clear()
        self._dirty.clear()

    def _update(self) -> None:
        document = self._document()
        if document is None:
            return
        if self._updating:
            # A callback made this change. The events it sends refer to models that
            # have to be attached or detached by now, so don't leave it for later.
            removed, added = self._recompute(document._all_roots)
            self._nested_updates += 1
            self._sync(document, removed, added)
            self._discard_refcounts()
            return

        self._updating = True
        walks = 0
        try:
            self._dirty.update(self._unsent)
            self._dirty.update(model for model, watched in self._unobserved.items() if _has_other_models(watched))
            while True:
                roots = document._all_roots
                dirty, self._dirty = self._dirty, set()
                changes = self._apply_pending(roots, dirty)
                if changes is None:
                    walks += 1
                    changes = self._recompute(roots)
                self._counted_roots = roots
                self._sync(document, *changes)
                # Hooks can change both properties and roots, or invalidate the counts.
                if not self._dirty and self._counted_roots == document._all_roots:
                    break
                if walks == _MAX_WALKS:
                    self._discard_refcounts()
                    break
            self._updating = False
        finally:
            if self._updating:
                self._discard_refcounts()
                self._updating = False

    def _recompute(self, roots: list[Model]) -> tuple[list[Model], list[Model]]:
        self._discard_refcounts()
        models: dict[ID, Model] = {}
        if any(type(root).references is not Model.references for root in roots):
            # An override can report reachability that isn't encoded in properties.
            for root in roots:
                models.update((model.id, model) for model in root.references())
        else:
            unique = True
            counts = Counter(root.id for root in roots)
            for root in roots:
                queue = deque([root])
                while queue:
                    model = queue.popleft()
                    if model.id not in models:
                        models[model.id] = model
                        self._outgoing[model.id] = refs = self._read_references(model)
                        counts.update(ref.id for ref in refs)
                        queue.extend(refs)
                    elif models[model.id] is not model:
                        unique = False
            # Counts by ID can't tell different models with the same ID apart
            self._refcounts = counts if unique else None
            self._counted_models = self._models

        removed = [m for id, m in self._models.items() if models.get(id) is not m]
        added = [m for id, m in models.items() if self._models.get(id) is not m]
        self._models_by_name = MultiValuedDict()
        self._indexed_names = {}
        for model in self._models.values():
            self._index_name(model, model.name)
        return removed, added

    def _apply_pending(self, roots: list[Model], dirty: set[Model]) -> tuple[list[Model], list[Model]] | None:
        counts = self._refcounts
        # Code outside of this class may have written to the models
        if counts is None or self._counted_models is not self._models or len(counts) != len(self._models):
            return None
        removed, added = _difference(self._counted_roots, roots)
        if any(type(root).references is not Model.references for root in added):
            return None
        for model in dirty:
            if self._models.get(model.id) is model:
                refs = self._read_references(model)
                lost, gained = _difference(self._outgoing[model.id], refs)
                self._outgoing[model.id] = refs
                removed.extend(lost)
                added.extend(gained)
        if not (removed or added):
            return [], []

        counts.subtract(ref.id for ref in removed)
        counts.update(ref.id for ref in added)

        # A cycle can keep its own counts positive. Only references from outside
        # this subgraph, and paths from them, can keep its models attached.
        internal: Counter[ID] = Counter()
        candidates: dict[ID, Model] = {}
        while removed:
            model = removed.pop()
            if model.id not in candidates:
                candidates[model.id] = self._models.get(model.id, model)
                refs = self._outgoing.get(model.id, [])
                internal.update(ref.id for ref in refs)
                removed.extend(refs)
            elif candidates[model.id] is not model:
                return None

        # Don't read a new model until we know its parent is still reachable.
        queue = deque(m for m in added if candidates.get(m.id) is not m)
        queue.extend(m for id, m in candidates.items() if counts[id] > internal[id])
        discovered: dict[ID, Model] = {}
        while queue:
            model = queue.popleft()
            known = self._models.get(model.id, discovered.get(model.id))
            if known is None:
                discovered[model.id] = model
                self._outgoing[model.id] = refs = self._read_references(model)
                counts.update(ref.id for ref in refs)
                queue.extend(refs)
            elif known is not model:
                # Deserialization can replace a model with another of the same ID.
                return None
            elif model.id in candidates:
                queue.extend(self._outgoing[model.id])
            candidates.pop(model.id, None)

        detached = []
        for id, model in candidates.items():
            if id in self._outgoing:
                detached.append(model)
                self._unobserved.pop(model, None)
                self._unsent.discard(model)
                counts.subtract(ref.id for ref in self._outgoing.pop(id))
        for id in candidates:
            del counts[id]
        return detached, list(discovered.values())

    def _read_references(self, model: Model) -> list[Model]:
        ''' The models immediately referenced by a model, once per reference. '''
        refs: list[Model] = []
        containers: list[_Container] = []
        visit_immediate_value_references(model, refs.append, containers)
        watched: _Watched = []
        nested: set[int] = set()
        is_plain = False
        for container in containers:
            if isinstance(container, PropertyValueContainer):
                # Only the owners hear about changes, but these affect this model as well.
                if container._holders is None:
                    container._holders = weakref.WeakSet()
                container._holders.add(model)
            else:
                is_plain = True
                # Comparing the outer containers covers the ones inside of them
                if id(container) not in nested and can_get_models(container):
                    models, inner = _models_in(container)
                    watched.append((container, models))
                    nested.update(id(item) for item in inner)
        if watched:
            self._unobserved[model] = watched
        else:
            self._unobserved.pop(model, None)
        if not is_plain or len(containers) > _MAX_DATA_CONTAINERS:
            self._unsent.discard(model)
        elif self._known_to_clients and (model.id not in self._models or model in self._new_models):
            self._unsent.add(model)
        return refs

    def _sync(self, document: Document, removed: list[Model], added: list[Model]) -> None:
        nested_updates = self._nested_updates
        theme = document.theme
        themed_values = {model: {**(model.themed_values() or {}), **theme._for_class(type(model))} for model in added}
        # Callbacks can change what is attached, so run them before touching the other models.
        with_hooks = {model for model in removed if _has_hooks(model, model.themed_values())}
        with_hooks.update(model for model, themed in themed_values.items() if _has_hooks(model, themed))
        if with_hooks:
            removed = sorted(removed, key=lambda model: model not in with_hooks)
            added = sorted(added, key=lambda model: model not in with_hooks)

        for model in removed:
            self._seen_model_ids.add(model.id)
            self._models.pop(model.id, None)
            self._unindex_name(model)
            try:
                model._detach_document()
            finally:
                # A hook may raise on either side of changing ownership. Keep
                # the index in step so the next recompute can finish the job.
                if model.document is document:
                    self._index(model)
                else:
                    self._new_models.discard(model)
                    self._unsent.discard(model)
            if self._nested_updates != nested_updates:
                # The rest is out of date, so the update has to start over.
                self._discard_refcounts()
                return

        for model in added:
            themed = themed_values[model]
            # The references were read before the theme applied
            names = themed.keys() & model.properties_with_refs() if themed else ()
            changed = _holds_references(model, names)
            try:
                model._attach_document(document)
            finally:
                if model.document is document:
                    self._index(model)
                    self._new_models.add(model)
            if self._nested_updates != nested_updates:
                self._discard_refcounts()
                return
            if changed or _holds_references(model, names, with_containers=True):
                self._dirty.add(model)

        if with_hooks:
            # Hooks can change any of these models before it could report that.
            self._dirty.update(added)

    def _index(self, model: Model) -> None:
        self._models[model.id] = model
        self._unindex_name(model)
        self._index_name(model, model.name)

    def _index_name(self, model: Model, name: str | None) -> None:
        if name is not None:
            self._indexed_names[model.id] = name
            self._models_by_name.add_value(name, model)

    def _unindex_name(self, model: Model) -> None:
        # A theme can change the name before the document is notified
        name = self._indexed_names.pop(model.id, None)
        if name is not None:
            self._models_by_name.remove_value(name, model)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------

def _has_hooks(model: Model, themed: dict[str, Any] | None) -> bool:
    ''' Whether attaching or detaching a model can run code that changes
    other models: callbacks for themed values, or an override.

    '''
    cls = type(model)
    return (
        (bool(themed) and any(model._callbacks.values())) or
        cls._attach_document is not Model._attach_document or
        cls._detach_document is not Model._detach_document
    )

def _holds_references(model: Model, names: Iterable[str], *, with_containers: bool = False) -> bool:
    # Unlike getattr, this allows required properties that are not set yet
    descriptors = (model.lookup(name) for name in names)
    values = [descriptor._get(model) for descriptor in descriptors if isinstance(descriptor, PropertyDescriptor)]
    return any(has_immediate_references(value) or (with_containers and has_unobserved_containers(value)) for value in values)

def _models_in(container: _Container) -> tuple[list[Model], list[_Container]]:
    models: list[Model] = []
    inner: list[_Container] = []
    visit_immediate_value_references(container, models.append, inner)
    return models, inner

def _has_other_models(watched: _Watched) -> bool:
    for container, known in watched:
        models: list[Model] = []
        visit_immediate_value_references(container, models.append)
        if len(models) != len(known) or any(a is not b for a, b in zip(models, known)):
            return True
    return False

def _difference(old: list[Model], new: list[Model]) -> tuple[list[Model], list[Model]]:
    ''' Return removed and added references, including repetitions. '''
    # Appending or popping shouldn't require building counts for the whole list.
    for i, (before, after) in enumerate(zip(old, new)):
        if before is not after:
            break
    else:
        return old[len(new):], new[len(old):]

    previous, current = Counter(old[i:]), Counter(new[i:])
    return list((previous - current).elements()), list((current - previous).elements())
