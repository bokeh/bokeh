#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Providers of completions for widgets offering them, e.g.
:class:`~bokeh.models.AutocompleteInput` and
:class:`~bokeh.models.StringEditor`.

'''

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

# pyright: reportAbstractUsage=false, reportAssignmentType=false

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

from ...core.has_props import abstract
from ...core.property.instance import Instance
from ...core.property.nullable import Nullable
from ...core.property.numeric import NonNegative
from ...core.property.primitive import Bool, Int, String
from ...core.property.required import Required
from ...model import Model
from ..sources import ColumnarDataSource

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'CompletionsProvider',
    'DataSourceCompletions',
    'URLCompletions',
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

@abstract
class CompletionsProvider(Model):
    ''' A base class for providers of completions, e.g. computed from data or
    fetched from a server, given the typed text and the search options.

    '''

    filtered = Nullable(Bool, default=None, help="""
    Whether provided completions are already filtered and ordered, given the
    typed text and the search options, so that they are offered as they are,
    though at most ``max_completions`` of them.

    By default (``None``), providers decide, i.e. completions are filtered by
    the widget, unless a provider says otherwise. Use ``True`` e.g. with a
    server returning filtered completions in a format of its own, or ``False``
    to always filter provided completions.
    """)

class DataSourceCompletions(CompletionsProvider):
    ''' Provide completions from a column of a data source, e.g. to offer values
    already present in the column of a table.

    Completions are the distinct values of the column, in the order of their
    first occurrence, converted to strings, excluding missing values. They are
    computed from the current data, so they follow changes of the data source.

    '''

    source = Required(Instance(ColumnarDataSource), help="""
    The data source with the column.
    """)

    column = Required(String, help="""
    The name of the column providing completions.
    """)

class URLCompletions(CompletionsProvider):
    ''' Fetch completions from an HTTP endpoint.

    The endpoint receives the typed text as ``term`` and the current search
    options as query parameters. It returns a JSON array of completion strings,
    already filtered and ordered for those options. Set ``filtered=False`` to
    have the widget filter the returned strings instead. Relative URLs are
    resolved against the page containing the widget.

    '''

    url = Required(String, help="""
    URL of the endpoint providing completions.
    """)

    delay = NonNegative(Int, default=200, help="""
    Delay in milliseconds before requesting completions for nonempty text.
    Empty text is requested immediately when opening the full list.
    """)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
