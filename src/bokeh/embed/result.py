#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
"""Composable pages and fragments rendered by the 3.x embedding runtime."""
from __future__ import annotations

# Standard library imports
import logging
import re
from collections.abc import Mapping, Sequence
from copy import deepcopy
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING, Any, Literal
from urllib.parse import urlsplit

# Bokeh imports
from .. import __version__
from ..core.templates import MACROS, ROOT_DIV
from ..core.types import ID
from ..document.document import DEFAULT_TITLE, Document
from ..model import Model
from ..resources import DEFAULT_SERVER_HTTP_URL, Resources, ResourcesLike
from ..util.serialization import make_globally_unique_css_safe_id
from .bundle import (
    Bundle,
    ResourceRequirements,
    bundle_for_requirements,
    requirements_for_objs,
)
from .elements import div_for_render_item, render_page, script_for_render_items
from .server import server_document
from .util import (
    OutputDocumentFor,
    RenderItem,
    RenderRoot,
    RenderRoots,
    ThemeSource,
    submodel_has_python_callbacks,
)
from .wrappers import wrap_in_script_tag

if TYPE_CHECKING:
    from jinja2 import Template

    from ..document.document import DocJson

type EmbedInput = Model | Document | Sequence[Model | Document] | Mapping[str, Model | Document]
type CallbackPolicy = Literal["warn", "error", "suppress"]
type Policy = ResourcesLike | Literal["none"] | None


class EmbedBuildError(ValueError):
    """Invalid inputs to embed or embed_server."""


class EmbedValidationError(ValueError):
    """Invalid root or source in an embed result."""


@dataclass(frozen=True)
class EmbedRoot:
    """A stable key and either a document position or a live model ID."""
    key: str
    document: int | None = None
    root: int | None = None
    model_id: str | None = None

    def __post_init__(self) -> None:
        if not isinstance(self.key, str) or not self.key:
            raise EmbedValidationError("embed root keys must be non-empty strings")
        if self.model_id is None:
            if any(type(i) is not int or i < 0 for i in (self.document, self.root)):
                raise EmbedValidationError("expected non-negative document and root indices")
        elif not isinstance(self.model_id, str) or not self.model_id or self.document is not None or self.root is not None:
            raise EmbedValidationError("expected a server model ID without document indices")


@dataclass
class EmbedMount(RenderRoot):
    """One generated target for a logical root."""
    key: str = ""

    @property
    def html(self) -> str:
        return ROOT_DIV.render(root=self, macros=MACROS)


class _Mounts(RenderRoots):
    """Resolve template keys before falling back to model names."""
    def __init__(self, mounts: list[EmbedMount]):
        self.mounts = mounts
        self.by_key = {mount.key: mount for mount in mounts}
        for mount in mounts:
            if mount.name:
                self.by_key.setdefault(mount.name, mount)

    def __repr__(self) -> str:
        return repr(self.mounts)

    def __len__(self) -> int:
        return len(self.mounts)

    def __getitem__(self, key: int | str) -> EmbedMount:
        return self.mounts[key] if isinstance(key, int) else self.by_key[key]

    def to_json(self) -> dict[ID, ID]:
        return {mount.id: mount.elementid for mount in self.mounts}


@dataclass
class EmbedFragment:
    """Place the mounts in document order and the script after them."""
    result: EmbedResult
    mounts: tuple[EmbedMount, ...]
    script: str
    resources: Bundle
    _items: list[RenderItem] = field(repr=False)

    @property
    def requirements(self) -> ResourceRequirements:
        return self.result.requires

    @property
    def divs(self) -> dict[str, str]:
        return {mount.key: mount.html for mount in self.mounts}

    @property
    def html(self) -> str:
        js, css = self.resources
        return "\n".join(filter(None, (css, js, *(div_for_render_item(item) for item in self._items), self.script)))


class EmbedResult:
    """A snapshot that can be rendered repeatedly with different resources."""
    def __init__(self, source: Mapping[str, Any], roots: tuple[EmbedRoot, ...],
                 requires: ResourceRequirements | None = None, metadata: Mapping[str, Any] | None = None,
                 bokeh_version: str = __version__) -> None:
        self._source = deepcopy(dict(source))
        self._metadata = deepcopy(dict(metadata or {}))
        self.bokeh_version = bokeh_version
        self.roots = tuple(roots)
        self.requires = requires or ResourceRequirements()
        kind = self._source.get("kind")
        if kind not in ("standalone", "server") or (kind == "standalone" and not self.roots):
            raise EmbedValidationError("expected a standalone document with roots or a server source")
        if len({r.key for r in self.roots}) != len(self.roots):
            raise EmbedValidationError("duplicate root key")
        if kind == "server":
            _validate_server(self._source, self.roots)
        ids = [self._target(root)["id"] for root in self.roots]
        if len(set(ids)) != len(ids):
            raise EmbedValidationError("duplicate root model")
        if any(not re.fullmatch(r"[a-zA-Z0-9_.:-]+", mid) for mid in ids):
            raise EmbedValidationError("invalid root model ID")

    @property
    def source(self) -> dict[str, Any]:
        return deepcopy(self._source)

    @property
    def metadata(self) -> dict[str, Any]:
        return deepcopy(self._metadata)

    def _target(self, root: EmbedRoot) -> dict[str, Any]:
        if self._source["kind"] == "server" and root.model_id is not None:
            return {"id": root.model_id}
        if self._source["kind"] == "standalone" and root.document is not None and root.root is not None:
            try:
                target = self._source["documents"][root.document]["roots"][root.root]
                if isinstance(target.get("id"), str):
                    return target
            except (KeyError, IndexError, TypeError, AttributeError):
                pass
        raise EmbedValidationError(f"invalid target for root {root.key!r}")

    def fragment(self, resources: Policy = "none") -> EmbedFragment:
        """Render targets and bootstrap code. By default the host provides BokehJS."""
        source = self._source
        server = source["kind"] == "server"
        autoload = server and "token" not in source and resources == "server"
        if resources == "none" or autoload:
            bundle = Bundle()
        else:
            policy = resources if isinstance(resources, Resources) else Resources(mode=resources)
            bundle = bundle_for_requirements(None if server else self.requires, policy)
        if server and "token" not in source:
            headers = dict(source.get("headers", {}))
            if "session_id" in source:
                headers["Bokeh-Session-Id"] = source["session_id"]
            script = server_document(source["url"], relative_urls=source.get("relative_urls", False),
                                     resources="default" if autoload else None, arguments=source.get("arguments"), headers=headers,
                                     with_credentials=source.get("credentials") == "include")
            return EmbedFragment(self, (), script, bundle, [])

        mounts: list[EmbedMount] = []
        by_doc: dict[int | None, list[EmbedMount]] = {}
        for root in self.roots:
            target = self._target(root)
            attrs = target.get("attributes", {})
            mount = EmbedMount(make_globally_unique_css_safe_id(), target["id"], attrs.get("name") or root.key,
                               attrs.get("tags", []), root.key)
            mounts.append(mount)
            by_doc.setdefault(root.document, []).append(mount)

        docs: dict[ID, DocJson] = {}
        items: list[RenderItem] = []
        app_path = absolute_url = None
        if server:
            item = RenderItem(token=source["token"], elementid=None if mounts else make_globally_unique_css_safe_id())
            url = source["url"]
            if url != ".":
                app_path = urlsplit(url).path or "/"
                if urlsplit(url).scheme and not source.get("relative_urls"):
                    absolute_url = url
            item.roots = _Mounts(mounts)
            items.append(item)
        else:
            for index, group in by_doc.items():
                docid = make_globally_unique_css_safe_id()
                docs[docid] = source["documents"][index]
                item = RenderItem(docid=docid)
                item.roots = _Mounts(group)
                items.append(item)
        script = wrap_in_script_tag(script_for_render_items(docs, items, app_path, absolute_url))
        return EmbedFragment(self, tuple(mounts), script, bundle, items)

    def page(self, resources: Policy = None, *, title: str | None = None,
             template: Template | str | Path | None = None, template_variables: Mapping[str, Any] | None = None) -> str:
        """Render a full HTML page with the existing Bokeh template context."""
        fragment = self.fragment(resources)
        if title is None:
            doc_title = self._source.get("documents", [{}])[0].get("title")
            title = doc_title if isinstance(doc_title, str) and doc_title else DEFAULT_TITLE
        if isinstance(template, Path):
            template = template.read_text(encoding="utf-8")
        variables = dict(template_variables or {})
        variables.update(embed_result=self, embed_mounts=fragment.mounts,
                         embed_fragment="\n".join([*fragment.divs.values(), fragment.script]))
        js, css = fragment.resources
        return render_page(js, css, fragment._items, title, fragment.script, template, variables)


def embed(models: EmbedInput, *, theme: ThemeSource = None, callback_policy: CallbackPolicy = "warn",
          metadata: Mapping[str, Any] | None = None) -> EmbedResult:
    """Snapshot a model, document, sequence or mapping for standalone display."""
    roots: list[Model] = []
    keys: list[str] = []

    def add(obj: Model | Document, key: str) -> None:
        if not isinstance(key, str) or not key:
            raise EmbedBuildError("embedding keys must be non-empty strings")
        if isinstance(obj, Model):
            roots.append(obj)
            keys.append(key)
        elif isinstance(obj, Document) and obj.roots:
            for i, root in enumerate(obj.roots):
                add(root, key if len(obj.roots) == 1 else f"{key}:{i}")
        else:
            raise EmbedBuildError("expected a model or non-empty document")

    if isinstance(models, Model):
        shape = "single"
        add(models, "root")
    elif isinstance(models, Document):
        shape = "document"
        for i, root in enumerate(models.roots):
            add(root, "root" if len(models.roots) == 1 else f"root-{i}")
    elif isinstance(models, Mapping):
        shape = "mapping"
        for key, value in models.items():
            add(value, key)
    elif isinstance(models, Sequence):
        shape = "sequence"
        for i, value in enumerate(models):
            add(value, f"root-{i}")
    else:
        raise EmbedBuildError("expected a model, document, sequence or mapping")
    if not roots or len(set(roots)) != len(roots) or len(set(keys)) != len(keys):
        raise EmbedBuildError("provide at least one root with unique models and keys")
    if callback_policy not in ("warn", "error", "suppress"):
        raise EmbedBuildError("unknown callback policy")
    if callback_policy != "suppress" and submodel_has_python_callbacks(roots):
        message = "standalone embedding cannot execute Python callbacks. Use CustomJS or a Bokeh server."
        if callback_policy == "error":
            raise EmbedBuildError(message)
        logging.getLogger(__name__).warning(message)

    with OutputDocumentFor(roots, apply_theme=theme, always_new=all(root.document is None for root in roots)) as doc:
        positions = {root: i for i, root in enumerate(doc.roots)}
        targets = tuple(EmbedRoot(key, 0, positions[root]) for key, root in zip(keys, roots))
        source = {"kind": "standalone", "documents": [doc.to_json(deferred=False)]}
        requires = requirements_for_objs([doc])
    info = dict(metadata or {})
    info["embedding"] = dict(input_shape=shape, callback_policy=callback_policy, model_ids="protocol-full")
    return EmbedResult(source, targets, requires, info)


def _validate_server(source: dict[str, Any], roots: tuple[EmbedRoot, ...]) -> None:
    url = source.get("url", "")
    parsed = urlsplit(url)
    if not url or parsed.query or parsed.fragment or parsed.scheme not in ("", "http", "https") or \
            bool(parsed.scheme) != bool(parsed.netloc) or parsed.username is not None:
        raise EmbedBuildError("expected an HTTP(S) or relative application URL without query or fragment")
    if "session_id" in source and "token" in source:
        raise EmbedBuildError("supply either session_id or token")
    if roots and not source.get("token"):
        raise EmbedBuildError("mounting selected server roots requires a session token in Bokeh 3.x")
    headers = source.get("headers", {})
    if "token" in source and (source.get("arguments") or headers or source.get("credentials") == "include"):
        raise EmbedBuildError("an existing token cannot be combined with autoload request options")
    if source.get("credentials") == "include" and (headers or "session_id" in source):
        raise EmbedBuildError("3.x autoload cannot combine credentials with custom headers or session_id")
    # The legacy template places these values directly in quoted JavaScript strings.
    for value in (url, *headers, *headers.values(), source.get("session_id", ""), source.get("token", "")):
        if not isinstance(value, str) or re.search(r"""[<>"'\\\x00-\x1f]""", value):
            raise EmbedBuildError("unsupported character in a server embed parameter")


def embed_server(url: str = "default", *, session_id: str | None = None, roots: Mapping[str, Model | str] | None = None,
                 arguments: Mapping[str, str] | None = None, headers: Mapping[str, str] | None = None,
                 with_credentials: bool = False, relative_urls: bool = False,
                 metadata: Mapping[str, Any] | None = None, token: str | None = None) -> EmbedResult:
    """Embed a live session using 3.x autoload or an existing session token."""
    if url == "default":
        url = DEFAULT_SERVER_HTTP_URL
    source: dict[str, Any] = dict(kind="server", url=url.rstrip("/") or url, arguments=dict(arguments or {}),
                                 headers=dict(headers or {}), relative_urls=relative_urls,
                                 credentials="include" if with_credentials else "same-origin")
    if session_id is not None:
        source["session_id"] = session_id
    if token is not None:
        source["token"] = token
    targets = tuple(EmbedRoot(key, model_id=value.id if isinstance(value, Model) else value)
                    for key, value in (roots or {}).items())
    info = dict(metadata or {})
    info["embedding"] = dict(source="server", resource_requirements="dynamic-conservative")
    requires = ResourceRequirements(("bokeh/core", "bokeh/widgets", "bokeh/tables", "bokeh/webgl", "bokeh/mathjax"))
    return EmbedResult(source, targets, requires, info)
