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

from bokeh.models import (
    ColumnDataSource,
    CustomJS,
    DataSourceCompletions,
    StringEditor,
    URLCompletions,
)

# Module under test
import bokeh.models.widgets.inputs as mwi # isort:skip

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

def test_search_buttons_default() -> None:
    assert mwi.AutocompleteInput().search_buttons == ["case_sensitive", "search_strategy"]
    assert StringEditor().search_buttons == []

@pytest.mark.parametrize("model_type", [mwi.AutocompleteInput, StringEditor])
class Test_search_buttons:

    def test_accepts_bool(self, model_type: type[mwi.CompletionsCommon]) -> None:
        model = model_type(search_buttons=True)
        assert model.search_buttons == ["case_sensitive", "ignore_diacritics", "search_strategy"]
        model.search_buttons = False
        assert model.search_buttons == []

    def test_keeps_order(self, model_type: type[mwi.CompletionsCommon]) -> None:
        model = model_type(search_buttons=["search_strategy", "case_sensitive"])
        assert model.search_buttons == ["search_strategy", "case_sensitive"]

    def test_rejects_unknown_buttons(self, model_type: type[mwi.CompletionsCommon]) -> None:
        with pytest.raises(ValueError):
            model_type(search_buttons=["regex"])

@pytest.mark.parametrize("model_type", [mwi.AutocompleteInput, StringEditor])
def test_completions_accepts_CustomJS(model_type: type[mwi.CompletionsCommon]) -> None:
    assert model_type().completions == []
    callback = CustomJS(code="return [cb_data.term]")
    model = model_type(completions=callback)
    assert model.completions is callback
    with pytest.raises(ValueError):
        model_type(completions=[1, 2, 3])

@pytest.mark.parametrize("model_type", [mwi.AutocompleteInput, StringEditor])
def test_completions_accepts_CompletionsProvider(model_type: type[mwi.CompletionsCommon]) -> None:
    provider = DataSourceCompletions(source=ColumnDataSource(data=dict(city=["Kraków"])), column="city")
    model = model_type(completions=provider)
    assert model.completions is provider

@pytest.mark.parametrize("model_type", [mwi.AutocompleteInput, StringEditor])
def test_completions_accepts_URLCompletions(model_type: type[mwi.CompletionsCommon]) -> None:
    provider = URLCompletions(url="/complete")
    model = model_type(completions=provider)
    assert model.completions is provider
    assert "completions_url" not in model.properties()
