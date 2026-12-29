import fs from "node:fs"
import {spawn} from "node:child_process"
import {join, resolve, dirname} from "node:path"

import yargs from "yargs"
import express from "express"
import cors from "cors"
import {rateLimit} from "express-rate-limit"
import nunjucks from "nunjucks"
import {structuredPatch} from "diff"
import type {StructuredPatch, StructuredPatchHunk} from "diff"

import * as sys from "./sys.js"

const {max} = Math

const app = express()

nunjucks.configure(".", {
  autoescape: true,
  express: app,
  noCache: true,
})

app.use(cors())
app.use("/static", express.static("build/"))
app.use("/assets", express.static("test/assets/"))
app.use("/cases", express.static("../tests/baselines/cross/"))

// Light rate limiting of dynamic routes, which e.g. access the file system. Static
// files are served above, so they aren't limited. This is a local development
// server, so the limit is generous (e.g. the report page may be reloaded often).
app.use(rateLimit({
  windowMs: 60*1000,
  limit: 1000,
  standardHeaders: "draft-8",
  legacyHeaders: false,
}))

const js_path = (name: string, dev: boolean = true): string => {
  const min = dev ? "" : ".min"
  return `/static/js/${name}${min}.js`
}

const test = (main: string, title: string) => {
  return (run: boolean = false) => {
    return (req: express.Request, res: express.Response) => {
      const dev = req.query.dev !== "false"
      const js = (name: string) => js_path(name, dev)
      res.render("test/devtools/test.html", {main, title, run, js})
    }
  }
}

type Base64 = string
type ReportStatus = {
  success?: boolean
  failure?: boolean
  timeout?: boolean
  skipped?: boolean
  file?: string
  baseline_name?: string
  baseline?: string
  existing_blf?: string
  image?: Base64
  image_diff?: Base64
  reference?: Base64
}
type Report = {
  completed: boolean
  running: boolean
  progress: {finished: number, selected: number}
  reference: string
  baseline_names: string[]
  results: [string[], ReportStatus][]
  metrics: {[key: string]: number[]}
}

type LayoutDiffCell = {number: number, text: string, changed: boolean, no_newline?: boolean}
type LayoutDiffRow = {left?: LayoutDiffCell, right?: LayoutDiffCell}
type LayoutDiffHunk = StructuredPatchHunk & {rows: LayoutDiffRow[]}

function layout_diff(existing: string, proposed: string): Omit<StructuredPatch, "hunks"> & {hunks: LayoutDiffHunk[]} {
  const patch = structuredPatch("Existing reference", "Proposed reference", existing, proposed, undefined, undefined, {context: 3})
  const hunks = patch.hunks.map((hunk): LayoutDiffHunk => {
    const rows: LayoutDiffRow[] = []
    let old_number = hunk.oldStart
    let new_number = hunk.newStart
    let removed: LayoutDiffCell[] = []
    let added: LayoutDiffCell[] = []
    let previous: LayoutDiffCell[] = []

    function flush(): void {
      for (let i = 0, n = max(removed.length, added.length); i < n; i++) {
        rows.push({left: removed[i], right: added[i]})
      }
      removed = []
      added = []
    }

    for (const line of hunk.lines) {
      const text = line.slice(1)
      if (line.startsWith(" ")) {
        flush()
        const left = {number: old_number++, text, changed: false}
        const right = {number: new_number++, text, changed: false}
        rows.push({left, right})
        previous = [left, right]
      } else if (line.startsWith("-")) {
        const cell = {number: old_number++, text, changed: true}
        removed.push(cell)
        previous = [cell]
      } else if (line.startsWith("+")) {
        const cell = {number: new_number++, text, changed: true}
        added.push(cell)
        previous = [cell]
      } else if (line.startsWith("\\")) {
        for (const cell of previous) {
          cell.no_newline = true
        }
      }
    }
    flush()
    return {...hunk, rows}
  })
  return {...patch, hunks}
}

/**
 * Express 4 ignores promises returned by handlers, so pass rejections to `next()`.
 */
function async_handler(fn: (req: express.Request, res: express.Response) => Promise<void>): express.RequestHandler {
  return (req, res, next) => {
    fn(req, res).catch(next)
  }
}

type ReportRecord =
  {type: "start", reference: string, baseline_names: string[], selected: number} |
  {type: "result", descriptions: string[], status: ReportStatus} |
  {type: "end", metrics: {[key: string]: number[]}}

/**
 * Parse `report.jsonl`. Its last line may be partially written if tests are still running.
 */
function parse_report(jsonl: string): Report {
  const lines = jsonl.split("\n").filter((line) => line.length != 0)
  const records: ReportRecord[] = []
  for (const [i, line] of lines.entries()) {
    try {
      records.push(JSON.parse(line) as ReportRecord)
    } catch (error) {
      if (i != lines.length - 1) {
        throw error
      }
    }
  }
  const start = records[0] as ReportRecord | undefined
  if (start?.type != "start") {
    throw new Error("invalid report")
  }
  const results: [string[], ReportStatus][] = []
  let end: (ReportRecord & {type: "end"}) | null = null
  for (const record of records) {
    if (record.type == "result") {
      results.push([record.descriptions, record.status])
    } else if (record.type == "end") {
      end = record
    }
  }
  const completed = end != null
  return {
    completed,
    running: !completed,
    progress: {finished: results.length, selected: start.selected},
    reference: start.reference,
    baseline_names: start.baseline_names,
    results,
    metrics: end?.metrics ?? {},
  }
}

function using_report(fn: (report: Report, platform: string, req: express.Request, res: express.Response) => void) {
  return async_handler(async (req: express.Request, res: express.Response) => {
    const platform = typeof req.query.platform === "string" ? req.query.platform : sys.platform
    switch (platform) {
      case "linux":
      case "macos":
      case "windows": {
        const report_path = join("test", "baselines", platform, "report.jsonl")
        try {
          const jsonl = await fs.promises.readFile(report_path, {encoding: "utf-8"})
          fn(parse_report(jsonl), platform, req, res)
        } catch {
          res.status(404).send("Report unavailable")
        }
        break
      }
      default: {
        res.status(404).send("Invalid platform specifier")
      }
    }
  })
}

app.get("/", (_req, res) => {
  res.render("test/devtools/server_home.html")
})

const unit = test("unit.js", "Unit Tests")
const defaults = test("defaults.js", "Defaults Tests")
const integration = test("integration.js", "Integration Tests")

app.get("/unit", unit())
app.get("/defaults", defaults())
app.get("/integration", integration())

app.get("/unit/run", unit(true))
app.get("/defaults/run", defaults(true))
app.get("/integration/run", integration(true))

app.get("/integration/report", using_report(({results, reference, completed, running, progress}, platform, req, res) => {
  const full = req.query.full == ""
  const total = results.length
  const failures = results.filter(([, status]) => status.failure === true || status.timeout === true).length
  res.render("test/devtools/report.html", {
    title: "BokehJS baseline review", results, full, platform, reference, completed, running, progress, total, failures, layout_diff,
  })
}))

app.get("/integration/metrics", using_report(({metrics}, _platform, _, res) => {
  res.render("test/devtools/metrics.html", {title: "Integration Tests Metrics", metrics, js: js_path})
}))

app.post("/ajax/dummy_data", (_req, res) => {
  res.setHeader("Content-Type", "application/json")
  res.end(JSON.stringify({x: [0, 1, 2], y: [1, 2, 3], radius: [0.5, 0.7, 1.1], color: ["red", "green", "blue"]}))
})

app.get("/examples", async_handler(async (_req, res) => {
  const dir = await fs.promises.opendir("examples")
  const entries = []
  for await (const dirent of dir) {
    if (!dirent.isDirectory()) {
      continue
    }
    const {name} = dirent
    if (name.startsWith(".") || name.startsWith("_")) {
      continue
    }
    entries.push(name)
  }
  entries.sort()
  res.render("test/devtools/examples.html", {entries})
}))

app.get("/examples/:name", async_handler(async (req, res) => {
  const {name} = req.params
  const template = join("examples", name, `${name}.html`)
  try {
    const stat = await fs.promises.stat(template)
    if (stat.isFile()) {
      res.render(template)
      return
    }
  } catch {}
  res.status(404).send("No such example")
}))

type Resources = "server" | "cdn"
type BuildOptions = {dev?: boolean, resources?: Resources}

async function build_example(path: string, options: BuildOptions = {}): Promise<string | null> {
  const code = `\
__file__ = r"${path}"

import random
random.seed(1)

import numpy as np
np.random.seed(1)

import warnings
warnings.filterwarnings("ignore", ".*", UserWarning, "matplotlib.font_manager")

with open(__file__, "rb") as example:
    exec(compile(example.read(), __file__, "exec"))
`

  const env = {
    ...process.env,
    BOKEH_DEV: (options.dev ?? true) ? "true" : "false",
    BOKEH_RESOURCES: options.resources ?? "server",
    BOKEH_BROWSER: "none",
    BOKEH_DEFAULT_SERVER_HOST: host,
    BOKEH_DEFAULT_SERVER_PORT: `${port}`,
  }

  const cwd = dirname(path)

  console.log(`Building ${path}`)
  const proc = spawn("python", ["-c", code], {stdio: "pipe", env, cwd, timeout: 10000})

  let output = ""
  proc.stdout.on("data", (data) => {
    output += `${data}`
  })
  proc.stderr.on("data", (data) => {
    output += `${data}`
  })

  return new Promise((resolve, reject) => {
    proc.on("error", reject)
    proc.on("exit", (code, signal) => {
      if (code === 0 && signal == null) {
        if (output.trim().length != 0) {
          console.log(output)
        }
        resolve(null)
      } else {
        let text = `Process exited with code ${code ?? 0}`
        if (signal != null) {
          text += ` and signal ${signal}`
        }
        if (output.trim().length != 0) {
          text += `:\n\n${output}`
        }
        resolve(text)
      }
    })
  })
}

app.get("/bokeh/examples/:path(*)", async_handler(async (req, res) => {
  const {path} = req.params

  function not_found(): void {
    res.status(404).send("No such example")
  }

  if (path.includes(".")) {
    not_found()
    return
  }

  const examples_dir = resolve("../examples")

  const dir_path = join(examples_dir, path)
  if (fs.existsSync(dir_path) && fs.statSync(dir_path).isDirectory()) {
    if (!path.endsWith("/") && path.length != 0) {
      res.redirect(`/bokeh/examples/${path}/`)
      return
    }

    console.log(`Listing ${dir_path}`)
    const entries = fs.readdirSync(dir_path, {encoding: "utf-8"})

    const dirs = []
    const files = []
    for (const entry of entries) {
      const entry_path = join(dir_path, entry)
      const stat = fs.statSync(entry_path)
      if (stat.isDirectory()) {
        dirs.push(entry)
      } else if (stat.isFile() && entry.endsWith(".py")) {
        files.push(entry.replace(/\.py$/, ""))
      }
    }

    res.status(200).render("test/devtools/bokeh_examples.html", {directory: dir_path, dirs, files})
    return
  }

  const py_path = join(examples_dir, `${path}.py`)
  if (!(fs.existsSync(py_path) && fs.statSync(py_path).isFile())) {
    not_found()
    return
  }

  const dev = (() => {
    if ("dev" in req.query) {
      return req.query.dev !== "false"
    } else {
      return argv.dev
    }
  })()

  const error = await build_example(py_path, {dev, resources: argv.resources as Resources})
  if (error != null) {
    res.status(200).render("test/devtools/bokeh_example.html", {title: py_path, contents: error})
    return
  }

  const html_path = join(examples_dir, `${path}.html`)
  if (!(fs.existsSync(html_path) && fs.statSync(html_path).isFile())) {
    not_found()
    return
  }

  const html = await fs.promises.readFile(html_path, {encoding: "utf-8"})
  res.status(200).send(html)
}))

process.once("SIGTERM", () => {
  process.exit(0)
})

const argv = yargs(process.argv.slice(2)).options({
  host: {type: "string", default: "127.0.0.1"},
  port: {type: "number", default: 5777},
  dev: {type: "boolean", default: true},
  resources: {type: "string", choices: ["server", "cdn"] as const, default: "server"},
}).parseSync()

const {host, port} = argv
const server = app.listen(port, host)

server.on("listening", () => {
  console.log(`listening on http://${host}:${port}`)
  process.send?.("ready")
})
server.on("error", (error) => {
  console.log(`unable to listen on ${host}:${port}\n  ${error}`)
  process.exit(1)
})
