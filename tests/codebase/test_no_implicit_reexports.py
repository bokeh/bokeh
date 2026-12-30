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
import ast
from dataclasses import dataclass, field
from pathlib import Path
from tokenize import open as open_python
from typing import Iterator

from tests.support.util.project import TOP_PATH, ls_files

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

SRC_PATH = TOP_PATH / "src"

@dataclass
class Module:
    imported: dict[str, str] = field(default_factory=dict) # name -> module it was imported from
    defined: set[str] = field(default_factory=set)
    exported: set[str] | None = field(default_factory=set) # None when __all__ is computed

def _module_name(path: Path) -> str:
    parts = path.relative_to(SRC_PATH).with_suffix("").parts
    return ".".join(parts[:-1] if parts[-1] == "__init__" else parts)

def _source_module(node: ast.ImportFrom, path: Path) -> str | None:
    ''' Resolve the absolute name of the module in a ``from ... import``. '''
    if node.level == 0:
        return node.module
    if not path.is_relative_to(SRC_PATH):
        return None
    package = path.relative_to(SRC_PATH).parts[:-node.level]
    return ".".join([*package, *([node.module] if node.module else [])])

def _module_statements(body: list[ast.stmt]) -> Iterator[ast.stmt]:
    ''' Yield statements in module scope, including those in conditional blocks. '''
    for stmt in body:
        yield stmt
        for attr in ("body", "orelse", "finalbody"):
            if not isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                yield from _module_statements(getattr(stmt, attr, []))
        if isinstance(stmt, ast.Try):
            for handler in stmt.handlers:
                yield from _module_statements(handler.body)

def _inspect(tree: ast.Module, path: Path) -> Module:
    module = Module()
    for stmt in _module_statements(tree.body):
        match stmt:
            case ast.ImportFrom():
                source = _source_module(stmt, path)
                for alias in stmt.names:
                    # ``import X as X`` is an explicit re-export
                    if source is not None and alias.asname != alias.name:
                        module.imported[alias.asname or alias.name] = source
            case ast.FunctionDef() | ast.AsyncFunctionDef() | ast.ClassDef():
                module.defined.add(stmt.name)
            case ast.Assign() | ast.AnnAssign() | ast.AugAssign():
                targets = stmt.targets if isinstance(stmt, ast.Assign) else [stmt.target]
                names = {node.id for target in targets for node in ast.walk(target) if isinstance(node, ast.Name)}
                module.defined |= names
                if "__all__" in names and stmt.value is not None and module.exported is not None:
                    try:
                        module.exported |= set(ast.literal_eval(stmt.value))
                    except ValueError:
                        module.exported = None
    return module

#-----------------------------------------------------------------------------
# Tests
#-----------------------------------------------------------------------------

def test_no_implicit_reexports() -> None:
    ''' Names should be imported from the module that defines them, or from one
    that lists them in ``__all__``, and not from a module that happens to import
    them for its own use.

    This complements mypy's ``no_implicit_reexport``, which doesn't see modules
    shadowed by a ``.pyi`` file, unit tests nor examples.

    '''
    trees: dict[Path, ast.Module] = {}
    for file in ls_files("*.py"):
        path = TOP_PATH / file
        if not file or not path.exists():
            continue
        with open_python(path) as f:
            source = f.read()
        if path.is_relative_to(SRC_PATH) or "bokeh" in source:
            try:
                trees[path] = ast.parse(source)
            except SyntaxError: # some examples need a newer Python
                continue

    modules = {_module_name(path): _inspect(tree, path) for path, tree in trees.items() if path.is_relative_to(SRC_PATH)}

    errors: list[str] = []
    for path, tree in trees.items():
        for node in ast.walk(tree):
            if not isinstance(node, ast.ImportFrom):
                continue
            name = _source_module(node, path)
            module = modules.get(name) if name is not None else None
            if module is None or module.exported is None:
                continue
            for alias in node.names:
                if alias.name in module.defined | module.exported or f"{name}.{alias.name}" in modules:
                    continue
                if alias.name in module.imported:
                    origin = module.imported[alias.name]
                    errors.append(f"{path.relative_to(TOP_PATH)}:{node.lineno}: {alias.name} from {name}, which imports it from {origin}")

    assert not errors, "Names imported from modules that don't export them:\n" + "\n".join(errors)
