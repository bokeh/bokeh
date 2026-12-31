#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations # isort:skip

import pytest ; pytest

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

# Bokeh imports
import bokeh.document as document
from bokeh.core.properties import Instance, Int, Nullable
from bokeh.core.serialization import DeserializationLimitError
from bokeh.model import Model
from bokeh.protocol.messages.push_doc import push_doc
from bokeh.server.limits import DecompressionLimiter

# Module under test
from bokeh.protocol import Protocol # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

proto = Protocol()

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
        proto.create("PUSH-DOC", sample)

    def test_create_then_parse(self) -> None:
        sample = self._sample_doc()
        msg = proto.create("PUSH-DOC", sample)
        copy = document.Document()
        msg.push_to_document(copy)
        assert len(sample.roots) == 2
        assert len(copy.roots) == 2

    def test_replace_document_enforces_decompression_budget(self) -> None:
        sample = document.Document()
        sample.add_root(SomeModelInTestPushDoc(tags=[b"x"*17]))
        msg = push_doc(push_doc.create_header(), {}, {"doc": sample.to_json(deferred=False)})
        copy = document.Document()
        limiter = DecompressionLimiter(max_decompressed_bytes=16)

        with limiter.budget(sample) as budget, pytest.raises(DeserializationLimitError):
            msg.push_to_document(copy, decompression_budget=budget)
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
