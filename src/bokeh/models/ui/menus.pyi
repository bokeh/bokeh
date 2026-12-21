#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

# Standard library imports
from dataclasses import dataclass

# Bokeh imports
from ...core.property_aliases import IconLikeType as IconLike
from ...model import Model
from ...util.warnings import deprecated
from ..callbacks import Callback
from .ui_element import UIElement

@dataclass
class MenuItem(Model):

    checked: bool | None = ...

    icon: IconLike | None = ...

    label: str = ...

    shortcut: str | None = ...

    menu: Menu | None = ...

    tooltip: str | None = ...

    disabled: bool = ...

    action: Callback | None = ...

@deprecated("'ActionItem' was deprecated in Bokeh 3.7.0 and will be removed, use 'MenuItem' instead.")
@dataclass
class ActionItem(MenuItem):
    ...

@deprecated("'CheckableItem' was deprecated in Bokeh 3.7.0 and will be removed, use MenuItem(checked=True) or MenuItem(checked=False) instead.")
@dataclass
class CheckableItem(MenuItem):
    ...

@dataclass
class DividerItem(Model):
    ...

@dataclass
class Menu(UIElement):

    items: list[MenuItem | DividerItem | None] = ...

    reversed: bool = ...
