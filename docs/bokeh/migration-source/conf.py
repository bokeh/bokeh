""" Sphinx configuration for the standalone Bokeh migration guide. """

import json
import re
from datetime import date
from pathlib import Path

project = "Bokeh migration guide"
copyright = f"©{date.today().year} Bokeh Contributors."
html_theme = "pydata_sphinx_theme"
html_baseurl = "https://docs.bokeh.org/migration-guide/"
main_docs = Path(__file__).resolve().parents[1] / "source"
templates_path = [str(main_docs / "_templates"), "_templates"]
html_static_path = [str(main_docs / "_static")]
html_js_files = ["github-hovercards.js"]
html_css_files = ["custom.css"]
html_context = {"default_mode": "light", "bokeh_home_url": "/en/latest/index.html"}
html_sidebars = {"**": ["search-field.html", "migration-nav.html"]}
current_docs = json.loads((main_docs.parent / "switcher.json").read_text())[0]["version"]
html_theme_options = {
    "external_links": [
        {"name": "First steps", "url": "/en/latest/docs/first_steps.html"},
        {"name": "User guide", "url": "/en/latest/docs/user_guide.html"},
        {"name": "Gallery", "url": "/en/latest/docs/gallery.html"},
        {"name": "Reference", "url": "/en/latest/docs/reference.html"},
        {"name": "Contribute", "url": "/en/latest/docs/dev_guide.html"},
        {"name": "Releases", "url": "/en/latest/docs/releases.html"},
        {"name": "Tutorial", "url": "https://github.com/bokeh/tutorial/"},
        {"name": "Community", "url": "https://discourse.bokeh.org"},
    ],
    "github_url": "https://github.com/bokeh/bokeh",
    "navbar_align": "left",
    "navbar_center": ["migration-navbar.html"],
    "navbar_end": ["navbar-icon-links"],
    "navbar_start": ["navbar-logo", "version-switcher"],
    "switcher": {"json_url": "/switcher.json", "version_match": current_docs},
    "pygments_light_style": "xcode",
    "show_toc_level": 1,
    "header_links_before_dropdown": 8,
}
extensions = ["sphinx_copybutton"]


def migration_navigation(app, pagename, templatename, context, doctree):
    groups = {}
    for docname in app.env.found_docs:
        match = re.fullmatch(r"(\d+)\.(\d+)/index", docname)
        if match is not None:
            major, minor = map(int, match.groups())
            groups.setdefault(major, []).append((minor, docname))
    context["migration_groups"] = [
        (major, sorted(entries, reverse=True)) for major, entries in sorted(groups.items(), reverse=True)
    ]
    context["migration_current_major"] = pagename.split(".")[0] if "/" in pagename else str(max(groups, default=0))


def setup(app):
    app.connect("html-page-context", migration_navigation)
