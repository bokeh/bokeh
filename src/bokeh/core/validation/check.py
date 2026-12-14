#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Provide the ``check_integrity`` function.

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

import contextlib
from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import (
    Generator,
    Iterable,
    Literal,
    Protocol,
)

from ...model import Model
from ...settings import settings
from .. import diagnostics
from ..has_props import HasProps
from .issue import Warning

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__silencers__: set[Warning] = set()

_SCOPED_SILENCERS: ContextVar[frozenset[Warning]] = ContextVar("scoped_silencers", default=frozenset())

__all__ = (
    'check_integrity',
    'is_silenced',
    'silence',
    'silenced',
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

@dataclass
class ValidationIssue:
    code: int
    name: str
    text: str
    extra: str = field(default="", compare=False)
    model: HasProps | None = field(default=None, compare=False, repr=False)

@dataclass
class ValidationIssues:
    error: list[ValidationIssue] = field(default_factory=list)
    warning: list[ValidationIssue] = field(default_factory=list)

type ValidatorType = Literal["error", "warning"]

class Validator(Protocol):
    def __call__(self) -> list[ValidationIssue]: ...
    validator_type: ValidatorType

def silence(warning: Warning, silence: bool = True) -> set[Warning]:
    ''' Configure process-wide suppression of a particular warning on all Bokeh models.

    Use :func:`silenced` for temporary suppression in the current execution context.

    Args:
        warning (Warning) : Bokeh warning to silence
        silence (bool) : Whether or not to silence the warning

    Returns:
        A set containing all globally silenced warnings

    This function adds or removes warnings from a set of silencers which
    is referred to when running ``check_integrity``. If a warning
    is added to the silencers - then it will never be raised.

    .. code-block:: python

        >>> from bokeh.core.validation.warnings import EMPTY_LAYOUT
        >>> bokeh.core.validation.silence(EMPTY_LAYOUT, True)
        {1002}

    To turn a warning back on use the same method but with the silence
    argument set to false

    .. code-block:: python

        >>> bokeh.core.validation.silence(EMPTY_LAYOUT, False)
        set()

    '''
    if not isinstance(warning, Warning):
        raise ValueError(f"Input to silence should be a warning object - not of type {type(warning)}")
    if silence:
        __silencers__.add(warning)
    elif warning in __silencers__:
        __silencers__.remove(warning)
    return __silencers__

def is_silenced(warning: Warning) -> bool:
    ''' Check if a warning has been silenced globally or in the current execution context.

    Args:
        warning (Warning) : Bokeh warning to check

    Returns:
        bool

    '''
    if __silencers__ and warning in __silencers__:
        return True
    if scoped_silencers := _SCOPED_SILENCERS.get():
        return warning in scoped_silencers
    return False

@contextlib.contextmanager
def silenced(warning: Warning) -> Generator[None]:
    ''' Temporarily silence a warning in the current execution context.

    The suppression is local to the current thread and asyncio task. New asyncio
    tasks and worker threads started with ``asyncio.to_thread`` inherit the
    caller's suppression. Nested scopes restore the enclosing suppression, and
    process-wide settings configured by :func:`silence` are preserved.

    ``loop.run_in_executor`` and user-managed ``ThreadPoolExecutor`` calls do not
    copy the caller's context. ``threading.Thread`` follows Python's thread-context
    configuration; do not assume inheritance. Use
    ``contextvars.copy_context().run`` for explicit propagation, or :func:`silence`
    for process-wide suppression.

    Args:
        warning (Warning) : Bokeh warning to silence

    '''
    if not isinstance(warning, Warning):
        raise ValueError(f"Input to silenced should be a warning object - not of type {type(warning)}")
    token = _SCOPED_SILENCERS.set(_SCOPED_SILENCERS.get() | {warning})
    try:
        yield
    finally:
        _SCOPED_SILENCERS.reset(token)

def check_integrity(models: Iterable[Model]) -> ValidationIssues:
    ''' Collect all warnings associated with a collection of Bokeh models.

    Args:
        models (seq[Model]) : a collection of Models to test

    Returns:
        ValidationIssues: A collection of all warning and error messages

    This function will return an object containing all errors and/or
    warning conditions that are detected. For example, layouts without
    any children will add a warning to the collection:

    .. code-block:: python

        >>> empty_row = Row()

        >>> check_integrity([empty_row])
        ValidationIssues(
            warning=[
                ValidationIssue(
                    code=1002,
                    name="EMPTY_LAYOUT",
                    text="Layout has no children",
                    extra="Row(id='1001', ...)",
                ),
            ],
        )

    '''
    issues = ValidationIssues()

    for model in models:
        validators: list[Validator] = []
        for name in dir(model):
            if not name.startswith("_check"):
                continue
            obj = getattr(model, name)
            if getattr(obj, "validator_type", None):
                validators.append(obj)
        for func in validators:
            if func.validator_type == "error":
                issues.error.extend(func())
            else:
                issues.warning.extend(func())

    return issues

def process_validation_issues(issues: ValidationIssues) -> None:
    ''' Log warning and error messages for a dictionary containing warnings and error messages.

    Args:
        issues (ValidationIssue) : A collection of all warning and error messages

    Returns:
        None

    This function will emit log warning and error messages for all error or
    warning conditions in the dictionary. For example, a dictionary
    containing a warning for empty layout will trigger a warning:

    .. code-block:: python

        >>> process_validation_issues(validations)
        W-1002 (EMPTY_LAYOUT): Layout has no children: Row(id='2404a029-c69b-4e30-9b7d-4b7b6cdaad5b', ...)

    '''
    errors = issues.error
    warnings = [issue for issue in issues.warning if not is_silenced(Warning.get_by_code(issue.code))]

    if diagnostics.is_collecting():
        kinds: tuple[tuple[diagnostics.Severity, list[ValidationIssue]], ...] = (("warning", warnings), ("error", errors))
        for kind, items in kinds:
            for issue in items:
                diagnostics.defer(_issue_diagnostic(issue, kind))
        return

    warning_messages: list[str] = []
    for warning in sorted(warnings, key=lambda warning: warning.code):
        msg = f"W-{warning.code} ({warning.name}): {warning.text}: {warning.extra}{_location(warning)}"
        warning_messages.append(msg)
        log.warning(msg)

    error_messages: list[str] = []
    for error in sorted(errors, key=lambda error: error.code):
        msg = f"E-{error.code} ({error.name}): {error.text}: {error.extra}{_location(error)}"
        error_messages.append(msg)
        log.error(msg)

    if settings.validation_level() == "errors":
        if len(errors):
            raise RuntimeError(f"Errors encountered during validation: {error_messages}")
    elif settings.validation_level() == "all":
        if len(errors) or len(warnings):
            raise RuntimeError(f"Errors encountered during validation: {error_messages + warning_messages}")

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

def _location(issue: ValidationIssue) -> str:
    site = issue.model._source_site if issue.model is not None else None
    return f" (created at {site})" if site is not None else ""

def _issue_diagnostic(issue: ValidationIssue, kind: diagnostics.Severity) -> diagnostics.Diagnostic:
    prefix = "W" if kind == "warning" else "E"
    labels: list[diagnostics.Label] = []
    if issue.model is not None and (label := diagnostics.model_label(issue.model)) is not None:
        labels.append(label)
    notes = [f"{issue.extra}"] if issue.extra else []
    return diagnostics.Diagnostic(kind, f"{prefix}-{issue.code} {issue.name}", issue.text, labels, notes)

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
