#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from abc import abstractmethod
from typing import Unpack

from ...model.model import Model, _ModelInit
from ..sources import ColumnarDataSource

class _CompletionsProviderInit(_ModelInit, total=False):
    filtered: bool | None

class CompletionsProvider(Model):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_CompletionsProviderInit]) -> None: ...

    filtered: bool | None = ...

class _DataSourceCompletionsInit(_CompletionsProviderInit, total=False):
    source: ColumnarDataSource
    column: str

class DataSourceCompletions(CompletionsProvider):
    def __init__(self, **kwargs: Unpack[_DataSourceCompletionsInit]) -> None: ...

    source: ColumnarDataSource = ...
    column: str = ...

class _URLCompletionsInit(_CompletionsProviderInit, total=False):
    url: str
    delay: int

class URLCompletions(CompletionsProvider):
    def __init__(self, **kwargs: Unpack[_URLCompletionsInit]) -> None: ...

    url: str = ...
    delay: int = ...
