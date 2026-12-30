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

from bokeh.core.property.descriptors import UnsetValueError
from bokeh.models import ColumnDataSource

# Module under test
import bokeh.models.widgets.completions as mwc # isort:skip

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class Test_DataSourceCompletions:
    def test_defaults(self) -> None:
        source = ColumnDataSource(data=dict(city=["Kraków"]))
        provider = mwc.DataSourceCompletions(source=source, column="city")
        assert provider.source is source
        assert provider.column == "city"
        assert provider.filtered is None

    @pytest.mark.parametrize("filtered", [None, True, False])
    def test_filtered(self, filtered: bool | None) -> None:
        source = ColumnDataSource(data=dict(city=["Kraków"]))
        provider = mwc.DataSourceCompletions(source=source, column="city", filtered=filtered)
        assert provider.filtered is filtered

    def test_requires_source_and_column(self) -> None:
        provider = mwc.DataSourceCompletions()
        with pytest.raises(UnsetValueError):
            provider.source
        with pytest.raises(UnsetValueError):
            provider.column

class Test_URLCompletions:
    def test_url(self) -> None:
        provider = mwc.URLCompletions(url="/complete?source=cities")
        assert provider.url == "/complete?source=cities"
        assert provider.delay == 200
        assert provider.filtered is None

    def test_delay(self) -> None:
        provider = mwc.URLCompletions(url="/complete", delay=0, filtered=False)
        assert provider.delay == 0
        assert provider.filtered is False

    def test_requires_url(self) -> None:
        provider = mwc.URLCompletions()
        with pytest.raises(UnsetValueError):
            provider.url
