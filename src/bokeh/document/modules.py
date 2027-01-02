#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Encapulate the management of any modules that are created in the process
of building a Bokeh Document in a DocumentModelManager class.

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

import sys
import weakref
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from collections.abc import Iterator
    from types import ModuleType

    from ..core.has_props import HasProps
    from .document import Document

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'DocumentModuleManager',
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class DocumentModuleManager:
    ''' Keep track of and clean up after modules created while building Bokeh
    Documents.

    '''

    _document: weakref.ReferenceType[Document]
    _modules: list[ModuleType]

    def __init__(self, document: Document):
        '''

        Args:
            document (Document): A Document to manage modules for
                A weak reference to the Document will be retained

        '''
        self._document = weakref.ref(document)
        self._modules = []

    def __len__(self) -> int:
        return len(self._modules)

    def add(self, module: ModuleType) -> None:
        ''' Add a module associated with a Document.

        .. note::
            This method will install the module in ``sys.modules``

        Args:
            module (Module) : a module to install for the configured Document

        Returns:
            None

        '''
        if module.__name__ in sys.modules:
            raise RuntimeError(f"Add called already-added module {module.__name__!r} for {self._document()!r}")
        sys.modules[module.__name__] = module
        self._modules.append(module)
        _document_modules.add(module.__name__)

    def is_foreign(self, cls: type) -> bool:
        ''' Whether a class was defined by a module of another Document.

        Args:
            cls (type) : a class to look up by the module that defined it

        Returns:
            bool

        '''
        name = cls.__module__
        return name in _document_modules and all(module.__name__ != name for module in self._modules)

    def data_models(self) -> Iterator[type[HasProps]]:
        ''' The data models defined by these modules, also if another Document
        registered one with the same name in the meantime.

        '''
        from ..core.has_props import HasProps, _is_registrable, is_DataModel

        for module in self._modules:
            for value in list(vars(module).values()):
                if isinstance(value, type) and issubclass(value, HasProps) and value.__module__ == module.__name__ and \
                        is_DataModel(value) and _is_registrable(value):
                    yield value

    def destroy(self) -> None:
        ''' Clean up any added modules and the data models they defined, and check
        that there are no unexpected referrers afterwards.

        Returns:
            None

        '''
        from gc import get_referrers
        from types import FrameType

        from ..core.has_props import _default_resolver, is_DataModel

        log.debug(f"Deleting {len(self._modules)} modules for document {self._document()!r}")

        names = {module.__name__ for module in self._modules}
        for name, cls in _default_resolver.known_models.items():
            # Sessions share the names of models with an implementation, which don't include the module.
            if cls.__module__ in names and is_DataModel(cls) and name.startswith(f"{cls.__module__}."):
                _default_resolver.release(cls)
        _document_modules.difference_update(names)

        for module in self._modules:

            # Modules created for a Document should have three referrers at this point:
            #
            # - sys.modules
            # - self._modules
            # - a frame object
            #
            # This function will take care of removing these expected references.
            #
            # If there are any additional referrers, this probably means the module will be
            # leaked. Here we perform a detailed check that the only referrers are expected
            # ones. Otherwise issue an error log message with details.
            referrers = get_referrers(module)
            referrers = [x for x in referrers if x is not sys.modules]
            # Python introspection utilities, including inspect.getmodule(),
            # make shallow snapshots of sys.modules. A snapshot held during
            # document cleanup isn't an application module leak.
            referrers = [x for x in referrers if not _is_sys_modules_snapshot(x)]
            referrers = [x for x in referrers if x is not self._modules]
            referrers = [x for x in referrers if not isinstance(x, FrameType)]
            if len(referrers) != 0:
                log.error(f"Module {module!r} has extra unexpected referrers! This could indicate a serious memory leak. Extra referrers: {referrers!r}")

            # remove the reference from sys.modules
            if module.__name__ in sys.modules:
                del sys.modules[module.__name__]

            # explicitly clear the module contents and the module here itself
            module.__dict__.clear()
            del module

        # remove the references from self._modules
        self._modules = []

        # the frame reference will take care of itself


#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

# Names of the modules that belong to a Document, e.g. the app script of a session.
# The bokeh_app_ prefix does not tell: the package of a directory app has it too,
# but all sessions share that module.
_document_modules: set[str] = set()

def _is_sys_modules_snapshot(referrer: object) -> bool:
    ''' Whether a referrer is a shallow snapshot of ``sys.modules``. '''
    if not isinstance(referrer, dict) or referrer.get("sys") is not sys:
        return False

    missing = object()
    return all(
        isinstance(name, str) and sys.modules.get(name, missing) is value
        for name, value in referrer.items()
    )

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
