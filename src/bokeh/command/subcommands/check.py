#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Run a Bokeh script and report all problems with its models at once.

.. code-block:: sh

    bokeh check app.py [ARGS...]

Invalid property values and unknown properties don't stop the script. Each
rejected assignment is skipped (the property keeps its previous value or
default) and reported, together with validation errors and warnings, after
the script finishes, pointing at the offending code. ``show()`` doesn't open
a browser.

The exit status is 1 if there were any errors (or the script failed), else 0.
See :ref:`ug_advanced_diagnostics_check` in the user guide.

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

import runpy
import sys
import traceback
from argparse import REMAINDER, Namespace
from os.path import (
    abspath,
    dirname,
    isdir,
    isfile,
    join,
)
from types import TracebackType

from ...core.diagnostics import collecting, print_report
from ...settings import settings
from ..subcommand import Argument, Subcommand
from ..util import die

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'Check',
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class Check(Subcommand):
    ''' Subcommand to run a script and report all problems with its models.

    '''

    #: name for this subcommand
    name = "check"

    help = "Run a Bokeh script and report all problems with its models at once"

    args = (
        ("script", Argument(
            metavar="SCRIPT",
            help="The Python script to run",
        )),
        ("script_args", Argument(
            metavar="ARGS",
            nargs=REMAINDER,
            help="Arguments to pass to the script",
        )),
    )

    def invoke(self, args: Namespace) -> bool:
        '''

        '''
        script: str = args.script
        if isdir(script):
            if not isfile(join(script, "__main__.py")):
                die(f"{script!r} is a directory without a __main__.py file")
            # Like ``python directory``, so that __main__.py can import its sibling modules.
            script_dir = abspath(script)
        elif isfile(script):
            # Like ``python script.py``, so that the script can import its sibling modules.
            script_dir = dirname(abspath(script))
        else:
            die(f"{script!r} does not exist")

        settings.browser.set_value("none")

        failure: BaseException | None = None
        argv = sys.argv
        path = list(sys.path)
        sys.argv = [script, *args.script_args]
        sys.path.insert(0, script_dir)
        try:
            with collecting(hold=True) as diagnostics:
                try:
                    runpy.run_path(script, run_name="__main__")
                except SystemExit as error:
                    if error.code not in (None, 0):
                        failure = error
                except Exception as error:
                    failure = error
        finally:
            sys.argv = argv
            sys.path[:] = path

        if diagnostics:
            print_report(diagnostics, sys.stderr)
        elif failure is None:
            print("No problems found.", file=sys.stderr)

        if failure is not None:
            if diagnostics:
                print("\nnote: the script failed, possibly as a consequence of the errors above\n", file=sys.stderr)
            if isinstance(failure, SystemExit):
                print(f"{script} exited with status {failure.code}", file=sys.stderr)
            else:
                failure.__traceback__ = _user_traceback(failure.__traceback__)
                traceback.print_exception(failure, file=sys.stderr)

        return failure is None and not any(d.severity == "error" for d in diagnostics)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

def _user_traceback(tb: TracebackType | None) -> TracebackType | None:
    ''' Drop the frames of this command and of runpy, which precede the script's frames. '''
    while tb is not None:
        filename = tb.tb_frame.f_code.co_filename
        if filename != __file__ and not filename.startswith("<frozen "):
            break
        tb = tb.tb_next
    return tb

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
