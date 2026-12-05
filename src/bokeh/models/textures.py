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

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

from typing import TYPE_CHECKING

from ..core.enums import TextureRepetition
from ..core.has_props import abstract
from ..core.property.enum import Enum
from ..core.property.primitive import String
from ..core.property.required import Required
from ..core.property.visual import Image
from ..model import Model

# <generated: tools/codegen/inits.py>
if TYPE_CHECKING:
    from abc import abstractmethod
    from typing import Unpack

    from ..inits import (
        CanvasTextureInit,
        ImageURLTextureInit,
        TextureInit,
    )
# </generated>

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'CanvasTexture',
    'ImageURLTexture',
    'Texture',
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

@abstract
class Texture(Model):
    ''' Base class for ``Texture`` models that represent fill patterns.

    '''

    repetition = Enum(TextureRepetition, default="repeat", help="""

    """)

    # <generated: tools/codegen/inits.py>
    if TYPE_CHECKING:
        @abstractmethod
        def __init__(self, **kwargs: Unpack[TextureInit]) -> None: ...
    # </generated>

class CanvasTexture(Texture):
    '''

    '''

    code = Required(String, help="""
    A snippet of JavaScript code to execute in the browser.
    """)

    # <generated: tools/codegen/inits.py>
    if TYPE_CHECKING:
        def __init__(self, **kwargs: Unpack[CanvasTextureInit]) -> None: ...
    # </generated>

class ImageURLTexture(Texture):
    '''

    '''

    url = Required(Image, help="""
    A URL to a drawable resource like image, video, etc.

    If provided with a file path, the file will be encoded using ``data:``
    protocol (utf-8 encoding for ``*.svg`` and base64 for ``*.png`` and
    other binary formats).

    NumPy 2D arrays are also supported and use ``data:`` encoding as well.
    """)

    # <generated: tools/codegen/inits.py>
    if TYPE_CHECKING:
        def __init__(self, **kwargs: Unpack[ImageURLTextureInit]) -> None: ...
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
