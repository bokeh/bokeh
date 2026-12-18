#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Provide access to built-in themes:

Built-in themes
---------------

CALIBER
~~~~~~~

.. bokeh-plot:: __REPO__/examples/styling/themes/caliber.py

CARBON
~~~~~~

.. bokeh-plot:: __REPO__/examples/styling/themes/carbon.py

MINIMAL
~~~~~~~

``minimal`` contains light and dark variants. The older ``light_minimal`` and
``dark_minimal`` names remain as pinned compatibility aliases.

.. bokeh-plot:: __REPO__/examples/styling/themes/light_minimal.py

.. bokeh-plot:: __REPO__/examples/styling/themes/dark_minimal.py

PLUM
~~~~

``plum`` has light and dark variants. The older ``night_sky`` name retains
its fixed dark appearance.

.. bokeh-plot:: __REPO__/examples/styling/themes/plum.py

DEFAULT
~~~~~~~

The default family follows the browser preference. Set
``curdoc().config.contrast = "high"`` for its higher-contrast variants.
The older ``contrast``, ``default_light``, and ``default_dark`` themes remain
available with their fixed appearances for existing code.

Theme
-----

.. autoclass:: Theme

'''

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

from typing import Literal

from . import (
    _caliber,
    _carbon,
    _contrast,
    _dark_minimal,
    _default,
    _light_minimal,
    _night_sky,
)
from ._families import Colors, make_family
from .theme import Theme

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'CALIBER',
    'CARBON',
    'DEFAULT',
    'MINIMAL',
    'PLUM',
    'DARK_MINIMAL',
    'LIGHT_MINIMAL',
    'NIGHT_SKY',
    'CONTRAST',
    'DEFAULT_LIGHT',
    'DEFAULT_DARK',
    'Theme',
    'built_in_themes',
    'default',
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

CALIBER      : Literal['caliber']       = 'caliber'
CARBON       : Literal['carbon']        = 'carbon'
DEFAULT      : Literal['default']       = 'default'
MINIMAL      : Literal['minimal']       = 'minimal'
PLUM         : Literal['plum']          = 'plum'
LIGHT_MINIMAL: Literal['light_minimal'] = 'light_minimal'
DARK_MINIMAL : Literal['dark_minimal']  = 'dark_minimal'
NIGHT_SKY    : Literal['night_sky']     = 'night_sky'
CONTRAST     : Literal['contrast']      = 'contrast'
DEFAULT_LIGHT: Literal['default_light'] = 'default_light'
DEFAULT_DARK : Literal['default_dark']  = 'default_dark'

type BuiltinThemeName = Literal[
    'default', 'minimal', 'caliber', 'carbon', 'plum',
    'light_minimal', 'dark_minimal', 'night_sky', 'contrast', 'default_light', 'default_dark',
]

_default_family = make_family(
    light={"attrs": {}}, dark=dict(_default.dark),
    light_colors=Colors("#ffffff", "#20252b", "#4a5865", "#dce5eb", "#a8b8c3"),
    dark_colors=_default.dark_colors,
)
_minimal_family = make_family(
    light=_light_minimal.json, dark=_dark_minimal.json,
    light_colors=Colors("#ffffff", "#5b5b5b", "#5b5b5b", "#e5e5e5", "#5b5b5b"),
    dark_colors=Colors("#20262b", "#e0e0e0", "#e0e0e0", "#e0e0e0", "#e0e0e0"),
)
_caliber_family = make_family(
    light=_caliber.json,
    light_colors=Colors("#ffffff", "#3a4652", "#5b5b5b", "#dce5eb", "#5b5b5b"),
    dark_colors=Colors("#202b36", "#f4f8fb", "#dce8f0", "#697e8d", "#b6c8d4"),
)
_carbon_family = make_family(
    dark=_carbon.json,
    light_colors=Colors("#f5f6f7", "#20252b", "#414b55", "#acbac5", "#687784"),
    dark_colors=Colors("#1b1e23", "#e4e9ed", "#c2cbd3", "#808080", "#4d4f51"),
)
_plum_family = make_family(
    dark=_night_sky.json,
    light_colors=Colors("#fff7fc", "#40213a", "#5d3553", "#d8c0d2", "#946783", accent="#71365f"),
    dark_colors=Colors("#2c001e", "#f1d9e9", "#d9b8cd", "#68415e", "#76526e", accent="#e699ce"),
    high_light_colors=Colors("#fff4fc", "#35102c", "#35102c", "#79546e", "#5a2350", accent="#681850"),
    high_dark_colors=Colors("#180412", "#ffe9f7", "#ffe9f7", "#c39db8", "#f2c2e4", accent="#fface7"),
)

built_in_themes: dict[BuiltinThemeName, Theme] = {
    DEFAULT       : Theme(json=_default_family),
    MINIMAL       : Theme(json=_minimal_family),
    CALIBER       : Theme(json=_caliber_family),
    CARBON        : Theme(json=_carbon_family),
    PLUM          : Theme(json=_plum_family),
    LIGHT_MINIMAL : Theme(json=_light_minimal.json),
    DARK_MINIMAL  : Theme(json=_dark_minimal.json),
    NIGHT_SKY     : Theme(json=_night_sky.json),
    CONTRAST      : Theme(json=_contrast.json),
    DEFAULT_LIGHT : Theme(json={"attrs": {"DocumentConfig": {"color_scheme": "light"}}}),
    DEFAULT_DARK  : Theme(json={
        "attrs": {"DocumentConfig": {"color_scheme": "dark"}, **_default.legacy_dark["attrs"]},
        "text_defaults": _default.legacy_dark["text_defaults"],
    }),
}

default = built_in_themes[DEFAULT]

type ThemeLike = None | Theme | BuiltinThemeName

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#----------------------------------------------------------------------------
