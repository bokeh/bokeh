.. _contributor_guide_testing:

Running tests
=============

Bokeh is a large, multi-language project and relies on complex and
comprehensive tests and testing tools to help ensure consistency and
prevent regressions.

This chapter describes how to run various tests in a
:ref:`local development environment <contributor_guide_testing_local>` and in
:ref:`Bokeh's continuous integration (CI) system on GitHub
<contributor_guide_testing_ci>`.

.. note::
    **Running commands with Pixi**

    Throughout this guide, you are shown two ways to execute tests:

    * **Standard terminal:** Use ``pixi run <task>`` from the repository root to execute predefined testing tasks.
      This automatically ensures your environment dependencies are in sync with the lockfile before the test runs.
    * **Inside a pixi shell:** Run the underlying command directly (e.g., ``pytest`` or ``node``).
      Using pixi run inside an active shell is redundant and, while usually harmless, can occasionally cause
      subtle PATH precedence or activation script conflicts due to nested environment layers.

.. _contributor_guide_testing_local:

Local testing
-------------

Almost all of Bokeh's tests can be run locally. However, some of the tests can
be complex to set up and run correctly on a local system. Therefore, all tests
will run in :ref:`Bokeh's CI <contributor_guide_testing_ci>` when you
:ref:`create a Pull Request <contributor_guide_pull_requests>` on Bokeh's GitHub
repository. **You don't need to set up and run all tests locally**.

Follow those general guidelines to decide which tests to run locally:

Whenever you change anything in Bokeh's codebase
    Run Bokeh's :ref:`codebase tests <contributor_guide_testing_local_codebase>`

When you edit Bokeh's Python code
    Run Bokeh's :ref:`Python unit tests
    <contributor_guide_testing_local_python_unit>` and
    :ref:`type checks <contributor_guide_testing_local_typing>`

When your work involves UI elements
    Run Bokeh's :ref:`Python integration tests
    <contributor_guide_testing_local_python_unit>`

When your change anything related to BokehJS
    Run Bokeh's :ref:`JavaScript tests
    <contributor_guide_testing_local_javascript_all>`

For reference, this section provides an overview of all available tests and how
to run them locally on most systems. Generally, it makes the most sense to
**only run specific tests related to what you are working on**. See
:ref:`Select specific tests <contributor_guide_testing_local_python_select>` for
instructions on how to select and deselect specific Python tests. See
:ref:`Select specific BokehJS tests
<contributor_guide_testing_local_javascript_selecting>` for instructions on how
to select and deselect specific :term:`BokehJS` tests.

Check basic requirements
~~~~~~~~~~~~~~~~~~~~~~~~

Before attempting to run Bokeh tests locally, make sure you have successfully
completed all of the steps in the :ref:`contributor_guide_setup` section of this
contributor guide.

Check that :ref:`Bokeh's sampledata <install_sampledata>` is installed and up to
date by running ``pip install bokeh_sampledata``. In case you are not able to install the
sampledata on your system, you have the option to
:ref:`disable those specific tests <contributor_guide_testing_local_python_select>`.

Export tests use Playwright and Chromium. See :ref:`ug_output_export_dependencies`
for installation instructions.

On some Unix platforms, you may also need to increase the "maximum
number of open file descriptors". Some tests open many files when testing the
server, so this number should be at least 1024.

.. code-block:: sh

    ulimit -n 1024

.. _contributor_guide_testing_local_codebase:

Run codebase tests
~~~~~~~~~~~~~~~~~~

The most basic set of tests are Bokeh's codebase tests. This includes
checking Python code with `Ruff`_ and various other tests for issues such as
unused imports and extra white spaces.

Any edits you make to Bokeh's Python or JavaScript codebase should pass this
test.

The codebase tests also check the ``AGENTS.md`` files that contain
:ref:`instructions for coding agents <contributor_guide_ai_tools_agents_md>`.
If you rename a pixi task, a BokehJS build task, or a file that an
``AGENTS.md`` file mentions, update that file.

**Standard terminal:**

.. code-block:: sh

    pixi run test-codebase

**Inside a pixi shell:**

.. code-block:: sh

    pytest tests/codebase

.. _contributor_guide_testing_local_tools:

Run tools tests
~~~~~~~~~~~~~~~

Bokeh's developer, CI, and release tooling lives in the :bokeh-tree:`tools`
directory. Changes to these tools should pass their dedicated test suite.

**Standard terminal:**

.. code-block:: sh

    pixi run test-tools

**Inside a pixi shell:**

.. code-block:: sh

    pytest tests/tools

.. _contributor_guide_testing_local_typing:

Run type checks
~~~~~~~~~~~~~~~

Bokeh's Python code is type checked with both `mypy`_ and `pyright`_. Any edits
you make to Bokeh's Python code should pass both type checkers.

In addition, the type completeness of Bokeh's public API is measured with
``pyright --verifytypes``. Type completeness is the share of symbols exported
by Bokeh (functions, classes, methods, attributes, etc.) whose types are fully
known, i.e. declared with type annotations or unambiguously inferable, rather
than unknown or dependent on how a particular type checker infers them. Symbols
with incomplete types silently degrade type checking to dynamic typing in code
that uses Bokeh, and may be interpreted differently by different type checkers.
This check fails when the completeness score drops or the number of exported
symbols with unknown types increases compared to the baseline recorded in
:bokeh-tree:`tools/ci/verify_types.py`. When your changes
improve type completeness, raise the baseline in that file accordingly. To see
which symbols are incomplete, run ``pyright --verifytypes bokeh --ignoreexternal``.

**Standard terminal:**

.. code-block:: sh

    pixi run mypy
    pixi run pyright
    pixi run verify-types

**Inside a pixi shell:**

.. code-block:: sh

    mypy
    pyright
    python tools/ci/verify_types.py

.. _contributor_guide_testing_local_python:

Run Python tests
~~~~~~~~~~~~~~~~

Bokeh includes a number of tests that are focused on Bokeh's Python code.
These tests use `pytest`_ and are located in the :bokeh-tree:`tests` folder.

Whenever you work with Bokeh's Python code, you should run Bokeh's
:ref:`codebase <contributor_guide_testing_local_codebase>` and
:ref:`Python unit tests <contributor_guide_testing_local_python_unit>`. In case
your work also included changes to user interface elements, you should also run
Bokeh's :ref:`Python integration tests
<contributor_guide_testing_local_python_integration>`.

These are some command-line arguments for ``pytest`` that are helpful to know
when working with Bokeh's pytest-based tests:

* ``-k``: Provide a search string to filter for specific tests. See
  :ref:`Select specific tests <contributor_guide_testing_local_python_select>`.
* ``-m``: Select or deselect specific tests based on markers. See
  :ref:`Select specific tests <contributor_guide_testing_local_python_select>`.
* ``-n``: Distribute testing over several CPUs or cores. Provide a number to
  define the number of cores to use. Set to ``auto`` to use all available cores.
  For example: ``pytest -n 4 tests/codebase``. See `pytest-xdist`_.
* ``-v``: Run test with more verbose output.
* ``--no-js``: Skip any JavaScript code and only test Python code.

See the `pytest documentation`_ for more options. Note that any arguments appended
to ``pixi run <task>`` are automatically passed through to the underlying ``pytest`` command.

.. _contributor_guide_testing_local_python_unit:

Unit tests
    To run Bokeh's Python unit tests, execute the following command at the top
    level of the repository:

    **Standard terminal:**

    .. code-block:: sh

        pixi run test-py

    **Inside a pixi shell:**

    .. code-block:: sh

        pytest tests/unit

.. _contributor_guide_testing_local_python_coverage:

Code coverage (Python unit tests)
    To create a coverage report for Python unit tests, append the
    command-line option ``--cov=bokeh``:

    **Standard terminal:**

    .. code-block:: sh

        pixi run test-py --cov=bokeh

    **Inside a pixi shell:**

    .. code-block:: sh

        pytest tests/unit --cov=bokeh

    Coverage with Bokeh's Python unit tests should be around 90%. Coverage
    reports are only relevant for Python unit tests. There are no coverage
    reports for other Python tests or for any of the JavaScript code of BokehJS.

    You also have the option to add ``--cov=bokeh`` when running a specific
    subset of Python unit tests. This adds a coverage report to the test
    results. For example:

    **Standard terminal:**

    .. code-block:: sh

        pixi run pytest tests/unit/bokeh/test_objects.py --cov=bokeh --cov-report=html

    **Inside a pixi shell:**

    .. code-block:: sh

        pytest --cov=bokeh --cov-report=html tests/unit/bokeh/test_objects.py

    .. seealso::
        Coverage reports use the pytest plugin `pytest-cov`_. For more
        information, see the `documentation for pytest-cov`_.

.. _contributor_guide_testing_local_python_integration:

Cross integration tests
    There are some Python to JS interface tests where on Bokeh's side a Python
    code sample (a test case) is run, which produces JSON output with the
    serialized document. That JSON is then stored in the repository under
    ``tests/baselines/cross``. When adding a new test case, run:

    **Standard terminal:**

    .. code-block:: sh

        pixi run test-cross

    **Inside a pixi shell:**

    .. code-block:: sh

        pytest tests/test_cross.py

    and then commit any new baselines and re-run tests. Only committed
    baselines are considered by the test runner.

    .. warning::
        Cross tests are not supported on Windows and therefore skipped. Use Linux or
        macOS to add or refresh baseline images.

    Each test case must have a corresponding integration test in BokehJS,
    under ``bokehjs/test/integration/cross.ts``. These are equivalent to
    typical BokehJS' integration tests. However, it's recommended that
    image diff is skipped for tests that don't require inspection of
    visual aspects of the output. Note that skipping image capture
    doesn't disable generation of ``*.blf`` files.

    Note that cross test cases must be carefully designed so that BokehJS
    can run them producing consistent and repeatable output, especially
    when capturing images. As with other kinds of tests, it's permitted
    to use random data, because the test runner seeds Python's and numpy's
    random number generators. Follow BokehJS' guidelines for creating
    robust integration tests.

Defaults tests
    Bokeh replicates each Python model as an instance of the equivalent BokehJS
    class. Only properties that differ from their default get sent across, so
    BokehJS has to already know the same defaults to reconstruct models correctly.
    Whenever a model property is added or its default changes, regenerate the
    baseline both sides are checked against:

    **Standard terminal:**

    .. code-block:: sh

        pixi run test-defaults

    **Inside a pixi shell:**

    .. code-block:: sh

        pytest tests/test_defaults.py

    Then commit the updated ``defaults.json5`` file and re-run the test. Only
    committed baselines are considered by the test runner.

    .. seealso::
        There is an equivalent test that compares the models on the BokehJS side
        against the same baseline. For more information, see :ref:`Select specific
        BokehJS tests <contributor_guide_testing_local_javascript_selecting>`.

Run all available tests
    You can run all available Python tests by running the following command:

    **Standard terminal:**

    .. code-block:: sh

        pixi run test

    **Inside a pixi shell:**

    .. code-block:: sh

        pytest

.. _contributor_guide_testing_local_python_parallel:

Run unit tests in parallel
    To speed up the Python unit test suite, use the ``-n`` option to distribute tests
    across multiple CPU cores. Some examples are given below:

    **Standard terminal:**

    .. code-block:: sh

        pixi run test-py -n auto     # All physically available CPU cores
        pixi run test-py -n logical  # All physically available CPU cores
        pixi run test-py -n 4        # All physically available CPU cores

    **Inside a pixi shell:**

    .. code-block:: sh

        pytest tests/unit -n auto     # All physically available CPU cores
        pytest tests/unit -n logical  # All logical CPU cores
        pytest tests/unit -n 4        # 4 CPU cores

    .. seealso::
        Parallel test execution is provided by `pytest-xdist`_.

.. _contributor_guide_testing_local_python_select:

Select specific tests
    To test a subset of the Bokeh package, pass a path:

    **Standard terminal:**

    .. code-block:: sh

        pixi run pytest tests/unit/bokeh/models/

    **Inside a pixi shell:**

    .. code-block:: sh

        pytest tests/unit/bokeh/models/

    Similarly, you can run a specific test by passing a specific file:

    **Standard terminal:**

    .. code-block:: sh

        pixi run pytest tests/unit/bokeh/models/test_grids.py

    **Inside a pixi shell:**

    .. code-block:: sh

        pytest tests/unit/bokeh/models/test_grids.py

    Another way to select or deselect specific tests is to use markers.
    For tests that require sample data, use this marker:

    * ``sampledata``: a test that requires ``bokeh.sampledata`` to be downloaded

    For more information on setting your own markers, see
    `Working with custom markers`_ in the `pytest documentation`_. To learn more
    about pytest's various options to select specific tests, see
    `Specifying which tests to run`_.

.. seealso::
    For information on adding and updating Python tests, see
    :ref:`contributor_guide_writing_tests_python`.

.. _contributor_guide_testing_local_javascript:

Run JavaScript tests
~~~~~~~~~~~~~~~~~~~~

Most of the JavaScript-based tests for :term:`BokehJS` use a custom-made testing
framework with Playwright-managed Chromium. ``pixi run setup`` installs the
matching browser automatically after installing the JavaScript dependencies.
Run setup again after changes to the locked Playwright version.

Bokeh uses this browser by default. Set ``BOKEH_CHROME`` or pass
``--executable`` to select another Chrome or Chromium executable explicitly.
The minimum supported browser version is Chrome/Chromium 141. The locked
``playwright-core`` 1.56.1 package installs Chromium 141.0.7390.37 (Playwright
revision 1194). The visual baseline container retains Chrome 141.0.7390.54.

Local test runs keep Chromium's sandbox enabled. Ubuntu 23.10 and later use
AppArmor to restrict the unprivileged user namespaces that the sandbox requires,
except for executables with an AppArmor profile that allows them. Packaged
Google Chrome installs such a profile, but Playwright-managed Chromium doesn't,
so launching it fails with ``No usable sandbox!``. Allow user namespaces for the
managed browser with a profile like the following:

.. code-block:: sh

    sudo tee /etc/apparmor.d/bokeh-chromium <<'EOF'
    abi <abi/4.0>,
    include <tunables/global>
    profile bokeh-chromium /home/*/.cache/ms-playwright/chromium-*/chrome-linux/chrome flags=(unconfined) {
      userns,
    }
    EOF
    sudo apparmor_parser -r /etc/apparmor.d/bokeh-chromium

The wildcards keep the profile valid when Playwright updates its browser. Adjust
the path if you set ``PLAYWRIGHT_BROWSERS_PATH`` or use another executable; the
test runner prints the exact path when the sandbox fails to start. Tests run
without the sandbox when ``CI=true`` or ``BOKEH_IN_DOCKER=1`` is set.

When updating Playwright, check its bundled browser version with
``npx --no-install playwright-core install --dry-run chromium`` from ``bokehjs``.
Update both ``bokehjs/make/package.json`` and ``bokehjs/test/package.json`` and
regenerate ``bokehjs/package-lock.json``. Review ``supported_chromium_version``
in ``bokehjs/test/devtools/browser.ts`` and the minimum version above. Coordinate
visual renderer changes with ``CHROME_VERSION`` in
``bokehjs/test/baselines/Dockerfile`` and ``chrome_version`` in
``bokehjs/test/run-baseline-tests.mjs``; regenerate and review visual baselines
when changing that renderer.

.. _contributor_guide_testing_local_javascript_all:

Run all BokehJS tests
'''''''''''''''''''''

You can run a combination of the codebase, defaults, unit, and integration
test suites:

**Standard terminal (from the repository top level):**

.. code-block:: sh

    pixi run test-js

**Inside a pixi shell (from the ``bokehjs`` subdirectory):**

.. code-block:: sh

    node make test

.. _contributor_guide_testing_local_javascript_selecting:

Select specific BokehJS tests
'''''''''''''''''''''''''''''

You also have the option to run these test suites individually. The following commands
will automatically execute from the correct directory:

* **Codebase tests:** Checking file size limits

  * Standard (from repository root): ``pixi run test-js-codebase``
  * Shell (inside bokehjs): ``node make test:codebase``

* **Defaults tests:** Checking whether Python defaults match BokehJS defaults

  * Standard (from repository root): ``pixi run test-js-defaults``
  * Shell (inside bokehjs): ``node make test:defaults``

* **Unit tests:** Core unit tests for BokehJS

  * Standard (from repository root): ``pixi run test-js-unit``
  * Shell (inside bokehjs): ``node make test:unit``

* **Integration tests:** Visual integration tests comparing plots against baselines

  * Standard (from repository root): ``pixi run test-js-integration``
  * Shell (inside bokehjs): ``node make test:integration``

Screenshot comparisons use a conservative color-distance threshold
and ignore antialiasing differences. Tests require zero mismatched pixels by
default. Use ``it.allowing(n)`` only for a known rendering variation that still
exceeds that color tolerance, and explain the reason in a comment. The allowance
counts mismatched pixels. It does not change the color-distance threshold.
Layout baselines are compared separately.

To run visual integration tests against the canonical Linux baselines on any
platform with Docker, run these commands from the root of the source checkout:

.. code-block:: sh

    $ cd bokehjs
    $ node make baseline-test

New or updated baseline files are written directly into the current checkout.
The run exits with a failure when it creates or updates baselines because it
compares against the committed Git reference. After accepting reviewed
changes, subsequent runs automatically verify against the staged baselines, so
you can confirm that they are stable before committing.
Browser commands have deadlines. If Chrome stops responding, the test
controller reports the current test and relevant Chrome diagnostics, replaces
the browser, and retries the interrupted test up to two times. It then records
the failure and continues with the remaining tests. Test bodies have a
30-second deadline by default, increased to 120 seconds on Windows hosts. Set a
different default in seconds with ``--test-timeout``; use
``--test-timeout=0`` to disable test-body deadlines for an attended local run.
Browser startup and navigation retain their own deadlines, and CI jobs remain
bounded even when individual tests have a longer deadline.

The container shares the host IPC namespace to give Chrome sufficient shared
memory. On Windows hosts, including WSL, the wrapper also skips individual
tests known to crash Chrome under Docker Desktop while native Linux CI
continues to run the complete suite. Set
``BOKEHJS_BASELINE_INCLUDE_WINDOWS_UNSTABLE=1`` to include these tests when
investigating the container runtime.

On Linux, you can run the visual tests directly, without Docker or Podman, from
the ``bokehjs`` subdirectory:

.. code-block:: sh

    $ node make build
    $ BOKEH_CHROME=/path/to/chrome node make test:integration

Omit ``BOKEH_CHROME`` to use Playwright-managed Chromium. The native run reads
and writes ``bokehjs/test/baselines/linux`` and accepts the same ``-k``, ``-g``
and ``-f`` test filters as the containerized run. This is a convenient path for
fast iteration on Linux, but it is not the canonical baseline environment: the
host's browser, fonts, system libraries, and rendering stack can all affect
pixels. Confirm any new or updated baselines with ``node make baseline-test``
before accepting them.

To review the latest results with the same BokehJS report used by CI, start the
containerized review server:

.. code-block:: sh

    $ node make baseline-test:review

Open the URL printed by the command. The report shows failures by default.
Choose **All results** to see every recorded test, or filter by test name or
baseline filename.

Use **1:1** to view all images in a test at full size. Focus an image with
:kbd:`Tab`, then scroll with the arrow keys. Press :kbd:`Escape` to fit them again.
Expand **Text layout baseline** to inspect the recorded layout. When at least
one visible result has a layout change, use **Text layout diff** to switch
between side-by-side and unified views. Removed lines start with a minus sign
and added lines start with a plus sign.

The **Colors** menu offers red/green, blue/orange, and high-contrast palettes
for diffs and status badges. The browser remembers your palette and diff view.
You can review images and layouts without staging or accepting changes.

**Passed** badges mark successful tests. For completed older reports, a current
layout baseline with no recorded failure counts as a pass. **Skipped** tests
have neutral badges, and timeouts count as failures.

After reviewing the generated images,
pixel differences, selected references, and layout baselines, stage the
baseline changes for the current branch with:

.. code-block:: sh

    $ node make baseline-test:accept

The ``accept`` command only stages changed ``.blf`` and ``.png`` files under
``bokehjs/test/baselines/linux`` that exactly match the completed report. This
prevents candidates left by an earlier or broader run from being staged. It
does not create a commit.

Normal runs pull an immutable digest from Bokeh's public GHCR package.
Maintainers can publish a refreshed container with the manually dispatched
``BokehJS - Publish Baseline Image`` GitHub Actions workflow. The workflow
rebuilds the package layers without a cache, tests the local image before
publishing it, and records the resulting digest. Bump the image revision
whenever the versions or system packages in the container are refreshed, then
update ``bokehjs/test/baselines/canonical-image.txt`` in a
reviewed pull request. Set ``BOKEHJS_BASELINE_BUILD=1`` to build the Dockerfile
locally while preparing a new image. Set
``BOKEHJS_CONTAINER_ENGINE=podman`` when invoking any ``baseline-test`` task to
use Podman instead of Docker. On Apple Silicon, the image's canonical
``linux/amd64`` Chrome binary requires a Rosetta-enabled AppleHV Podman
machine; QEMU-only machines may abort while starting Chrome. Configure
``rosetta = true`` in the ``[machine]`` section of ``containers.conf`` before
creating the Podman machine.

The scheduled Chrome Beta workflow uses the same canonical image and replaces
only its Chrome for Testing archive. This keeps the OS packages, fonts, and
libraries fixed when comparing Beta rendering with the pinned-browser baselines.

Additionally, you can use search strings to select individual tests or groups
of tests. Use the ``-k`` argument to supply your search string. The search
string is case-sensitive. The BokehJS testing framework tries to match your
search string to the strings defined in the tests' ``describe()`` and
``it()`` functions. For example:

**Standard terminal:**

.. code-block:: sh

    pixi run test-js-integration -k "Legend"

**Inside a pixi shell (from the ``bokehjs`` subdirectory):**

.. code-block:: sh

    node make test:integration -k "Legend"

This will only run integration tests that contain the string "Legend".

To match test descriptions with a regular expression instead, use the ``-g``
(or ``--grep``) argument, e.g. ``-g "^Legend.*title"``.

You can also select unit and integration tests by the files they are defined
in. Use the ``-f`` (or ``--file``) argument to supply a file name or a glob
pattern. Paths are relative to the test suite's directory, e.g.
``bokehjs/test/unit`` for unit tests, and the file extension is optional. For
example:

.. code-block:: sh

    node make test:unit -f core/util/array
    node make test:unit -f "models/glyphs/*" -f core/util
    node make test:integration -f regressions -k "Legend"

Patterns follow rules similar to ``.gitignore`` files:

* ``*`` matches any characters except ``/``, ``**`` matches any characters
  including ``/``, ``?`` matches a single character except ``/``, ``[abc]``
  matches one of the listed characters, and ``{a,b}`` matches any of the
  comma-separated alternatives.
* A pattern without ``/`` matches file or directory names at any depth, e.g.
  ``-f "*arr*"`` selects ``core/util/array.ts``, ``core/util/ndarray.ts``, etc.
* A pattern with ``/`` is anchored at the root of the test suite, e.g.
  ``-f core/util/array`` selects only ``bokehjs/test/unit/core/util/array.ts``.
* A pattern that names a directory selects all files under it, e.g.
  ``-f core/util``.
* Paths like ``test/unit/core/util/array.ts`` or
  ``bokehjs/test/unit/core/util/array.ts`` are accepted as well, so you can
  use paths completed by your shell.

Quote patterns containing ``*``, ``?``, ``[`` or ``{``, so that your shell
doesn't expand them. A pattern that doesn't match any test files is an error.

When an argument is used multiple times, a test is selected if it matches
any of the values, e.g. ``-f A -f B`` selects tests from either ``A`` or ``B``.
The same applies to ``-k`` and ``-g``. When different arguments are
combined, a test must match all of them, e.g. ``-f A -k "Legend"`` selects
tests from ``A`` that contain the string "Legend".

.. note::
    BokehJS Unit and integration tests require a recent version of Chrome or
    Chromium. The BokehJS testing framework starts the browser automatically
    with the right settings to produce consistent test results.

.. _contributor_guide_testing_local_javascript_devtools:

Testing with devtools server
''''''''''''''''''''''''''''

In addition to running BokehJS tests from the command-line, you can also use
the BokehJS devtools server. This system requires the Chrome web browser to be
available on your system. Use the BokehJS devtools server to run tests and
review the visual tests' output.

First, build the library and test bundles. Inside a Pixi shell, from the
``bokehjs`` subdirectory, run:

.. code-block:: sh

    node make build

Starting the devtools server does not build the tests. After changing tests,
run ``node make test:build`` to rebuild their bundles. Missing bundles cause
404 responses for URLs such as ``/static/test/integration.js``, followed by
``Tests is not defined`` in the browser console.

Then start the devtools server.

**Standard terminal:**

.. code-block:: sh

    pixi run devtools-server

**Inside a pixi shell (from the ``bokehjs`` subdirectory):**

.. code-block:: sh

    node test/devtools server

This will output ``listening on 127.0.0.1:5777``. You can now use the devtools server for the following operations:

.. _contributor_guide_testing_local_javascript_devtools_endpoints:

Inspecting visual test results
    After running integration tests, you can use the devtools server to
    compare your local results with the baseline images. Open the displayed
    server URL (usually ``127.0.0.1:5777``) in the Chrome web browser and append
    ``/integration/report``. This will open a comparison view of any tests where
    your locally rendered plot is different from the baseline file. For example:

    .. image:: /_images/bokehjs_devtools_report.png
        :class: image-border
        :alt: Screenshot of devtool displaying a locally rendered image, an
            image diff and a baseline image.

Initiate test runs
    You can also use the devtools server to initiate test runs. You have two
    options:

    * Run tests from a JavaScript console
        Open one of these three endpoints in your web browser:

        * ``/unit``
        * ``/defaults``
        * ``/integration``

        This loads BokehJS and the tests. To run the tests, issue
        ``Tests.run_all()`` in Chrome's JavaScript console. This allows
        you to set breakpoints before running code. You can also pass a
        search string, list of strings, or regular expression as the function's
        ``query`` parameter to only run specific tests. For example:

        .. code-block:: TypeScript

            Tests.run_all(query=/[Ll]egend/);

    * Use endpoint to run tests
        Initiate test runs by accessing one of the following endpoints with your
        browser:

        * ``/unit/run``
        * ``/defaults/run``
        * ``/integration/run``

        .. image:: /_images/bokehjs_devtools_test_run.png
            :class: image-border
            :alt: Screenshot of devtool displaying various plots as a result of
                running integration tests.

To only run specific tests, append ``k``, ``g`` or ``f`` query parameters
to the URL. They work the same way as the ``-k``, ``-g`` and ``-f`` command
line arguments, including when combined or used multiple times. For example,
``/unit/run?f=core/util/array&k=linspace`` runs tests from
``bokehjs/test/unit/core/util/array.ts`` that contain the string "linspace".
Errors, like a file pattern that doesn't match any test files, are reported in
the browser's console.

To only run or view tests for a specific platform, append either
``platform=linux``, ``platform=macos``, or ``platform=windows`` to the URL.

For information on adding and updating BokehJS tests, see
:ref:`contributor_guide_writing_tests_bokehjs`.

.. note::
    In most cases, the results of running tests locally with the regular Chrome
    GUI are the same as running them in :ref:`Bokeh's CI
    <contributor_guide_testing_ci>` which uses a headless version of Chrome.
    However, there are rare cases where headless and GUI Chrome generate
    different results. In this situation, you can't use the GUI - instead, you
    need to debug BokehJS' code directly in the headless browser. See
    :ref:`contributor_guide_debug_headless` for more information.

.. _contributor_guide_testing_local_examples:

Run examples tests
~~~~~~~~~~~~~~~~~~

In addition to Bokeh's Python- and JavaScript-focused tests, Bokeh uses a suite
of examples tests. This suite runs a selection of the examples in the Bokeh
repository to check whether each of the examples builds without generating
errors. Running these tests also generates a report with screenshots of those
plots.

The examples tests use a topics testing framework, including a custom
configuration of Chrome. Therefore, it is **recommended not to run those
tests locally**. Instead, :ref:`Bokeh's CI <contributor_guide_testing_ci>` runs
all examples tests once you :ref:`create a Pull Request
<contributor_guide_pull_requests>`.

To run the examples tests locally, you first need to start a customized headless
version of Chrome in the background.

**Standard terminal:**

.. code-block:: sh

    pixi run devtools-headless

**Inside a pixi shell (from the ``bokehjs`` subdirectory):**

.. code-block:: sh

    node make test:run:headless

This starts a headless Chrome tool. Next, open a second terminal and run the
tests:

**Standard terminal:**

.. code-block:: sh

    pixi run test-examples

**Inside a pixi shell:**

.. code-block:: sh

    pytest tests/test_examples.py

When running the tests, pytest also generates a report with screenshots of the
visual output of each of the examples. These screenshots are available in
``examples-report.html``. This file is located in the same directory that you
ran the tests from:

.. image:: /_images/examples_test_report.png
    :class: image-border
    :alt: Screenshot of a browser window displaying an examples test report
        consisting of various plots.

.. note::
    The examples tests don't analyze the generated screenshots and therefore
    won't fail based on the visual output. You need to inspect the test report
    manually.

In addition, the examples tests generate a log file called ``examples.log``
in the same directory.

.. _contributor_guide_testing_ci:

Continuous Integration (CI)
---------------------------

Every time you start a :ref:`Pull Request <contributor_guide_pull_requests>` or
add new commits to an existing Pull Request branch on Bokeh's GitHub repository,
`Bokeh's Continuous Integration (CI) <GithubCI_>`_ will run all available tests
on your branch.

You can see the list of all current and previous CI runs at this URL:
https://github.com/bokeh/bokeh/actions

.. _contributor_guide_testing_ci_environments:

Pixi environments
~~~~~~~~~~~~~~~~~

Bokeh's CI runs tests on Linux, macOS, and Windows. It also runs tests with
different versions of Python. The environments are assembled from features in
``pixi.toml``. Exact package versions for every supported platform are recorded
in ``pixi.lock``.

When adding or changing a dependency, update ``pixi.toml``, run
``pixi lock``, and commit both files. Use
``pixi run --locked -e <environment>`` to run a command in a particular CI
environment, such as ``test-py313``, ``minimal``, or ``core-py315``.
Core-dependency environments are available for each supported Python version:
``core-py313``, ``core-py314``, and ``core-py315``.
Documentation builds use ``docs-py313`` and ``docs-py315``, sharing their
documentation dependencies with the release-build environment.

CI Workflows
~~~~~~~~~~~~

Bokeh uses multiple CI workflows to balance speed and coverage:

**Standard CI (bokeh-ci.yml)**
    Runs on every push and pull request for fast feedback. Tests critical
    cross-platform functionality while keeping CI times manageable.

    - **Coverage**: 11 jobs total
    - **Unit tests**: Latest Python (3.14) on all platforms (Ubuntu, macOS, Windows)
    - **Codebase checks**: All platforms with Python 3.13
    - **Other tests**: Linux only (examples, minimal-deps, core-deps, documentation)
    - **Core dependencies**: Python 3.13 and 3.15 on Linux
    - **Documentation**: Python 3.15 on Linux, HTML only
    - **Features**: Cancel-in-progress enabled for faster iteration

**Full CI (bokeh-ci-full.yml)**
    Runs daily at 2 AM UTC and can be manually triggered by maintainers.
    Expands platform and Python version coverage beyond standard CI.

    - **Coverage**: 29 jobs total
    - **Platforms**: Ubuntu 24.04, macOS latest, Windows latest
    - **Python versions**: 3.13 and 3.14. Core-dependency tests also cover 3.15
    - **Core dependencies**: Python 3.13 through 3.15 on all platforms
    - **Documentation**: Python 3.13 and 3.15 on Linux. Python 3.15 on macOS and Windows.
      Includes the :ref:`Markdown pages and llms.txt <contributor_guide_documentation_markdown>`

    **To manually trigger the full workflow:**

    Via GitHub Web UI:

    1. Go to the `Actions tab <https://github.com/bokeh/bokeh/actions>`_
    2. Select "Bokeh-CI-Full" from the workflow list
    3. Click "Run workflow" (top right)
    4. Select the branch to test
    5. Optionally provide a reason for the manual run
    6. Click "Run workflow" to start

    Via GitHub CLI:

    .. code-block:: sh

        # Trigger on a specific branch
        gh workflow run bokeh-ci-full.yml --ref branch-name

        # Trigger on a PR's branch
        gh workflow run bokeh-ci-full.yml --ref $(gh pr view PR_NUMBER --json headRefName --jq .headRefName)

        # With a custom reason
        gh workflow run bokeh-ci-full.yml --ref branch-name -f reason="Testing before release"

    Manual triggers are useful before major releases, after dependency updates,
    or when investigating platform-specific bugs.

Etiquette
~~~~~~~~~

CI services provide finite free build workers to Open Source projects. Please
group your commits into meaningful chunks of work before pushing to GitHub
instead of pushing every commit individually. This will help you be considerate
of others who require access to these limited resources.

.. _Ruff: https://github.com/astral-sh/ruff
.. _mypy: https://mypy.readthedocs.io
.. _pyright: https://microsoft.github.io/pyright
.. _pytest: https://pytest.org/
.. _pytest-xdist: https://github.com/pytest-dev/pytest-xdist
.. _Chromium: https://www.chromium.org/Home
.. _pytest-cov: https://github.com/pytest-dev/pytest-cov
.. _Specifying which tests to run: https://docs.pytest.org/en/latest/how-to/usage.html#specifying-which-tests-to-run
.. _documentation for pytest-cov: https://pytest-cov.readthedocs.io/en/latest/
.. _GithubCI: https://github.com/bokeh/bokeh/actions
.. _Working with custom markers: http://pytest.org/latest/example/markers.html#working-with-custom-markers
.. _pytest documentation: https://docs.pytest.org
.. _Release Management: https://github.com/bokeh/bokeh/wiki/BEP-2:-Release-Management
