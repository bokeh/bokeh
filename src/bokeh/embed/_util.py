#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
"""Private implementation helpers for Bokeh embedding APIs."""

from __future__ import annotations

import logging
import re
from collections.abc import Mapping, Sequence
from contextlib import contextmanager
from dataclasses import dataclass
from enum import Enum, auto
from threading import RLock
from typing import (
    TYPE_CHECKING,
    Any,
    Iterator,
    Literal,
    cast,
)
from urllib.parse import urlsplit, urlunsplit

from ..core.templates import FILE
from ..document import DEFAULT_TITLE, Document
from ..model import Model, collect_models
from ..resources import DEFAULT_SERVER_HTTP_URL
from ..settings import settings
from ..themes import Theme, ThemeLike
from .host_theme import HostTheme

if TYPE_CHECKING:
    from jinja2 import Template

    from ..resources import Resources
    from ..server.session import ServerSession
    from .resources import ResourceRequirements
    from .result import EmbedResult

log = logging.getLogger(__name__)

_STAGING_LOCK = RLock()

type CallbackPolicy = Literal["warn", "error", "suppress"]
type SerializationPolicy = Literal["static", "protocol"]
type EmbedInput = Model | Document | Sequence[Model | Document] | Mapping[str, Model | Document]
type ServerRoot = Model | str


class ThemePolicy(Enum):
    CURDOC = auto()
    SOURCE_OR_CURDOC = auto()


type ThemeSource = ThemeLike | ThemePolicy
type HostThemeSettings = bool | Literal["mui", "jupyter"] | Mapping[str, Any] | None
type HostThemeSource = HostTheme | HostThemeSettings


def escape_json_surrogates(value: str) -> str:
    """Escape lone surrogate code points in serialized JSON text."""
    if value.isascii():
        return value
    return re.sub(
        r"[\ud800-\udfff]",
        lambda match: f"\\u{ord(match.group(0)):04x}",
        value,
    )


def project_embed_result(result: EmbedResult, requirements: ResourceRequirements) -> EmbedResult:
    """Return a valid embed result carrying transport-specific requirements."""
    return result._project_requirements(requirements)


def embed_source(result: EmbedResult) -> Mapping[str, Any]:
    """Inspect the validated source snapshot without copying or modifying it."""
    return result._source


class EmbedBuildError(ValueError):
    """Raised when Python embedding intent cannot produce an embed result."""


@dataclass(frozen=True)
class EmbedSpec:
    '''Normalized standalone embedding input.

    ``models`` and ``keys`` are parallel ordered tuples. ``input_shape`` records
    the caller-facing form for diagnostics and metadata. The remaining fields
    control theme application, callback validation, metadata, and serialization.
    Hosts should normally call :func:`embed` rather than build
    a specification directly.
    '''
    models: tuple[Model, ...]
    keys: tuple[str, ...]
    input_shape: Literal["single", "sequence", "mapping", "document"]
    theme: ThemeSource = None
    callback_policy: CallbackPolicy = "warn"
    metadata: Mapping[str, Any] | None = None
    serialization: SerializationPolicy = "static"
    host_theme: HostThemeSource = None

    def __post_init__(self) -> None:
        if not self.models:
            raise EmbedBuildError("an embedding specification requires at least one model")
        if len(self.models) != len(self.keys):
            raise EmbedBuildError("embedding specification models and keys must have equal lengths")
        if any(not isinstance(model, Model) for model in self.models):
            raise EmbedBuildError("embedding specification models must be Model instances")
        if any(not isinstance(key, str) or not key for key in self.keys):
            raise EmbedBuildError("embedding specification keys must be non-empty strings")
        if len(self.keys) != len(set(self.keys)):
            raise EmbedBuildError("embedding specification keys must be unique")
        if self.input_shape not in ("single", "sequence", "mapping", "document"):
            raise EmbedBuildError("input_shape must be 'single', 'sequence', 'mapping', or 'document'")
        if self.callback_policy not in ("warn", "error", "suppress"):
            raise EmbedBuildError("callback_policy must be 'warn', 'error', or 'suppress'")
        if self.serialization not in ("static", "protocol"):
            raise EmbedBuildError("serialization must be 'static' or 'protocol'")


def embed(models: EmbedInput, *, theme: ThemeSource = None, callback_policy: CallbackPolicy = "warn",
        metadata: Mapping[str, Any] | None = None, host_theme: HostThemeSource = None) -> EmbedResult:
    """Build one portable embed result from standalone Bokeh content.

    Mapping keys become stable logical root keys. Sequences receive ordinal
    keys, and a single model receives ``"root"``. The result records exact
    resource requirements but does not choose how a host delivers them.
    ``host_theme`` configures the CSS tokens read from the mount target. Pass a
    ``HostTheme`` or a settings mapping to name the page's CSS variables.
    Pass ``True`` for the standard token names or ``"mui"`` for Material UI.
    The document theme supplies fallbacks.
    """
    spec = _build_embed_spec(
        models, theme=theme, callback_policy=callback_policy, metadata=metadata,
        host_theme=host_theme,
    )
    return _build_result(spec)


def embed_protocol(models: EmbedInput, *, theme: ThemeSource = None,
        callback_policy: CallbackPolicy = "warn", metadata: Mapping[str, Any] | None = None,
        host_theme: HostThemeSource = None) -> EmbedResult:
    """Build an ID-full embed result for a live protocol boundary.

    Static embedding should use :func:`embed`. Notebook comms and other live
    transports need canonical model IDs so subsequent patches can address the
    initial graph without maintaining a second serialization contract.
    ``host_theme`` has the same meaning as in :func:`embed`.
    """
    spec = _build_embed_spec(
        models, theme=theme, callback_policy=callback_policy, metadata=metadata,
        serialization="protocol", host_theme=host_theme,
    )
    return _build_result(spec)


def _host_theme_options(selection: HostThemeSource) -> HostThemeSettings:
    if selection is None or isinstance(selection, bool):
        return selection
    if isinstance(selection, str) and selection in ("mui", "jupyter"):
        return selection
    if isinstance(selection, HostTheme):
        selection = selection.to_options()
    if not isinstance(selection, Mapping):
        raise EmbedBuildError("host_theme must be a HostTheme, boolean, host preset, or settings mapping")

    options: dict[str, Any] = {}
    for name, value in selection.items():
        if name == "follow_scheme" and isinstance(value, bool):
            options[name] = value
            continue
        if name not in ("variables", "contrast_variables") or not isinstance(value, Mapping) or any(
            not isinstance(role, str) or re.fullmatch(r"[a-z][a-z0-9-]*", role) is None
            or not isinstance(variable, str) or re.fullmatch(r"--[A-Za-z_][A-Za-z0-9_-]*", variable) is None
            for role, variable in value.items()
        ):
            raise EmbedBuildError(f"invalid host_theme setting {name!r}")
        options[name] = dict(value)
    return options


def _build_result(spec: EmbedSpec) -> EmbedResult:
    '''Build an immutable embed result from an already-normalized specification.'''
    from .result import EmbedResult, EmbedRoot

    if submodel_has_python_callbacks(spec.models):
        message = (
            "standalone embedding cannot execute Python callbacks; use CustomJS or a Bokeh server source"
        )
        if spec.callback_policy == "error":
            raise EmbedBuildError(message)
        if spec.callback_policy == "warn":
            log.warning(message)

    with _staged_document(spec.models, spec.theme) as document:
        positions = {model: index for index, model in enumerate(document.roots)}
        try:
            roots = tuple(EmbedRoot(key, document=0, root=positions[model]) for key, model in zip(spec.keys, spec.models))
        except KeyError as error:
            raise EmbedBuildError("an embedding root is not a root of the staged document") from error
        with document._capture_serialization_models() as captured:
            document_json = (
                document.to_static_json(deferred=False)
                if spec.serialization == "static"
                else document.to_json(deferred=False)
            )
        if captured.captured:
            from .resources import requirements_for_models
            requirements = requirements_for_models(captured.model_objects, captured.model_types)
        else:
            from .resources import requirements_for_objs
            requirements = requirements_for_objs([document])

    result_metadata = dict(spec.metadata or {})
    result_metadata["embedding"] = {
        "callback_policy": spec.callback_policy,
        "input_shape": spec.input_shape,
        "model_ids": "graph-minimal" if spec.serialization == "static" else "protocol-full",
        **({"host_theme": _host_theme_options(spec.host_theme)} if spec.host_theme is not None else {}),
    }
    return EmbedResult(
        source={"kind": "standalone", "documents": [document_json]},
        roots=roots,
        requires=requirements,
        metadata=result_metadata,
    )


def embed_server(url: str = "default", *, session_id: str | None = None,
        roots: Mapping[str, ServerRoot] | None = None, arguments: Mapping[str, str] | None = None,
        headers: Mapping[str, str] | None = None, with_credentials: bool = False,
        relative_urls: bool = False, metadata: Mapping[str, Any] | None = None,
        host_theme: HostThemeSource = None,
        token: str | None = None) -> EmbedResult:
    """Create a server-source embed result for a new or existing Bokeh session.

    ``session_id`` identifies an existing session by ID. ``token`` identifies a
    trusted existing session with its signed token. Either value is sent to the
    server bootstrap endpoint in an HTTP header before the WebSocket opens.
    ``host_theme`` configures host tokens for this mount, with the server
    document theme supplying the fallback values.
    """
    from .result import EmbedResult, EmbedRoot

    if url == "default":
        url = DEFAULT_SERVER_HTTP_URL
    url = _normalize_server_url(url)
    if session_id is not None and token is not None:
        raise EmbedBuildError("server embedding accepts either session_id or token, not both")

    embed_roots: list[EmbedRoot] = []
    for key, value in (roots or {}).items():
        model_id = value.id if isinstance(value, Model) else value
        if not isinstance(key, str) or not key:
            raise EmbedBuildError("server root keys must be non-empty strings")
        if not isinstance(model_id, str) or not model_id:
            raise EmbedBuildError(f"server root {key!r} must identify a model by a non-empty ID")
        embed_roots.append(EmbedRoot(key, model_id=model_id))
    if len(embed_roots) != len({root.model_id for root in embed_roots}):
        raise EmbedBuildError("the same Bokeh server model cannot be assigned to more than one logical embed root")

    source: dict[str, Any] = {
        "kind": "server",
        "url": url,
        "arguments": dict(sorted((arguments or {}).items())),
        "headers": dict(sorted((headers or {}).items())),
        "credentials": "include" if with_credentials else "same-origin",
        "relative_urls": relative_urls,
    }
    if session_id is not None:
        source["session_id"] = session_id
    if token is not None:
        source["token"] = token

    result_metadata = dict(metadata or {})
    result_metadata["embedding"] = {
        "source": "server",
        "resource_requirements": "dynamic-conservative",
        **({"host_theme": _host_theme_options(host_theme)} if host_theme is not None else {}),
    }
    return EmbedResult(
        source=source,
        roots=tuple(embed_roots),
        requires=_dynamic_server_requirements(),
        metadata=result_metadata,
    )


def server_page_for_session(session: ServerSession, resources: Resources, title: str,
        template: Template = FILE, template_variables: dict[str, Any] | None = None) -> str:
    """Render the internal server page for an established session."""
    from .result import EmbedResult

    roots: dict[str, Model] = {}
    for index, root in enumerate(session.document.roots):
        base_key = root.name or ("root" if len(session.document.roots) == 1 else f"root-{index}")
        key = base_key
        suffix = 1
        while key in roots:
            key = f"{base_key}-{suffix}"
            suffix += 1
        roots[key] = root
    result = embed_server(".", token=session.token, roots=roots)
    metadata = result.metadata
    metadata["embedding"]["full_document"] = True
    result = EmbedResult(
        source=result.source, roots=result.roots, requires=result.requires,
        metadata=metadata, bokeh_version=result.bokeh_version,
    )
    return result.page(
        resources=resources,
        title=title,
        template=template,
        template_variables=template_variables,
    )


def _build_embed_spec(models: EmbedInput, *, theme: ThemeSource, callback_policy: CallbackPolicy,
        metadata: Mapping[str, Any] | None, host_theme: HostThemeSource = None,
        serialization: SerializationPolicy = "static") -> EmbedSpec:
    roots: list[Model] = []
    keys: list[str] = []

    def add(value: Model | Document, base_key: str) -> None:
        if isinstance(value, Model):
            roots.append(value)
            keys.append(base_key)
        elif isinstance(value, Document):
            if not value.roots:
                raise EmbedBuildError("cannot embed a Document with no root models")
            for index, root in enumerate(value.roots):
                roots.append(root)
                keys.append(base_key if len(value.roots) == 1 else f"{base_key}:{index}")
        else:
            raise EmbedBuildError(f"expected a Bokeh Model or Document, received {type(value).__name__}")

    if isinstance(models, Model):
        add(models, "root")
        input_shape: Literal["single", "sequence", "mapping", "document"] = "single"
    elif isinstance(models, Document):
        for index, root in enumerate(models.roots):
            roots.append(root)
            keys.append("root" if len(models.roots) == 1 else f"root-{index}")
        if not roots:
            raise EmbedBuildError("cannot embed a Document with no root models")
        input_shape = "document"
    elif isinstance(models, Mapping):
        for key, value in models.items():
            if not isinstance(key, str) or not key:
                raise EmbedBuildError("embedding mapping keys must be non-empty strings")
            add(value, key)
        input_shape = "mapping"
    elif isinstance(models, Sequence):
        for index, value in enumerate(models):
            add(value, f"root-{index}")
        input_shape = "sequence"
    else:
        raise EmbedBuildError(
            "embed() expects a Model, Document, sequence, or string-keyed mapping of Models/Documents",
        )

    if not roots:
        raise EmbedBuildError("embed() requires at least one root model")
    if len(set(roots)) != len(roots):
        raise EmbedBuildError("the same Bokeh model cannot be assigned to more than one logical embed root")
    if len(set(keys)) != len(keys):
        raise EmbedBuildError("logical embed root keys must be unique")
    return EmbedSpec(
        tuple(roots), tuple(keys), input_shape, theme, callback_policy, metadata,
        serialization, host_theme,
    )


def _normalize_server_url(url: str) -> str:
    if not isinstance(url, str):
        raise EmbedBuildError("a Bokeh server application URL is required")
    parsed = urlsplit(url)
    if parsed.query or parsed.fragment:
        raise EmbedBuildError("a Bokeh server application URL cannot contain a query or fragment")
    if parsed.scheme:
        if parsed.scheme.lower() in ("ws", "wss"):
            raise EmbedBuildError("url must be an HTTP(S) Bokeh application URL, not a WebSocket URL")
        if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
            raise EmbedBuildError("url must be an HTTP(S) Bokeh application URL or a relative URL")
    elif parsed.netloc:
        raise EmbedBuildError("a scheme-relative Bokeh application URL is not supported")
    path = parsed.path.rstrip("/")
    if not parsed.scheme and not path:
        raise EmbedBuildError("a Bokeh server application URL is required")
    return urlunsplit((parsed.scheme.lower(), parsed.netloc, path, "", ""))


def _complete_source_document(models: Sequence[Model]) -> Document | None:
    documents = {model.document for model in models if model.document is not None}
    if len(documents) != 1:
        return None
    document = documents.pop()
    return document if set(models) == set(document.roots) else None


@contextmanager
def _staged_document(models: Sequence[Model], theme: ThemeSource) -> Iterator[Document]:
    """Stage roots in an ephemeral document without changing their ownership."""
    # Different root graphs may share descendants or configuration models.
    # Keep their temporary ownership and themes isolated throughout serialization.
    with _STAGING_LOCK, _staged_document_locked(models, theme) as document:
        yield document


@contextmanager
def _staged_document_locked(models: Sequence[Model], theme: ThemeSource) -> Iterator[Document]:
    source = _complete_source_document(models)
    document = Document(title=source.title if source is not None else DEFAULT_TITLE)

    if source is not None:
        document._config = source.config
        callbacks = source.callbacks.js_event_callbacks
    else:
        from ..io import curdoc
        current = curdoc()
        if theme in (ThemePolicy.CURDOC, ThemePolicy.SOURCE_OR_CURDOC):
            document._config = current.config
        callbacks = current.callbacks.js_event_callbacks

    document.callbacks._js_event_callbacks.update(
        (event, list(event_callbacks)) for event, event_callbacks in callbacks.items()
    )

    applied_theme = _resolve_theme(theme, source)

    staged = collect_models(document.config, models, document.callbacks.js_event_callbacks)
    previous = [(model, model._temp_document, model.themed_values()) for model in staged]
    try:
        for model in staged:
            document.models[model.id] = model
            model._temp_document = document
        document._roots = list(models)
        if applied_theme is not None:
            if applied_theme is document.theme:
                for model in staged:
                    document.theme.apply_to_model(model)
            else:
                document.theme = applied_theme
        if settings.perform_document_validation():
            document.validate()
        yield document
    finally:
        for model, previous_document, previous_theme in previous:
            try:
                model.restore_theme(previous_theme or {})
            finally:
                model._temp_document = previous_document


def _resolve_theme(theme: ThemeSource, source: Document | None) -> ThemeLike:
    if theme is ThemePolicy.SOURCE_OR_CURDOC:
        if source is not None:
            return source.theme
        theme = ThemePolicy.CURDOC

    if theme is ThemePolicy.CURDOC:
        from ..io import curdoc
        return curdoc().theme
    if isinstance(theme, Theme):
        return theme
    if isinstance(theme, str):
        return cast(ThemeLike, theme)
    if source is not None:
        return source.theme
    return None


def _dynamic_server_requirements() -> ResourceRequirements:
    from .resources import ResourceRequirements
    return ResourceRequirements.dynamic_server()


def submodel_has_python_callbacks(models: Sequence[Model | Document]) -> bool:
    '''Traverse submodels to check for Python callbacks.'''
    return any(model._callbacks or model._event_callbacks for model in collect_models(models))


def is_tex_string(text: str) -> bool:
    '''Whether a string begins and ends with MathJax default delimiters.'''
    dollars = r"^\$\$.*?\$\$$"
    braces = r"^\\\[.*?\\\]$"
    parens = r"^\\\(.*?\\\)$"

    pat = re.compile(f"{dollars}|{braces}|{parens}", flags=re.S)
    return pat.match(text) is not None


def contains_tex_string(text: str) -> bool:
    '''Whether a string contains any pair of MathJax default delimiters.'''
    dollars = r"\$\$.*?\$\$"
    braces = r"\\\[.*?\\\]"
    parens = r"\\\(.*?\\\)"

    pat = re.compile(f"{dollars}|{braces}|{parens}", flags=re.S)
    return pat.search(text) is not None


__all__ = (
    "CallbackPolicy",
    "EmbedBuildError",
    "EmbedInput",
    "EmbedSpec",
    "SerializationPolicy",
    "ServerRoot",
    "ThemePolicy",
    "ThemeSource",
    "contains_tex_string",
    "embed",
    "embed_protocol",
    "embed_server",
    "escape_json_surrogates",
    "project_embed_result",
    "server_page_for_session",
)
