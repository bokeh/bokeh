import fs from "node:fs"
import {join, normalize} from "node:path"

import chalk from "chalk"

const {max, round} = Math

const build_dir = normalize(`${import.meta.dirname}/../..`) // build/test/codebase -> build

const LIMITS = new Map([
  // ES2024
  ["js/bokeh.min.js",                2000],
  ["js/bokeh-widgets.min.js",         600],
  ["js/bokeh-tables.min.js",          500],
  ["js/bokeh-api.min.js",             150],
  ["js/bokeh-gl.min.js",              270],
  ["js/bokeh-mathjax.min.js",        1800],
  ["js/bokeh-embed-bootstrap.min.js",   3],
])

const n = max(...[...LIMITS.keys()].map((l) => l.length))
const k = max(...[...LIMITS.values()].map((s) => `${s}`.length))

function pad(value: unknown): string {
  const str = `${value}`
  const pre = " ".repeat(k - str.length)
  return `${pre}${str}`
}

let failures = 0
for (const [filename, limit] of LIMITS) {
  const path = join(build_dir, filename)
  const stats = fs.existsSync(path) ? fs.statSync(path) : null

  const ok = stats != null && stats.size <= limit*1024
  if (!ok) {
    failures++
  }
  const prefix = ok ? chalk.green("\u2713") : chalk.red("\u2717")
  const op = ok ? "<=" : "> "
  const padding = " ".repeat(n - filename.length + 1)
  const size = stats != null ? round(stats.size/1024) : "???"

  console.log(` ${prefix} ${chalk.gray(filename)}${padding}${chalk.magenta(pad(size))} kB ${op} ${pad(limit)} kB`)
}

process.exit(failures == 0 ? 0 : 1)
