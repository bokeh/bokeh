#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Find completions for the ``bokeh`` command.

The scripts in ``completions/`` run ``bokeh __complete`` with the words typed so
far, where the last one (possibly empty) is being completed. It prints either
``:files``, to complete file names, or a candidate per line, optionally followed
by a tab and a description. Shells match the candidates with the current word.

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
from argparse import Action, ArgumentParser
from collections.abc import Sequence
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from .subcommand import Complete

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'complete',
)

FILES = [":files"]

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

def complete(parser: ArgumentParser, words: Sequence[str]) -> list[str]:
    ''' The lines to print for ``words`` typed after the command. '''
    *typed, current = words or [""]
    if current == "=": # bash splits --option=value into three words
        current = ""

    positionals = [action for action in parser._actions if not action.option_strings]
    pending: Action | None = None # the option that takes the next word
    used: set[Action] = set()
    given: set[str] = set()
    only_positionals = False # after --

    for i, word in enumerate(typed):
        if word == "=":
            continue
        if word == "--" and not only_positionals:
            only_positionals = True
            pending = None
        elif word.startswith("-") and not only_positionals:
            flag, has_value, _ = word.partition("=")
            action = parser._option_string_actions.get(flag)
            if action is None:
                continue
            if action.nargs == argparse.REMAINDER:
                return _values(action)
            used.add(action)
            pending = action if action.nargs != 0 and not has_value else None
        elif pending is not None:
            if pending.nargs not in ("*", "+"):
                pending = None
        elif positionals:
            action = positionals[0]
            if isinstance(action, argparse._SubParsersAction):
                subparser = action.choices.get(word)
                return complete(subparser, [*typed[i + 1:], current]) if subparser is not None else []
            given.add(word)
            if action.nargs not in ("*", "+"):
                positionals.pop(0)

    if current.startswith("-") and not only_positionals:
        flag, has_value, _ = current.partition("=")
        if has_value:
            action = parser._option_string_actions.get(flag)
            return _values(action) if action is not None and action.nargs != 0 else []
        return _options(parser, used)
    if pending is not None:
        return _values(pending)
    if positionals:
        return [line for line in _values(positionals[0]) if line not in given]
    return []

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

def _options(parser: ArgumentParser, used: set[Action]) -> list[str]:
    formatter = parser._get_formatter()
    lines: list[str] = []
    for action in parser._actions:
        repeatable = isinstance(action, (argparse._AppendAction, argparse._CountAction))
        if action.help == argparse.SUPPRESS or (action in used and not repeatable):
            continue
        help = formatter._expand_help(action) if action.help else ""
        lines.extend(_line(flag, help) for flag in action.option_strings)
    return lines

def _values(action: Action) -> list[str]:
    if isinstance(action, argparse._SubParsersAction):
        return [_line(choice.dest, choice.help) for choice in action._choices_actions]

    complete: Complete | None = getattr(action, "complete", None)
    if callable(complete):
        complete = complete()
    if complete is None:
        if action.choices is not None:
            complete = tuple(action.choices)
        elif action.option_strings and action.nargs != argparse.REMAINDER:
            complete = "none"
        else:
            complete = "files"

    match complete:
        case "files": return FILES
        case "none":  return []
        case _:       return [str(word) for word in complete]

def _line(word: str, help: str | None) -> str:
    ''' A candidate with the first sentence of its help text. '''
    text = " ".join((help or "").split())
    text = re.split(r"(?<=[^.]\.)\s", text, maxsplit=1)[0].removesuffix(".")
    return f"{word}\t{text}" if text else word

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
