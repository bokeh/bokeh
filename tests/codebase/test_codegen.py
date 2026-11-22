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
import sys
from subprocess import run

from tests.support.util.project import TOP_PATH

#-----------------------------------------------------------------------------
# Tests
#-----------------------------------------------------------------------------

def test_generated_inits_are_up_to_date() -> None:
    proc = run([sys.executable, "-m", "tools.codegen.inits", "--check"], cwd=TOP_PATH, capture_output=True, text=True, timeout=300)
    assert proc.returncode == 0, f"generated files are outdated:\n{proc.stdout}{proc.stderr}"

#-----------------------------------------------------------------------------
# Support
#-----------------------------------------------------------------------------
