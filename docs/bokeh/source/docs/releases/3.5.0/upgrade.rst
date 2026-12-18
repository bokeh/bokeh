Upgrade Python environments to 3.10 or newer
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

References: `#13634 <https://github.com/bokeh/bokeh/pull/13634>`__

Bokeh 3.5 requires Python 3.10 or newer. Update Python 3.9 environments,
CI matrices, and deployment images before upgrading Bokeh. For example,
change a Python 3.9 CI job to Python 3.10 or another version supported by
your target Bokeh release.

If an environment must remain on Python 3.9, constrain Bokeh to ``<3.5``
in its dependency specification instead.
