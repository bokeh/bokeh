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
import copy
import gc
import random
import weakref
from collections import Counter
from collections.abc import Iterable, Iterator
from contextlib import nullcontext
from typing import Any, Callable
from unittest.mock import MagicMock, patch

import pytest

from bokeh.core.has_props import Local
from bokeh.core.properties import (
    AnyRef,
    ColumnData,
    Dict,
    Instance,
    List,
    Nullable,
    Required,
    Seq,
    String,
    field,
    value,
)
from bokeh.core.property.singletons import OldValueUnavailable
from bokeh.core.types import ID
from bokeh.document import Document
from bokeh.embed import embed
from bokeh.events import DocumentReady
from bokeh.io.doc import patch_curdoc
from bokeh.model import DataModel, Model, Throttle
from bokeh.model.util import visit_immediate_value_references
from bokeh.models import (
    Button,
    Column,
    ColumnDataSource,
    CustomJS,
    Div,
    IndexedSubset,
    IndexFilter,
    InlineStyleSheet,
    Jitter,
    Line,
    Menu,
    RecordDataSource,
    Row,
    Scatter,
    Select,
    Slider,
    TabPanel,
    Tabs,
    UnionFilter,
    XYPlot,
)
from bokeh.protocol.messages import patch_doc, reconstruct_doc, reconstruct_document
from bokeh.themes import Theme

# Module under test
import bokeh.document.models as bdm # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

class Node(Model, Local):
    child = Nullable(Instance(Model), default=None)
    children = List(Instance(Model), default=[])
    mapping = Dict(String, Instance(Model), default={})

class NodeColumns(Model, Local):
    data = ColumnData(String, Seq(Instance(Model)))

def _counted_references(doc: Document) -> dict[ID, int]:
    refs = doc._all_roots
    for model in doc.models:
        visit_immediate_value_references(model, refs.append)
    return Counter(ref.id for ref in refs)

class AnyData(DataModel, Local):
    items = AnyRef(default=None)

class NodeWithOwnReferences(Model, Local):
    required = Required(Instance(Model))

    def references(self) -> set[Model]:
        return {self}

class _Graph:
    def __init__(self, rng: random.Random) -> None:
        self.doc = Document()
        self.nodes = [Node(name=rng.choice([None, "a", "b"])) for _ in range(20)]
        self.doc.add_root(self.nodes[0])
        self.callback = CustomJS(args={"target": self.nodes[1]}, code="")
        self.row = Row()
        self.row.on_change("visible", self._on_visible)
        self.theme = Theme(json={"attrs": {"Row": {"visible": False, "tags": [self.nodes[2]]}}})
        self.foreign = Div()
        Document().add_root(self.foreign)
        self.models = [*self.nodes, self.row, self.callback, self.doc.config, self.doc.config.notifications]

    def _on_visible(self, attr: str, old: bool, new: bool) -> None:
        self.nodes[0].child = None if new else self.nodes[3]

    def change(self, rng: random.Random) -> None:
        node, other = rng.choice(self.nodes), rng.choice(self.nodes)
        op = rng.randrange(19)
        if op == 0:
            node.child = other
        elif op == 1:
            node.child = None
        elif op == 2:
            node.children.append(other)
        elif op == 3 and node.children:
            node.children.pop(rng.randrange(len(node.children)))
        elif op == 4:
            node.children = rng.sample(self.nodes, rng.randrange(4))
        elif op == 5:
            node.mapping[rng.choice("xyz")] = other
        elif op == 6 and node.mapping:
            del node.mapping[rng.choice(list(node.mapping))]
        elif op == 7:
            self.doc.add_root(other)
        elif op == 8 and len(self.doc.roots) > 1:
            self.doc.remove_root(rng.choice(self.doc.roots))
        elif op == 9:
            old = list(node.children)
            node.children.append(other)
            node.trigger("children", old, node.children)
        elif op == 10:
            list.clear(node.children)
            node.children.append(other)
        elif op == 11:
            self.doc.theme = None if self.doc.theme is self.theme else self.theme
        elif op == 12:
            if self.row in self.doc.roots:
                self.doc.remove_root(self.row)
            else:
                self.doc.add_root(self.row)
        elif op == 13:
            if self.callback in node._js_property_callbacks.get("change:name", []):
                node.js_remove_on_change("name", self.callback)
            else:
                node.js_on_change("name", self.callback)
        elif op == 14:
            node.tags = [rng.choice([other.children, other.mapping, list(other.children)])]
        elif op == 15 and node.tags:
            node.tags[0] = rng.choice([other.children, other.mapping, list(other.children)])
        elif op == 16:
            self.callback.args["items"] = rng.choice([other.children, value(other.mapping), []])
        elif op == 17:
            node.tags = []
        elif op == 18:
            # Nothing is notified about this
            plain = next((tag for tag in node.tags if type(tag) is list), None)
            if plain:
                plain.pop()
            elif plain is not None:
                plain.append(other)
        if rng.random() < 0.1:
            node.name = rng.choice([None, "a", "b"])

    def step(self, rng: random.Random) -> None:
        if rng.random() < 0.05:
            with pytest.raises(RuntimeError, match="single document"):
                self.doc.add_root(self.foreign)
            self.doc.remove_root(self.foreign)
        elif rng.random() < 0.3:
            with self.doc.models.freeze():
                for _ in range(rng.randrange(1, 5)):
                    self.change(rng)
        else:
            self.change(rng)
        if rng.random() < 0.2:
            self.doc.models.flush_synced()

    def state(self) -> dict[str, object]:
        dm = self.doc.models
        # Changes without a notification are only looked at with the next update
        with dm.freeze():
            pass
        expected = {m for root in self.doc._all_roots for m in root.references()}
        assert set(dm) == expected
        assert all(dm.get_by_id(m.id) is m and m.document is self.doc for m in expected)
        assert dm._refcounts == _counted_references(self.doc)
        labels = {m: i for i, m in enumerate(self.models)}
        def ids(models: Iterable[Model]) -> set[int]:
            return {labels[m] for m in models}
        return dict(
            models=ids(dm),
            by_name={name: ids(dm.get_all_by_name(name)) for name in ("a", "b")},
            attached=ids(m for m in labels if m.document is self.doc),
            seen=ids(m for m in labels if dm.seen(m.id)),
            new=ids(dm._new_models),
            synced=ids(dm.synced_references),
        )

def _states(seed: int, *, incremental: bool) -> Iterator[dict[str, object]]:
    rng = random.Random(seed)
    graph = _Graph(rng)
    with nullcontext() if incremental else patch.object(graph.doc.models, "_apply_pending", return_value=None):
        for _ in range(150):
            graph.step(rng)
            yield graph.state()

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class TestDocumentModelManager:

    def test_basic(self) -> None:
        d = Document()
        dm = bdm.DocumentModelManager(d)
        assert len(dm) == 0
        ref = weakref.ref(d)

        # model manager should only hold a weak ref
        del d
        gc.collect()
        assert ref() is None

    def test_len(self) -> None:
        d = Document()
        dm = d.models
        assert len(dm) == 2

        r1 = Row(children=[Div()])
        r2 = Row(children=[Div(), Div()])

        d.add_root(r1)
        assert len(dm) == 4

        d.add_root(r2)
        assert len(dm) == 7

        d.remove_root(r1)
        assert len(dm) == 5

        d.remove_root(r2)
        assert len(dm) == 2

    def test_setitem_getitem(self) -> None:
        d = Document()
        dm = bdm.DocumentModelManager(d)
        assert len(dm) == 0

        m = Div()

        dm[m.id] = m
        assert len(dm) == 1

        assert dm[m.id] is m

        with pytest.raises(KeyError):
            dm["junk"]

    def test_contains(self) -> None:
        d = Document()
        dm = bdm.DocumentModelManager(d)
        assert len(dm) == 0

        m = Div()

        dm[m.id] = m

        assert m.id in dm
        assert "junk" not in dm

    def test_iter(self) -> None:
        d = Document()
        dm = bdm.DocumentModelManager(d)
        assert len(dm) == 0

        m1 = Div()
        m2 = Div()
        m3 = Div()

        dm["m1"] = m1
        dm["m2"] = m2
        dm["m3"] = m3

        result = set()
        for m in dm:
            result.add(m)

        assert result == {m1, m2, m3}

    def test_destroy(self) -> None:
        d = Document()
        dm = d.models
        assert len(dm) == 2

        m1 = Div()
        m2 = Div()
        m3 = Div()

        d.add_root(m1)
        d.add_root(m2)
        d.add_root(m3)
        for m in [m1, m2, m3]:
            assert m._document is d

        assert dm.destroy() is None

        assert not hasattr(dm, "_models")
        assert not hasattr(dm, "_models_by_name")

        for m in [m1, m2, m3]:
            assert m._document is None

    @pytest.mark.parametrize("synced", [True, False])
    def test_destroy_releases_roots(self, synced: bool) -> None:
        d = Document()
        root = Row()
        ref = weakref.ref(root)
        d.add_root(root)
        if synced:
            d.models.flush_synced()
        del root
        def watch(event: object) -> None:
            pass
        d.on_change(watch)
        d.destroy(watch)
        gc.collect()
        assert ref() is None

    def test_discard_counts_releases_replaced_root(self) -> None:
        d = Document()
        root = Row()
        ref = weakref.ref(root)
        d.add_root(root)
        d.models.flush_synced()
        d.theme = Theme(json={"attrs": {"Row": {"children": [Div()]}}})
        with d.models.freeze():
            d.remove_root(root)
            d.add_root(Row())
        del root
        gc.collect()
        assert ref() is None

    def test_callback_error_does_not_leave_manager_frozen(self) -> None:
        d = Document()
        row = Row()
        d.add_root(row)
        child = Div()
        def fail(attr: str, old: object, new: object) -> None:
            raise ValueError("callback failed")
        row.on_change("children", fail)
        with pytest.raises(ValueError, match="callback failed"), d.models.freeze():
            row.children.append(child)
        row.remove_on_change("children", fail)
        other = Div()
        row.children.append(other)
        assert child.document is other.document is d

    @patch("bokeh.document.models.DocumentModelManager.recompute")
    def test_freeze(self, mock_recompute: MagicMock) -> None:
        d = Document()
        dm = bdm.DocumentModelManager(d)
        mock_recompute.reset_mock()

        assert dm._freeze_count == 0

        with dm.freeze():
            assert dm._freeze_count == 1
            assert not mock_recompute.called

            with dm.freeze():
                assert dm._freeze_count == 2
                assert not mock_recompute.called

            assert dm._freeze_count == 1
            assert not mock_recompute.called

        assert dm._freeze_count == 0
        assert mock_recompute.called  # called here

    def test_get_all_by_name(self) -> None:
        d = Document()
        dm = d.models
        assert len(dm) == 2

        m1 = Div(name="foo")
        m2 = Div(name="foo")
        m3 = Div(name="bar")

        d.add_root(m1)
        d.add_root(m2)
        d.add_root(m3)

        assert set(dm.get_all_by_name("foo")) == {m1, m2}
        assert set(dm.get_all_by_name("bar")) == {m3}
        assert set(dm.get_all_by_name("baz")) == set()

    def test_get_all_by_id(self) -> None:
        d = Document()
        dm = d.models
        assert len(dm) == 2

        m1 = Div()
        m2 = Div()

        d.add_root(m1)
        d.add_root(m2)

        assert dm.get_by_id(m1.id) is m1
        assert dm.get_by_id(m2.id) is m2
        assert dm.get_by_id(ID("junk")) is None

    def test_get_one_by_name(self) -> None:
        d = Document()
        dm = d.models
        assert len(dm) == 2

        m1 = Div(name="foo")
        m2 = Div(name="foo")
        m3 = Div(name="bar")

        d.add_root(m1)
        d.add_root(m2)
        d.add_root(m3)

        with pytest.raises(ValueError):
            dm.get_one_by_name("foo")
        assert dm.get_one_by_name("bar") is m3
        assert dm.get_one_by_name("baz") is None

    @patch("bokeh.document.models.DocumentModelManager.recompute")
    def test_invalidate(self, mock_recompute: MagicMock) -> None:
        d = Document()
        dm = bdm.DocumentModelManager(d)
        mock_recompute.reset_mock()

        with dm.freeze():
            dm.invalidate()
            assert not mock_recompute.called

        assert mock_recompute.call_count == 1

        dm.invalidate()
        assert mock_recompute.call_count == 2

    # This is an indeirect test that documents are attached/detached
    def test_recompute(self) -> None:
        d = Document()
        dm = d.models
        assert len(dm) == 2

        r1 = Row(children=[Div(name="dr1")])
        r2 = Row(children=[Div(name="dr2"), Div(name="dr2")])

        d.add_root(r1)
        d.add_root(r2)

        assert set(dm._models_by_name._dict) == {"dr1", "dr2"}

        for m in dm:
            assert m._document is d

        d.remove_root(r1)
        for m in dm:
            assert m._document is d

        assert r1._document is None
        assert r1.children[0]._document is None

        assert set(dm._models_by_name._dict) == {"dr2"}



    def test_seen(self) -> None:
        d = Document()
        dm = d.models
        assert len(dm) == 2

        m1 = Div()
        m2 = Div()

        d.add_root(m1)
        d.add_root(m2)

        assert not dm.seen(m1.id)
        assert not dm.seen(m2.id)

        d.remove_root(m2)

        assert not dm.seen(m1.id)
        assert dm.seen(m2.id)

        d.remove_root(m1)

        assert dm.seen(m1.id)
        assert dm.seen(m2.id)

    def test_update_name(self) -> None:
        d = Document()
        dm = d.models
        assert len(dm) == 2

        m1 = Div(name="foo")
        m2 = Div()
        m3 = Div(name="bar")

        d.add_root(m1)
        d.add_root(m2)
        d.add_root(m3)

        assert set(dm.get_all_by_name("foo")) == {m1}
        assert set(dm.get_all_by_name("bar")) == {m3}

        dm.update_name(m1, "foo", "baz")

        assert set(dm.get_all_by_name("baz")) == {m1}
        assert set(dm.get_all_by_name("foo")) == set()
        assert set(dm.get_all_by_name("bar")) == {m3}

        dm.update_name(m2, None, "baz")
        dm.update_name(m3, "bar", "baz")

        assert set(dm.get_all_by_name("baz")) == {m1, m2, m3}
        assert set(dm.get_all_by_name("foo")) == set()
        assert set(dm.get_all_by_name("bar")) == set()

    def test_flush_synced(self) -> None:
        class SomeModel(Model, Local):
            child = Nullable(Instance(Model), default=None)

        child0 = SomeModel()
        child1 = SomeModel()
        child2 = SomeModel()
        d = Document()
        config_refs = d.config.references()
        d.add_root(child0)
        d.add_root(child1)

        assert d.models._new_models == {child0, child1}
        assert d.models.synced_references == config_refs
        d.models.flush_synced()
        assert d.models._new_models == set()
        assert d.models.synced_references == config_refs | {child0, child1}

        d.add_root(child2)
        assert d.models._new_models == {child2}
        assert d.models.synced_references == config_refs | {child0, child1}

        child2.child = child0
        assert d.models._new_models == {child2}
        assert d.models.synced_references == config_refs | {child0, child1}
        d.models.flush_synced()
        assert d.models._new_models == set()
        assert d.models.synced_references == config_refs | {child0, child1, child2}

    def test_flush_synced_with_fn(self) -> None:
        class SomeModel(Model, Local):
            child = Nullable(Instance(Model), default=None)

        child0 = SomeModel()
        child1 = SomeModel()
        child2 = SomeModel(child=child0)
        d = Document()
        config_refs = d.config.references()
        d.add_root(child0)
        d.add_root(child1)
        d.add_root(child2)

        assert d.models._new_models == {child0, child1, child2}
        assert d.models.synced_references == config_refs
        d.models.flush_synced(lambda model: model.child is not None)
        assert d.models._new_models == {child2}
        assert d.models.synced_references == config_refs | {child0, child1}

class TestIncrementalUpdates:

    def _doc(self, n: int) -> tuple[Document, Row, list[Row]]:
        d = Document()
        rows = [Row(children=[Div(), Div()]) for _ in range(n)]
        col = Row(children=list(rows))
        d.add_root(col)
        d.models.flush_synced()
        return d, col, rows

    # Regressions for #15940
    def test_shared_js_callback_still_receives_patches(self) -> None:
        d = Document()
        a, b = Div(), Div()
        target = Div()
        cb = CustomJS(args={"target": target}, code="")
        a.js_on_change("text", cb)
        b.js_on_change("text", cb)
        d.add_root(Row(a, b))
        d.models.flush_synced()
        a.js_remove_on_change("text", cb)
        d.apply_json_patch({"events": [{"kind": "ModelChanged", "model": {"id": cb.id}, "attr": "code", "new": "console.log(1)"}]})
        assert cb.code == "console.log(1)"
        assert {cb, target} <= d.models.synced_references

    def test_append_reconciles_cleared_children(self) -> None:
        d = Document()
        old, new = Div(name="old"), Div()
        row = Row(old)
        d.add_root(row)
        list.clear(row.children)
        row.children.append(new)
        assert old.document is None
        assert d.get_model_by_name("old") is None
        assert new.document is d

    def test_removing_parent_detaches_unreported_children(self) -> None:
        d = Document()
        child = Div()
        row = Row(child)
        d.add_root(row)
        list.clear(row.children)
        d.remove_root(row)
        assert child.document is None
        assert d.models.seen(child.id)
        assert set(d.models) == d.config.references()

    def test_config_change_reconciles_deleted_default(self) -> None:
        d = Document()
        old = d.config.notifications
        del d.config.notifications
        current = d.config.notifications
        d.config.tags = [Div()]
        assert old is not None and old.document is None
        assert current is not None and current.document is d

    def test_detach_callback_adds_replacement(self) -> None:
        d = Document(theme=Theme(json={"attrs": {"Div": {"visible": False}}}))
        child, replacement = Div(), Div()
        row = Row(child)
        d.add_root(row)
        child.on_change("visible", lambda attr, old, new: row.children.append(replacement))
        row.children.pop()
        assert child.document is None
        assert replacement.document is d
        assert d.models._refcounts == _counted_references(d)

    def test_scalar_theme_callback_moves_synced_reference(self) -> None:
        d = Document()
        child = Div()
        parent = Node(child=child)
        row = Row()
        d.add_root(parent)
        d.add_root(row)
        d.models.flush_synced()
        def move(attr: str, old: bool, new: bool) -> None:
            parent.child = None
        row.on_change("visible", move)
        d.theme = Theme(json={"attrs": {"Row": {"visible": False, "tags": [child]}}})
        assert child in d.models.synced_references
        assert not d.models.seen(child.id)

    def test_scalar_callback_sees_removed_theme_references(self) -> None:
        child = Div()
        d = Document()
        row = Row()
        d.add_root(row)
        d.theme = Theme(json={"attrs": {"Row": {"visible": False, "tags": [child]}}})
        observed: list[Document | None] = []
        row.on_change("visible", lambda attr, old, new: observed.append(child.document))
        d.theme = None
        assert observed == [None]

    def test_theme_publishing_multiple_reference_properties(self) -> None:
        d = Document()
        row = Row()
        d.add_root(row)
        attrs = {"children": [Div() for _ in range(4)], "tags": [Div() for _ in range(4)]}
        d.theme = Theme(json={"attrs": {"Row": attrs}})
        d.remove_root(row)
        assert set(d.models) == d.config.references()

    def test_transient_panel_is_not_traversed(self) -> None:
        d = Document()
        tabs = Tabs()
        d.add_root(tabs)
        with d.models.freeze():
            tabs.tabs.append(TabPanel())
            tabs.tabs.pop()
        panel = TabPanel(child=Div())
        tabs.tabs.append(panel)
        assert panel.document is d

    def test_transient_panel_on_removed_parent_is_not_traversed(self) -> None:
        d = Document()
        tabs = Tabs()
        d.add_root(tabs)
        with d.models.freeze():
            tabs.tabs.append(TabPanel())
            d.remove_root(tabs)
        assert set(d.models) == d.config.references()

    def test_scalar_theme_callback_adds_child_on_attach(self) -> None:
        d = Document(theme=Theme(json={"attrs": {"Row": {"visible": False}}}))
        row, child = Row(), Div()
        row.on_change("visible", lambda attr, old, new: row.children.append(child))
        d.add_root(row)
        assert child.document is d

    def test_attach_applies_reference_theme(self) -> None:
        child = Div()
        d = Document(theme=Theme(json={"attrs": {"Row": {"children": [child]}}}))
        d.add_root(Row())
        assert child.document is d

    def test_attach_removes_previous_theme(self) -> None:
        d = Document()
        row, child = Row(), Div()
        row.apply_theme({"children": [child]})
        d.add_root(row)
        assert child.document is None
        assert child.id not in d.models

    def test_detach_removes_themed_name(self) -> None:
        d = Document()
        leaf = Div()
        d.add_root(leaf)
        d.theme = Theme(json={"attrs": {"Div": {"name": "themed"}}})
        d.remove_root(leaf)
        assert d.get_model_by_name("themed") is None

    def test_recompute_respects_root_references(self) -> None:
        extra = Div()
        class Extra(Node):
            def references(self) -> set[Model]:
                return super().references() | {extra}

        d = Document()
        root = Extra()
        d.add_root(root)
        d.models.recompute()
        assert extra.document is d
        d.remove_root(root)
        assert extra.document is None

    def test_restoring_child_after_failed_attachment(self) -> None:
        d, other = Document(), Document()
        before, owned = Div(), Div()
        other.add_root(owned)
        row = Row(before)
        d.add_root(row)
        with pytest.raises(RuntimeError, match="single document"):
            row.children = [owned]
        row.children = [before]
        assert before.document is d
        assert owned.document is other

    def test_failed_attachment_does_not_orphan_sibling(self) -> None:
        d, other = Document(), Document()
        first, owned = Div(), Div()
        other.add_root(owned)
        row = Row()
        d.add_root(row)
        with pytest.raises(RuntimeError, match="single document"):
            row.children = [first, owned]
        row.children = []
        assert first.document is None

    def test_attach_error_after_setting_document_can_be_undone(self) -> None:
        class BrokenAttach(Node):
            def _attach_document(self, doc: Document) -> None:
                super()._attach_document(doc)
                raise ValueError("after attach")

        d = Document()
        child = BrokenAttach()
        root = Node()
        d.add_root(root)
        with pytest.raises(ValueError, match="after attach"):
            root.child = child
        root.child = None
        assert child.document is None
        assert child.id not in d.models

    def test_detach_error_before_clearing_document_can_be_retried(self) -> None:
        d = Document()
        child = Node()
        root = Node(child=child)
        d.add_root(root)
        with patch.object(child, "_detach_document", side_effect=ValueError("before detach")), pytest.raises(ValueError, match="before detach"):
            root.child = None
        assert d.models._refcounts is None
        root.children.append(Div())
        assert child.document is None
        assert child.id not in d.models

    def test_removal_only_reads_changed_parent(self) -> None:
        d, col, rows = self._doc(10)
        with patch.object(bdm, "visit_immediate_value_references", wraps=bdm.visit_immediate_value_references) as refs, \
             patch.object(d.models, "_recompute", wraps=d.models._recompute) as recompute:
            col.children.pop()
        assert not recompute.called
        assert {c.args[0] for c in refs.call_args_list} == {col}
        assert rows[-1].document is None
        assert all(m.document is None for m in rows[-1].children)
        assert all(d.models.seen(m.id) for m in [rows[-1], *rows[-1].children])
        assert d.models._refcounts is not None
        assert len(d.models) == len(d.models._refcounts) == 2 + 1 + 9*3
        assert d.models._refcounts == _counted_references(d)

    def test_addition_only_visits_added_models(self) -> None:
        d, col, _ = self._doc(10)
        row = Row(children=[Div(name="a")])
        with patch.object(d.models, "_recompute", wraps=d.models._recompute) as recompute:
            col.children.append(row)
        assert not recompute.called
        assert row.document is d and row.children[0].document is d
        assert d.models._new_models == {row, row.children[0]}
        assert d.models.get_one_by_name("a") is row.children[0]
        assert d.models._refcounts == _counted_references(d)

    def test_shared_model_stays_attached(self) -> None:
        d, col, rows = self._doc(2)
        shared = Div(name="a")
        rows[0].children.append(shared)
        rows[1].children.append(shared)
        d.models.flush_synced()

        col.children.remove(rows[0])
        assert rows[0].document is None
        assert shared.document is d
        assert not d.models.seen(shared.id)
        assert shared in d.models.synced_references
        assert d.models.get_one_by_name("a") is shared

        col.children.remove(rows[1])
        assert shared.document is None
        assert d.models.seen(shared.id)
        assert d.models.get_one_by_name("a") is None

    def test_model_referenced_twice_by_one_value(self) -> None:
        d = Document()
        div = Div()
        node = Node(children=[div, div])
        d.add_root(node)
        node.children = [div]
        assert div.document is d
        node.children = []
        assert div.document is None

    def test_reordering_repeated_references_preserves_synced_models(self) -> None:
        d = Document()
        a, b = Div(), Div()
        node = Node(children=[a, b, a])
        d.add_root(node)
        d.models.flush_synced()
        node.children = [b, a, b]
        assert {a, b} <= d.models.synced_references
        assert d.models._refcounts == _counted_references(d)

    def test_cycle_is_detached(self) -> None:
        d = Document()
        a, b = Node(), Node()
        a.child = b
        b.child = a
        root = Node(children=[a])
        d.add_root(root)
        assert a.document is d and b.document is d

        with patch.object(d.models, "_recompute", wraps=d.models._recompute) as recompute:
            root.children = []
        assert not recompute.called
        assert a.document is None and b.document is None
        assert set(d.models) == {root, *d.config.references()}

    def test_cycle_reachable_from_elsewhere_stays_attached(self) -> None:
        d = Document()
        a, b = Node(), Node()
        a.child = b
        b.child = a
        root = Node(children=[a], child=b)
        d.add_root(root)

        root.children = []
        assert a.document is d and b.document is d
        root.child = None
        assert a.document is None and b.document is None

    def test_readded_model_is_new(self) -> None:
        d, col, _ = self._doc(3)
        row = col.children.pop()
        assert d.models.seen(row.id)
        col.children.append(row)
        assert row.document is d
        assert row in d.models._new_models
        assert row not in d.models.synced_references

    def test_moved_model_stays_synced(self) -> None:
        d, _, rows = self._doc(3)
        div = rows[0].children[0]
        with d.models.freeze():
            rows[0].children = []
            rows[1].children.append(div)
        assert div.document is d
        assert not d.models.seen(div.id)
        assert div in d.models.synced_references
        assert rows[0].children == [] and rows[0].document is d

    def test_model_added_and_removed_while_frozen(self) -> None:
        d, col, _ = self._doc(3)
        row = Row(children=[Div()])
        with d.models.freeze():
            col.children.append(row)
            col.children.remove(row)
        assert row.document is None
        assert not d.models.seen(row.id)
        assert row not in d.models._new_models
        assert d.models._refcounts == _counted_references(d)

    def test_model_added_to_removed_model_while_frozen(self) -> None:
        d = Document()
        node = Node()
        root = Node(child=node)
        d.add_root(root)
        div = Div()
        with d.models.freeze():
            root.child = None
            node.child = div
        assert node.document is None
        assert div.document is None
        assert div not in d.models._new_models
        assert not d.models.seen(div.id)

    def test_roots_are_updated_incrementally(self) -> None:
        d, col, rows = self._doc(3)
        row = Row(children=[Div()])
        with patch.object(d.models, "_recompute", wraps=d.models._recompute) as recompute:
            d.add_root(row)
            d.remove_root(col)
        assert not recompute.called
        assert row.document is d
        assert col.document is None and all(r.document is None for r in rows)
        assert d.models._refcounts == _counted_references(d)

    def test_freeze_without_changes_does_not_recompute(self) -> None:
        d, _, _ = self._doc(3)
        with patch.object(d.models, "_recompute") as recompute:
            with d.models.freeze():
                pass
        assert not recompute.called

    def test_setitem_falls_back_to_recompute(self) -> None:
        d, col, _ = self._doc(3)
        div = Div()
        d.models[div.id] = div
        with patch.object(d.models, "_recompute", wraps=d.models._recompute) as recompute:
            col.children.pop()
        assert recompute.called
        assert div.id not in d.models

    def test_setitem_with_an_existing_id_falls_back_to_recompute(self) -> None:
        d, col, rows = self._doc(3)
        d.models[rows[0].id] = Div()
        col.children.pop()
        assert d.models.get_by_id(rows[0].id) is rows[0]
        assert d.models._refcounts == _counted_references(d)

    def test_replaced_index_falls_back_to_recompute(self) -> None:
        d, col, rows = self._doc(2)
        old, new = rows[0], Row(children=[Div(), Div()])
        # Panel updates the models itself to avoid walking the whole document
        list.__setitem__(col.children, 0, new)
        for model in (old, *old.children):
            model._detach_document()
        for model in (new, *new.children):
            model._attach_document(d)
        d.models._models = {m.id: m for m in [*col.references(), d.config, d.config.notifications]}

        rows[1].children.pop()
        assert set(d.models) == {*col.references(), d.config, d.config.notifications}
        assert d.models._refcounts == _counted_references(d)

    @pytest.mark.parametrize("frozen", [False, True])
    def test_invalidate_picks_up_unreported_changes(self, frozen: bool) -> None:
        d, _, rows = self._doc(2)
        div = Div()
        with d.models.freeze() if frozen else nullcontext():
            list.append(rows[0].children, div)
            d.models.invalidate()
        assert div.document is d

    def test_unreported_addition_needs_no_recompute(self) -> None:
        d, _, rows = self._doc(3)
        div = Div()
        # an untracked change to the graph, referencing a model that isn't attached
        list.append(rows[0].children, div)
        with patch.object(d.models, "_recompute", wraps=d.models._recompute) as recompute:
            rows[0].children = []
        assert not recompute.called
        assert div.document is None
        assert d.models._refcounts == _counted_references(d)

    def test_models_can_change_while_iterating(self) -> None:
        d, col, rows = self._doc(3)
        before = set(d.models)
        visited = set()
        for model in d.models:
            visited.add(model)
            if model in rows:
                col.children.remove(model)
                col.children.append(Div())
        assert visited == before
        assert all(row.document is None for row in rows)

    def test_theme_that_sets_a_reference(self) -> None:
        d = Document()
        nodes = [Node(), Node()]
        root = Node(children=nodes)
        d.add_root(root)
        d.theme = Theme(json={"attrs": {"Node": {"child": Div()}}})
        assert all(isinstance(node.child, Div) for node in [root, *nodes])

        node = Node()
        root.children.append(node)
        assert isinstance(node.child, Div)
        themed = d.models.get_by_id(node.child.id)
        assert themed is not None and themed.document is d
        d.remove_root(root)
        assert set(d.models) == {d.config, d.config.notifications}

    def test_theme_that_sets_a_model_it_applies_to(self) -> None:
        d = Document(theme=Theme(json={"attrs": {"Node": {"child": Node()}}}))
        root = Node()
        d.add_root(root)
        assert root.document is d
        d.remove_root(root)
        assert root.document is None

    def test_hinted_change_updates_references_immediately(self) -> None:
        div, streamed = Div(), Div()
        source = NodeColumns(data=dict(x=[div]))
        root = Node(child=source)
        d = Document()
        d.add_root(root)
        with patch.object(d.models, "_recompute", wraps=d.models._recompute) as recompute:
            source.data._stream(d, source, dict(x=[streamed]))
        assert not recompute.called
        assert streamed.document is d
        assert d.models._refcounts == _counted_references(d)

    def test_unavailable_old_value_reconciles_counted_references(self) -> None:
        d, _, rows = self._doc(3)
        removed = rows[0].children[0]
        list.remove(rows[0].children, removed)
        rows[0].trigger("children", OldValueUnavailable, rows[0].children)
        assert removed.document is None
        assert d.models._refcounts == _counted_references(d)

    def test_replacement_with_the_same_id_falls_back_to_recompute(self) -> None:
        d, col, rows = self._doc(2)
        other = Document.from_json(d.to_json())
        [copy] = other.roots
        other.clear()
        new = copy.children[0]
        assert new.id == rows[0].id and new is not rows[0]

        col.children[0] = new
        assert rows[0].document is None
        assert new.document is d
        assert d.models.get_by_id(new.id) is new
        assert d.models._refcounts == _counted_references(d)

    def test_large_replacement_only_reads_new_subtree_and_parent(self) -> None:
        d, col, _ = self._doc(1)
        with patch.object(d.models, "_recompute", wraps=d.models._recompute) as recompute:
            col.children = [Div() for _ in range(len(d.models) + 1)]
        assert not recompute.called
        assert all(m.document is d for m in col.children)
        assert d.models._refcounts == _counted_references(d)

    def test_attach_callback_changes_model_that_is_not_attached_yet(self) -> None:
        d = Document()
        d.theme = Theme(json={"attrs": {"Row": {"visible": False}}})
        row, node, old, new = Row(), Node(), Div(), Div()
        node.child = old
        def replace(attr: str, before: bool, after: bool) -> None:
            node.child = new
        row.on_change("visible", replace)
        d.add_root(Node(children=[row, node]))
        assert node.child is new
        assert new.document is d
        assert old.document is None
        assert d.models._refcounts == _counted_references(d)

    def test_change_without_models_does_not_read_other_references(self) -> None:
        _doc, col, _ = self._doc(3)
        with patch.object(bdm, "visit_immediate_value_references", wraps=bdm.visit_immediate_value_references) as refs:
            col.styles = {"color": "red"}
            col.tags = ["a"]
        assert not refs.called

    def test_embedding_with_a_theme_keeps_models_of_callbacks_attached(self) -> None:
        other = Document()
        target = Div()
        other.add_root(target)
        d = Document()
        root = Row(children=[Row(children=[Div()])])
        d.add_root(root)
        d.js_on_event(DocumentReady, CustomJS(args={"target": target}, code=""))
        embed(root, theme=Theme(json={"attrs": {"Div": {"tags": ["x"]}}})).to_dict()
        assert target.document is other

    def test_owners_of_a_shared_container_change_together(self) -> None:
        d = Document()
        x = Div(name="x")
        a = CustomJS(args={"x": x})
        b = CustomJS(args=a.args)
        assert a.args is b.args
        d.add_root(a)
        d.add_root(b)
        found: list[Model | None] = []
        for callback in (a, b):
            callback.on_change("args", lambda attr, old, new: found.append(d.get_model_by_name("x")))
        a.args.pop("x")
        assert found == [None, None]
        assert x.document is None

    def test_root_removed_while_a_theme_renames_it(self) -> None:
        d, row = Document(), Row()
        d.add_root(row)
        d.theme = Theme(json={"attrs": {"Row": {"name": "old", "tags": [Div()]}}})
        row.on_change("tags", lambda attr, old, new: d.remove_root(row))
        d.theme = None
        assert row.document is None
        assert d.get_model_by_name("old") is None

    def test_clearing_a_list_detaches_its_models(self) -> None:
        _doc, _, rows = self._doc(2)
        divs = list(rows[0].children)
        rows[0].children.clear()
        assert all(div.document is None for div in divs)

    def test_attach_callback_that_reverts_the_theme(self) -> None:
        d = Document(theme=Theme(json={"attrs": {"Row": {"visible": False}}}))
        row, node, old, new = Row(), Node(), Div(), Div()
        node.child = old
        def replace(attr: str, before: bool, after: bool) -> None:
            if not after:
                node.child = new
                row.unapply_theme()
        row.on_change("visible", replace)
        d.add_root(Node(children=[row, node]))
        assert old.document is None
        assert new.document is d
        assert d.models._refcounts == _counted_references(d)

    def test_different_models_with_the_same_id(self) -> None:
        d, col, rows = self._doc(1)
        first = rows[0]
        other = Document.from_json(d.to_json())
        [copy] = other.roots
        other.clear()
        second = copy.children[0]
        assert second.id == first.id
        with d.models.freeze():
            col.children = [first, second]
        col.children.remove(first)
        assert first.document is None
        assert second.document is d
        assert d.models.get_by_id(second.id) is second

    def test_callback_shared_by_a_clone_stays_attached(self) -> None:
        d, a = Document(), Div()
        a.js_on_change("text", CustomJS())
        b = a.clone()
        d.add_root(a)
        d.add_root(b)
        x = CustomJS()
        a.js_on_change("text", x)
        d.remove_root(a)
        assert x in b.references()
        assert x.document is d

    @pytest.mark.parametrize("attr", ["styles", "context_menu", "tags"])
    def test_theme_callback_sees_all_references_of_the_theme(self, attr: str) -> None:
        d, x, y, row = Document(), Div(), Menu(), Row()
        owner = Column(x, Div(tags=[y]))
        d.add_root(owner)
        d.add_root(row)
        d.models.flush_synced()
        row.on_change(attr, lambda attr, old, new: owner.children.clear())
        d.theme = Theme(json={"attrs": {"Row": {"styles": {"color": "red"}, "tags": [x], "context_menu": y}}})
        assert not d.models.seen(x.id)
        assert x in d.models.synced_references

    @pytest.mark.parametrize("attr", ["name", "tags", "visible"])
    def test_theme_callback_finds_model_by_its_new_name(self, attr: str) -> None:
        d, row = Document(), Row()
        d.add_root(row)
        found: list[Model | None] = []
        row.on_change(attr, lambda attr, old, new: found.append(d.get_model_by_name("new")))
        d.theme = Theme(json={"attrs": {"Row": {"name": "new", "tags": [Div()], "visible": False}}})
        assert found == [row]

    def test_renaming_does_not_walk_the_document(self) -> None:
        d, _, rows = self._doc(2)
        with patch.object(bdm, "visit_immediate_value_references", wraps=bdm.visit_immediate_value_references) as refs:
            d.theme = Theme(json={"attrs": {"Row": {"name": "new"}}})
        assert not refs.called
        assert len(d.models.get_all_by_name("new")) == len(rows) + 1

    @pytest.mark.parametrize("title", ["themed", None])
    def test_theme_replaces_a_default_model(self, title: str | None) -> None:
        d = Document(theme=Theme(json={"attrs": {"Plot": {"title": title}}}))
        plot = XYPlot()
        default = plot.title
        d.add_root(plot)
        assert default.document is None
        assert plot.title is None or plot.title.document is d
        assert d.models._refcounts == _counted_references(d)

    def test_replacing_a_model_in_a_shared_container(self) -> None:
        d = Document(theme=Theme(json={"attrs": {"Div": {"visible": False}}}))
        other, x, y = Document(), Div(), Div()
        a = CustomJS(args={"v": x})
        b = CustomJS(args=a.args)
        d.add_root(a)
        d.add_root(b)
        y.on_change("visible", lambda attr, old, new: other.add_root(x))
        a.args["v"] = y
        assert x.document is other
        assert y.document is d

    def test_adding_a_js_callback_notifies_once(self) -> None:
        d, div = Document(), Div()
        d.add_root(div)
        events: list[object] = []
        d.on_change(events.append)
        for _ in range(2):
            div.js_on_change("text", CustomJS())
        assert len(events) == 2

    def test_detach_callback_changes_model_added_with_it(self) -> None:
        d = Document(theme=Theme(json={"attrs": {"Div": {"text": "themed"}}}))
        removed, added, new = Div(), Row(), Div()
        d.add_root(removed)
        removed.on_change("text", lambda attr, old, new_: added.children.append(new))
        with d.models.freeze():
            d.remove_root(removed)
            d.add_root(added)
        assert new.document is d

    def test_different_models_with_the_same_id_in_a_removed_parent(self) -> None:
        source = Document()
        source.add_root(Div())
        copies: list[Model] = []
        for _ in range(2):
            loaded = Document.from_json(source.to_json())
            copies.extend(loaded.roots)
            loaded.clear()
        first, second = copies
        assert first.id == second.id and first is not second

        d, col, rows = self._doc(1)
        with d.models.freeze():
            col.children = []
            rows[0].children = [first, second]
        assert first.document is None
        assert second.document is None

    def test_name_of_a_model_that_is_not_attached(self) -> None:
        d, div = Document(), Div()
        d.models.update_name(div, None, "div")
        assert d.models.get_one_by_name("div") is None

    def test_embedding_a_plot_with_a_themed_title_keeps_other_models_attached(self) -> None:
        d, target, plot = Document(), Div(), XYPlot()
        d.add_root(target)
        d.js_on_event(DocumentReady, CustomJS(args={"target": target}, code=""))
        with patch_curdoc(d):
            embed(plot, theme=Theme(json={"attrs": {"Plot": {"title": "demo"}}})).to_dict()
        assert target.document is d
        d.models.recompute()
        assert target.document is d

    def test_callbacks_of_every_themed_property_see_all_new_models(self) -> None:
        d, row, x, y = Document(), Row(), Div(), InlineStyleSheet()
        d.add_root(row)
        found: list[bool] = []
        for attr in ("tags", "stylesheets"):
            row.on_change(attr, lambda attr, old, new: found.append(x.document is d and y.document is d))
        d.theme = Theme(json={"attrs": {"Row": {"tags": [x], "stylesheets": [y]}}})
        assert found == [True, True]

    def test_recompute_indexes_names_of_models_set_by_id(self) -> None:
        d, div = Document(), Div(name="div")
        d.models[div.id] = div
        d.add_root(div)
        d.models.recompute()
        assert d.models.get_one_by_name("div") is div

    def test_theme_sets_required_model_of_a_custom_reference(self) -> None:
        d = Document(theme=Theme(json={"attrs": {"NodeWithOwnReferences": {"required": Div()}}}))
        node = NodeWithOwnReferences()
        d.add_root(node)
        assert node.document is d

    def test_js_callback_added_while_another_one_is_added(self) -> None:
        d, div, a, b = Document(), Div(), CustomJS(), CustomJS()
        d.add_root(div)
        added: list[bool] = []
        def add(event: object) -> None:
            if not added:
                added.append(True)
                div.js_on_change("text", b)
        d.on_change(add)
        div.js_on_change("text", a, policy=Throttle(100))
        assert {a, b} <= div.references()
        assert b.document is d
        assert not d.models.seen(b.id)

    def test_deleting_a_default_keeps_later_patches_valid(self) -> None:
        d, plot = Document(), XYPlot()
        d.add_root(plot)
        client = Document.from_json(d.to_json())
        events: list[Any] = []
        d.on_change(events.append)
        plot.on_change("title", lambda attr, old, new: setattr(new, "text", "revised"))
        del plot.title
        plot.width = 842
        client.apply_json_patch(patch_doc(events).content)
        assert client.roots[0].width == 842

    @pytest.mark.parametrize("attach", [True, False])
    def test_moving_a_model_in_a_theme_callback_reaches_the_client(self, attach: bool) -> None:
        d = Document(theme=Theme(json={"attrs": {"Row": {"visible": False}}}))
        x, row = Div(text="a"), Row()
        a, b = Column(x), Column()
        for root in (a, b):
            d.add_root(root)
        if not attach:
            d.add_root(row)
        client = Document.from_json(d.to_json())
        d.models.flush_synced()
        patches: list[Any] = []
        d.on_change(lambda event: patches.append(patch_doc([event]).content))
        def move(attr: str, old: Any, new: Any) -> None:
            a.children.pop()
            b.children.append(x)
        row.on_change("visible", move)
        if attach:
            d.add_root(row)
        else:
            d.remove_root(row)
        for patch_ in patches:
            client.apply_json_patch(patch_)
        assert client.roots[0].children == []
        assert [child.id for child in client.roots[1].children] == [x.id]

    def test_adding_a_model_in_a_theme_callback_reaches_the_client(self) -> None:
        d = Document(theme=Theme(json={"attrs": {"Row": {"visible": False}, "Div": {"height": 77}}}))
        column, row, x = Column(), Row(), Div()
        d.add_root(column)
        d.add_root(row)
        client = Document.from_json(d.to_json())
        patches: list[Any] = []
        d.on_change(lambda event: patches.append(patch_doc([event]).content))
        def insert(attr: str, old: Any, new: Any) -> None:
            column.children.append(x)
            assert x.document is d
            x.text = "revised"
        row.on_change("visible", insert)
        d.remove_root(row)
        for patch_ in patches:
            client.apply_json_patch(patch_)
        [copy] = client.roots[0].children
        assert (copy.text, copy.height) == ("revised", 77)

    def test_moving_a_removed_model_to_another_document_in_a_callback(self) -> None:
        d, other = Document(theme=Theme(json={"attrs": {"Row": {"visible": False}}})), Document()
        x, row = Div(), Row()
        d.add_root(x)
        d.add_root(row)
        def move(attr: str, old: Any, new: Any) -> None:
            d.remove_root(x)
            other.add_root(x)
        row.on_change("visible", move)
        d.remove_root(row)
        assert x.document is other
        assert d.models.get_by_id(x.id) is None

    def test_callback_changes_models_added_with_it(self) -> None:
        d = Document(theme=Theme(json={"attrs": {"Row": {"visible": False}}}))
        for _ in range(10):
            row, column, x = Row(), Column(), Div()
            d.add_root(column)
            row.on_change("visible", lambda attr, old, new: column.children.remove(x))
            column.children = [x, row]
            assert x.document is None
            assert not d.models.seen(x.id)

    def test_callback_uses_models_removed_with_it(self) -> None:
        d = Document(theme=Theme(json={"attrs": {"Row": {"visible": False}}}))
        for _ in range(10):
            row, column, x = Row(), Column(), Div()
            for root in (column, x, row):
                d.add_root(root)
            d.models.flush_synced()
            row.on_change("visible", lambda attr, old, new: column.children.append(x))
            with d.models.freeze():
                d.remove_root(x)
                d.remove_root(row)
            assert x.document is d
            assert x in d.models.synced_references

    @pytest.mark.parametrize("attr", ["visible", "height", "name", "styles", "tags"])
    def test_theme_callback_changes_a_new_model(self, attr: str) -> None:
        d, plot = Document(), XYPlot()
        d.add_root(plot)
        client = Document.from_json(d.to_json())
        events: list[Any] = []
        d.on_change(events.append)
        plot.on_change(attr, lambda attr, old, new: setattr(plot.title, "text", "revised"))
        d.theme = Theme(json={"attrs": {"Plot": {"visible": False, "height": 300, "name": "new", "title": "themed", "styles": {"color": "red"}, "tags": ["a"]}}})
        client.apply_json_patch(patch_doc(events).content)
        assert client.roots[0].title.text == "revised"

    @pytest.mark.parametrize("initial", [[], [Div]])
    def test_list_of_a_property_used_by_another_model(self, initial: list[type[Div]]) -> None:
        d, row, x = Document(), Row(*(cls() for cls in initial)), Div()
        row.js_on_change("visible", CustomJS(args={"items": row.children}, code=""))
        d.add_root(row)
        row.children.append(x)
        client = Document.from_json(d.to_json())
        row.children = row.children[:-1]
        assert x in row.references()
        assert x.document is d
        events: list[Any] = []
        client.on_change(events.append)
        client.get_model_by_id(x.id).text = "edited"
        client.roots[0].width = 421
        d.apply_json_patch(patch_doc(events).content)
        assert (x.text, row.width) == ("edited", 421)

    def test_removal_from_a_list_used_by_another_model(self) -> None:
        d, other, x = Document(), Document(), Div()
        row = Row(x)
        row.js_on_change("visible", CustomJS(args={"items": row.children}, code=""))
        d.add_root(row)
        row.children.pop()
        assert x.document is None
        other.add_root(x)
        assert x.document is other

    @pytest.mark.parametrize("use", [
        lambda callback, items: callback.args.update(items=items),
        lambda callback, items: setattr(callback, "args", {"items": items}),
        lambda callback, items: setattr(callback, "tags", [items]),
        lambda callback, items: setattr(callback, "args", {"nested": {"items": items}}),
        lambda callback, items: setattr(callback, "args", {"items": value(items)}),
    ])
    def test_empty_list_used_by_another_model_later(self, use: Callable[[CustomJS, Any], None]) -> None:
        d, row, callback, x = Document(), Row(), CustomJS(code=""), Div()
        d.add_root(row)
        d.add_root(callback)
        use(callback, row.children)
        row.children.append(x)
        assert d.models._refcounts == _counted_references(d)
        row.children = []
        assert x.document is d
        assert not d.models.seen(x.id)
        d.remove_root(callback)
        assert x.document is None

    @pytest.mark.parametrize("models", [[], [Div]])
    def test_equal_list_replaced_by_that_of_another_model(self, models: list[type[Div]]) -> None:
        items = [cls() for cls in models]
        d, row, x = Document(), Row(*items), Div()
        callback = CustomJS(args={"items": list(items)}, code="")
        row.js_on_change("visible", callback)
        d.add_root(row)
        events: list[object] = []
        d.on_change(events.append)
        callback.args["items"] = row.children
        assert events == []
        row.children.append(x)
        assert d.models._refcounts == _counted_references(d)
        row.children = []
        assert x.document is d
        assert not d.models.seen(x.id)

    def test_theme_replaces_an_equal_list_by_that_of_another_model(self) -> None:
        d, row, x, callback = Document(), Row(), Div(), CustomJS(code="")
        d.add_root(row)
        d.add_root(callback)
        d.theme = Theme(json={"attrs": {"CustomJS": {"args": {"items": []}}}})
        d.theme = Theme(json={"attrs": {"CustomJS": {"args": {"items": row.children}}}})
        row.children.append(x)
        assert d.models._refcounts == _counted_references(d)
        row.children = []
        assert x.document is d

    def test_copying_data_with_a_list_used_by_another_model(self) -> None:
        choices = Select(options=["red", "blue"]).options
        source = ColumnDataSource(data={"color": choices})
        source.js_on_change("data", CustomJS(args={"colors": choices}, code=""))
        Document().add_root(source)
        clone = ColumnDataSource(copy.deepcopy(source.data))
        clone.data["color"][0] = "orange"
        assert choices == ["red", "blue"]

    def _with_filters(self) -> tuple[Model, Callable[[Model], None]]:
        filters: list[Any] = [IndexFilter([0])]
        return IndexedSubset(filter=UnionFilter(operands=filters)), filters.append

    def _with_field(self) -> tuple[Model, Callable[[Model], None]]:
        x = field("amount")
        return Scatter(x=x), lambda model: setattr(x, "transform", model)

    def _with_tags(self) -> tuple[Model, Callable[[Model], None]]:
        tags: list[Any] = []
        return Div(tags=[tags]), tags.append

    @pytest.mark.parametrize("kind,model", [
        ("filters", IndexFilter([1], name="new")), ("field", Jitter(name="new")), ("tags", Div(name="new")),
    ], ids=["filters", "field", "tags"])
    def test_model_added_without_a_notification_before_the_first_snapshot(self, kind: str, model: Model) -> None:
        d = Document(theme=Theme(json={"attrs": {type(model).__name__: {"tags": ["themed"]}}}))
        root, add = getattr(self, f"_with_{kind}")()
        d.add_root(root)
        add(model)
        client = Document.from_json(d.to_json())
        assert model.document is d
        assert client.get_model_by_name("new").tags == ["themed"]
        events: list[Any] = []
        d.on_change(events.append)
        model.tags = ["changed"]
        client.apply_json_patch(patch_doc(events).content)
        assert client.get_model_by_name("new").tags == ["changed"]

    def test_model_shared_without_a_notification_before_the_first_snapshot(self) -> None:
        d, shared = Document(), IndexFilter([1], name="shared")
        view, union = IndexedSubset(filter=shared), UnionFilter(operands=[IndexFilter([0])])
        d.add_root(view)
        d.add_root(union)
        union.operands.append(shared)
        client = Document.from_json(d.to_json())
        view.filter = IndexFilter([2])
        assert shared.document is d
        events: list[Any] = []
        client.on_change(events.append)
        client.get_model_by_name("shared").indices = [2]
        d.apply_json_patch(patch_doc(events).content)
        assert shared.indices == [2]

    def test_model_removed_without_a_notification_before_the_first_snapshot(self) -> None:
        d, union = Document(), UnionFilter(operands=[IndexFilter([0]), IndexFilter([1])])
        d.add_root(union)
        removed = union.operands.pop()
        client = Document.from_json(d.to_json())
        assert removed.document is None
        events: list[Any] = []
        d.on_change(events.append)
        union.operands = [*union.operands, removed]
        client.apply_json_patch(patch_doc(events).content)
        assert len(client.roots[0].operands) == 2

    def test_later_snapshots_do_not_take_in_a_deleted_default(self) -> None:
        d, plot = Document(), XYPlot()
        d.add_root(plot)
        client = Document.from_json(d.to_json())
        del plot.title
        d.to_json()
        events: list[Any] = []
        client.on_change(events.append)
        client.roots[0].title.text = "client"
        client.roots[0].width = 777
        d.apply_json_patch(patch_doc(events).content)
        assert plot.width == 777

    def test_reconstruction_with_a_model_added_without_a_notification(self) -> None:
        def app() -> Document:
            d, union = Document(), UnionFilter(operands=[IndexFilter([0])])
            d.add_root(union)
            union.operands.append(IndexFilter([1]))
            d.add_root(Div())
            return d
        client = Document.from_json(app().to_json())
        client.roots[-1].text = "edited"
        d = app()
        reconstruct_document(reconstruct_doc(client), d)
        assert d.roots[-1].text == "edited"

    def test_model_shared_by_a_filter_that_is_assigned_later(self) -> None:
        d, shared = Document(), IndexFilter([1], name="shared")
        first, second = IndexedSubset(filter=shared), IndexedSubset(filter=IndexFilter([0]))
        d.add_root(first)
        d.add_root(second)
        client = Document.from_json(d.to_json())
        events: list[Any] = []
        d.on_change(events.append)
        second.filter = UnionFilter(operands=[IndexFilter([0])])
        second.filter.operands.append(shared)
        client.apply_json_patch(patch_doc(events).content)
        first.filter = IndexFilter([2])
        assert shared.document is d
        edits: list[Any] = []
        client.on_change(edits.append)
        client.get_model_by_name("shared").indices = [2]
        d.apply_json_patch(patch_doc(edits).content)
        assert shared.indices == [2]
        second.filter = IndexFilter([3])
        assert shared.document is None
        assert not d.models._unobserved

    @pytest.mark.parametrize("controls,add", [
        ([], lambda controls, slider: controls.append(slider)),
        ([], lambda controls, slider: controls.append((slider, 5))),
        ([], lambda controls, slider: controls.append({"control": [slider]})),
        ({}, lambda controls, slider: controls.update({slider: 5})),
        ({}, lambda controls, slider: controls.update({slider.name: slider})),
    ], ids=["list", "pairs", "nested", "keys", "values"])
    def test_controls_of_a_callback_that_are_added_later(self, controls: Any, add: Callable[[Any, Slider], None]) -> None:
        d, button = Document(), Button(label="Reset all")
        controls = type(controls)()
        row = Row(button)
        d.add_root(row)
        client = Document.from_json(d.to_json())
        events: list[Any] = []
        d.on_change(events.append)
        button.js_on_click(CustomJS(args={"controls": controls}, code=""))
        sliders = [Slider(name=name, start=0, end=10, value=5) for name in ("gain", "offset")]
        for slider in sliders:
            add(controls, slider)
            row.children.append(slider)
        client.apply_json_patch(patch_doc(events).content)
        events.clear()
        row.children.pop()
        client.apply_json_patch(patch_doc(events).content)
        assert sliders[1].document is d
        edits: list[Any] = []
        client.on_change(edits.append)
        for slider in sliders:
            client.get_model_by_name(slider.name).value = 0
        for edit in edits:
            d.apply_json_patch(patch_doc([edit]).content)
        assert [slider.value for slider in sliders] == [0, 0]

    def _report_picker(self) -> tuple[Document, Document, Select, Column, Div, Callable[[], None]]:
        d, select, sales = Document(), Select(), Div(name="sales")
        host = Column(sales)
        d.add_root(Column(select, host))
        client = Document.from_json(d.to_json())
        events: list[Any] = []
        d.on_change(events.append)
        def send() -> None:
            for event in events:
                client.apply_json_patch(patch_doc([event]).content)
            events.clear()
        return d, client, select, host, sales, send

    def test_model_added_to_a_list_of_data_before_it_is_sent(self) -> None:
        d, client, select, host, sales, send = self._report_picker()
        select.options = {"Reports": ["Summary"]}
        select.options["Reports"].append((sales, "Sales"))
        send()
        host.children = [Div(text="Summary")]
        send()
        assert sales.document is d
        edits: list[Any] = []
        client.on_change(edits.append)
        client_select = client.roots[0].children[0]
        client_select.value = client_select.options["Reports"][1][0]
        d.apply_json_patch(patch_doc(edits).content)
        assert select.value is sales

    def test_model_added_to_a_list_of_data_and_removed_from_the_layout_at_once(self) -> None:
        d, _, select, host, sales, send = self._report_picker()
        select.options = {"Reports": ["Summary"]}
        select.options["Reports"].append((sales, "Sales"))
        host.children = [Div(text="Summary")]
        send()
        assert sales.document is d

    def test_options_with_models_replaced_by_data_that_gets_a_model(self) -> None:
        d, _, select, host, sales, send = self._report_picker()
        select.options = {"Reports": [(Div(), "Old")]}
        send()
        select.options = {"Reports": ["Summary"]}
        select.options["Reports"].append((sales, "Sales"))
        host.children = [Div(text="Summary")]
        send()
        assert sales.document is d
        host.children = []
        assert not d.models._unsent

    def test_model_added_in_steps_to_the_options_of_a_new_select(self) -> None:
        d, client, _, host, sales, send = self._report_picker()
        controls = d.roots[0]
        select = Select(options={"Reports": []})
        controls.children.append(select)
        select.options["Reports"].append("Summary")
        select.tags = ["picker"]
        controls.children.append(Div())
        select.options["Reports"].append((sales, "Sales"))
        send()
        host.children = [Div(text="Summary")]
        send()
        assert sales.document is d
        edits: list[Any] = []
        client.on_change(edits.append)
        client_select = client.roots[0].children[2]
        client_select.value = client_select.options["Reports"][1][0]
        d.apply_json_patch(patch_doc(edits).content)
        assert select.value is sales

    @pytest.mark.parametrize("walk", ["recompute", "invalidate"])
    def test_model_added_to_a_list_of_data_after_a_full_walk(self, walk: str) -> None:
        d, _, select, host, sales, send = self._report_picker()
        select.js_on_change("value", CustomJS(code=""))
        select.options = {"Reports": ["Summary"]}
        getattr(d.models, walk)()
        select.options["Reports"].append((sales, "Sales"))
        send()
        host.children = [Div(text="Summary")]
        send()
        assert sales.document is d

    def test_model_added_to_a_list_from_a_theme(self) -> None:
        d = Document(theme=Theme(json={"attrs": {"Select": {"options": {"Reports": []}}}}))
        sales, select = Div(), Select()
        host = Column(sales)
        d.add_root(host)
        d.to_json()
        d.add_root(select)
        select.options["Reports"].append((sales, "Sales"))
        host.children.pop()
        assert sales.document is d

    def test_model_replaced_in_a_plain_list(self) -> None:
        d, callback, host = Document(), CustomJS(args={"models": [Div()]}), Column()
        d.add_root(callback)
        d.add_root(host)
        old, new = callback.args["models"][0], Div()
        callback.args["models"][0] = new
        host.children = [Div()]
        assert old.document is None
        assert new.document is d

    def test_model_added_to_an_empty_list_from_a_client(self) -> None:
        d, client, select, host, sales, _ = self._report_picker()
        edits: list[Any] = []
        client.on_change(edits.append)
        client.roots[0].children[0].options = {"Reports": []}
        d._apply_json_patch(patch_doc(edits).content, setter=object())
        select.options["Reports"].append((sales, "Sales"))
        host.children = []
        assert sales.document is d

    def test_error_while_checking_a_plain_list(self) -> None:
        d, callback, host = Document(), CustomJS(args={"models": []}), Column()
        d.add_root(callback)
        d.add_root(host)
        models = callback.args["models"]
        models.append(models)
        with pytest.raises(RecursionError):
            host.children = [Div()]
        models.clear()
        assert not d.models._updating
        host.children = [Div()]
        assert host.children[0].document is d

    def test_snapshot_before_a_change_is_sent(self) -> None:
        d, _, select, host, sales, send = self._report_picker()
        select.options = {"Reports": [(sales, "Sales")]}
        send()
        select.options = {"Reports": ["Summary"]}
        select.options["Reports"].append((sales, "Sales"))
        d.to_json()
        send()
        host.children = [Div(text="Summary")]
        send()
        assert sales.document is d

    def test_model_that_could_not_be_attached_is_released(self) -> None:
        d, host = Document(theme=Theme(json={"attrs": {"Select": {"disabled": True}}})), Column()
        d.add_root(host)
        d.to_json()
        def fail(attr: str, old: Any, new: Any) -> None:
            raise ValueError("failed")
        select = Select(options={"Reports": ["Summary"]})
        select.on_change("disabled", fail)
        ref = weakref.ref(select)
        with pytest.raises(ValueError, match="failed"):
            host.children = [select]
        host.children = []
        del select
        gc.collect()
        assert ref() is None

    def test_plain_list_used_twice_by_a_model(self) -> None:
        d, selected, shown = Document(), [], Div()
        state = {"main": Div(), "selected": selected}
        host = Column(shown)
        d.add_root(CustomJS(args={"state": state, "selected": selected}))
        d.add_root(host)
        del state["selected"]
        selected.append(shown)
        host.children = []
        assert shown.document is d

    def test_empty_lists_of_removed_data_are_released(self) -> None:
        d, source, host = Document(), RecordDataSource(records=[{"labels": []} for _ in range(5)]), Column()
        d.add_root(source)
        d.add_root(host)
        d.to_json()
        assert len(d.models._unobserved[source]) == 5
        source.records = []
        host.children = [Div()]
        assert source not in d.models._unobserved

    def test_nested_plain_containers_are_checked_once(self) -> None:
        d, host, data = Document(), Column(), {"x": [1, 2, 3]}
        d.add_root(CustomJS(args={"groups": [{"source": Div(), "initial": data}]}))
        d.add_root(host)
        assert [len(watched) for watched in d.models._unobserved.values()] == [1]

    def test_data_of_a_model_with_js_callbacks_is_read_once(self) -> None:
        d, source, host = Document(), RecordDataSource(), Column()
        d.add_root(source)
        d.add_root(host)
        d.to_json()
        source.records = [{"a": i} for i in range(2000)]
        source.js_on_change("records", CustomJS())
        host.children = [Div()]
        with patch.object(bdm, "visit_immediate_value_references", wraps=bdm.visit_immediate_value_references) as visit:
            host.children = [Div()]
        assert source not in [call.args[0] for call in visit.call_args_list]
        callback = CustomJS()
        source._js_property_callbacks["change:records"].append(callback)
        host.children = []
        assert callback.document is d

    def test_large_data_is_read_once(self) -> None:
        d, source, host = Document(), RecordDataSource(), Column()
        d.add_root(source)
        d.add_root(host)
        d.to_json()
        source.records = [{"a": i} for i in range(2000)]
        host.children = [Div()]
        with patch.object(bdm, "visit_immediate_value_references", wraps=bdm.visit_immediate_value_references) as visit:
            host.children = [Div()]
        assert source not in [call.args[0] for call in visit.call_args_list]

    def test_model_removed_from_a_list_of_data_before_it_is_sent(self) -> None:
        _, client, select, host, sales, send = self._report_picker()
        select.options = {"Reports": ["Summary", (sales, "Sales")]}
        select.options["Reports"].pop()
        send()
        host.children = [Div(text="Summary")]
        send()
        assert sales.document is None
        host.children = [sales]
        send()
        assert client.roots[0].children[1].children[0].name == "sales"

    def test_data_is_read_once_after_it_was_sent(self) -> None:
        _, _, select, host, _, send = self._report_picker()
        select.options = {"Reports": ["Summary"]}
        send()
        host.children = [Div()]
        send()
        with patch.object(bdm, "visit_immediate_value_references", wraps=bdm.visit_immediate_value_references) as visit:
            host.children = [Div()]
            select.name = "picker"
            send()
            host.children = [Div()]
        assert select not in [call.args[0] for call in visit.call_args_list]

    def test_sending_a_patch_while_a_model_is_detached(self) -> None:
        d = Document(theme=Theme(json={"attrs": {"XYPlot": {"background_fill_color": "black"}}}))
        plot = XYPlot()
        host = Column(plot)
        d.add_root(host)
        client = Document.from_json(d.to_json())
        d.on_change(lambda event: client.apply_json_patch(patch_doc([event]).content))
        plot.on_change("background_fill_color", lambda attr, old, new: setattr(plot.title, "text_color", "black"))
        host.children = []
        assert client.roots[0].children == []

    def test_plain_list_assigned_to_a_property_that_had_none(self) -> None:
        d, row, data, x = Document(), Row(), AnyData(), Div()
        row.user_data = data
        d.add_root(row)
        items: list[Model] = []
        data.items = items
        items.append(x)
        d.add_root(Div())
        assert x.document is d

    def test_plain_lists_are_only_tracked_for_models(self) -> None:
        d = Document()
        d.add_root(Div(tags=[["a"], {"b": [1]}]))
        d.add_root(RecordDataSource(records=[{"a": 1}]))
        d.add_root(Line(line_dash=[4, 2]))
        assert not d.models._unobserved

    @pytest.mark.parametrize("theme", ["dark_minimal", Theme(json={"attrs": {"Plot": {"title": "export"}}})])
    def test_exporting_with_a_theme_keeps_the_models_of_the_document(self, theme: Any) -> None:
        d, plot = Document(theme=Theme(json={"attrs": {"Plot": {"title": "original"}}})), XYPlot()
        d.add_root(plot)
        title = plot.title
        embed(d, theme=theme).to_dict()
        assert plot.title is title
        assert title.document is d
        assert Document.from_json(d.to_json()).roots[0].title.text == "original"

    def test_metadata_does_not_take_in_a_deleted_default(self) -> None:
        d, plot = Document(), XYPlot()
        d.add_root(plot)
        client = Document.from_json(d.to_json())
        del plot.title
        plot.tags = [{"report": 1}]
        events: list[Any] = []
        client.on_change(events.append)
        client.roots[0].title.text = "client"
        client.roots[0].width = 777
        d.apply_json_patch(patch_doc(events).content)
        assert plot.width == 777

    def test_lists_do_not_keep_the_models_that_use_them_alive(self) -> None:
        d, row = Document(), Row()
        d.add_root(row)
        callback = CustomJS(args={"items": row.children}, code="")
        d.add_root(callback)
        ref = weakref.ref(callback)
        d.remove_root(callback)
        d.models.flush_synced()
        del callback
        gc.collect()
        assert ref() is None

    def test_ignored_theme_value_after_deleting_a_default(self) -> None:
        d, plot = Document(), XYPlot(title="Sales")
        d.add_root(plot)
        client = Document.from_json(d.to_json())
        events: list[Any] = []
        client.on_change(events.append)
        del plot.toolbar
        d.theme = Theme(json={"attrs": {"Plot": {"height": 476, "title": "Revenue"}}})
        client.roots[0].toolbar.logo = None
        client.roots[0].width = 842
        d.apply_json_patch(patch_doc(events).content)
        assert plot.title.text == "Sales"
        assert plot.width == 842

    def test_theme_after_deleting_a_default(self) -> None:
        d, plot = Document(), XYPlot()
        d.add_root(plot)
        client = Document.from_json(d.to_json())
        events: list[Any] = []
        d.on_change(events.append)
        del plot.title
        d.theme = Theme(json={"attrs": {"Plot": {"height": 476}}})
        plot.title.text = "revised"
        plot.width = 842
        client.apply_json_patch(patch_doc(events).content)
        assert (client.roots[0].width, client.roots[0].height) == (842, 476)

    def test_js_callback_removed_while_its_policy_changes(self) -> None:
        d, div, cb = Document(), Div(), CustomJS()
        div.js_on_change("text", cb)
        d.add_root(div)
        removed: list[bool] = []
        def remove(event: object) -> None:
            if not removed:
                removed.append(True)
                div.js_remove_on_change("text", cb)
        d.on_change(remove)
        div.js_on_change("text", cb, policy=Throttle(100))
        assert cb not in div.references()
        assert cb.document is None

    def test_cloning_a_model_while_its_container_changes(self) -> None:
        d, div = Document(), Div()
        div.js_on_change("text", CustomJS())
        d.add_root(div)
        clones: list[Model] = []
        d.on_change(lambda event: clones.append(event.model.clone()))
        div.js_on_change("text", CustomJS())
        assert len(clones) == 1

    def test_deleted_default_is_detached(self) -> None:
        d, source = Document(), ColumnDataSource(data={"x": [1]})
        d.add_root(source)
        old = source.selection_policy
        del source.selection_policy
        d.add_root(Div())
        assert old.document is None
        assert source.selection_policy.document is d

    def test_updating_a_dict_in_place(self) -> None:
        d, x, y = Document(), Div(), Div()
        callback = CustomJS(args={"v": x})
        d.add_root(callback)
        callback.args |= {"v": y}
        assert x.document is None
        assert y.document is d

    def test_theme_without_callbacks_reads_new_models_once(self) -> None:
        d = Document(theme=Theme(json={"attrs": {"Div": {"text": "themed"}, "Row": {"styles": {"color": "red"}}}}))
        root = Row(children=[Div() for _ in range(5)])
        with patch.object(bdm, "visit_immediate_value_references", wraps=bdm.visit_immediate_value_references) as refs:
            d.add_root(root)
        assert [c.args[0] for c in refs.call_args_list].count(root) == 1

    def test_index_written_directly_falls_back_to_recompute(self) -> None:
        d, col, _ = self._doc(2)
        div = Div()
        d.models._models[div.id] = div
        col.children.pop()
        assert div.id not in d.models

    @pytest.mark.parametrize("seed", range(20))
    def test_matches_recompute(self, seed: int) -> None:
        incremental = _states(seed, incremental=True)
        full = _states(seed, incremental=False)
        for step, (a, b) in enumerate(zip(incremental, full, strict=True)):
            assert a == b, f"step {step}"

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
