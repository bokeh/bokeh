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
import gc
import logging
import sys
import weakref
from types import ModuleType

import pytest

from bokeh.document import Document
from bokeh.model import Model
from bokeh.util.logconfig import basicConfig

# Module under test
import bokeh.document.modules as bdm # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

extra = []

class FakeMod:
    __name__ = 'FakeMod'

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class TestDocumentModuleManager:

    def test_basic(self) -> None:
        d = Document()
        dm = bdm.DocumentModuleManager(d)
        assert len(dm) == 0
        ref = weakref.ref(d)

        # module manager should only hold a weak ref
        del d
        gc.collect()
        assert ref() is None

    def test_add(self) -> None:
        d = Document()
        dm = bdm.DocumentModuleManager(d)

        mod = FakeMod()
        assert 'FakeMod' not in sys.modules

        dm.add(mod)

        assert 'FakeMod' in sys.modules
        assert len(dm) == 1

        del sys.modules["FakeMod"]

    def test_add_twice_error(self) -> None:
        d = Document()
        dm = bdm.DocumentModuleManager(d)

        mod = FakeMod()
        assert 'FakeMod' not in sys.modules

        dm.add(mod)

        with pytest.raises(RuntimeError):
            dm.add(mod)

        del sys.modules["FakeMod"]

    def test_destroy(self) -> None:
        d = Document()
        dm = bdm.DocumentModuleManager(d)

        mod = FakeMod()
        assert 'FakeMod' not in sys.modules

        dm.add(mod)

        assert 'FakeMod' in sys.modules
        assert len(dm) == 1

        dm.destroy()

        assert len(dm) == 0
        assert 'FakeMod' not in sys.modules

    def test_is_foreign(self) -> None:
        own, other = (bdm.DocumentModuleManager(Document()) for _ in range(2))

        mod = ModuleType("bokeh_app_foreign")
        own.add(mod)
        exec("class Params: pass", mod.__dict__)
        params = mod.Params

        assert not own.is_foreign(params)
        assert other.is_foreign(params)
        assert not other.is_foreign(Document)

        own.destroy()

    def test_destroy_unregisters_models_issue_16128(self) -> None:
        d = Document()
        dm = bdm.DocumentModuleManager(d)

        mod = ModuleType("bokeh_app_16128")
        dm.add(mod)
        exec("from bokeh.model import DataModel\nclass Params(DataModel): pass", mod.__dict__)
        name = mod.Params.__qualified_model__
        assert name in Model.model_class_reverse_map

        dm.destroy()

        assert name not in Model.model_class_reverse_map

    def test_destroy_ignores_sys_modules_snapshot(self, caplog: pytest.LogCaptureFixture) -> None:
        d = Document()
        dm = bdm.DocumentModuleManager(d)

        mod = FakeMod()
        dm.add(mod)

        # Runtime introspection may hold a shallow snapshot while the document
        # is destroyed, especially during ASGI server shutdown.
        modules_snapshot = sys.modules.copy()

        with caplog.at_level(logging.ERROR):
            dm.destroy()

        assert modules_snapshot["FakeMod"] is mod
        assert caplog.records == []
        assert 'FakeMod' not in sys.modules
        assert len(dm) == 0

    def test_extra_referrer_error(self, caplog: pytest.LogCaptureFixture) -> None:
        d = Document()
        dm = bdm.DocumentModuleManager(d)

        mod = FakeMod()
        assert 'FakeMod' not in sys.modules

        dm.add(mod)

        assert 'FakeMod' in sys.modules
        assert len(dm) == 1

        # add an extra referrer for Document.destroy to complain about
        extra.append(mod)

        import gc

        # get_referrers behavior changed in Python 3.7, see https://github.com/bokeh/bokeh/issues/8221
        assert len(gc.get_referrers(mod)) in (3,4)

        with caplog.at_level(logging.ERROR):
            dm.destroy()
            assert f"Module {mod!r} has extra unexpected referrers! This could indicate a serious memory leak. Extra referrers:" in caplog.text
            assert len(caplog.records) == 1

        assert 'FakeMod' not in sys.modules
        assert len(dm) ==0



#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------

# needed for caplog tests to function
basicConfig()
