#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Point errors, warnings and validation issues at the user code that caused them.

Bokeh records where in user code each model was created and where each of its
properties was last set (a "source site"). Diagnostics refer to those sites and
are rendered with the offending code highlighted, e.g.:

.. code-block:: text

    error[invalid-property-value]: invalid value for Slider.step
      --> app.py:12:43-49
       |
    12 | slider = Slider(start=0, end=10, value=5, step=-1, title="Size")
       |                                           ^^^^^^^
       |
       = expected: either None or a value of type Positive(Float)
       = got: -1

With ``BOKEH_ERROR_MODE=collect`` (or inside ``collecting()``), invalid property
values and unknown properties don't raise. The assignment is skipped, so the
property keeps its previous value (or default), and a diagnostic is recorded.
All diagnostics are reported together when a document is validated, e.g. in
``show()`` or ``save()``, and then a single ``DiagnosticsError`` is raised.

See :ref:`ug_advanced_diagnostics` in the user guide.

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

import ast
import atexit
import io
import linecache
import os
import re
import reprlib
import shutil
import sys
import textwrap
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from functools import lru_cache
from itertools import dropwhile, islice
from os.path import dirname, relpath
from types import CodeType, FrameType
from typing import (
    TYPE_CHECKING,
    Literal,
    NamedTuple,
    TextIO,
)

from ..settings import settings

if TYPE_CHECKING:
    from rich.console import Console
    from rich.text import Text

    from .has_props import HasProps
    from .property.exceptions import ValidationError

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    "Diagnostic",
    "DiagnosticsError",
    "Label",
    "SourceSite",
    "capture_site",
    "collecting",
    "is_collecting",
    "render",
    "report",
    "strict",
)

type Severity = Literal["error", "warning"]

# Include the separator so sibling directories aren't treated as part of Bokeh.
_BOKEH_PREFIX = dirname(dirname(__file__)) + os.sep

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class Span(NamedTuple):
    ''' A range of source code. Lines are 1-based, columns are 0-based UTF-8 byte offsets. '''
    line: int
    col: int | None
    end_line: int
    end_col: int | None

@dataclass(frozen=True, slots=True)
class SourceSite:
    ''' A location in user code, resolved lazily to a source span.

    Only the code object and the instruction offset are kept, so capturing a
    site is cheap and doesn't keep frames (and their locals) alive.

    '''
    code: CodeType
    lasti: int
    lineno: int

    @property
    def filename(self) -> str:
        return self.code.co_filename

    def span(self) -> Span:
        positions = next(islice(self.code.co_positions(), self.lasti // 2, None), None)
        if positions is None:
            return Span(self.lineno, None, self.lineno, None)
        line, end_line, col, end_col = positions
        if line is None:
            return Span(self.lineno, None, self.lineno, None)
        return Span(line, col, end_line if end_line is not None else line, end_col)

    def __str__(self) -> str:
        return _format_location(self.filename, self.span())

def capture_site() -> SourceSite | None:
    ''' Find the innermost frame outside of Bokeh, i.e. the user code that
    (directly or indirectly) called into Bokeh.

    '''
    frame: FrameType | None = sys._getframe(1)
    while frame is not None:
        filename = frame.f_code.co_filename
        if not (filename.startswith(_BOKEH_PREFIX) or filename.startswith("<frozen ")):
            return SourceSite(frame.f_code, frame.f_lasti, frame.f_lineno)
        frame = frame.f_back
    return None

@dataclass
class Label:
    ''' A source site with a message. '''
    site: SourceSite
    message: str = ""
    focus: str | None = None
    ''' Narrow the span to this keyword argument of a call, if present. '''

@dataclass
class Diagnostic:
    severity: Severity
    code: str
    message: str
    labels: list[Label] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    exception: BaseException | None = None

    @property
    def identity(self) -> tuple[object, ...]:
        ''' Diagnostics with the same identity are reported once, e.g. when one
        keyword argument is applied to several models (glyph, selection_glyph, ...).

        '''
        sites = tuple((label.site.code, label.site.lasti, label.message, label.focus) for label in self.labels)
        return (self.severity, self.code, self.message, sites, tuple(self.notes))

    @property
    def sort_key(self) -> tuple[str, int, int]:
        if not self.labels:
            return ("", 0, 0)
        span = self.labels[0].site.span()
        return (self.labels[0].site.filename, span.line, span.col or 0)

class DiagnosticsError(ExceptionGroup):
    ''' Raised when deferred errors are reported. '''

@contextmanager
def collecting(*, hold: bool = False) -> Iterator[list[Diagnostic]]:
    ''' Collect diagnostics instead of raising, in this context.

    Args:
        hold (bool, optional) :
            If True, ``report()`` does nothing, so diagnostics accumulate until
            the context exits, instead of being reported when a document is
            validated (e.g. in ``show()``). The caller reports them, e.g. with
            ``print_report()``. (default: False)

    '''
    diagnostics: list[Diagnostic] = []
    token = _collector.set(diagnostics)
    hold_token = _hold.set(hold)
    try:
        yield diagnostics
    finally:
        _hold.reset(hold_token)
        _collector.reset(token)

@contextmanager
def strict() -> Iterator[None]:
    ''' Raise immediately in this context, even in collect mode.

    Use this around Bokeh internals that catch property errors to try
    alternatives, so that those errors aren't deferred.

    '''
    token = _strict.set(True)
    try:
        yield
    finally:
        _strict.reset(token)

def is_collecting() -> bool:
    if _strict.get():
        return False
    return _collector.get() is not None or settings.error_mode() == "collect"

def render(diagnostic: Diagnostic, *, color: bool = False, context: int | None = None, width: int | None = None) -> str:
    ''' Render a diagnostic with the offending code highlighted.

    Args:
        color (bool, optional) : whether to use colors (default: False)

        context (int, optional) :
            The number of source lines to show above and below highlighted
            lines. Defaults to the ``source_context`` setting.

        width (int, optional) :
            The width to wrap notes to. Defaults to the terminal width.
            Source lines are never cut or wrapped.

    '''
    if width is None:
        width = shutil.get_terminal_size().columns
    console = _console(io.StringIO(), color=color, width=width)
    return _to_str(console, _render(diagnostic, context=context, width=width))

def _render(diagnostic: Diagnostic, *, context: int | None, width: int) -> Text:
    from rich.text import Text

    if context is None:
        context = settings.source_context()

    severity_style = "red" if diagnostic.severity == "error" else "yellow"

    out: list[Text] = [Text.assemble(
        (f"{diagnostic.severity}[{diagnostic.code}]", f"bold {severity_style}"),
        (f": {diagnostic.message}", "bold"),
    )]

    by_file: dict[str, list[tuple[int, Label, Span]]] = {}
    for i, label in enumerate(diagnostic.labels):
        span = _resolve(label)
        if span is not None:
            by_file.setdefault(label.site.filename, []).append((i, label, span))

    # line -> [(start, end, primary, message)] in character columns, per file
    marks_by_file: dict[str, dict[int, list[tuple[int, int, bool, str]]]] = {}
    shown_by_file: dict[str, list[int]] = {}
    for filename, items in by_file.items():
        marks: dict[int, list[tuple[int, int, bool, str]]] = {}
        for i, label, span in items:
            for line_no in range(span.line, span.end_line + 1):
                text = _source_line(filename, line_no)
                stripped = _display_col(text, len(text.rstrip()))
                indent = _display_col(text, len(text) - len(text.lstrip()))
                start = _display_col(text, _char_col(text, span.col)) if line_no == span.line and span.col is not None else indent
                end = _display_col(text, _char_col(text, span.end_col)) if line_no == span.end_line and span.end_col is not None else stripped
                message = label.message if line_no == span.end_line else ""
                marks.setdefault(line_no, []).append((start, max(end, start + 1), i == 0, message))
        n_lines = len(linecache.getlines(filename))
        context_lines: set[int] = set()
        for line_no in marks:
            above = range(max(1, line_no - context), line_no)
            below = range(line_no + 1, min(n_lines, line_no + context) + 1)
            # Blank lines at the edges of the context don't add anything.
            context_lines.update(dropwhile(lambda n: not _source_line(filename, n).strip(), above))
            context_lines.update(reversed(list(dropwhile(lambda n: not _source_line(filename, n).strip(), reversed(below)))))
        marks_by_file[filename] = marks
        shown_by_file[filename] = sorted(context_lines | set(marks))

    gutter = max((len(str(lines[-1])) for lines in shown_by_file.values() if lines), default=1)
    pad = " " * gutter
    bar = ("|", "blue")

    for n, (filename, items) in enumerate(by_file.items()):
        _, _, first_span = items[0]
        arrow = "-->" if n == 0 else ":::"
        out.append(Text.assemble(pad, (arrow, "blue"), f" {_format_location(filename, first_span)}"))
        out.append(Text.assemble(f"{pad} ", bar))

        marks = marks_by_file[filename]
        prev: int | None = None
        for line_no in shown_by_file[filename]:
            if prev is not None and line_no > prev + 1:
                out.append(Text("...", "blue"))
            code = _highlighted_line(filename, line_no)
            out.append(Text.assemble((str(line_no).rjust(gutter), "blue"), " ", bar, *((" ", code) if code else ())))
            for start, end, primary, message in marks.get(line_no, []):
                underline = ("^" if primary else "-") * (end - start)
                suffix = f" {message}" if message else ""
                out.append(Text.assemble(f"{pad} ", bar, " " * (start + 1), (underline + suffix, severity_style if primary else "blue")))
            prev = line_no
        out.append(Text.assemble(f"{pad} ", bar))

    for note in diagnostic.notes:
        lines = _wrap_note(note, width=width - len(pad) - 3)
        out.append(Text.assemble(f"{pad} ", ("=", "blue"), f" {lines[0]}" if lines[0] else ""))
        out.extend(Text(f"{pad}   {line}") for line in lines[1:])

    return Text("\n").join(out)

def report(*, stream: TextIO | None = None) -> None:
    ''' Print pending diagnostics and raise ``DiagnosticsError`` if any of them are errors. '''
    if _hold.get():
        return

    diagnostics = _take_pending()
    if not diagnostics:
        return

    print_report(diagnostics, stream if stream is not None else sys.stderr)

    errors = [d for d in diagnostics if d.severity == "error"]
    if errors:
        exceptions: list[Exception] = []
        for d in errors:
            exc = d.exception if isinstance(d.exception, Exception) else Exception(d.message)
            exc.__traceback__ = None # only noise from Bokeh internals, the report has the user code
            exceptions.append(exc)
        raise DiagnosticsError(f"{_plural(len(errors), 'error')} reported above", exceptions)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

def defer(diagnostic: Diagnostic) -> None:
    diagnostics = _collector.get()
    if diagnostics is None:
        diagnostics = _global_pending
        _install_hooks()
    if any(d.identity == diagnostic.identity for d in diagnostics):
        return
    diagnostics.append(diagnostic)

def handle_property_error(obj: HasProps, name: str, error: Exception, site: SourceSite | None) -> None:
    ''' Called from ``HasProps`` when setting a property fails.

    In collect mode, record a diagnostic and return (the assignment is skipped).
    Otherwise attach the rendered diagnostic as a note and re-raise.

    '''
    from .property.exceptions import UnknownPropertyError, ValidationError

    if _strict.get():
        raise error

    if site is None:
        site = capture_site()

    cls_name = obj.__class__.__name__
    notes: list[str]
    if isinstance(error, ValidationError):
        code = "invalid-property-value"
        message = f"invalid value for {cls_name}.{name}"
        notes = _validation_notes(error)
    elif isinstance(error, UnknownPropertyError):
        code = "unknown-property"
        message = f"{cls_name} has no property {name!r}"
        notes = [f"help: did you mean {_nice_join(error.suggestions)}?"] if error.suggestions else []
    else:
        raise error

    labels = [Label(site, focus=name)] if site is not None else []
    diagnostic = Diagnostic("error", code, message, labels, notes, exception=error)

    if is_collecting():
        defer(diagnostic)
        return

    if labels and not getattr(error, "_bokeh_diagnostic", False):
        setattr(error, "_bokeh_diagnostic", True)
        console = _console(sys.stderr)
        error.add_note(_to_str(console, _render(diagnostic, context=None, width=console.width)))
    raise error

def print_report(diagnostics: list[Diagnostic], stream: TextIO) -> None:
    console = _console(stream)
    for d in sorted(diagnostics, key=lambda d: d.sort_key):
        console.print(_render(d, context=None, width=console.width))
        console.print()
    n_errors = sum(1 for d in diagnostics if d.severity == "error")
    n_warnings = len(diagnostics) - n_errors
    parts = [_plural(n, kind) for n, kind in ((n_errors, "error"), (n_warnings, "warning")) if n]
    from rich.text import Text
    console.print(Text(f"Found {' and '.join(parts)}.", "bold"))

def model_label(model: HasProps, message: str | None = None) -> Label | None:
    site: SourceSite | None = getattr(model, "_source_site", None)
    if site is None:
        return None
    return Label(site, message if message is not None else f"{model.__class__.__name__} created here")

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

_collector: ContextVar[list[Diagnostic] | None] = ContextVar("bokeh_diagnostics", default=None)
_strict: ContextVar[bool] = ContextVar("bokeh_diagnostics_strict", default=False)

_hold: ContextVar[bool] = ContextVar("bokeh_diagnostics_hold", default=False)

_global_pending: list[Diagnostic] = []
_hooks_installed = False

def _take_pending() -> list[Diagnostic]:
    diagnostics = _collector.get()
    if diagnostics is None:
        diagnostics = _global_pending
    taken = list(diagnostics)
    diagnostics.clear()
    return taken

def _install_hooks() -> None:
    ''' Make sure collected diagnostics aren't lost if the process ends
    without reporting them, either normally or due to another exception.

    '''
    global _hooks_installed
    if _hooks_installed:
        return
    _hooks_installed = True

    def at_exit() -> None:
        diagnostics = _take_pending()
        if diagnostics:
            print_report(diagnostics, sys.stderr)

    original_excepthook = sys.excepthook

    def excepthook(tp: type[BaseException], value: BaseException, tb: object) -> None:
        diagnostics = _take_pending()
        if diagnostics:
            print_report(diagnostics, sys.stderr)
            print("note: the following exception may be a consequence of the errors above\n", file=sys.stderr)
        original_excepthook(tp, value, tb) # type: ignore[arg-type]

    atexit.register(at_exit)
    sys.excepthook = excepthook

def _plural(n: int, word: str) -> str:
    return f"{n} {word}{'' if n == 1 else 's'}"

def _display_path(filename: str) -> str:
    if filename.startswith("<"):
        return filename
    try:
        rel = relpath(filename)
    except ValueError: # a different drive on Windows
        return filename
    return filename if rel.startswith(".." + os.sep) else rel

def _validation_notes(error: ValidationError) -> list[str]:
    ''' Split a property validation error into ``expected:`` and ``got:`` notes.

    Property types phrase their errors in a few ways, e.g. ``expected X, got Y``
    or ``invalid value: Y; allowed values are X``. The rejected value is taken
    from the error rather than from the message, so it's formatted consistently
    and shown once.

    '''
    detail = error.detail or str(error)
    got = [f"got: {_short_repr(error.value)}"] if error.has_value else []

    if detail.startswith("expected "):
        expected, sep, _ = detail.removeprefix("expected ").rpartition(", got ")
        if sep:
            return [f"expected: {expected}", *got]
    if detail.startswith("invalid value: ") and (match := re.search(r"; allowed values are (.*)$", detail)):
        return [f"expected: one of {match.group(1)}", *got]

    # Free-form messages usually mention the value already.
    if error.has_value and repr(error.value) in detail:
        return [f"error: {detail}"]
    return [f"error: {detail}", *got]

_reprlib = reprlib.Repr(maxstring=60, maxother=60, maxlist=8, maxdict=8)

def _short_repr(value: object) -> str:
    return _reprlib.repr(value)

def _nice_join(items: list[str]) -> str:
    quoted = [repr(item) for item in items]
    return quoted[0] if len(quoted) == 1 else f"{', '.join(quoted[:-1])} or {quoted[-1]}"

def _wrap_note(note: str, *, width: int) -> list[str]:
    ''' Wrap a note to ``width``, aligning continuation lines after its ``key:``. '''
    key, sep, _ = note.partition(": ")
    hang = len(key) + len(sep) if sep and " " not in key else 0
    lines = textwrap.wrap(note, width=max(width, 20), subsequent_indent=" " * hang,
        break_long_words=False, break_on_hyphens=False)
    return lines or [""]

_TAB_SIZE = 4

def _display_col(text: str, col: int) -> int:
    ''' The column at which character ``col`` of ``text`` is shown, with tabs expanded. '''
    return len(text[:col].expandtabs(_TAB_SIZE))

def _format_location(filename: str, span: Span) -> str:
    ''' Format ``path:line:col-end_col``, or ``path:line:col-end_line:end_col``
    for a span over several lines. Columns are 1-based characters and the end
    column is the last character of the span (inclusive).

    '''
    location = f"{_display_path(filename)}:{span.line}"
    if span.col is None:
        return location
    location += f":{_char_col(_source_line(filename, span.line), span.col) + 1}"
    if span.end_col is None:
        return location
    end_col = _char_col(_source_line(filename, span.end_line), span.end_col)
    if span.end_line != span.line:
        return f"{location}-{span.end_line}:{end_col}"
    return f"{location}-{end_col}"

def _source_line(filename: str, line: int) -> str:
    return linecache.getline(filename, line).rstrip("\n")

def _highlighted_line(filename: str, line: int) -> Text:
    ''' A source line with Python syntax highlighting, tabs expanded and
    trailing whitespace removed.

    '''
    from rich.text import Text

    lines = _highlighted_lines(tuple(linecache.getlines(filename)))
    if not 1 <= line <= len(lines):
        return Text()
    return lines[line - 1]

@lru_cache(maxsize=16)
def _highlighted_lines(lines: tuple[str, ...]) -> tuple[Text, ...]:
    from rich.syntax import Syntax

    # Highlight the whole file, so that e.g. lines inside multi-line strings
    # are highlighted correctly. The ANSI theme uses the terminal's palette.
    source = "".join(line.expandtabs(_TAB_SIZE) for line in lines)
    highlighted = Syntax("", "python", theme="ansi_dark").highlight(source)
    result = []
    for text in highlighted.split("\n", include_separator=False)[:len(lines)]:
        text.rstrip()
        result.append(text)
    return tuple(result)

def _char_col(text: str, byte_col: int) -> int:
    ''' Convert a UTF-8 byte offset to a character offset. '''
    return len(text.encode("utf-8")[:byte_col].decode("utf-8", errors="replace"))

def _resolve(label: Label) -> Span | None:
    span = label.site.span()
    if not _source_line(label.site.filename, span.line):
        return None
    if label.focus is not None:
        narrowed = _narrow_to_keyword(label.site.filename, span, label.focus)
        if narrowed is not None:
            return narrowed
    return span

def _narrow_to_keyword(filename: str, span: Span, name: str) -> Span | None:
    ''' If the span is a call, find the keyword argument that sets ``name``.

    Bokeh's APIs often map one keyword onto several properties (``color`` sets
    ``fill_color`` and ``line_color``, etc.), so also accept a keyword that is
    a ``_``-separated prefix or suffix of the property name.

    '''
    if span.col is None or span.end_col is None:
        return None

    lines = [_source_line(filename, n).encode("utf-8") for n in range(span.line, span.end_line + 1)]
    if len(lines) == 1:
        segment = lines[0][span.col:span.end_col]
    else:
        segment = b"\n".join([lines[0][span.col:], *lines[1:-1], lines[-1][:span.end_col]])

    try:
        tree = ast.parse(segment, mode="eval")
    except SyntaxError:
        return None

    call = tree.body
    if not isinstance(call, ast.Call):
        return None

    def matches(arg: str) -> bool:
        return arg == name or name.endswith(f"_{arg}") or name.startswith(f"{arg}_")

    exact = [kw for kw in call.keywords if kw.arg == name]
    candidates = exact or [kw for kw in call.keywords if kw.arg is not None and matches(kw.arg)]
    if len(candidates) != 1:
        return None
    kw = candidates[0]
    assert kw.end_lineno is not None and kw.end_col_offset is not None

    def absolute(lineno: int, col: int) -> tuple[int, int]:
        return (span.line + lineno - 1, col + span.col if lineno == 1 else col) # type: ignore[operator]

    line, col = absolute(kw.lineno, kw.col_offset)
    end_line, end_col = absolute(kw.end_lineno, kw.end_col_offset)
    return Span(line, col, end_line, end_col)

def _console(file: TextIO, *, color: bool | None = None, width: int | None = None) -> Console:
    ''' A console that writes text as is: source lines are never wrapped, and
    nothing is interpreted as markup or emoji, or highlighted.

    With ``color=None``, rich decides whether to use colors from ``file`` and
    the environment (``NO_COLOR``, ``FORCE_COLOR``, etc.).

    '''
    from rich.console import Console

    if color is None:
        return Console(file=file, width=width, soft_wrap=True, markup=False, emoji=False, highlight=False, force_jupyter=False)
    return Console(file=file, width=width, soft_wrap=True, markup=False, emoji=False, highlight=False, force_jupyter=False,
        force_terminal=color, color_system="standard" if color else None)

def _to_str(console: Console, text: Text) -> str:
    with console.capture() as capture:
        console.print(text)
    return capture.get().removesuffix("\n")

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
