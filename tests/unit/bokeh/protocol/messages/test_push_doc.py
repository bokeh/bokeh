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
import pytest

import bokeh.document as document
from bokeh.core.properties import Instance, Int, Nullable
from bokeh.core.serialization import DeserializationLimitError
from bokeh.model import Model
from bokeh.protocol.message import Message
from bokeh.server.limits import DecompressionLimiter

# Module under test
from bokeh.protocol import push_doc, replace_document # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class AnotherModelInTestPushDoc(Model):
    bar = Int(1)

class SomeModelInTestPushDoc(Model):
    foo = Int(2)
    child = Nullable(Instance(Model))


class TestPushDocument:
    def _sample_doc(self):
        doc = document.Document()
        another = AnotherModelInTestPushDoc()
        doc.add_root(SomeModelInTestPushDoc(child=another))
        doc.add_root(SomeModelInTestPushDoc())
        return doc

    def test_create(self) -> None:
        sample = self._sample_doc()
        push_doc(sample)

    def test_create_then_parse(self) -> None:
        sample = self._sample_doc()
        msg = push_doc(sample)
        copy = document.Document()
        replace_document(msg, copy)
        assert len(sample.roots) == 2
        assert len(copy.roots) == 2

    def test_replace_document_enforces_decompression_budget(self) -> None:
        sample = document.Document()
        sample.add_root(SomeModelInTestPushDoc(tags=[b"x"*17]))
        msg = Message(Message.create_header("PUSH-DOC"), {"doc": sample.to_json(deferred=False)})
        copy = document.Document()
        limiter = DecompressionLimiter(max_decompressed_bytes=16)

        with limiter.budget(sample) as budget, pytest.raises(DeserializationLimitError):
            replace_document(msg, copy, decompression_budget=budget)
        assert not copy.roots

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
