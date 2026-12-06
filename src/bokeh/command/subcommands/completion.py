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
choices (e.g. ``--log-level``), file names and setting names. It's generated
from the command's argument parser, so it matches the installed version of
Bokeh, and doesn't run Python when completing.

Bokeh's conda package installs these scripts where conda-forge's
``bash-completion`` and ``zsh`` packages look for them, so completion works
out of the box when those come from the same environment. Otherwise, to enable
completion in bash, save the script where bash-completion looks for it, and
start a new shell:

.. code-block:: sh

    mkdir -p ~/.local/share/bash-completion/completions
    bokeh completion bash > ~/.local/share/bash-completion/completions/bokeh

In zsh, save the script as ``_bokeh`` in a directory on ``fpath``, before
``compinit`` is called in ``~/.zshrc``:

.. code-block:: sh

    mkdir -p ~/.zfunc
    bokeh completion zsh > ~/.zfunc/_bokeh
    # in ~/.zshrc: fpath=(~/.zfunc $fpath) before compinit

Alternatively, load the script in each new shell, e.g. by adding
``eval "$(bokeh completion bash)"`` to ``~/.bashrc``, at the cost of starting
Python every time a shell starts. Generate the script again after upgrading
Bokeh.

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

import argparse
import re
from argparse import Action, ArgumentParser, Namespace
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Literal

from ... import __version__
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
        from ..bootstrap import build_parser
        commands = _commands(build_parser("bokeh"))
        print(_bash(commands) if args.shell == "bash" else _zsh(commands), end="")

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

@dataclass(frozen=True)
class _Values:
    ''' What to complete for the value(s) of an argument. ``rest`` means all
    remaining words, which are passed on to e.g. an application. '''
    kind: Literal["files", "none", "words", "rest"]
    words: tuple[str, ...] = ()

@dataclass
class _Option:
    flags: tuple[str, ...]
    help: str
    values: _Values | None # None for options without a value
    repeatable: bool = False
    metavar: str = ""

@dataclass
class _Positional:
    name: str
    help: str
    values: _Values
    nargs: str | int | None

@dataclass
class _Command:
    name: str
    help: str
    options: list[_Option] = field(default_factory=list)
    positionals: list[_Positional] = field(default_factory=list)

def _commands(parser: ArgumentParser) -> list[_Command]:
    ''' The top-level command (with an empty name) and its subcommands. '''
    root = _command("", "", parser)
    subparsers = next(a for a in parser._actions if isinstance(a, argparse._SubParsersAction))
    helps = {action.dest: action.help or "" for action in subparsers._choices_actions}
    subcommands = [_command(name, helps.get(name, ""), sub) for name, sub in subparsers.choices.items()]
    root.positionals = [_Positional("command", "", _Values("words", tuple(c.name for c in subcommands)), None)]
    return [root, *sorted(subcommands, key=lambda c: c.name)]

def _command(name: str, help: str, parser: ArgumentParser) -> _Command:
    command = _Command(name, _summary(help))
    formatter = parser._get_formatter()
    for action in parser._actions:
        if action.help == argparse.SUPPRESS or isinstance(action, argparse._SubParsersAction):
            continue
        if action.option_strings:
            values = None if action.nargs == 0 else _values(action)
            repeatable = isinstance(action, (argparse._AppendAction, argparse._CountAction))
            help = _summary(formatter._expand_help(action)) if action.help else ""
            metavar = action.metavar if isinstance(action.metavar, str) else ""
            command.options.append(_Option(tuple(action.option_strings), help, values, repeatable, metavar))
        else:
            name = action.metavar if isinstance(action.metavar, str) else action.dest
            help = _summary(formatter._expand_help(action)) if action.help else ""
            command.positionals.append(_Positional(name, help, _values(action), action.nargs))
    return command

def _values(action: Action) -> _Values:
    complete = getattr(action, "complete", None)
    if callable(complete):
        complete = complete()
    if complete is None and action.nargs == argparse.REMAINDER:
        return _Values("rest")
    if complete in ("files", "none"):
        return _Values(complete)
    if isinstance(complete, Sequence):
        return _Values("words", tuple(str(word) for word in complete))
    if action.choices is not None:
        return _Values("words", tuple(str(choice) for choice in action.choices))
    return _Values("none" if action.option_strings else "files")

def _summary(help: str | None) -> str:
    ''' The first sentence of a help text, on one line. '''
    text = " ".join((help or "").split())
    text = re.split(r"(?<=[^.]\.)\s", text, maxsplit=1)[0]
    return text.removesuffix(".")

#-----------------------------------------------------------------------------
# bash
#-----------------------------------------------------------------------------

_BASH_HEADER = f'''\
# bash completion for bokeh                                -*- shell-script -*-
# Generated by `bokeh completion bash` (Bokeh {__version__}).

_bokeh_words() {{
    local IFS=$'\\n'
    COMPREPLY=($(compgen -W "$1" -- "$cur"))
}}

_bokeh_files() {{
    if declare -F _filedir >/dev/null; then
        _filedir
    else
        compopt -o filenames 2>/dev/null
        local IFS=$'\\n'
        COMPREPLY=($(compgen -f -- "$cur"))
    fi
}}

# Whether a word between the subcommand and the current word equals $1.
_bokeh_seen() {{
    local word
    for word in "${{COMP_WORDS[@]:2:COMP_CWORD-2}}"; do
        [[ $word == "$1" ]] && return 0
    done
    return 1
}}

_bokeh() {{
    local cur=${{COMP_WORDS[COMP_CWORD]}} prev=${{COMP_WORDS[COMP_CWORD-1]}}
    COMPREPLY=()

    # The subcommand is the first word that isn't an option.
    local command= i
    for ((i = 1; i < COMP_CWORD; i++)); do
        if [[ ${{COMP_WORDS[i]}} != -* ]]; then
            command=${{COMP_WORDS[i]}}
            break
        fi
    done

    case $command in
'''

_BASH_FOOTER = '''\
    esac
}

complete -F _bokeh bokeh
'''

def _bash(commands: list[_Command]) -> str:
    out = [_BASH_HEADER]
    for command in commands:
        label = command.name or '""'
        out.append(f"        {label})\n")
        out.extend(f"            {line}\n" for line in _bash_command(command))
        out.append("            ;;\n")
    out.append(_BASH_FOOTER)
    return "".join(out)

def _bash_command(command: _Command) -> list[str]:
    lines: list[str] = []

    for option in command.options:
        if option.values is not None and option.values.kind == "rest":
            lines.append(f'_bokeh_seen {option.flags[-1]} && {{ _bokeh_files; return; }}')

    cases: dict[str, list[str]] = {}
    for option in command.options:
        if option.values is not None and option.values.kind != "rest":
            cases.setdefault(_bash_action(option.values), []).extend(option.flags)
    if cases:
        lines.append("case $prev in")
        for action, option_flags in cases.items():
            lines.append(f"    {'|'.join(option_flags)}) {action}; return ;;")
        lines.append("esac")

    flags = "\n".join(flag for option in command.options for flag in option.flags)
    lines.append(f"[[ $cur == -* ]] && {{ _bokeh_words {_bash_quote(flags)}; return; }}")

    if command.positionals:
        lines.append(_bash_action(command.positionals[0].values))
    return lines

def _bash_action(values: _Values) -> str:
    match values.kind:
        case "files" | "rest":
            return "_bokeh_files"
        case "words":
            words = "\n".join(values.words)
            return f"_bokeh_words {_bash_quote(words)}"
        case "none":
            return ":"

def _bash_quote(text: str) -> str:
    return "$'" + text.replace("\\", "\\\\").replace("'", "\\'").replace("\n", "\\n") + "'"

#-----------------------------------------------------------------------------
# zsh
#-----------------------------------------------------------------------------

_ZSH_HEADER = f'''\
#compdef bokeh
# zsh completion for bokeh, generated by `bokeh completion zsh` (Bokeh {__version__}).

_bokeh() {{
    local curcontext=$curcontext state line ret=1
    typeset -A opt_args

    _arguments -C \\
'''

_ZSH_FOOTER = '''\
    return ret
}

if [[ $funcstack[1] == _bokeh ]]; then
    _bokeh "$@"
else
    compdef _bokeh bokeh
fi
'''

def _zsh(commands: list[_Command]) -> str:
    root, *subcommands = commands
    out = [_ZSH_HEADER]
    specs = [_zsh_option(option) for option in root.options] + ["'1: :->command'", "'*:: :->argument'"]
    out.append("".join(f"        {spec} \\\n" for spec in specs[:-1]) + f"        {specs[-1]} && ret=0\n\n")

    out.append("    case $state in\n")
    out.append("        command)\n")
    out.append("            local -a commands=(\n")
    out.extend(f"                {_zsh_quote(f'{_zsh_escape(c.name, ':')}:{c.help}')}\n" for c in subcommands)
    out.append("            )\n")
    out.append("            _describe -t commands 'bokeh command' commands && ret=0\n")
    out.append("            ;;\n")
    out.append("        argument)\n")
    out.append("            curcontext=${curcontext%:*:*}:bokeh-$line[1]:\n")
    out.append("            case $line[1] in\n")
    for command in subcommands:
        specs = [_zsh_option(option) for option in command.options] + [_zsh_positional(p) for p in command.positionals]
        out.append(f"                {command.name})\n")
        out.append("                    _arguments \\\n")
        out.append("".join(f"                        {spec} \\\n" for spec in specs[:-1]))
        out.append(f"                        {specs[-1]} && ret=0\n")
        out.append("                    ;;\n")
    out.append("            esac\n")
    out.append("            ;;\n")
    out.append("    esac\n\n")
    out.append(_ZSH_FOOTER)
    return "".join(out)

def _zsh_option(option: _Option) -> str:
    flag = option.flags[0]
    help = f"[{_zsh_escape(option.help, '[]')}]" if option.help else ""
    value = ""
    if option.values is not None:
        message = _zsh_escape(option.metavar.lower() or "value", ":")
        if option.values.kind == "rest":
            # All remaining words are arguments of this option.
            value = f":*::{message}:_files"
        else:
            value = f":{message}:{_zsh_action(option.values)}"
    if option.repeatable:
        prefix = "'*'"
    elif len(option.flags) > 1:
        prefix = _zsh_quote(f"({' '.join(option.flags)})")
    else:
        prefix = ""
    if len(option.flags) > 1:
        return f"{prefix}{{{','.join(option.flags)}}}{_zsh_quote(help + value)}"
    return f"{prefix}{_zsh_quote(flag + help + value)}"

def _zsh_positional(positional: _Positional) -> str:
    message = _zsh_escape(positional.name.lower(), ":")
    action = "_files" if positional.values.kind == "rest" else _zsh_action(positional.values)
    if positional.values.kind == "rest" or positional.nargs in ("*", "+"):
        return _zsh_quote(f"*:{message}:{action}")
    if positional.nargs == "?":
        return _zsh_quote(f"::{message}:{action}")
    return _zsh_quote(f":{message}:{action}")

def _zsh_action(values: _Values) -> str:
    match values.kind:
        case "files" | "rest":
            return "_files"
        case "words":
            return f"({' '.join(_zsh_escape(word, ' ()') for word in values.words)})"
        case "none":
            return " "

def _zsh_escape(text: str, chars: str) -> str:
    text = text.replace("\\", "\\\\")
    for char in chars:
        text = text.replace(char, f"\\{char}")
    return text

def _zsh_quote(text: str) -> str:
    return "'" + text.replace("'", "'\\''") + "'"

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
