# -----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
# -----------------------------------------------------------------------------
""" Include Bokeh plots in Sphinx HTML documentation.

For other output types, the placeholder text ``[graph]`` will
be generated.

The ``bokeh-plot`` directive can be used by either supplying:

**A path to a source file** as the argument to the directive::

    .. bokeh-plot:: path/to/plot.py

**Inline code** as the content of the directive::

 .. bokeh-plot::

     from bokeh.plotting import figure, show

     x = [1, 2, 3, 4, 5]
     y = [6, 7, 6, 4, 5]

     p = figure(title="example", width=300, height=300)
     p.line(x, y, line_width=2)
     p.scatter(x, y, size=10, fill_color="white")

     show(p)

This directive also works in conjunction with Sphinx autodoc, when
used in docstrings.

The ``bokeh-plot`` directive accepts the following options:

process-docstring (bool):
    Whether to display the docstring in a formatted block
    separate from the source.

source-position (enum('above', 'below', 'none', 'link')):
    Where to locate the block of formatted source code (if anywhere). For a
    file-based example, use ``link`` to offer a download below the plot instead.

linenos (bool):
    Whether to display line numbers along with the source.

Examples
--------

The inline example code above produces the following output:

.. bokeh-plot::

    from bokeh.plotting import figure, show

    x = [1, 2, 3, 4, 5]
    y = [6, 7, 6, 4, 5]

    p = figure(title="example", width=300, height=300)
    p.line(x, y, line_width=2)
    p.scatter(x, y, size=10, fill_color="white")

    show(p)

To enable this extension, add `"bokeh.sphinxext.bokeh_plot"` to the extensions
list in your Sphinx configuration module.

"""

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

# use the wrapped sphinx logger
from sphinx.util import logging  # isort:skip
log = logging.getLogger(__name__)

# -----------------------------------------------------------------------------
# Imports
# -----------------------------------------------------------------------------

import re
import sys
import warnings
from collections.abc import Callable
from contextlib import closing
from heapq import nlargest
from importlib import import_module
from os import getenv, sep
from os.path import (
    basename,
    dirname,
    isabs,
    join,
    relpath,
)
from time import perf_counter
from typing import Any, ClassVar, NamedTuple, cast
from uuid import uuid4

from docutils import nodes
from docutils.parsers.rst.directives import choice, flag
from sphinx import addnodes
from sphinx.errors import SphinxError
from sphinx.util.nodes import set_source_info
from sphinx.util.osutil import copyfile, ensuredir

from bokeh.document import Document
from bokeh.embed import embed
from bokeh.embed._output import render_resource
from bokeh.embed.resources import ResourceRequirements
from bokeh.model import Model
from bokeh.resources import Resources
from bokeh.util.dependencies import import_optional
from bokeh.util.warnings import BOKEH_DEPRECATION_MESSAGE_PATTERN

from ._internal import PARALLEL_SAFE, SphinxParallelSpec
from ._internal.bokeh_directive import BokehDirective
from ._internal.bokeh_markdown import MARKDOWN_FORMAT, is_markdown_build, markdown_skip
from ._internal.example_handler import ExampleHandler
from ._internal.util import get_sphinx_resources

# -----------------------------------------------------------------------------
# Globals and constants
# -----------------------------------------------------------------------------

status_iterator = import_module("sphinx.util.display").status_iterator

__all__ = (
    "BokehPlotDirective",
    "setup",
)

#: provides the ``bokeh-tree`` role
BOKEH_ROLES = "bokeh.sphinxext._internal.bokeh_roles"


class _PlotTiming(NamedTuple):
    total: float
    evaluate: float
    serialize: float
    write: float
    docname: str
    source: str


class _PlotSphinxSpec(SphinxParallelSpec):
    env_version: int

# -----------------------------------------------------------------------------
# General API
# -----------------------------------------------------------------------------

class autoload_script(nodes.General, nodes.Element):

    @staticmethod
    def visit_html(visitor: Any, node: Any) -> None:
        script_tag = node["script_tag"]
        height_hint = node["height_hint"]
        if height_hint:
            visitor.body.append(f'<div style="height:{height_hint}px;">')
        visitor.body.append(script_tag)
        if height_hint:
            visitor.body.append("</div>")
        raise nodes.SkipNode

    html = visit_html.__func__, None # type: ignore[attr-defined]

    # Markdown builds remove these nodes in add_page_resources. This handler
    # only prevents "unknown node type" warnings for a node that is left over.
    markdown = markdown_skip, None

class BokehPlotDirective(BokehDirective):

    has_content = True
    optional_arguments = 2

    @staticmethod
    def _flag(value: str) -> bool:
        flag(value)
        return True

    option_spec: ClassVar[dict[str, Callable[[str], Any]] | None] = {
        "process-docstring": _flag,
        "source-position": lambda x: choice(x, ("below", "above", "none", "link")),
        "linenos": _flag,
    }

    def run(self) -> list[Any]:
        '''Execute the directive and return its document nodes.

        Returns:
            The nodes representing the source and embedded plot.
        '''
        if getenv("BOKEH_SPHINX_QUICK") == "1":
            return []

        env = cast(Any, self.env)
        source, path = self.process_args_or_content()

        dashed_docname = env.docname.replace("/", "-")

        js_filename = f"bokeh-content-{uuid4().hex}-{dashed_docname}.json"

        try:
            (script_tag, js_path, source, docstring, height_hint) = self.process_source(source, path, js_filename)
        except Exception as e:
            raise SphinxError(f"Error generating {js_filename}: \n\n{e}")
        env.bokeh_plot_files.setdefault(env.docname, set()).add(js_path)

        # use the source file name to construct a friendly target_id
        target_id = f"{dashed_docname}.{basename(js_path)}"
        target = [nodes.target("", "", ids=[target_id])]

        process_docstring = self.options.get("process-docstring", False)
        intro = self.parse(docstring, '<bokeh-content>') if docstring and process_docstring else []

        above, below = self.process_code_block(source, path, docstring)
        if not above and not below:
            below = self.process_markdown_source(source, path, docstring)

        autoload = [autoload_script(
            height_hint=height_hint, script_tag=script_tag, requirements=self._requirements,
        )]

        return target + intro + above + autoload + below

    def process_code_block(self, source: str, path: str, docstring: str | None) -> tuple[list[Any], list[Any]]:
        source_position = self.options.get("source-position", "below")

        if source_position == "none":
            return [], []

        if source_position == "link":
            # A leading slash makes Sphinx resolve the target from the source
            # directory even when the directive appears on a nested page.
            target = "/" + relpath(path, self.env.srcdir).replace(sep, "/")
            reference = addnodes.download_reference("", nodes.Text(f"Download {basename(path)}"), reftarget=target)
            set_source_info(self, reference)
            return [], [nodes.paragraph("", "", reference)]

        source = _remove_module_docstring(source, docstring).strip()

        linenos = self.options.get("linenos", False)
        code_block = nodes.literal_block(source, source, language="python", linenos=linenos, classes=[])
        set_source_info(self, code_block)

        if source_position == "above":
            return [code_block], []

        if source_position == "below":
            return [], [code_block]

        return [], []

    def process_markdown_source(self, source: str, path: str, docstring: str | None) -> list[Any]:
        '''Return a stand-in for a plot that is displayed without its source.

        The Markdown version of a page has no plots. A plot without its source
        would leave nothing behind, so link to the source, or include it.

        '''
        only = addnodes.only(expr=MARKDOWN_FORMAT)
        set_source_info(self, only)

        repo_path = _repo_path(path) if self.arguments else None
        if repo_path is not None and BOKEH_ROLES in self.env.config.extensions:
            text = f"The plot at this position is not part of this Markdown page. Its source code is :bokeh-tree:`{repo_path}`."
            only += self.parse(text, "<bokeh-content>")
        else:
            source = _remove_module_docstring(source, docstring).strip()
            only += nodes.literal_block(source, source, language="python", classes=[])
        return [only]

    def process_args_or_content(self) -> tuple[str, str]:
        # filename *or* python code content, but not both
        if self.arguments and self.content:
            raise SphinxError("bokeh-plot:: directive can't have both args and content")

        env = cast(Any, self.env)
        if self.content:
            if self.options.get("source-position") == "link":
                raise SphinxError("bokeh-plot:: source-position 'link' requires a source file")
            log.debug(f"[bokeh-plot] handling inline content in {env.docname!r}")
            path = env.bokeh_plot_auxdir  # code runner just needs any real path
            return "\n".join(self.content), path

        path = self.arguments[0]
        log.debug(f"[bokeh-plot] handling external content in {env.docname!r}: {path}")
        if path.startswith("__REPO__/"):
            # __REPO__ is an internal/undocumented convention for Bokeh's own docs
            from ._internal import REPO_TOP
            path = join(REPO_TOP, path.replace("__REPO__/", ""))
        elif not isabs(path):
            path = join(env.srcdir, path)
        env.note_dependency(path)
        try:
            with open(path) as f:
                return f.read(), path
        except Exception as e:
            raise SphinxError(f"bokeh-plot:: error reading {path!r} for {env.docname!r}: {e!r}")

    def process_source(self, source: str, path: str, js_filename: str) -> tuple[str, str, str, str | None, int | None]:
        '''Evaluate source and write its external embed payload.

        Args:
            source: The Python source to evaluate.
            path: The source path used for evaluation context.
            js_filename: The embed payload filename.

        Returns:
            Rendered markup, payload path, source, docstring, and height hint.
        '''
        Model.clear_extensions()

        env = cast(Any, self.env)
        started = perf_counter()
        root, docstring = _evaluate_source(source, path, env)
        evaluated = perf_counter()

        height_hint = cast(Any, root)._sphinx_height_hint()

        js_path = join(env.bokeh_plot_auxdir, js_filename)
        result = embed(root)
        self._requirements = result.requires.to_dict()
        external = result.external(js_filename, resources=Resources(
            mode="none", override_version=get_sphinx_resources().override_version,
        ))
        serialized = perf_counter()

        with open(js_path, "w", encoding="utf-8") as f:
            f.write(external.payload)

        finished = perf_counter()
        env.bokeh_plot_timings.append(_PlotTiming(
            total=finished - started,
            evaluate=evaluated - started,
            serialize=serialized - evaluated,
            write=finished - serialized,
            docname=env.docname,
            source=basename(path),
        ))

        return (external.html, js_path, source, docstring, height_hint)

# -----------------------------------------------------------------------------
# Dev API
# -----------------------------------------------------------------------------


def builder_inited(app: Any) -> None:
    app.env.bokeh_plot_auxdir = join(app.env.doctreedir, "bokeh_plot")
    ensuredir(app.env.bokeh_plot_auxdir)  # docs/bokeh/build/doctrees/bokeh_plot

    if not hasattr(app.env, "bokeh_plot_files"):
        app.env.bokeh_plot_files = {}
    app.env.bokeh_plot_timings = []

    if sys.platform == "darwin" and app.parallel > 1:
        pygraphviz = import_optional("pygraphviz")
        if pygraphviz is not None:
            # Quartz lazily initializes CoreFoundation, which can segfault after
            # Sphinx forks. Warm the structure plot's font and JSON renderer here
            # in the parent before source reading starts.
            # See PyGraphviz #667: https://github.com/pygraphviz/pygraphviz/issues/667
            with closing(pygraphviz.AGraph()) as graph:
                graph.add_node("warmup", fontname="monospace", fontsize="11")
                graph.layout(prog="dot")
                graph.draw(format="json")


def add_page_resources(app: Any, doctree: nodes.document, docname: str) -> None:
    # The Markdown build does not read the sources again. It reuses the doctrees
    # of the HTML build, so no plot is evaluated a second time. This is also why
    # the bokeh-plot directive can not leave the plots out for Markdown: when it
    # runs, there is only the HTML build. The plots are removed here instead,
    # from the copy of the doctree that the Markdown build writes.
    if is_markdown_build(app):
        _remove_plots(doctree)
    if app.builder.format != "html":
        return
    plots = list(doctree.findall(autoload_script))
    if not plots:
        return
    requirements = ResourceRequirements.union(*(
        ResourceRequirements.from_dict(plot["requirements"]) for plot in plots
    ))
    policy = get_sphinx_resources()
    resolved = policy.resolve(requirements)
    resources = "\n".join(
        render_resource(asset, allow_absolute_path=policy.mode == "absolute") for asset in resolved.assets
    )
    first = plots[0]
    first.parent.insert(first.parent.index(first), nodes.raw("", resources, format="html"))


def build_finished(app: Any, exception: Exception | None) -> None:
    # Only HTML pages load the embed payloads. Other builders, such as the
    # Markdown build, share the environment but have no use for the files.
    payloads = app.env.bokeh_plot_files if app.builder.format == "html" else {}
    files = sorted(
        (file, dirname(docname))
        for docname, paths in payloads.items()
        for file in paths
    )
    files_iter = status_iterator(files, "copying bokeh-plot files... ", "brown", len(files), app.verbosity, stringify_func=lambda x: basename(x[0]))

    for (file, docpath) in files_iter:
        target = join(app.builder.outdir, docpath, basename(file))
        ensuredir(dirname(target))
        try:
            copyfile(file, target)
        except OSError as e:
            raise SphinxError(f"cannot copy local file {file!r}, reason: {e}")

    timings = app.env.bokeh_plot_timings
    if timings:
        total_seconds = sum(item.total for item in timings)
        evaluate_seconds = sum(item.evaluate for item in timings)
        serialize_seconds = sum(item.serialize for item in timings)
        write_seconds = sum(item.write for item in timings)
        log.info(
            f"Bokeh plot timings: directives={len(timings)} total={total_seconds:.3f}s "
            f"evaluate={evaluate_seconds:.3f}s serialize={serialize_seconds:.3f}s write={write_seconds:.3f}s",
        )
        for timing in nlargest(5, timings, key=lambda timing: timing.total):
            log.info(
                f"Bokeh plot slow: total={timing.total:.3f}s evaluate={timing.evaluate:.3f}s "
                f"serialize={timing.serialize:.3f}s write={timing.write:.3f}s "
                f"{timing.docname} ({timing.source})",
            )

def env_purge_doc(app: Any, env: Any, docname: str) -> None:
    env.bokeh_plot_files.pop(docname, None)


def env_merge_info(app: Any, env: Any, docnames: list[str], other: Any) -> None:
    for docname in docnames:
        if docname in other.bokeh_plot_files:
            env.bokeh_plot_files[docname] = other.bokeh_plot_files[docname]
    docnames_set = set(docnames)
    env.bokeh_plot_timings.extend(item for item in other.bokeh_plot_timings if item.docname in docnames_set)

def setup(app: Any) -> _PlotSphinxSpec:
    """ Required Sphinx extension setup function. """
    app.add_directive("bokeh-plot", BokehPlotDirective)
    app.add_node(autoload_script, html=autoload_script.html, markdown=autoload_script.markdown)
    app.connect("builder-inited", builder_inited)
    app.connect("doctree-resolved", add_page_resources)
    app.connect("build-finished", build_finished)
    app.connect("env-merge-info", env_merge_info)
    app.connect("env-purge-doc", env_purge_doc)

    return _PlotSphinxSpec(**PARALLEL_SAFE, env_version=4)

# -----------------------------------------------------------------------------
# Private API
# -----------------------------------------------------------------------------


def _repo_path(path: str) -> str | None:
    """Return a path relative to the Bokeh repository, or None for a path outside of it."""
    from ._internal import REPO_TOP
    try:
        repo_path = relpath(path, REPO_TOP).replace(sep, "/")
    except ValueError:  # a different drive on Windows
        return None
    return None if repo_path.startswith("..") else repo_path


def _remove_plots(doctree: nodes.document) -> None:
    # The example source is a separate code block, which is all that the
    # Markdown version of a page needs.
    for plot in list(doctree.findall(autoload_script)):
        plot.parent.remove(plot)

    # Every bokeh-plot has a link target with a randomly generated id. docutils
    # moves the id to the node that follows the target, and leaves a reference
    # to it on the target. Nothing links to these ids from Markdown, where they
    # would only show up as noise.
    def is_plot_id(node_id: str) -> bool:
        return ".bokeh-content-" in node_id

    for node in list(doctree.findall(nodes.Element)):
        if isinstance(node, nodes.target) and is_plot_id(node.get("refid", "")):
            node.parent.remove(node)
        elif any(is_plot_id(node_id) for node_id in node["ids"]):
            node["ids"] = [node_id for node_id in node["ids"] if not is_plot_id(node_id)]


def _evaluate_source(source: str, filename: str, env: Any) -> tuple[Model, str | None]:
    c = ExampleHandler(source=source, filename=filename)
    d = Document()

    # We may need to instantiate deprecated objects as part of documenting them
    # in the reference guide. Suppress warnings here to keep the build clean
    with warnings.catch_warnings():
        if "reference" in env.docname:
            warnings.filterwarnings("ignore", message=BOKEH_DEPRECATION_MESSAGE_PATTERN, category=DeprecationWarning)
        c.modify_document(d)

    if c.error:
        raise RuntimeError(f"bokeh-plot:: error:\n\n{c.error_detail}\n\nevaluating source:\n\n{source}")

    if len(d.roots) != 1:
        raise RuntimeError(f"bokeh-plot:: directive expects a single Document root, got {len(d.roots)}")

    return d.roots[0], c.doc.strip() if c.doc else None


def _remove_module_docstring(source: str, docstring: str | None) -> str:
    if docstring is None:
        return source
    # escape backslashes, see https://docs.python.org/3/library/re.html#re.escape
    docstring = docstring.replace("\\", r"\\")
    return re.sub(rf'(\'\'\'|\"\"\")\s*{re.escape(docstring)}\s*(\'\'\'|\"\"\")', "", source)

# -----------------------------------------------------------------------------
# Code
# -----------------------------------------------------------------------------
