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
import asyncio
import gc
import logging
import weakref
from threading import Event, get_ident
from types import ModuleType
from unittest.mock import MagicMock, patch

import pytest

from bokeh.application.handlers import CodeHandler, FunctionHandler, Handler
from bokeh.core.has_props import _default_resolver
from bokeh.core.properties import (
    Any,
    Instance,
    Int,
    Nullable,
)
from bokeh.document import Document, document
from bokeh.embed import embed
from bokeh.model import DataModel, Model
from bokeh.models import Div
from bokeh.plotting import figure
from bokeh.util.logconfig import basicConfig

# Module under test
import bokeh.application.application as baa # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

# needed for caplog tests to function
basicConfig()

class AnotherModelInTestApplication(Model):
    baar = Int(1)

class SomeModelInTestApplication(Model):
    foo = Int(2)
    child = Nullable(Instance(Model))

@pytest.fixture
def model_registry(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(_default_resolver, "_known_models", dict(_default_resolver._known_models))

class RequestHandler(Handler):
    _failed = False
    _static = None
    def __init__(self, data) -> None:
        self._data = data

    def process_request(self, request):
        return self._data

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------


class Test_Application:
    # Public methods ----------------------------------------------------------

    def test_empty(self) -> None:
        a = baa.Application()
        doc = a.create_document()
        assert not doc.roots

    def test_invalid_kwarg(self) -> None:
        with pytest.raises(TypeError):
            baa.Application(junk="foo")

    def test_process_request(self) -> None:
        a = baa.Application()
        a.add(RequestHandler(dict(a=10)))
        a.add(RequestHandler(dict(b=20)))
        a.add(RequestHandler(dict(a=30)))
        assert a.process_request("request") == dict(a=30, b=20)

    async def test_process_request_async_runs_sync_handlers_in_worker(self) -> None:
        started = Event()
        release = Event()
        loop_thread = get_ident()
        handler_thread = None

        class BlockingRequestHandler(Handler):
            def process_request(self, request):
                nonlocal handler_thread
                handler_thread = get_ident()
                started.set()
                assert release.wait(timeout=2)
                return dict(a=10)

        a = baa.Application(BlockingRequestHandler())
        pending = asyncio.create_task(a.process_request_async("request"))
        try:
            async with asyncio.timeout(1):
                while not started.is_set():
                    await asyncio.sleep(0)
            heartbeat = asyncio.Event()
            asyncio.get_running_loop().call_soon(heartbeat.set)
            await asyncio.wait_for(heartbeat.wait(), 1)
        finally:
            release.set()

        assert await pending == dict(a=10)
        assert handler_thread != loop_thread

    async def test_process_request_async_awaits_async_handlers_in_order(self) -> None:
        loop_thread = get_ident()
        calls = []

        class AsyncRequestHandler(Handler):
            async def process_request(self, request):
                calls.append(("async", get_ident()))
                await asyncio.sleep(0)
                return dict(a=10)

        class SyncRequestHandler(Handler):
            def process_request(self, request):
                calls.append(("sync", get_ident()))
                return dict(a=20, b=30)

        a = baa.Application(AsyncRequestHandler(), SyncRequestHandler())

        assert await a.process_request_async("request") == dict(a=20, b=30)
        assert calls[0] == ("async", loop_thread)
        assert calls[1][0] == "sync"
        assert calls[1][1] != loop_thread

    def test_one_handler(self) -> None:
        a = baa.Application()
        def add_roots(doc):
            doc.add_root(AnotherModelInTestApplication())
            doc.add_root(SomeModelInTestApplication())
        handler = FunctionHandler(add_roots)
        a.add(handler)
        doc = a.create_document()
        assert len(doc.roots) == 2

    def test_two_handlers(self) -> None:
        a = baa.Application()
        def add_roots(doc):
            doc.add_root(AnotherModelInTestApplication())
            doc.add_root(SomeModelInTestApplication())
        def add_one_root(doc):
            doc.add_root(AnotherModelInTestApplication())
        handler = FunctionHandler(add_roots)
        a.add(handler)
        handler2 = FunctionHandler(add_one_root)
        a.add(handler2)
        doc = a.create_document()
        assert len(doc.roots) == 3

    def test_two_handlers_in_init(self) -> None:
        def add_roots(doc):
            doc.add_root(AnotherModelInTestApplication())
            doc.add_root(SomeModelInTestApplication())
        def add_one_root(doc):
            doc.add_root(AnotherModelInTestApplication())
        handler = FunctionHandler(add_roots)
        handler2 = FunctionHandler(add_one_root)
        a = baa.Application(handler, handler2)
        doc = a.create_document()
        assert len(doc.roots) == 3

    def test_safe_to_fork(self) -> None:
        def add_roots(doc):
            doc.add_root(AnotherModelInTestApplication())
            doc.add_root(SomeModelInTestApplication())
        def add_one_root(doc):
            doc.add_root(AnotherModelInTestApplication())
        handler = FunctionHandler(add_roots)
        handler2 = FunctionHandler(add_one_root)
        a = baa.Application(handler, handler2)
        assert a.safe_to_fork
        a.create_document()
        assert not a.safe_to_fork

    def test_sessions_only_serialize_own_data_models_issue_16128(self, model_registry: None) -> None:
        source = "from bokeh.model import DataModel\nclass Params16128(DataModel): pass"
        a = baa.Application(CodeHandler(source=source, filename="path/to/test_filename"))
        docs = [a.create_document() for _ in range(3)]
        contexts = [MagicMock() for _ in docs]
        for doc, context in zip(docs, contexts):
            doc._session_context = weakref.ref(context)

        def params(doc: Document) -> list[str]:
            return [d["name"] for d in doc.to_json(deferred=False)["defs"] if d["name"].endswith("Params16128")]

        names = [params(doc) for doc in docs]
        assert [len(own) for own in names] == [1, 1, 1]
        assert len({own[0] for own in names}) == 3

        for doc in docs:
            doc.modules.destroy()

    def test_embed_keeps_data_models_of_the_embedded_document_issue_16128(self, model_registry: None) -> None:
        source = """
from bokeh.io import curdoc
from bokeh.model import DataModel
from bokeh.models import Div
class Params16128(DataModel): pass
curdoc().add_root(Div(user_data=Params16128()))
"""
        doc = baa.Application(CodeHandler(source=source, filename="path/to/test_filename")).create_document()
        doc_json = embed(doc).source["documents"][0]
        name = doc_json["roots"][0]["user_data"]["$type"]
        assert name in {d["name"] for d in doc_json["defs"]}

        doc.modules.destroy()

    def test_copy_keeps_data_models_of_destroyed_document_issue_16128(self, model_registry: None) -> None:
        source = """
from bokeh.io import curdoc
from bokeh.model import DataModel
from bokeh.models import Div
class Params16128(DataModel): pass
curdoc().add_root(Div(user_data=Params16128()))
"""
        doc = baa.Application(CodeHandler(source=source, filename="path/to/test_filename")).create_document()
        copy = Document.from_json(doc.to_json())
        doc.modules.destroy()

        for doc_json in (embed(copy).source["documents"][0], copy.to_json(deferred=False)):
            name = doc_json["roots"][0]["user_data"]["$type"]
            assert name in {d["name"] for d in doc_json["defs"]}

        again = Document.from_json(copy.to_json())
        assert type(again.roots[0].user_data) is type(copy.roots[0].user_data)

    def test_destroyed_document_releases_its_data_models_issue_16128(self, model_registry: None) -> None:
        source = "from bokeh.model import DataModel\nclass Params16128(DataModel): pass"
        doc = baa.Application(CodeHandler(source=source, filename="path/to/test_filename")).create_document()
        [params] = [weakref.ref(cls) for cls in doc.modules.data_models()]
        name = params().__qualified_model__
        assert _default_resolver.resolve(name) is params()

        doc.modules.destroy()
        gc.collect()

        assert params() is None
        assert _default_resolver.resolve(name) is None

    @pytest.mark.filterwarnings("ignore:Duplicate qualified model definition")
    def test_sessions_keep_own_data_models_with_shared_names_issue_16128(self, model_registry: None) -> None:
        source = """
from bokeh.core.has_props import NonQualified
from bokeh.core.properties import Int
from bokeh.io import curdoc
from bokeh.model import DataModel
from bokeh.models import Div
class Params16128(DataModel, NonQualified): value = Int(default=%d)
class Unused16128(Params16128): pass
curdoc().add_root(Div(user_data=Params16128()))
"""
        docs = [
            baa.Application(CodeHandler(source=source % i, filename="path/to/test_filename")).create_document() for i in range(2)
        ]
        contexts = [MagicMock() for _ in docs]
        for doc, context in zip(docs, contexts):
            doc._session_context = weakref.ref(context)

        for i, doc in enumerate(docs):
            defs = {d["name"].rsplit(".")[-1]: d for d in doc.to_json(deferred=False)["defs"] if d["name"].endswith("16128")}
            assert set(defs) == {"Params16128", "Unused16128"}
            assert defs["Params16128"]["properties"][0]["default"] == i

        for doc in docs:
            doc.modules.destroy()

    @pytest.mark.filterwarnings("ignore:Duplicate qualified model definition")
    def test_sessions_of_function_keep_subclasses_of_used_data_models_issue_16128(self, model_registry: None) -> None:
        def modify(doc: Document) -> None:
            class Params16128(DataModel):
                pass
            class Sub16128(Params16128):
                pass
            doc.add_root(Div(user_data=Params16128()))

        a = baa.Application(FunctionHandler(modify))
        docs = [a.create_document() for _ in range(2)]
        contexts = [MagicMock() for _ in docs]
        for doc, context in zip(docs, contexts):
            doc._session_context = weakref.ref(context)
            defs = [d for d in doc.to_json(deferred=False)["defs"] if "16128" in d["name"]]
            assert [d["name"].rsplit(".")[-1] for d in defs] == ["Params16128", "Sub16128"]
            assert defs[1]["extends"] == {"id": defs[0]["name"]}

    def test_shared_class_with_data_model_base_of_a_session_issue_16128(self, model_registry: None) -> None:
        # Like a helper module that subclasses the models of an app
        bases = []
        class Labelled16128:
            @staticmethod
            def of(cls: type[DataModel]) -> type[DataModel]:
                bases.append(cls.__qualified_model__)
                return type("Labelled16128", (cls,), {"__module__": __name__})

        def modify(doc: Document) -> None:
            module = ModuleType(f"bokeh_app_16128_{len(bases)}")
            doc.modules.add(module)
            exec("from bokeh.model import DataModel\nclass Params16128(DataModel): pass", module.__dict__)
            Labelled16128.of(module.Params16128)

        app, other = Document(), Document()
        modify(app)
        context = MagicMock()
        other._session_context = weakref.ref(context)

        def check() -> None:
            for doc_json in (other.to_json(deferred=False), embed(Div()).source["documents"][0]):
                names = [d["name"] for d in doc_json["defs"]]
                assert names.index(bases[0]) < names.index(f"{__name__}.Labelled16128")

        check()
        app.modules.destroy()
        check()

    @pytest.mark.filterwarnings("ignore:Duplicate qualified model definition")
    def test_redefined_data_models_belong_together_issue_16128(self, model_registry: None) -> None:
        # Like running the cells of a notebook again after an edit
        def define(prop: str) -> tuple[type[DataModel], type[DataModel]]:
            params = type("Params16128", (DataModel,), {"__module__": __name__, prop: Int(default=0)})
            return params, type("Sub16128", (params,), {"__module__": __name__})

        old, _ = define("old")
        new, _ = define("new")
        for models in ([old()], [old(), new()], [new(), old()]):
            doc = Document()
            for model in models:
                doc.add_root(Div(user_data=model))
            defs = {d["name"].rsplit(".")[-1]: d for d in doc.to_json(deferred=False)["defs"] if "16128" in d["name"]}
            assert [p["name"] for p in defs["Params16128"]["properties"]] == ["new"]
            assert set(defs) == {"Params16128", "Sub16128"}

    @pytest.mark.parametrize("used", ["Item16128()", "State16128()", "Item16128(), State16128()"])
    def test_data_models_of_defaults_come_first_issue_16128(self, model_registry: None, used: str) -> None:
        source = f"""
from bokeh.core.properties import Any, Int
from bokeh.io import curdoc
from bokeh.model import DataModel
from bokeh.models import Div
class Item16128(DataModel): n = Int(default=0)
class State16128(DataModel): current = Any(default=Item16128(n=3))
curdoc().add_root(Div(tags=[{used}]))
"""
        doc = baa.Application(CodeHandler(source=source, filename="path/to/test_filename")).create_document()
        names = [d["name"].split(".")[-1] for d in doc.to_json(deferred=False)["defs"]]
        assert [name for name in names if name.endswith("16128")] == ["Item16128", "State16128"]

        doc.modules.destroy()

    @pytest.mark.parametrize("closed", [False, True])
    def test_data_model_of_other_session_in_default_comes_first_issue_16128(self, model_registry: None, closed: bool) -> None:
        source = "from bokeh.core.properties import Int\nfrom bokeh.model import DataModel\nclass Item16128(DataModel): n = Int(default=0)"
        other = baa.Application(CodeHandler(source=source, filename="path/to/test_filename")).create_document()
        [Item] = other.modules.data_models()

        class State16128(DataModel):
            current = Any(default=Item(n=3))

        doc = Document()
        context = MagicMock()
        doc._session_context = weakref.ref(context)
        doc.add_root(Div(user_data=State16128()))
        if closed:
            other.modules.destroy()

        names = [d["name"] for d in doc.to_json(deferred=False)["defs"]]
        assert names.index(Item.__qualified_model__) < names.index(State16128.__qualified_model__)

        if not closed:
            other.modules.destroy()

    @pytest.mark.filterwarnings("ignore:Duplicate qualified model definition")
    def test_redefined_data_model_keeps_its_place_issue_16128(self, model_registry: None) -> None:
        def define_item() -> type[DataModel]:
            class Item16128(DataModel):
                n = Int(default=0)
            return Item16128

        Item = define_item()

        class State16128(DataModel):
            current = Any(default=Item(n=3))

        Item = define_item()
        doc = Document()
        doc.add_root(Div(tags=[State16128(), Item()]))

        names = [d["name"] for d in doc.to_json(deferred=False)["defs"]]
        assert names.index(Item.__qualified_model__) < names.index(State16128.__qualified_model__)

    def test_default_that_defines_new_data_models_issue_16128(self, model_registry: None) -> None:
        def default() -> DataModel:
            return type("New16128", (DataModel,), {})()
        class Params16128(DataModel):
            value = Instance(DataModel, default=default)
        doc = Document()
        doc.add_root(Div(user_data=Params16128()))
        with pytest.warns(UserWarning, match="Duplicate qualified model definition"):
            assert doc.to_json(deferred=False)["roots"]

    @pytest.mark.parametrize("user_data", ["cache16128[0]()", "Holder16128(value=[cache16128[0]()])"])
    def test_session_sends_used_data_models_of_others_issue_16128(self, model_registry: None, user_data: str) -> None:
        source = f"""
from bokeh.core.properties import Any
from bokeh.io import curdoc
from bokeh.model import DataModel
from bokeh.models import Div
class Base16128(DataModel): pass
class Params16128(Base16128): pass
class Holder16128(DataModel): value = Any(default=None)
from bokeh.document import document
cache16128 = document.__dict__.setdefault("cache16128", [Params16128])
curdoc().add_root(Div(user_data={user_data}))
"""
        a = baa.Application(CodeHandler(source=source, filename="path/to/test_filename"))
        try:
            docs = [a.create_document() for _ in range(2)]
        finally:
            document.__dict__.pop("cache16128", None)
        context = MagicMock()
        docs[1]._session_context = weakref.ref(context)

        names = [d["name"] for d in docs[1].to_json(deferred=False)["defs"]]
        used = [cls.__qualified_model__ for cls in docs[0].modules.data_models() if "Holder" not in cls.__name__]
        assert len(used) == 2
        assert set(used) <= set(names)
        assert names.index(used[0]) < names.index(used[1])

        for doc in docs:
            doc.modules.destroy()

    def test_destroyed_document_keeps_custom_models_of_others_issue_16128(self, model_registry: None) -> None:
        source = """
from bokeh.io import curdoc
from bokeh.models import Div
class Custom16128(Div):
    __implementation__ = "export class Custom16128 {}"
curdoc().add_root(Custom16128())
"""
        a = baa.Application(CodeHandler(source=source, filename="path/to/test_filename"))
        kept, destroyed = a.create_document(), a.create_document()
        destroyed.modules.destroy()
        assert type(Document.from_json(kept.to_json()).roots[0]).__name__ == "Custom16128"

        kept.modules.destroy()

    def test_metadata(self) -> None:
        a = baa.Application(metadata="foo")
        a.create_document()
        assert a.metadata == "foo"

    def test_failed_handler(self, caplog: pytest.LogCaptureFixture) -> None:
        a = baa.Application()
        handler = CodeHandler(filename="junk", source="bad(")
        a.add(handler)
        d = Document()
        with caplog.at_level(logging.ERROR):
            assert len(caplog.records) == 0
            a.initialize_document(d)
            assert len(caplog.records) == 1

    def test_no_static_path(self) -> None:
        a = baa.Application()
        def add_roots(doc):
            doc.add_root(AnotherModelInTestApplication())
            doc.add_root(SomeModelInTestApplication())
        def add_one_root(doc):
            doc.add_root(AnotherModelInTestApplication())
        handler = FunctionHandler(add_roots)
        a.add(handler)
        handler2 = FunctionHandler(add_one_root)
        a.add(handler2)
        assert a.static_path is None

    def test_static_path(self) -> None:
        a = baa.Application()
        def add_roots(doc):
            doc.add_root(AnotherModelInTestApplication())
            doc.add_root(SomeModelInTestApplication())
        def add_one_root(doc):
            doc.add_root(AnotherModelInTestApplication())
        handler = FunctionHandler(add_roots)
        handler._static = "foo"
        a.add(handler)
        handler2 = FunctionHandler(add_one_root)
        a.add(handler2)
        assert a.static_path == "foo"

    def test_excess_static_path(self) -> None:
        a = baa.Application()
        def add_roots(doc):
            doc.add_root(AnotherModelInTestApplication())
            doc.add_root(SomeModelInTestApplication())
        def add_one_root(doc):
            doc.add_root(AnotherModelInTestApplication())
        handler = FunctionHandler(add_roots)
        handler._static = "foo"
        a.add(handler)
        handler2 = FunctionHandler(add_one_root)
        handler2._static = "bar"
        with pytest.raises(RuntimeError) as e:
            a.add(handler2)
        assert "More than one static path" in str(e.value)

    @patch('bokeh.document.document.check_integrity')
    def test_application_validates_document_by_default(self, check_integrity: MagicMock) -> None:
        a = baa.Application()
        d = Document()
        d.add_root(figure())
        a.initialize_document(d)
        assert check_integrity.called

    @patch('bokeh.document.document.check_integrity')
    def test_application_doesnt_validate_document_due_to_env_var(self, check_integrity: MagicMock, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setenv("BOKEH_VALIDATE_DOC", "false")
        a = baa.Application()
        d = Document()
        d.add_root(figure())
        a.initialize_document(d)
        assert not check_integrity.called

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------


class Test_ServerContext:
    # Public methods ----------------------------------------------------------

    def test_abstract(self) -> None:
        with pytest.raises(TypeError):
            baa.ServerContext()


class Test_SessionContext:
    def test_abstract(self) -> None:
        with pytest.raises(TypeError):
            baa.SessionContext()

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
