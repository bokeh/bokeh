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
from collections import deque
from typing import (
    TYPE_CHECKING,
    Callable,
    Generator,
    Iterator,
)

from ..model.util import visit_immediate_value_references
from ..util.datatypes import MultiValuedDict

if TYPE_CHECKING:
    from ..core.types import ID
    from ..model import Model
    from .document import Document

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'DocumentModelManager',
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class DocumentModelManager:
    ''' Manage and provide access to all of the models that belong to a Bokeh
    Document.

    The set of "all models" means specifically all the models reachable from
    references form a Document's roots.

    The manager also counts the references to each model from the other models
    in the set, plus one for each time the model appears among the roots. This
    lets ``references_changed`` update the set by only visiting the models that
    were added or lost a reference, rather than walking the entire Document.
    Whenever the counts can't account for a change, the manager falls back to
    ``recompute``.

    '''

    _document : weakref.ReferenceType[Document]
    _freeze_count: int
    _models: dict[ID, Model]
    _new_models: set[Model]
    _models_by_name: MultiValuedDict[str, Model]
    _seen_model_ids: set[ID] = set()
    _refcounts: dict[ID, int] | None
    _counted_roots: list[Model]
    _pending: list[tuple[Model, list[Model], list[Model]]]
    _pending_size: int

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
        self._new_models = set()
        self._seen_model_ids = set()
        self._refcounts = None
        self._counted_roots = []
        self._pending = []
        self._pending_size = 0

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
        self._new_models.clear()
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
        else:
            self._new_models = set(new_model for new_model in self._new_models if is_still_new(new_model))

    def invalidate(self) -> None:
        ''' Recompute the set of all models, if not currently frozen

        Returns:
            None

        '''
        self._discard_refcounts()
        if self._freeze_count == 0:  # only recompute when completely unfrozen
            self.recompute()

    def references_changed(self, model: Model, old: list[Model], new: list[Model]) -> None:
        ''' Update the set of all models after the references of one of its
        models changed, if not currently frozen.

        Only the models reachable from ``old`` and ``new`` are visited, unless
        the change can't be accounted for, in which case the set of all models
        is recomputed.

        Args:
            model (Model) : the model whose references changed

            old (list[Model]) : the models previously referenced by the changed
                value, once for each reference

            new (list[Model]) : the models now referenced by the changed value,
                once for each reference

        Returns:
            None

        '''
        if self._refcounts is not None:
            removed, added = _difference(old, new)
            if not (removed or added):
                return
            self._pending.append((model, removed, added))
            self._pending_size += len(removed) + len(added)
            if self._pending_size > len(self._models):
                # cheaper to walk the whole Document than the changes
                self._discard_refcounts()
        if self._freeze_count == 0:
            self._update()

    def recompute(self) -> None:
        ''' Recompute the set of all models based on references reachable from
        the Document's current roots.

        This computation can be expensive. Use ``freeze`` to wrap operations
        that update the model object graph to avoid over-recomputation

        .. note::
            Any models that remove during recomputation will be noted as
            "previously seen"

        '''
        document = self._document()
        if document is None:
            return

        roots = document._all_roots
        refcounts: dict[ID, int] = {}
        new_models: dict[ID, Model] = {}
        # Breadth first from one root at a time, like ``Model.references()``,
        # so that lazily created defaults are created (and numbered) in the
        # same order
        for root in roots:
            refcounts[root.id] = refcounts.get(root.id, 0) + 1
            if root.id in new_models:
                continue
            new_models[root.id] = root
            queue = deque([root])
            while queue:
                for ref in _references(queue.popleft()):
                    refcounts[ref.id] = refcounts.get(ref.id, 0) + 1
                    if ref.id not in new_models:
                        new_models[ref.id] = ref
                        queue.append(ref)

        old_models = self._models

        to_detach = [m for id, m in old_models.items() if new_models.get(id) is not m]
        to_attach = [m for id, m in new_models.items() if old_models.get(id) is not m]

        recomputed_by_name: MultiValuedDict[str, Model] = MultiValuedDict()
        for mn in new_models.values():
            if mn.name is not None:
                recomputed_by_name.add_value(mn.name, mn)

        for md in to_detach:
            self._seen_model_ids.add(md.id)
            md._detach_document()

        self._discard_refcounts()
        counted = self._attach(document, to_attach)

        self._models = new_models
        self._models_by_name = recomputed_by_name
        if counted:
            self._refcounts = refcounts
            self._counted_roots = roots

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
        if old_name is not None:
            self._models_by_name.remove_value(old_name, model)
        if new_name is not None:
            self._models_by_name.add_value(new_name, model)

    def _push_freeze(self) -> None:
        self._freeze_count += 1

    def _pop_freeze(self) -> None:
        self._freeze_count -= 1
        if self._freeze_count == 0:
            self._update()

    def _discard_refcounts(self) -> None:
        self._refcounts = None
        self._counted_roots = []
        self._pending.clear()
        self._pending_size = 0

    def _update(self) -> None:
        ''' Apply the pending reference changes, falling back to a full
        recompute if they can't be applied incrementally.

        '''
        document = self._document()
        if document is None:
            return
        if self._refcounts is None or not self._apply_pending(document):
            self.recompute()

    def _apply_pending(self, document: Document) -> bool:
        ''' Apply the reference changes recorded since the last update,
        attaching and detaching models exactly like ``recompute`` would.

        Every model that lost a reference is a candidate for removal. The
        candidates and everything they reference are visited, and a candidate
        is still part of the Document if it has more references than the
        candidates hold among themselves, which makes it and everything it
        references reachable from the rest of the Document. The other
        candidates are detached.

        Nothing is modified until the changes have been accounted for, so
        returning ``False`` leaves the manager as it was for ``recompute``.

        '''
        models = self._models
        refcounts = self._refcounts
        assert refcounts is not None
        if len(refcounts) != len(models):
            return False

        roots = document._all_roots
        changes: list[tuple[Model | None, list[Model], list[Model]]] = list(self._pending)
        if not _same_models(roots, self._counted_roots):
            changes.append((None, *_difference(self._counted_roots, roots)))
        if not changes:
            return True

        delta: dict[ID, int] = {}
        removed: list[Model] = []
        added: list[Model] = []
        for model, old, new in changes:
            if model is not None and models.get(model.id) is not model:
                return False
            for ref in old:
                delta[ref.id] = delta.get(ref.id, 0) - 1
            for ref in new:
                delta[ref.id] = delta.get(ref.id, 0) + 1
            removed.extend(old)
            added.extend(new)

        # Models that are referenced for the first time, along with everything
        # they reference that isn't part of the Document yet
        discovered: dict[ID, Model] = {}
        queue = deque(added)
        while queue:
            model = queue.popleft()
            known = models.get(model.id, discovered.get(model.id))
            if known is model:
                continue
            elif known is not None:
                return False
            discovered[model.id] = model
            refs = _references(model)
            for ref in refs:
                delta[ref.id] = delta.get(ref.id, 0) + 1
            queue.extend(refs)

        candidates: dict[ID, list[Model]] = {}
        stack = removed
        while stack:
            model = stack.pop()
            if model.id in candidates:
                continue
            known = models.get(model.id, discovered.get(model.id))
            if known is None:
                # Added and removed again since the last update
                continue
            elif known is not model:
                return False
            candidates[model.id] = refs = _references(model)
            stack.extend(refs)

        for id, count in delta.items():
            if count != 0 and id not in models and id not in discovered:
                return False

        internal: dict[ID, int] = {}
        for refs in candidates.values():
            for ref in refs:
                internal[ref.id] = internal.get(ref.id, 0) + 1

        alive: list[ID] = []
        for id in candidates:
            count = refcounts.get(id, 0) + delta.get(id, 0)
            inner = internal.get(id, 0)
            if count < inner:
                return False
            elif count > inner:
                alive.append(id)

        reachable: set[ID] = set()
        while alive:
            id = alive.pop()
            if id not in reachable:
                reachable.add(id)
                alive.extend(ref.id for ref in candidates[id] if ref.id in candidates)

        garbage = {id for id in candidates if id not in reachable}
        for id in garbage:
            for ref in candidates[id]:
                delta[ref.id] = delta.get(ref.id, 0) - 1

        to_detach = [models[id] for id in garbage if id in models]
        to_attach = [ma for id, ma in discovered.items() if id not in garbage]

        for md in to_detach:
            self._seen_model_ids.add(md.id)
            md._detach_document()

        # Like recompute, leave the models untouched if attaching fails
        self._discard_refcounts()
        counted = self._attach(document, to_attach)

        for md in to_detach:
            del models[md.id]
            if md.name is not None:
                self._models_by_name.remove_value(md.name, md)
        for ma in to_attach:
            models[ma.id] = ma
            if ma.name is not None:
                self._models_by_name.add_value(ma.name, ma)

        if counted:
            for id, count in delta.items():
                if id not in garbage:
                    refcounts[id] = refcounts.get(id, 0) + count
            for id in garbage:
                refcounts.pop(id, None)
            self._refcounts = refcounts
            self._counted_roots = roots
        return True

    def _attach(self, document: Document, models: list[Model]) -> bool:
        ''' Attach new models to the Document, returning whether their
        references are still the ones that were counted.

        '''
        counted = True
        for model in models:
            model._attach_document(document)
            self._new_models.add(model)
            themed = model.themed_values()
            if themed and not themed.keys().isdisjoint(model.properties_with_refs()):
                # Applying the theme changed references counted before attaching
                counted = False
        return counted

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------

def _references(model: Model) -> list[Model]:
    ''' The models immediately referenced by a model, once per reference. '''
    refs: list[Model] = []
    visit_immediate_value_references(model, refs.append)
    return refs

def _same_models(a: list[Model], b: list[Model]) -> bool:
    return len(a) == len(b) and all(x is y for x, y in zip(a, b))

def _difference(old: list[Model], new: list[Model]) -> tuple[list[Model], list[Model]]:
    ''' The references only in ``old`` and only in ``new``, respecting how
    often each model is referenced.

    '''
    if _same_models(old, new):
        return [], []
    counts: dict[int, int] = {}
    for model in new:
        counts[id(model)] = counts.get(id(model), 0) + 1
    removed: list[Model] = []
    for model in old:
        count = counts.get(id(model), 0)
        if count:
            counts[id(model)] = count - 1
        else:
            removed.append(model)
    added: list[Model] = []
    for model in reversed(new):
        count = counts.get(id(model), 0)
        if count:
            counts[id(model)] = count - 1
            added.append(model)
    added.reverse()
    return removed, added
