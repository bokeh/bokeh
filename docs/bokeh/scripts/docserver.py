# -----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
# -----------------------------------------------------------------------------
""" Basic webserver for developing Bokeh documentation locally.

Executing this script will automatically open a browser tab to the locally
built documentation index page.

This script can be run manually:

    python scripts/docserver.py

or more commonly via executing ``make serve`` in this directory. It is possible
to combine this usage with other make targets in a single invocation, e.g.

    make clean html serve

will clean any previous docs output, build all the documentation from scratch,
and then run this script to serve and display the results.

For more information about building Bokeh's documentation, see the Developer's
Guide:

    https://docs.bokeh.org/en/latest/docs/dev_guide.html

"""

import re
import threading
import time
import webbrowser
from pathlib import Path

import flask
from flask import redirect
from tornado.httpserver import HTTPServer
from tornado.ioloop import IOLoop
from tornado.wsgi import WSGIContainer

IOLOOP = None
HOST = "localhost"
PORT = 5009
VISIT_URL = f"http://{HOST}:{PORT}/en/latest/index.html"
SPHINX_TOP = Path(__file__).resolve().parents[1]

app = flask.Flask(__name__, static_folder="/unused")


@app.route("/")
def root():
    return redirect("en/latest/index.html")


@app.route("/switcher.json")
@app.route("/en/switcher.json")
def switcher():
    return flask.send_from_directory(SPHINX_TOP, "switcher.json")


@app.route("/en/latest/<path:filename>")
def docs(filename):
    if filename.endswith("/"):
        filename += "index.html"
    return flask.send_from_directory(SPHINX_TOP / "build" / "html", filename)


@app.route("/migration-guide/", defaults={"filename": ""})
@app.route("/migration-guide/<path:filename>")
def migration_guide(filename):
    if not filename or filename.endswith("/"):
        filename += "index.html"
    elif re.fullmatch(r"\d+\.\d+", filename):
        return redirect(flask.request.path + "/")
    return flask.send_from_directory(SPHINX_TOP / "build" / "migration-guide", filename)


@app.route("/releases/", defaults={"series": ""})
@app.route("/releases/<path:series>")
def release_pages(series):
    if not series:
        return redirect("/en/latest/docs/releases.html")
    if series.rstrip("/") == "archive":
        return redirect("/en/latest/docs/releases/archive.html")
    return redirect(f"/en/latest/docs/releases/{series.rstrip('/')}/index.html")


def open_browser():
    webbrowser.open(VISIT_URL, new=2)


def serve_http():
    global IOLOOP
    IOLOOP = IOLoop().current()
    http_server = HTTPServer(WSGIContainer(app))
    http_server.listen(PORT)
    IOLOOP.start()


if __name__ == "__main__":
    print(f"\nStarting Bokeh plot server on port {PORT}...")
    print(f"Visit {VISIT_URL} to see plots\n")

    server = threading.Thread(target=serve_http)
    server.start()

    time.sleep(0.5)

    browser = threading.Thread(target=open_browser)
    browser.start()

    try:
        input("Press <ENTER> to exit...\n")
    except KeyboardInterrupt:
        pass

    IOLOOP.add_callback(IOLOOP.stop)  # type: ignore
    server.join()
    browser.join()

    print("Server shut down.")
