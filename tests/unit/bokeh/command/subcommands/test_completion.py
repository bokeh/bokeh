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
from bokeh.command._complete import FILES, complete
from bokeh.command.bootstrap import build_parser, main
from bokeh.command.subcommand import Argument, Subcommand
from tests.support.util.types import Capture

# Module under test
import bokeh.command.subcommands.completion as sccompletion # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

_BASH = shutil.which("bash")
_ZSH = shutil.which("zsh")

# relative to the module, because CI tests an installed package without the source tree
_SCRIPTS = Path(sccompletion.__file__).parents[1] / "completions"

def _words(*words: str) -> list[str]:
    ''' Candidates without descriptions, where the last word is the one being completed. '''
    return [line.partition("\t")[0] for line in complete(build_parser(), words)]

def _bash(bokeh: Path, cwd: Path, *lines: str) -> list[list[str]]:
    driver = f'''
source {_SCRIPTS / "bash" / "bokeh"}
for line in "$@"; do
    read -ra COMP_WORDS <<< "${{line//=/ = }}"
    [[ $line == *" " ]] && COMP_WORDS+=("")
    COMP_WORDS[0]={bokeh}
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

@pytest.mark.parametrize(("shell", "name"), [("bash", "bokeh"), ("zsh", "_bokeh")])
def test_prints_script(shell: str, name: str, capsys: Capture) -> None:
    main(["bokeh", "completion", shell])
    out, err = capsys.readouterr()
    assert err == ""
    assert out == (_SCRIPTS / shell / name).read_text(encoding="utf-8")

def test_complete_command(capsys: Capture) -> None:
    main(["bokeh", "__complete", "completion", ""])
    out, err = capsys.readouterr()
    assert err == ""
    assert out == "bash\nzsh\n"

def test_complete_subcommands() -> None:
    words = _words("")
    assert words == _words() == _words("se")
    assert {"completion", "serve", "settings"} <= set(words)
    assert "__complete" not in words
    assert _words("-") == ["-h", "--help", "-v", "--version"]
    assert _words("unknown", "") == []

def test_complete_descriptions() -> None:
    lines = complete(build_parser(), ["serve", "--"])
    assert "--port\tPort to listen on" in lines
    assert "--log-format\tA standard Python logging format string (default: '%(asctime)s %(message)s')" in lines

@pytest.mark.parametrize("words", [
    ["serve", ""],
    ["serve", "--show", ""],
    ["serve", "--port", "5006", ""],
    ["serve", "--port=5006", ""],
    ["serve", "--ssl-certfile", ""],
    ["serve", "--ssl-certfile=m"],
    ["serve", "--dev", "a.py", ""],
    ["serve", "app.py", "--args", "--foo", "-"],
    ["json", "app.py", "-o", ""],
    ["serve", "--", ""],
    ["serve", "--", "-"],
    ["serve", "--", "--sh"],
    ["serve", "--", "--log-level", ""],
    ["serve", "--port", "--", ""],
    ["serve", "--dev", "--", ""],
])
def test_complete_files(words: list[str]) -> None:
    assert _words(*words) == FILES

@pytest.mark.parametrize("words", [
    ["serve", "--port", ""],
    ["serve", "--port="],
    ["serve", "--show="],
    ["serve", "--include-headers", "Accept", ""],
    ["completion", "bash", ""],
    ["secret", ""],
])
def test_complete_nothing(words: list[str]) -> None:
    assert _words(*words) == []

@pytest.mark.parametrize("words", [
    ["--log-level", ""],
    ["--log-level=de"],
    ["--log-level", "="],
    ["--log-level", "=", "de"],
])
def test_complete_choices(words: list[str]) -> None:
    assert "debug" in _words("serve", *words)

def test_complete_options_of_subcommand_after_end_of_options() -> None:
    assert "serve" in _words("--", "")
    assert "--show" in _words("--", "serve", "-")

def test_complete_skips_used_words() -> None:
    assert "--show" in _words("serve", "-")
    assert "--show" not in _words("serve", "--show", "-")
    assert "-o" not in _words("serve", "-")
    assert "-o" in _words("json", "-o", "a.json", "-")
    assert "--allow-websocket-origin" in _words("serve", "--allow-websocket-origin", "localhost", "-")

    assert "browser" in _words("settings", "")
    assert "browser" not in _words("settings", "browser", "")

@pytest.mark.skipif(_BASH is None or sys.platform == "win32", reason="bash is not available")
def test_bash_completes(tmp_path: Path) -> None:
    bokeh = tmp_path / "bokeh"
    bokeh.write_text(f'#!/bin/sh\nexec "{sys.executable}" -m bokeh "$@"\n')
    bokeh.chmod(0o755)

    project = tmp_path / "project"
    (project / "app").mkdir(parents=True)
    (project / "main.py").touch()

    assert _bash(bokeh, project,
        "bokeh se",
        "bokeh serve --log-level e",
        "bokeh serve --log-level=e",
        "bokeh serve --port ",
        "bokeh serve m",
        "bokeh serve --sh",
        "bokeh settings bro",
        "bokeh completion ",
    ) == [
        ["secret", "serve", "settings"],
        ["error"],
        ["error"],
        [],
        ["main.py"],
        ["--show"],
        ["browser"],
        ["bash", "zsh"],
    ]

@pytest.mark.skipif(_BASH is None or sys.platform == "win32", reason="bash is not available")
def test_bash_completes_file_names_literally(tmp_path: Path) -> None:
    bokeh = tmp_path / "bokeh"
    bokeh.write_text("#!/bin/sh\necho :files\n")
    bokeh.chmod(0o755)

    project = tmp_path / "project"
    project.mkdir()
    for name in ["plot[1].py", "plot1.py", "--show.py"]:
        (project / name).touch()

    assert _bash(bokeh, project,
        "bokeh serve plot",
        "bokeh serve -- --sh",
        "bokeh serve missing",
    ) == [
        ["plot1.py", "plot[1].py"],
        ["--show.py"],
        [],
    ]

@pytest.mark.skipif(_BASH is None or sys.platform == "win32", reason="bash is not available")
def test_bash_ignores_failing_command(tmp_path: Path) -> None:
    assert _bash(tmp_path / "missing", tmp_path, "bokeh se") == [[]]

@pytest.mark.skipif(_ZSH is None, reason="zsh is not available")
def test_zsh_script_syntax() -> None:
    subprocess.run([_ZSH, "-n", str(_SCRIPTS / "zsh" / "_bokeh")], check=True)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
