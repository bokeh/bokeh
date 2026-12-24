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
import json
from pathlib import Path

import pytest

from bokeh.document import Document
from bokeh.models import Localization, Localize

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class Test_Localization:
    def test_defaults(self) -> None:
        localization = Localization()
        assert localization.locale is None
        assert localization.fallback == []
        assert localization.catalogs == {}

    def test_catalogs(self) -> None:
        catalogs = {
            "pl": {
                "Submit": "Wyślij",
                "my_button.label": "Wyślij formularz",
                "{count} points": dict(one="{count} punkt", few="{count} punkty", other="{count} punktów"),
            },
        }
        localization = Localization(locale="pl-PL", fallback=["de"], catalogs=catalogs)
        assert localization.locale == "pl-PL"
        assert localization.fallback == ["de"]
        assert localization.catalogs == catalogs

    def test_catalogs_reject_unknown_plural_forms(self) -> None:
        with pytest.raises(ValueError):
            Localization(catalogs={"pl": {"{count} points": dict(several="{count} punkty")}})

    def test_from_files(self, tmp_path: Path) -> None:
        pl = tmp_path / "pl.json"
        pl.write_text(json.dumps({"Submit": "Wyślij"}), encoding="utf-8")
        de = tmp_path / "de.json"
        de.write_text(json.dumps({"Submit": "Senden"}), encoding="utf-8")

        localization = Localization.from_files(pl, str(de), locale="pl", fallback=["de"])
        assert localization.locale == "pl"
        assert localization.fallback == ["de"]
        assert localization.catalogs == {"pl": {"Submit": "Wyślij"}, "de": {"Submit": "Senden"}}

    def test_document_config(self) -> None:
        doc = Document()
        assert doc.config.localization is None
        localization = Localization(locale="pl")
        doc.config.localization = localization
        assert doc.config.localization is localization


class Test_Localize:
    def test_defaults(self) -> None:
        assert Localize().context is None

    def test_context(self) -> None:
        assert Localize(context="fruit").context == "fruit"

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
