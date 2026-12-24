#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
"""Typed options for inheriting CSS custom properties at an embed's mount."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field, fields

__all__ = ("HostTheme", "HostTokens")


@dataclass(frozen=True, kw_only=True)
class HostTokens:
    """Map Bokeh's semantic tokens to CSS custom properties on the host page.

    Fields such as ``muted_text`` map to the browser token ``muted-text``.
    Use ``series`` to map a theme role such as ``"observed"`` or a series
    index such as ``"0"`` to a CSS custom property.
    """

    surface: str | None = None
    text: str | None = None
    font: str | None = None
    muted_text: str | None = None
    border: str | None = None
    grid: str | None = None
    accent: str | None = None
    hover: str | None = None
    raised_surface: str | None = None
    active_surface: str | None = None
    active_text: str | None = None
    muted_surface: str | None = None
    accent_text: str | None = None
    accent_hover: str | None = None
    focus: str | None = None
    focus_halo: str | None = None
    disabled_text: str | None = None
    disabled_surface: str | None = None
    success: str | None = None
    success_text: str | None = None
    warning: str | None = None
    warning_text: str | None = None
    error: str | None = None
    error_text: str | None = None
    info: str | None = None
    info_text: str | None = None
    series: Mapping[str, str] = field(default_factory=dict)

    def _to_variables(self) -> dict[str, str]:
        variables: dict[str, str] = {}
        for token in fields(HostTokens):
            if token.name == "series":
                continue
            variable = getattr(self, token.name)
            if variable is not None:
                variables[token.name.replace("_", "-")] = variable
        variables.update({f"series-{role}": variable for role, variable in self.series.items()})
        return variables


@dataclass(frozen=True, kw_only=True)
class HostTheme(HostTokens):
    """Configure which host CSS tokens an embed can inherit.

    Pass ``HostTheme(surface="--app-panel", text="--app-text")`` to
    ``embed()`` or ``embed_server()``. With no ordinary token mappings,
    Bokeh looks for the standard ``--bokeh-theme-*`` custom properties.
    Pass ``contrast_variables=HostTokens(...)`` to supply higher-contrast
    CSS values. Set ``follow_scheme=False`` to keep the host color scheme
    from selecting the document's appearance.
    """

    contrast_variables: HostTokens | None = None
    follow_scheme: bool = True

    def to_options(self) -> dict[str, dict[str, str] | bool]:
        """Return the options carried in the embed payload."""
        options: dict[str, dict[str, str] | bool] = {}
        if variables := self._to_variables():
            options["variables"] = variables
        if self.contrast_variables is not None:
            options["contrast_variables"] = self.contrast_variables._to_variables()
        if self.follow_scheme is not True:
            options["follow_scheme"] = self.follow_scheme
        return options
