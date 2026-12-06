#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations # isort:skip

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

# Standard library imports
import argparse
import shutil
import subprocess
import sys
from pathlib import Path

# External imports
import pytest

# Bokeh imports
from bokeh.command.bootstrap import build_parser, main
from bokeh.command.subcommand import Argument, Subcommand
from tests.support.util.types import Capture

# Module under test
import bokeh.command.subcommands.completion as sccompletion # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

_BASH = shutil.which("bash")

def _script(shell: str, capsys: Capture) -> str:
    main(["bokeh", "completion", shell])
    out, err = capsys.readouterr()
    assert err == ""
    return out

def _complete(script: Path, cwd: Path, *lines: str) -> list[list[str]]:
    ''' Complete each line, where the last word (possibly empty) is the one being completed. '''
    driver = f'''
source {script}
for line in "$@"; do
    read -ra COMP_WORDS <<< "$line"
    [[ $line == *" " ]] && COMP_WORDS+=("")
    COMP_CWORD=$((${{#COMP_WORDS[@]}} - 1))
    _bokeh
    printf '%s\\n' "${{COMPREPLY[*]}}"
done
'''
    result = subprocess.run([_BASH, "--norc", "--noprofile", "-c", driver, "bash", *lines],
        cwd=cwd, capture_output=True, text=True, check=True)
    return [sorted(line.split()) for line in result.stdout.splitlines()]

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

def test_create() -> None:
    obj = sccompletion.Completion(parser=argparse.ArgumentParser())
    assert isinstance(obj, Subcommand)

def test_name() -> None:
    assert sccompletion.Completion.name == "completion"

def test_help() -> None:
    assert sccompletion.Completion.help == "Print a shell completion script for the bokeh command"

def test_complete_is_not_passed_to_argparse() -> None:
    class Foo(Subcommand):
        name = "foo"
        help = "foo"
        args = (("--config", Argument(complete="files")),)
        def invoke(self, args: argparse.Namespace) -> None: pass

    parser = argparse.ArgumentParser()
    Foo(parser=parser)
    [_, action] = parser._actions
    assert getattr(action, "complete") == "files"

def test_commands() -> None:
    root, *commands = sccompletion._commands(build_parser())
    names = [command.name for command in commands]
    assert root.positionals[0].values.words == tuple(names)
    assert "serve" in names and "completion" in names

    serve = next(command for command in commands if command.name == "serve")
    options = {option.flags[-1]: option for option in serve.options}
    assert options["--show"].values is None
    assert options["--port"].values == sccompletion._Values("none")
    assert options["--ssl-certfile"].values == sccompletion._Values("files")
    assert options["--args"].values == sccompletion._Values("rest")
    assert options["--log-level"].values is not None
    assert "debug" in options["--log-level"].values.words
    assert options["--log-format"].help == "A standard Python logging format string (default: '%(asctime)s %(message)s')"
    assert serve.positionals[0].values == sccompletion._Values("files")

    settings = next(command for command in commands if command.name == "settings")
    assert "browser" in settings.positionals[0].values.words

def test_bash_script(capsys: Capture) -> None:
    script = _script("bash", capsys)
    assert script.startswith("# bash completion for bokeh")
    assert script.endswith("complete -F _bokeh bokeh\n")

def test_zsh_script(capsys: Capture) -> None:
    script = _script("zsh", capsys)
    assert script.startswith("#compdef bokeh\n")
    assert "'--log-level[One of: trace, debug, info, warning, error or critical]:log-level:(trace debug info warning error critical None)'" in script
    assert "'--ssl-certfile[Absolute path to a certificate file for SSL termination]:certfile:_files'" in script

@pytest.mark.skipif(_BASH is None or sys.platform == "win32", reason="bash is not available")
def test_bash_completes(capsys: Capture, tmp_path: Path) -> None:
    script = tmp_path / "bokeh.bash"
    script.write_text(_script("bash", capsys))
    subprocess.run([_BASH, "-n", str(script)], check=True)

    project = tmp_path / "project"
    (project / "app").mkdir(parents=True)
    (project / "main.py").touch()

    assert _complete(script, project,
        "bokeh se",
        "bokeh serve --log-level e",
        "bokeh serve --port ",
        "bokeh serve m",
        "bokeh serve --ssl-certfile m",
        "bokeh serve main.py --args m",
        "bokeh serve --sh",
        "bokeh settings bro",
        "bokeh completion ",
    ) == [
        ["secret", "serve", "settings"],
        ["error"],
        [],
        ["main.py"],
        ["main.py"],
        ["main.py"],
        ["--show"],
        ["browser"],
        ["bash", "zsh"],
    ]

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
