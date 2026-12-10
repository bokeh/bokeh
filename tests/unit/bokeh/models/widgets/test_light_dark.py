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

from bokeh.core.validation.check import check_integrity

# Module under test
import bokeh.models.widgets.inputs as mwi # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class TestLightDark:
    def test_defaults(self) -> None:
        obj = mwi.LightDark()
        assert obj.control == "button_group"
        assert obj.show_icons == "auto"
        assert obj.show_labels == "auto"
        assert (obj.light_icon, obj.dark_icon, obj.system_icon) == ("light_theme", "dark_theme", "system_theme")
        assert (obj.light_label, obj.dark_label, obj.system_label) == ("Light", "Dark", "System")

    def test_no_state(self) -> None:
        obj = mwi.LightDark()
        assert not hasattr(obj, "active")
        assert not hasattr(obj, "value")

    @pytest.mark.parametrize("control", ["switch", "toggle", "button_group", "dropdown"])
    @pytest.mark.parametrize("show_icons", [True, False, "auto"])
    @pytest.mark.parametrize("show_labels", [True, False, "auto"])
    def test_icons_and_labels_validation(self, control: str, show_icons: bool | str, show_labels: bool | str) -> None:
        obj = mwi.LightDark(control=control, show_icons=show_icons, show_labels=show_labels)
        issues = check_integrity([obj])
        codes = [issue.code for issue in issues.error]
        effective_show_labels = control == "dropdown" if show_labels == "auto" else show_labels
        if control != "switch" and show_icons is False and effective_show_labels is False:
            assert codes == [1034]
        else:
            assert codes == []

    def test_icons_and_labels_validation_default_control_without_icons(self) -> None:
        # button_group (the default control) doesn't show labels with show_labels="auto"
        obj = mwi.LightDark(show_icons=False)
        issues = check_integrity([obj])
        assert [issue.code for issue in issues.error] == [1034]

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
