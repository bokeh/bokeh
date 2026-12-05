#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
'''

'''
#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

# pyright: reportAbstractUsage=false

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

from typing import TYPE_CHECKING

from ....core.property.instance import Instance
from .html_annotation import HTMLAnnotation

# <generated: tools/codegen/inits.py>
if TYPE_CHECKING:
    from typing import Unpack

    from ....inits import ToolbarPanelInit
# </generated>

if TYPE_CHECKING:
    from ...tools import Toolbar  # noqa: F401 (used in a type argument)

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    "ToolbarPanel",
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class ToolbarPanel(HTMLAnnotation): # TODO: this shouldn't be an annotation

    toolbar = Instance["Toolbar"](".models.tools.Toolbar", help="""
    A toolbar to display.
    """)

    # <generated: tools/codegen/inits.py>
    if TYPE_CHECKING:
        def __init__(self, **kwargs: Unpack[ToolbarPanelInit]) -> None: ...
    # </generated>

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
