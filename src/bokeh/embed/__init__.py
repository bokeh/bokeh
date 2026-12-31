#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Provide functions for embedding Bokeh standalone and server content in
web pages.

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

# Bokeh imports
from .resources import ResourceRequirements
from .result import (
    EmbedBuildError,
    EmbedFragment,
    EmbedMount,
    EmbedResult,
    EmbedRoot,
    EmbedValidationError,
    embed,
    embed_server,
)
from .server import server_document, server_session
from .standalone import (
    autoload_static,
    components,
    file_html,
    json_item,
)
from .util import RenderRoot

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'EmbedBuildError',
    'EmbedFragment',
    'EmbedMount',
    'EmbedResult',
    'EmbedRoot',
    'EmbedValidationError',
    'embed',
    'embed_server',
    'ResourceRequirements',
    'autoload_static',
    'components',
    'file_html',
    'json_item',
    'server_document',
    'server_session',
    'RenderRoot',
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------



#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
