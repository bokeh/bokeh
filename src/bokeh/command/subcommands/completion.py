#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Print a shell completion script for the ``bokeh`` command.

.. code-block:: sh

    bokeh completion bash
    bokeh completion zsh

The script completes subcommands, options, option values with a fixed set of
choices (e.g. ``--log-level``), file names and setting names. It asks the
``bokeh`` command being completed for these, so one script works with any
environment, and doesn't need to be updated together with Bokeh.

Bokeh's packages install these scripts, so running this command is only needed
in shells that don't find them. See :ref:`install_completion`.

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

from argparse import Namespace
from pathlib import Path

from ..subcommand import Argument, Subcommand

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'Completion',
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class Completion(Subcommand):
    ''' Subcommand to print a shell completion script.

    '''

    #: name for this subcommand
    name = "completion"

    help = "Print a shell completion script for the bokeh command"

    args = (
        ("shell", Argument(
            choices=("bash", "zsh"),
            help="The shell to print a completion script for",
        )),
    )

    def invoke(self, args: Namespace) -> None:
        '''

        '''
        name = {"bash": "bokeh", "zsh": "_bokeh"}[args.shell]
        script = Path(__file__).parents[1] / "completions" / args.shell / name
        print(script.read_text(encoding="utf-8"), end="")

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
