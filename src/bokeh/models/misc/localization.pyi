#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from pathlib import Path
from typing import NotRequired, TypedDict, Unpack

from ...model.model import Model, _ModelInit

class PluralForms(TypedDict):
    zero: NotRequired[str]
    one: NotRequired[str]
    two: NotRequired[str]
    few: NotRequired[str]
    many: NotRequired[str]
    other: NotRequired[str]

type Message = str | PluralForms

class _LocalizationInit(_ModelInit, total=False):
    locale: str | None
    fallback: list[str]
    catalogs: dict[str, dict[str, Message]]

class Localization(Model):
    def __init__(self, **kwargs: Unpack[_LocalizationInit]) -> None: ...

    locale: str | None = ...
    fallback: list[str] = ...
    catalogs: dict[str, dict[str, Message]] = ...

    @classmethod
    def from_files(cls, *paths: str | Path, locale: str | None = None, fallback: list[str] | None = None) -> Localization: ...
