.. _contributor_guide_documentation:

Writing documentation
=====================

The Bokeh documentation is an important resource for the entire Bokeh
community. It helps guide new users, and it is the definitive reference for
seasoned users and developers. That is why all contributions to Bokeh must
contain adequate documentation. It is also why we have set standards to ensure
that Bokeh's documentation remains easily accessible and up to date.

Just like Bokeh itself, the documentation is a community effort. And just like
Bokeh, the documentation is being adapted and improved all the time. In fact,
helping with the documentation is one of the most valuable ways to contribute
to Bokeh. It's also a good way to get started and introduce yourself as a new
contributor.

This section describes Bokeh's
:ref:`documentation style guidelines <contributor_guide_documentation_style_guidelines>`
for contributing to the documentation. This section also includes details on how
to :ref:`build <contributor_guide_documentation_build>` and
:ref:`edit <contributor_guide_documentation_edit>` the documentation in your local
development environment.

.. _contributor_guide_documentation_get_started:

Where to get started
--------------------

An easy way to start contributing to Bokeh's docs is to submit pull requests for
any typos or other small errors you might find in Bokeh's documentation. *This
is always appreciated!*

In addition to quick fixes, check the list of `open documentation issues`_ on
GitHub. This list contains several projects as a starting point.

.. _contributor_guide_documentation_style_guidelines:

Documentation style guidelines
------------------------------

Bokeh's documentation uses the `Google developer documentation style guide`_.

If your contribution includes substantial edits or additions, please
familiarize yourself with Google's style guide. A simple way to get started
is using Google's free `technical writing courses`_.

.. note::
  You will find that many parts of Bokeh's documentation do not yet follow
  these style guidelines. We are currently working on implementing these
  changes. However, we request that all documentation contributions follow
  the standards described in this document.

Principles of good style
~~~~~~~~~~~~~~~~~~~~~~~~

Follow these basic guidelines in all your writing for Bokeh:

* Be aware of **sentence length**. Try to avoid sentences that require more
  than two commas. Consider breaking up longer sentences. You could also use
  bulleted or numbered lists instead.
* Avoid jargon or uncommon words and phrases. Keep in mind that many users of
  Bokeh don't use English as their primary language.
* Use **active voice** instead of passive voice whenever possible.
* Address the reader in the **second person ('you')**. Avoid using the first
  person ('we') or the third person ('the user').
* Use **American English** spelling and grammar (refer to `Merriam-Webster`_ for
  consistent spelling).
* Use **sentence case for headlines** (capitalize words like in a regular
  sentence, but do not use any punctuation at the end).
* Use **serial commas**, also known as Oxford Commas.
* Write in a way that is inclusive_ and accessible_.
* Use a **spell checker** in your development environment.

Refer to the `Google developer documentation style guide`_ for more detailed
information.

Commonly used terms
~~~~~~~~~~~~~~~~~~~

These are some commonly used terms and phrases and their spellings used
throughout the narrative documentation:

.. csv-table::
   :header: "Term", "Details"
   :widths: 25, 75

   "Bokeh, BokehJS", "Always capitalize Bokeh and BokehJS"
   "JavaScript", "Capitalize both 'J' and 'S'"
   "Jupyter notebook", "Capitalize Jupyter, but not notebook"
   "pandas", "Don't capitalize `pandas`_"
   "Python", "Always capitalize Python (the language)"

For definitions and concepts used throughout Bokeh's documentation, see the
:ref:`ug_glossary`.

In general, see the `word list of the Google developer documentation style
guide`_ for reference.

.. _contributor_guide_documentation_build:

Setting up and building Bokeh's documentation
---------------------------------------------

Bokeh uses :doc:`Sphinx <sphinx:index>` to generate the HTML files displayed
at :ref:`docs.bokeh.org <about>`. The documentation is written in
:doc:`reStructuredText (ReST) <sphinx:usage/restructuredtext/index>`.

HTML is the primary output format of Bokeh's documentation. Many pages
use dynamic content and rely heavily on JavaScript. Bokeh's documentation also
uses several :ref:`custom Sphinx extensions <bokeh.sphinxext>`.

In addition, the build writes a Markdown version of every page for AI coding
agents and other tools. See :ref:`contributor_guide_documentation_markdown`.

1. Prepare your environment
~~~~~~~~~~~~~~~~~~~~~~~~~~~

To build the documentation, follow the instructions in
:ref:`contributor_guide_setup`. The documentation Makefiles use the locked Pixi
environment automatically, whether or not its shell is already active.

2. Set environment variable
~~~~~~~~~~~~~~~~~~~~~~~~~~~

Local and test CI documentation builds do not require map API keys. Map plots
will not work without valid keys, but the rest of the documentation builds normally.

To render the maps, obtain a key from the `Google developers website`_ and a
`CARTO Basemaps API key <https://carto.com/basemaps/apikey/>`_, then set
``GOOGLE_API_KEY`` and ``CARTO_API_KEY``. Release documentation builds require
both environment variables to be nonempty. ``tools.release`` checks them before
starting the documentation build.

Set the environment variable for the terminal session that will build the
documentation:

.. tab-set::

    .. tab-item:: Linux/macOS
        :sync: sh

        .. code-block:: sh

            export GOOGLE_API_KEY=some_value
            export CARTO_API_KEY=some_value

    .. tab-item:: Windows (PS)
        :sync: ps

        .. code-block:: powershell

            $Env:GOOGLE_API_KEY = "some_value"
            $Env:CARTO_API_KEY = "some_value"

    .. tab-item:: Windows (CMD)
        :sync: cmd

        .. code-block:: doscon

            set GOOGLE_API_KEY=some_value
            set CARTO_API_KEY=some_value

The examples read these environment variables directly, so the same setup
also works when running examples locally with ``python`` or ``bokeh serve``.
The displayed and downloadable source contains no credentials. Both keys
are included in the generated plots and visible to visitors. Use keys restricted
to the documentation site's domains, according to each provider's controls.
CI documentation jobs read them from the ``GOOGLE_API_KEY`` and
``CARTO_API_KEY`` GitHub Actions secrets when available. Test builds also
proceed when keys are missing or invalid. Release builds require both keys
to be nonempty.

Do not add API keys to ``pixi.toml`` or commit them to the repository.

3. Build Bokeh's documentation
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

You can find all source files for Bokeh's documentation in the ``docs/bokeh/``
directory of the Bokeh source tree.

.. code-block:: sh

    cd docs/bokeh/

Sphinx uses the standard Unix ``make`` command to control the build process. For
Windows users, the ``sphinx`` directory includes the file ``make.bat``. Use this
Windows batch file instead of ``make``, which is usually only available on
Unix-based systems.

When building Bokeh's documentation, the most common options for ``make`` are:

* ``clean``: remove all previously built documentation output. All output files
  are generated from scratch on the next build.
* ``html``: build any HTML output that hasn't been built yet or needs to be
  rebuilt to include changes to the documentation source files.
* ``all``: like ``html``, and also build the Markdown version of every page and
  the ``llms.txt`` index. See :ref:`contributor_guide_documentation_markdown`.
* ``serve``: start a minimal web server and open a web browser to display the
  docs. Starting a server is necessary because large portions of the
  documentation require JavaScript files in the background.

To build the docs, run the following command:

.. tab-set::

    .. tab-item:: Linux/macOS
        :sync: sh

        .. code-block:: sh

            make html

    .. tab-item:: Windows (PS)
        :sync: ps

        .. code-block:: powershell

            .\make.bat html

    .. tab-item:: Windows (CMD)
        :sync: cmd

        .. code-block:: doscon

            make.bat html

After building the docs, run the following command to start a server and display
the docs in a web browser:

.. tab-set::

    .. tab-item:: Linux/macOS
        :sync: sh

        .. code-block:: sh

            make serve

    .. tab-item:: Windows (PS)
        :sync: ps

        .. code-block:: powershell

            .\make.bat serve

    .. tab-item:: Windows (CMD)
        :sync: cmd

        .. code-block:: doscon

            make.bat serve

**Linux/macOS only:** You can combine multiple targets in one command (not
supported by ``make.bat``). For example:

.. code-block:: sh

    make clean html serve

.. note::
    Documents that you build yourself in your local environment load the most
    recent version of :term:`BokehJS` from Bokeh's Content Delivery Network
    (CDN) by default. If you would like to use your local version of BokehJS
    instead, set the
    :ref:`environment variable <contributor_guide_setup_environment_variables>`
    ``BOKEH_DOCS_CDN`` to ``local`` before calling ``make``:

    .. tab-set::

        .. tab-item:: Linux/macOS
            :sync: sh

            .. code-block:: sh

                BOKEH_DOCS_CDN=local make clean html serve

        .. tab-item:: Windows (PS)
            :sync: ps

            .. code-block:: powershell

                $Env:BOKEH_DOCS_CDN = "local"
                .\make.bat html
                .\make.bat serve

        .. tab-item:: Windows (CMD)
            :sync: cmd

            .. code-block:: doscon

                set BOKEH_DOCS_CDN=local
                make.bat html
                make.bat serve

.. _contributor_guide_documentation_build_symlinks:

Using symlinks to a local BokehJS build
'''''''''''''''''''''''''''''''''''''''

With ``BOKEH_DOCS_CDN=local``, the documentation uses BokehJS from
``src/bokeh/server/static``, not from ``bokehjs/build``. Installing Bokeh in
development mode (see :ref:`contributor_guide_setup`) copies the built BokehJS
files there, so after rebuilding BokehJS you have to install Bokeh again for
the documentation to pick up the changes. To copy an existing BokehJS build
without rebuilding it, run from the root of the repository:

.. code-block:: sh

    BOKEHJS_ACTION=install python -m pip install --no-deps -e .

Alternatively, you can replace the copied directory with a symbolic link, so
that the documentation always uses the most recent BokehJS build. Run the
following commands from the root of the repository. The installation doesn't
overwrite this directory if it's a symbolic link:

.. tab-set::

    .. tab-item:: Linux/macOS
        :sync: sh

        .. code-block:: sh

            rm -rf src/bokeh/server/static/js
            ln -s "$PWD/bokehjs/build/js" src/bokeh/server/static/js

    .. tab-item:: Windows (PS)
        :sync: ps

        .. code-block:: powershell

            Remove-Item -Recurse -Force src\bokeh\server\static\js
            New-Item -ItemType SymbolicLink -Path src\bokeh\server\static\js -Target "$PWD\bokehjs\build\js"

    .. tab-item:: Windows (CMD)
        :sync: cmd

        .. code-block:: doscon

            rmdir /s /q src\bokeh\server\static\js
            mklink /D src\bokeh\server\static\js "%CD%\bokehjs\build\js"

Use an absolute link target, because the documentation build copies
``src/bokeh/server/static`` (including the link) to the output directory. On
Windows, creating symbolic links requires administrator privileges or
Developer Mode.

When using symbolic links, you also need to set the environment variable
``NODE_OPTIONS`` to ``--preserve-symlinks-main`` when building the
documentation. The documentation build uses Node.js to compile TypeScript in
some of the examples, and by default Node.js resolves symbolic links, which
puts the BokehJS compiler under ``bokehjs/``. ``bokehjs/package.json``
declares ES modules, so Node.js would fail to run the compiler with
``ReferenceError: require is not defined in ES module scope``:

.. tab-set::

    .. tab-item:: Linux/macOS
        :sync: sh

        .. code-block:: sh

            NODE_OPTIONS=--preserve-symlinks-main BOKEH_DOCS_CDN=local make clean html serve

    .. tab-item:: Windows (PS)
        :sync: ps

        .. code-block:: powershell

            $Env:NODE_OPTIONS = "--preserve-symlinks-main"
            $Env:BOKEH_DOCS_CDN = "local"
            .\make.bat html
            .\make.bat serve

    .. tab-item:: Windows (CMD)
        :sync: cmd

        .. code-block:: doscon

            set NODE_OPTIONS=--preserve-symlinks-main
            set BOKEH_DOCS_CDN=local
            make.bat html
            make.bat serve

.. _contributor_guide_documentation_build_parallel:

Speeding up development using parallel builds
'''''''''''''''''''''''''''''''''''''''''''''

Sphinx can distribute reading and writing over several worker processes. To
use all available CPUs for a clean local build, add the option
``SPHINXOPTS="-j auto"`` to your build command:

.. code-block:: sh

    make clean html serve SPHINXOPTS="-j auto"

HTML builds also distribute doctree resolution and search indexing to the
workers by default. To use Sphinx's standard writer instead:

.. code-block:: sh

    make html SPHINXOPTS="-j auto -D bokeh_parallel_write=0"

Parallel resolution uses Sphinx's standard HTML builder and fork-based workers
when parallel writing is supported and more than one worker is requested.
It rejects transforms that register new images during resolution. Custom
extensions that accumulate state during resolution may need additional merge
support.

.. note::
    Parallel builds only work on Linux and macOS, not on native Windows. On
    Windows, Sphinx falls back to a serial build, which takes considerably
    longer. To speed up local builds on Windows, build the documentation in
    `WSL <https://learn.microsoft.com/windows/wsl/>`_ or a Linux container.

To learn more about options for the Sphinx build process, see
:doc:`sphinx:man/sphinx-build` in the Sphinx documentation.

.. _contributor_guide_documentation_markdown:

Markdown pages and llms.txt
'''''''''''''''''''''''''''

AI coding agents and chat assistants read documentation more reliably as
Markdown than as HTML. For this reason, the published documentation also
includes:

* A Markdown version of every page, next to the HTML file. For example,
  ``docs/user_guide/basic/scatters.md`` next to ``scatters.html``.
* An ``llms.txt`` file in the root of the build output, following the
  `llms.txt convention <https://llmstxt.org/>`_. It lists the Markdown pages
  with a short description of each page. Pages for individual models and
  examples are left out to keep the index small. They are linked from the
  pages that are listed. A page with the ``:no-sitemap:`` field is also left
  out.

Each HTML page also links to its Markdown version with a
``<link rel="alternate" type="text/markdown">`` tag.

The `sphinx-llm <https://github.com/NVIDIA/sphinx-llm>`_ extension generates
these files. After the HTML build, it runs a second Sphinx build with a
Markdown builder that reuses the results of the first build. This second build
is not parallel and adds one to two minutes, even if no source file has changed.
For this reason, ``make html`` does not include it. To also build the Markdown
pages and ``llms.txt``, use ``make all``:

.. code-block:: sh

    make all SPHINXOPTS="-j auto"

The following builds include the Markdown pages and ``llms.txt``:

* The documentation jobs of the daily full CI workflow
  (``bokeh-ci-full.yml``).
* All release builds, including development releases and release candidates.

The standard CI workflow that runs on every pull request builds HTML only.

A build with ``make all`` fails if the Markdown build emits a warning. Because
the CI of a pull request does not run this build, run it yourself before you
open a pull request that changes a custom Sphinx directive, role, or node.

Run ``make clean`` before you switch between ``make html`` and ``make all`` in
the same build directory. Otherwise, HTML pages that have not changed do not
link to their Markdown version, or Markdown pages are out of date.

The Markdown pages contain the text, tables, and code of a page, including the
source code of every ``bokeh-plot`` example. They do not contain plots or other
content that only works in HTML. If you write or change a custom Sphinx
directive, role, or node, make sure it also has a useful Markdown output:

* Standard docutils and Sphinx nodes, such as paragraphs, lists, tables, and
  code blocks, work without any extra steps. This includes directives that
  render reStructuredText from a template, such as ``bokeh-model``.
* The Markdown build drops raw HTML. To provide an alternative, return an
  additional node from ``markdown_block()`` or ``markdown_inline()`` in
  ``bokeh.sphinxext._internal.bokeh_markdown``. See the ``bokeh-palette`` role
  for an example.
* In reStructuredText source files and templates, add a ``.. raw:: markdown``
  block next to a ``.. raw:: html`` block. The HTML build ignores it. See the
  template of the ``bokeh-gallery`` directive for an example. Dropped HTML does
  not cause a warning, so open the generated ``.md`` file and check that links
  and headings are still there.
* A custom node class needs a Markdown handler next to its HTML handler. See
  ``bokeh_palette_group`` for an example. Without a handler, the Markdown build
  emits an "unknown node type" warning, which fails the documentation build.

.. _contributor_guide_documentation_edit:

Writing Bokeh's documentation
-----------------------------
The documentation available at :ref:`docs.bokeh.org <about>` mainly consists of those two
elements:

:ref:`Narrative documentation <contributor_guide_documentation_edit_narrative>`
  This part of the documentation consists of tutorial-like descriptions and
  instructions for Bokeh. This includes the :ref:`user guide <userguide>` and
  :ref:`contributor guide <contributor_guide>`.

:ref:`Docstrings and Model help text within the Python source code of Bokeh <contributor_guide_documentation_edit_source>`
  This part of the documentation consists of detailed explanations of all Bokeh
  modules and their properties. These texts are available from the Python
  interpreter and within most Python development environments. Sphinx also uses
  those texts to generate the :ref:`reference guide <refguide>` section of
  Bokeh's documentation.

The individual class pages for :mod:`bokeh.models` are generated from the
public Python API. After adding, removing, or renaming a public model class,
regenerate these pages from the repository root with the documentation
Makefile:

.. code-block:: sh

    make -C docs/bokeh reference

Each class page is placed in the section with the longest slug that is a
prefix of the class's module path below ``bokeh.models``. For example, classes
from ``bokeh.models.widgets.sliders`` are listed under ``widgets/sliders``.
Sections are defined in :bokeh-tree:`docs/bokeh/scripts/api_reference/sections.json`.
A section can also list classes explicitly, which places them in that section
regardless of their module. If no section matches a class that isn't listed,
generating the reference fails with an error that suggests how to fix it.

Documentation builds check that the generated pages are current. Use
``make -C docs/bokeh reference-check`` to run the same check without changing
any files. The underlying generator is available as ``python -m scripts.api_reference``
when working in ``docs/bokeh``.

The ``bokeh-model`` Sphinx extension discovers inherited Bokeh properties,
Python properties, and methods for each class page. The
``bokeh_model_excluded_members`` setting in ``conf.py`` controls additional
names omitted from every model page. Private members are omitted automatically.

In the file :bokeh-tree:`docs/bokeh/source/rst_epilog.txt`, you can find many common
substitutions used across the narrative documentation as well as docstrings and
model help texts. This file is loaded as the
:confval:`epilog.rst environment variable <sphinx:rst_epilog>` for Bokeh's
Sphinx configuration.

.. _contributor_guide_documentation_edit_narrative:

Writing for Bokeh's narrative documentation
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Bokeh's narrative documentation consists of these four elements:

* :ref:`first_steps`: first steps guides and installation instructions
* :ref:`userguide`: descriptions and instructions for using Bokeh
* :ref:`gallery`: interactive examples with source code
* :ref:`Contributor guide <contributor_guide>`: instructions for contributing
  to Bokeh

Sphinx generates each of those elements from reStructuredText (.rst) files. To
edit any of those elements, open the corresponding ReST source file in the
``docs/bokeh/source/docs`` folder of the Bokeh source tree.

The :ref:`example_index` discovers Python scripts and notebooks under
``examples/``. Start each indexed Python script with a short module docstring
summary that explains what it demonstrates. CI reports scripts with missing
summaries. Use the ``bokeh-example-metadata`` directive to provide a title,
API names, sample data, and search keywords.

Start with ``:title:`` and ``:keywords:``. Follow those with ``:categories:``, ``:apis:``,
``:sampledata:``, ``:refs:``, and ``:example-ref:`` when they apply. Put
optional flags last in this order: ``:render:``,
``:no-render:``, ``:no-index:``, and ``:gallery:``.

For an example rendered in a guide or API reference page, set
``:example-ref:`` to the section label so the index opens that rendering.

Python scripts in directories matching ``bokeh_example_subdirs`` get dedicated
rendered pages by default. A pattern such as ``basic/*`` covers each immediate
subdirectory of ``examples/basic/``. Gallery examples also get a dedicated
page. For other examples, use ``:render:`` to opt in outside the default
directories and ``:no-render:`` to opt out inside them.

Use ``:no-index:`` for support modules such as custom model definitions, app
hooks, shared data preparation, and authentication helpers. They retain their
metadata and remain available to other examples, but are omitted from the
Examples index. Runnable entry points should remain in the index.

List the module names of imported datasets in the ``:sampledata:`` field,
separated by commas. CI reports imports with missing declarations.

To feature a rendered example in the :ref:`gallery`, add ``:gallery:`` with
the thumbnail's alt text as its value. Put the PNG and the corresponding
``@2x.png`` in ``docs/bokeh/source/_images/`` at the same relative path as
the example, replacing the ``.py`` extension. The gallery title defaults to
the filename with underscores replaced by spaces and its first letter
capitalized. Override it with ``:title:``. Cards show the first
sentence of the docstring summary. Use inline links for external references
in this summary so they resolve on both the example page and Gallery card.
The gallery's JSON file lists the externally hosted server demos.

Thumbnail requirements:

* Gallery images are square PNGs at 300 × 300 pixels and 600 × 600 pixels
  for the ``@2x`` version.
* Index images are separate PNGs with a maximum dimension of 120 pixels.
  Store them in ``docs/bokeh/source/_images/examples/_index/``, mirroring the
  example's path relative to ``examples/`` and replacing its extension with
  ``.png``. No ``@2x`` version is needed for the index.
* Capture the actual rendered output in a useful state, such as a selection
  or an open tooltip. Crop out browser chrome and unrelated page content.
  Preserve proportions and use padding where needed. Keep small controls
  at a readable size without enlarging them to fill the image.

Commit thumbnails with the example changes. Docs builds reuse these files
and do not generate screenshots. Index thumbnails are optional. Entries
without one retain an empty thumbnail column.

Gallery tabs and subgroup order are arranged in
``docs/bokeh/source/docs/gallery.rst``. Each line inside a ``bokeh-gallery``
directive names a category::

    .. bokeh-gallery::

        basic/lines
        basic/annotations
        topics/vector_fields
        topics/timeseries

By default, an example belongs to the category matching its parent directory,
relative to ``examples/``. To move or reuse it, add comma-separated
``:categories:`` to its metadata. This replaces the directory default::

    .. bokeh-example-metadata::
        :title: Stock prices
        :keywords: stocks, datetime, line
        :categories: basic/lines, topics/timeseries
        :gallery: Four stock price lines with a legend.

This example appears in both Lines and Time series. To exclude an example
from its default category, omit that category from the explicit list. For
example, ``:categories: topics/vector_fields`` moves Quiver out of Annotations.
Reused cards share the example's metadata, thumbnails, and rendered destination.
Only examples with ``:gallery:`` appear as cards. Categories also supply the
Examples index's topic filters, including for examples without thumbnails.

Category names must match an existing directory under ``examples/`` or a
virtual category declared in ``bokeh_example_categories`` in ``conf.py``.
For example, ``topics/vector_fields`` groups examples without moving files.
Unknown names in metadata or ``gallery.rst`` fail the docs build. A category's
final component supplies its Gallery subgroup heading, formatted for display.
Empty subgroups are omitted.

For information on how to format text using reStructuredText, see the
:doc:`reStructuredText primer on the Sphinx website <sphinx:usage/restructuredtext/basics>`
or the `official reStructuredText website`_.

For information on writing style, see Bokeh's
:ref:`documentation style guidelines <contributor_guide_documentation_style_guidelines>`
and the `Google developer documentation style guide`_.

.. _contributor_guide_documentation_edit_source:

Contributing to Bokeh's source code documentation
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
All functions and methods in Bokeh use
:ref:`docstrings <contributor_guide_documentation_edit_docstrings>`. In
addition, Bokeh uses its own system to provide
:ref:`detailed information on individual properties <contributor_guide_documentation_edit_properties_help>`.

.. _contributor_guide_documentation_edit_docstrings:

Writing docstrings
''''''''''''''''''

To automatically process Python docstrings, Bokeh uses an extension for Sphinx
called `Napoleon`_ with `Napoleon's Google style`_. For Napoleon to work
correctly, all docstrings you write need to follow the rules in the `Google
Python Style Guide`_.

Docstrings generally include these three elements:

* A short description of what the function does, starting with a verb. For
  example: "Create and return a new Foo."
* Args: list all parameters, if any.
* Returns: describe the return values of the function, even if the
  function returns ``None``.

For example:

.. code-block:: python

    def foo_function(name, level):
        ''' Creates and returns a new Foo.

        Args:
            name (str) :
                A name for the Foo

            level (int) :
                A level for the Foo to be configured for

        Returns:
            Foo
        '''

.. _contributor_guide_documentation_edit_properties_help:

Writing models and properties help
''''''''''''''''''''''''''''''''''

Bokeh's models use a custom system to provide documentation about individual
properties directly in the source code. You can add this kind of text to any
property type by including a ``help`` argument.

Any string passed as a ``help`` argument can be formatted using
:doc:`reStructuredText (ReST) <sphinx:usage/restructuredtext/index>`.

For example:

.. code-block:: python

    class DataRange(Range):
        ''' A base class for all data range types.

        '''

        names = List(String, help="""
        A list of names to query for. If set, only renderers that
        have a matching value for their ``name`` attribute will be used
        for autoranging.
        """)

        renderers = List(Instance(Renderer), help="""
        An explicit list of renderers to autorange against. If unset,
        defaults to all renderers on a plot.
        """)

.. _release_notes_and_migration_guides:

Release notes and migration guides
----------------------------------

Maintainers operating the note bot or publishing documentation should use the
:ref:`maintainer_release_documentation` for credentials, deployment settings,
permissions, release flow, and recovery procedures.

Put entries under ``docs/bokeh/source/docs/releases/<version>/`` for the exact
release that will ship the change. The docs build groups minor and patch
releases on their major release page. Move an unreleased entry if its target
version changes.

To submit code and notes in one step, put the command below at the end of
your PR description when opening the PR. The bot uses the newly assigned PR
number to commit the fragments. Keep the command outside any enclosing code
fence, with no unrelated text after its note sections.

To hide the command in the rendered PR description, wrap it in an HTML
comment. The bot reads only the command inside that comment, so ordinary PR
content may follow the closing ``-->``:

.. code-block:: markdown

    <!--
    /release-notes

    ```rst
    .. news

    * Added automatic contour labels.
    ```
    -->

The command and note text remain visible when editing the description's
Markdown. They are hidden in the rendered description. Published notes and
migration recipes render normally.

You can also post the command as a separate PR comment or add the fragments
in a follow-up commit. CI checks new numbered filenames against the PR number.
When editing an existing entry, keep its original number.

The PR author or a maintainer can supply notes in the description or a comment:

.. code-block:: markdown

    /release-notes

    ```rst
    .. news

    * Added automatic contour labels.

    .. migration

    Update contour labeling
    ~~~~~~~~~~~~~~~~~~~~~~~

    Replace the previous workaround with ``renderer.add_labels(...)``.
    ```

The version is inferred from ``bokehjs/package.json`` at the PR's base commit.
Inference requires a dev or RC version. For example, ``4.0.0-dev.11`` or
``4.0.0-rc.1`` targets ``4.0.0``. If the base still records a stable version
such as ``3.10.2``, the bot stops without committing and asks you to specify
``/release-notes X.Y.Z`` explicitly or update the branch's development version
and retry. It does not guess the next release.
To target a different version, such as a correction to an older guide, use
``/release-notes 3.10.2`` instead.

Use one fenced ``rst`` block with standalone ``.. news`` and ``.. migration``
comment markers. Marker names are case insensitive. The bot removes the markers
before writing the fragments. Either section may be omitted, and their order
may be reversed. Indent marker-like lines inside code examples so they are not
interpreted as section boundaries. Unknown or duplicate section markers and empty
sections are rejected. A rejected command makes no commit.

The earlier form with ``News`` or ``Migration`` headings and a separate fenced
``rst`` block per section is also supported. Those headings are case insensitive
and may include Markdown heading markers. Use either form for a command, without
mixing them.

Supply either section or both. The workflow commits the supplied text to
``<PR>-news.rst`` and ``<PR>-migration.rst`` in the specified version directory.
Posting another command or editing the description or comment replaces the supplied files,
including any intervening manual edits. Omitted sections retain their files.
An identical command creates no new commit or acknowledgement comment. Editing only the PR title or
pushing code does not rerun the command. Later edits to the description rerun
its command and replace any supplied fragments, including manual fragment edits.

The PR author can run the command for a branch in their own personal fork.
Commands targeting branches in the Bokeh repository or someone else's fork
require write, maintain, or admin permission on the Bokeh repository.
Commands shown inside fenced Markdown examples in the description are ignored.
Each command runs independently. If simultaneous commands collide when pushing,
the bot fetches the updated branch and retries up to three times. Check workflow
failures and retry a command if all attempts fail.
For separate commands targeting the same fragment, the last successful write
wins. This can differ from the order commands were posted.

For a PR from your personal fork, open the PR's **Conversation** tab on GitHub
and select **Allow edits from maintainers** near the bottom of the right
sidebar. GitHub may label this checkbox **Allow edits and access to secrets
by maintainers** when your fork contains GitHub Actions workflows.
See `GitHub's instructions for allowing maintainer edits
<https://docs.github.com/en/pull-requests/how-tos/work-with-forks/allowing-changes-to-a-pull-request-branch-created-from-a-fork>`__.

If this setting is disabled, the bot asks you to enable it and the workflow
fails without committing any files. After enabling it, post the command again
or edit and save the description or original command comment to trigger another run.
Enabling the checkbox alone does not retry the command.

The comment workflow uses the repository secret ``RELEASE_NOTES_TOKEN``.
Configure it with a classic personal access token with ``public_repo`` scope
from a service account that has write access to ``bokeh/bokeh``.
One token serves all authorized commenters. The workflow must be present on
the repository's default branch to receive comment events.

* Add ``<PR>-news.rst`` for a user-visible change, recognizable bug fix, or
  support change. Begin the bullet with an asterisk and a space. Indent wrapped
  lines by two spaces. Keep one bullet with no blank lines inside it. Name the API or workflow
  and describe what users will see. Numbered news entries and migration
  recipes link to their PR automatically. In release
  notes, use explicit ``:bokeh-pull:`` links in summaries or to cite another PR.
* Add ``<PR>-migration.rst`` when an upgrade may require users to change code,
  dependencies, configuration, or deployment. Start with a title underlined
  with ``~``. Describe who is affected, how to recognize affected code, and what
  to do. Include before-and-after examples when they clarify the instructions.
* Use ``migration-topics/<topic>.rst`` for a recipe shared by several PRs. Use a
  lowercase, hyphenated topic name. Keep published recipe filenames stable.
* Use optional ``summary.rst`` for the release overview and multi-PR bullets.
  The build groups PR bullets under Features, Bugs, and Tasks using cached
  GitHub issue types and PR labels. Native GitHub types always take precedence
  over legacy labels, including types on issues referenced in the PR description.
  Among multiple linked native types, Feature takes precedence over Bug, then Task.
  Legacy labels are used only when no supported native type is available.
  For example, a native Task type beats a legacy ``type: feature`` label,
  while a PR linked to both a native Feature and a native Bug goes under Features.
  If the summary already lists changes, the PR entries follow under
  Additional changes. Use ``upgrade.rst`` for
  upgrade prerequisites or an ordered checklist. Within ``upgrade.rst``, use
  ``~`` for headings and ``^`` for subheadings.

A news entry links to the recipe with the same PR number in its version
directory when one exists. To link to another PR's recipe, put a migration
comment above the bullet, separated by a blank line:

.. code-block:: rst

    .. migration: 15510

    * Added named and fractional path markings.

For a fragment in ``4.0.0/``, this links to ``4.0.0/15510-migration.rst``.
Use a topic name, such as ``.. migration: custom-extensions``, to link to
``migration-topics/custom-extensions.rst`` in the same version directory.
The comment is hidden in the rendered notes. CI checks that explicit targets
exist in that version directory.

The internal ``bokeh_release_pages`` Sphinx extension assembles the release
pages. It shares fragment parsing and validation with the command-line tools.
Page layouts use Jinja RST templates under
``src/bokeh/sphinxext/_internal/_templates/releases/``.

When a PR supersedes earlier work in an unreleased version, update the existing
entries in that PR. During release preparation, review the assembled notes and
check the migration instructions against the release candidate.

To preview the release notes and migration guide together, run from the
repository root:

.. code-block:: sh

    make -C docs/bokeh html migration serve

The local viewer serves the release landing page at ``/releases/`` and the
migration guide at ``/migration-guide/``. To build only the migration guide, use
``make -C docs/bokeh migration``.

The migration workflow gets published release versions from the public Bokeh
sitemap index. The Release - Deploy workflow publishes the guide after
successfully deploying a stable release. To publish a correction between
releases, land it on the guide's publishing branch and run the migration
workflow manually. The build fills missing release source files from their
matching tags, preserving existing files. This lets newly
released maintenance versions appear before their sources are carried onto
the publishing branch.

During a release build, the release tooling imports missing release files
and copies missing SRI manifests from older stable tags into the staging
commit. This picks up maintenance releases made on older branches.
Correct published entries by editing their existing files. To withdraw an
entry, empty its file or leave only an RST comment, for example:

.. code-block:: rst

    .. this file is intentionally blank do not remove

Keep the file in the repository. Empty, whitespace-only, or comment-only
news fragments and migration recipes render nothing, including generated PR
references and migration links. Empty ``summary.rst`` and ``upgrade.rst`` files
also contribute no content. Existing empty files are preserved during imports.
Replace the original content rather than adding a comment above text you want
to withdraw.
Deleting a file instead allows its tagged copy to be imported again.
No removal markers or per-version import records are needed.

Release notes use the repository's ``github-link-cards.json`` cache for
categories and hover cards. Release builds fetch metadata for missing
GitHub references. To do this locally, run
``python docs/bokeh/scripts/refresh_github_link_cards.py`` with GitHub CLI access.
Add ``--full`` to refresh every referenced PR and issue, including cached
entries whose titles, states, or labels may have changed.

The full docs build also uses the sitemap to select historical releases. To
build against a local copy of the index, set ``BOKEH_RELEASE_SITEMAP`` to its
path. If the sitemap is unavailable or invalid, the full docs build prints a
notice and uses local stable Git tags for its preview. Without usable tags,
including in source archives or shallow clones, it uses the local release
sources and explicitly reports that publication status is unverified.
These notices do not fail a preview built with ``-W``. Release docs builds
(which set ``BOKEH_DOCS_VERSION``) and migration publishing require a valid
sitemap and do not use either fallback.

Migration attribution groups such as ``(see #123, #456)`` are collected into
the References line. Links used as part of instructional prose stay in place,
and links inside literal code examples are not collected or changed.

Unreleased notes omit links to migration pages that have not been published.
When previewing both sites locally, add ``-D bokeh_migration_preview=1`` to
``SPHINXOPTS`` to enable those links.


.. _open documentation issues: https://github.com/bokeh/bokeh/issues?q=is%3Aopen+is%3Aissue+label%3A%22tag%3A+component%3A+docs%22
.. _Google developer documentation style guide: https://developers.google.com/style
.. _technical writing courses: https://developers.google.com/tech-writing
.. _pandas: https://pandas.pydata.org/about/citing.html
.. _Merriam-Webster: https://www.merriam-webster.com/
.. _inclusive: https://developers.google.com/style/inclusive-documentation
.. _accessible: https://developers.google.com/style/accessibility
.. _word list of the Google developer documentation style guide: https://developers.google.com/style/word-list
.. _Google developers website: https://developers.google.com/maps/documentation/javascript/get-api-key
.. _Napoleon: http://sphinxcontrib-napoleon.readthedocs.org/en/latest/index.html
.. _Napoleon's Google style: https://sphinxcontrib-napoleon.readthedocs.io/en/latest/example_google.html#example-google
.. _Google Python Style Guide: https://google.github.io/styleguide/pyguide.html#383-functions-and-methods
.. _official reStructuredText website: https://docutils.sourceforge.io/rst.html
.. _release management: https://github.com/bokeh/bokeh/wiki/BEP-2:-Release-Management
