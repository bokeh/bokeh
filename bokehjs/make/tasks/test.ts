import type {ChildProcess} from "node:child_process"
import {spawn} from "node:child_process"
import {join, basename, extname, dirname} from "node:path"
import fs from "node:fs"
import os from "node:os"

import chalk from "chalk"
import {glob} from "glob"

import {argv} from "../args.js"
import {task, task2, success, passthrough, BuildError} from "../task.js"
import * as paths from "../paths.js"
import {order_by_imports} from "../utilities.js"
import {platform, find_port, retry, terminate, keep_alive} from "./_util.js"
import {compile_typescript} from "./_util.js"
import {start_server as start_js_server} from "./server.js"
import {build_frameworks} from "./frameworks.js"

import {Linker} from "#compiler/linker.js"
import * as preludes from "#compiler/prelude.js"

function node(files: string[], extra_env: NodeJS.ProcessEnv = {}): Promise<void> {
  const env = {
    ...process.env,
    NODE_PATH: paths.build_dir.lib,
    ...extra_env,
  }

  const proc = spawn(process.execPath, files, {stdio: "inherit", env})
  terminate(proc)

  return new Promise((resolve, reject) => {
    proc.on("error", reject)
    proc.on("exit", (code, signal) => {
      if (code === 0) {
        resolve()
      } else {
        const comment = signal === "SIGINT" || code === 130 ? "interrupted" : "failed"
        reject(new BuildError("node", `tests ${comment}`))
      }
    })
  })
}

task("test:framework:compile", async () => {
  compile_typescript("./test/framework/tsconfig.json")
})

task("test:codebase:compile", async () => {
  compile_typescript("./test/codebase/tsconfig.json")
})

task("test:devtools", async () => {
  compile_typescript("./test/devtools/tsconfig.json")
  await node(["--test", "./test/devtools/_build/image.test.js", "./test/devtools/_build/browser-executable.test.js", "./test/devtools/_build/report.test.js"], {
    BOKEH_TEST_CHROMIUM: await chromium_executable(),
  })
})

task("test:make", async () => {
  await node(["--test", "./make/_build/make/task.test.js", "./make/_build/make/utilities.test.js", "./make/_build/make/esm_to_cjs.test.js", "./make/_build/make/graph.test.js", "./make/_build/make/linker.test.js", "./make/_build/make/source_map.test.js", "./make/_build/make/strip.test.js"])
})

task("test:codebase", ["test:codebase:compile", "test:devtools", "test:make"], async () => {
  await node(["./build/test/codebase/index.js"])
})

const windows_test_timeout = 120

function test_timeout(): number | undefined {
  return argv.testTimeout ?? (platform == "windows" ? windows_test_timeout : undefined)
}

async function chrome(): Promise<string> {
  const bokeh_chrome = process.env.BOKEH_CHROME
  if (bokeh_chrome !== undefined) {
    if (fs.existsSync(bokeh_chrome)) {
      return bokeh_chrome
    } else {
      throw new BuildError("headless", `can't find BOKEH_CHROME=${bokeh_chrome}`)
    }
  }
  const {chromium} = await import("playwright-core")
  const executable = chromium.executablePath()
  if (!fs.existsSync(executable)) {
    throw new BuildError("headless", `managed Chromium not found at ${executable}. Run pixi run setup from the repository root, or npx --no-install playwright-core install --no-shell chromium from bokehjs.`)
  }
  return executable
}

async function chromium_executable(): Promise<string> {
  return argv.executable ?? chrome()
}

const devtools_host = argv.host

type HeadlessProcess = {
  process: ChildProcess
  stderr: () => string
}

const expected_browser_exits = new WeakSet<ChildProcess>()

function format_chrome_stderr(stderr: string): string {
  const lines = stderr.trim().split("\n")
  const routine_noise = [
    "ERROR:dbus/",
    "ERROR:google_apis/gcm/",
    "DevTools listening",
  ]
  const relevant = lines.filter((line) => line.trim() != "" && !routine_noise.some((pattern) => line.includes(pattern)))
  if (relevant.length == 0) {
    return "(no relevant Chrome stderr, routine startup messages suppressed)"
  }
  const max_lines = 20
  if (relevant.length <= max_lines) {
    return relevant.join("\n")
  } else {
    return `[showing last ${max_lines} of ${relevant.length} relevant lines]\n${relevant.slice(-max_lines).join("\n")}`
  }
}

async function headless(devtools_port: number): Promise<HeadlessProcess> {
  const data_dir = fs.mkdtempSync(join(os.tmpdir(), "headless"))
  if (fs.existsSync(data_dir)) {
    fs.rmSync(data_dir, {recursive: true, force: true})
  }
  const args = [
    "--headless=new",
    "--no-first-run",
    `--user-data-dir=${data_dir}`,
    `--remote-debugging-address=${devtools_host}`,
    `--remote-debugging-port=${devtools_port}`,
    "--font-render-hinting=none",           // fixes measureText() on Linux with external fonts
    "--disable-font-subpixel-positioning",  // makes images look similar on all platform
    "--force-color-profile=srgb",           // ^^^
    "--force-device-scale-factor=1",        // ^^^
  ]
  const in_docker = process.env.BOKEH_IN_DOCKER == "1"
  if (in_docker || process.env.CI == "true") {
    args.push("--no-sandbox")
  }
  if (in_docker) {
    // Containers have no hardware GPU. Keep WebGL enabled through Chrome's
    // supported software renderer instead of disabling GPU-backed coverage.
    args.push("--enable-unsafe-swiftshader")
  }
  const exec = await chromium_executable()
  const proc = spawn(exec, args, {stdio: "pipe"})
  const max_stderr = 64*1024
  let stderr = ""
  let ready = false

  const browser = await new Promise<HeadlessProcess>((resolve, reject) => {
    const reject_startup = (error: Error) => {
      expected_browser_exits.add(proc)
      if (proc.exitCode == null && proc.signalCode == null) {
        proc.kill("SIGKILL")
      }
      reject(error)
    }
    const timer = setTimeout(() => {
      reject_startup(new BuildError("headless", `timeout starting ${exec}`))
    }, 30000)
    proc.on("error", (error) => {
      clearTimeout(timer)
      reject(error)
    })
    proc.on("exit", (code, signal) => {
      clearTimeout(timer)
      if (!ready) {
        reject(new BuildError("headless", `${exec} exited during startup with code=${code} signal=${signal}`))
      } else if (!expected_browser_exits.has(proc)) {
        console.error(`Headless browser exited unexpectedly with code=${code} signal=${signal}`)
        if (stderr.trim() != "") {
          console.error(`Chrome stderr:\n${format_chrome_stderr(stderr)}`)
        }
      }
    })
    proc.stderr.on("data", (chunk) => {
      stderr += `${chunk}`
      if (stderr.length > max_stderr) {
        stderr = stderr.slice(-max_stderr)
      }

      const result = /DevTools listening [^\n]*\n/.exec(stderr)
      if (!ready && result != null) {
        ready = true
        clearTimeout(timer)
        const [line] = result
        console.log(line.trim())
        resolve({process: proc, stderr: () => stderr})
      } else if (/bind\(\)/.exec(stderr) != null) {
        clearTimeout(timer)
        reject_startup(new BuildError("headless", `can't start headless browser on port ${devtools_port}`))
      }
    })
  })

  return browser
}

async function server(port: number): Promise<ChildProcess> {
  const args = ["--no-warnings", "./test/devtools", "server", `--port=${port}`]

  if (argv.debug) {
    args.unshift("--inspect-brk")
  }

  const proc = spawn(process.execPath, args, {stdio: ["inherit", "inherit", "inherit", "ipc"]})
  terminate(proc)

  return new Promise((resolve, reject) => {
    proc.on("error", reject)
    proc.on("message", (msg) => {
      if (msg == "ready") {
        resolve(proc)
      } else {
        reject(new BuildError("devtools-server", "failed to start"))
      }
    })
    proc.on("exit", (code, _signal) => {
      if (code !== 0) {
        reject(new BuildError("devtools-server", "failed to start"))
      }
    })
  })
}

function opt(name: string, value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((v) => `--${name}=${v}`)
  } else if (value != null) {
    return [`--${name}=${value}`]
  } else {
    return []
  }
}

function run_baseline_test(command: "run" | "review" | "accept", args: string[] = []): Promise<void> {
  const runner = join("test", "run-baseline-tests.mjs")
  const proc = spawn(process.execPath, [runner, command, ...args], {stdio: "inherit"})
  terminate(proc)

  return new Promise((resolve, reject) => {
    proc.on("error", reject)
    proc.on("exit", (code, signal) => {
      if (code === 0) {
        resolve()
      } else {
        const comment = signal === "SIGINT" || code === 130 ? "interrupted" : "failed"
        reject(new BuildError("baseline-test", `${command} ${comment}`))
      }
    })
  })
}

function baseline_test_options(): string[] {
  return [
    ...opt("keyword", argv.keyword),
    ...opt("grep", argv.grep),
    ...opt("skip", argv.skip),
    ...opt("file", argv.file),
    ...opt("ref", argv.ref),
    ...opt("randomize", argv.randomize),
    ...opt("seed", argv.seed),
    ...opt("pedantic", argv.pedantic),
    ...opt("test-timeout", test_timeout()),
    ...opt("rebuild", argv.rebuild),
    `--screenshot=${argv.screenshot}`,
  ]
}

function baseline_test_review_options(): string[] {
  const has_port = process.argv.slice(2).some((arg) => arg == "--port" || arg.startsWith("--port="))
  return has_port ? [`--port=${argv.port}`] : []
}

function devtools(executable: string, server_port: number, name: string, baselines_root?: string, dev: boolean = true): Promise<void> {
  const args = [
    ...opt("keyword", argv.keyword),
    ...opt("grep", argv.grep),
    ...opt("skip", argv.skip),
    ...opt("file", argv.file),
    ...opt("ref", argv.ref),
    ...opt("baselines-root", baselines_root),
    ...opt("randomize", argv.randomize),
    ...opt("seed", argv.seed),
    ...opt("pedantic", argv.pedantic),
    ...opt("test-timeout", test_timeout()),
    `--screenshot=${argv.screenshot}`,
    `http://localhost:${server_port}/${name}${!dev ? "?dev=false" : ""}`,
  ]
  return _devtools(executable, args)
}

function devtools_info(executable: string): Promise<void> {
  return _devtools(executable, ["--info"])
}

function _devtools(executable: string, user_args: string[]): Promise<void> {
  const args = [
    "--no-warnings",
    "./test/devtools",
    `--executable=${executable}`,
    ...user_args,
  ]

  if (argv.debug) {
    args.unshift("--inspect-brk")
  }

  const proc = spawn(process.execPath, args, {stdio: "inherit"})
  terminate(proc)

  return new Promise((resolve, reject) => {
    proc.on("error", reject)
    proc.on("exit", (code, signal) => {
      if (code === 0) {
        resolve()
      } else {
        const comment = signal === "SIGINT" || code === 130 ? "interrupted" : "failed"
        reject(new BuildError("devtools", `tests ${comment}`))
      }
    })
  })
}

task("test:info", async () => {
  await devtools_info(await chromium_executable())
})

task("test:run:headless", async () => {
  const {process: proc} = await headless(9222)
  terminate(proc)
  await keep_alive()
})

task("test:spawn:headless", async () => {
  const {process: proc} = await headless(9222)
  console.log(`Exec '${chalk.gray("kill")} ${chalk.magenta(`${proc.pid}`)}' to terminate the browser process`)
})

const start_server = task("test:start:server", async () => {
  let port = 5777
  await retry(async () => {
    port = await find_port(port)
    await server(port)
  }, 3)
  return success(port)
})

const start = task2("test:start", [start_server], async (server_port) => {
  return success(server_port)
})

async function tsc(name: string) {
  compile_typescript(join(paths.src_dir.test, name, "tsconfig.json"))
}

async function auto_index(name: string): Promise<void> {
  const src_dir = join(paths.src_dir.test, name)
  const build_dir = join(paths.build_dir.test, name)
  const src_prefix = `test/${name}` // relative to bokehjs/, for reporting

  // Discover test modules from sources rather than from compiled outputs, because `tsc`
  // doesn't remove outputs of deleted sources, which would otherwise be loaded as stale
  // tests. Sort them, because `glob()` doesn't guarantee any order, which would make the
  // order of imports (and thus the resulting bundles) non-deterministic.
  const files = (await glob("**/*.{ts,tsx}", {cwd: src_dir, ignore: "**/*.d.ts", posix: true})).sort()

  // Test modules are loaded with `require()` (not hoisted `import`s), so that
  // the framework knows which module registers which tests (see `--file`).
  // The order of loading is significant, see `order_by_imports()`.
  const is_test_module = (file: string) => {
    const name = basename(file, extname(file))
    return !name.startsWith("_") && name != "index" && name != "auto_index"
  }

  const imports = ['import {load_module} from "#framework/framework"']
  for (const file of order_by_imports(src_dir, files, is_test_module)) {
    const dir = dirname(file)
    const name = basename(file, extname(file))
    const module_name = dir == "." ? name : `${dir}/${name}`
    const module_file = `${src_prefix}/${file}`
    imports.push(`load_module("${module_name}", "${module_file}", () => require("./${module_name}"))`)
  }

  const index_file = join(build_dir, "auto_index.js")
  const source = `${imports.join("\n")}\n`
  fs.writeFileSync(index_file, source, {encoding: "utf-8"})
}

async function bundle(name: string): Promise<void> {
  const linker = new Linker({
    entries: [join(paths.build_dir.test, name, "index.js")],
    bases: [paths.build_dir.test, "./node_modules"],
    cache: join(paths.build_dir.test, `${name}.json`),
    import_map: {
      "#framework/*": "framework/*",
      path: "#framework/path",
    },
    // Share bokehjs' instances of preact and preact signals, which are exported by
    // name from bokeh's main bundle, otherwise tests would bundle separate copies.
    externals: [/^@bokehjs\//, /^preact(\/|$)/, /^@preact\//],
    shims: ["fs", "module"],
  })

  if (!argv.rebuild) {
    linker.load_cache()
  }
  const {bundles: [bundle], status} = await linker.link()
  linker.store_cache()

  const prelude = {
    main: preludes.default_prelude({global: "Tests"}),
    plugin: preludes.plugin_prelude(),
  }

  const postlude = {
    main: preludes.postlude(),
    plugin: preludes.plugin_postlude(),
  }

  bundle.assemble({prelude, postlude}).write(join(paths.build_dir.test, `${name}.js`))

  if (!status) {
    throw new BuildError(`${name}:bundle`, "unable to bundle modules")
  }
}

task("test:compile:unit", [passthrough("test:framework:compile")], async () => {
  await tsc("unit")
})
task("test:auto_index:unit", async () => {
  await auto_index("unit")
})
export const build_unit = task("test:build:unit", [
  passthrough("lib:build"),
  passthrough("test:compile:unit"), passthrough("test:auto_index:unit"),
], async () => {
  await bundle("unit")
})

task2("test:unit", [start, start_js_server, build_unit], async (server_port) => {
  await devtools(await chromium_executable(), server_port, "unit")
  return success(undefined)
})

task2("test:unit:minified", [start, start_js_server, build_unit], async (server_port) => {
  await devtools(await chromium_executable(), server_port, "unit", undefined, false)
  return success(undefined)
})

task("test:compile:integration", [passthrough("test:framework:compile")], async () => {
  await tsc("integration")
})
task("test:auto_index:integration", async () => {
  await auto_index("integration")
})
export const build_integration = task("test:build:integration", [
  passthrough("test:compile:integration"), passthrough("test:auto_index:integration"),
], async () => {
  await bundle("integration")
})

const test_canvas_focus = task("test:canvas-focus", [passthrough("scripts:bundle")], async () => {
  const executable = await chromium_executable()
  compile_typescript("./test/devtools/tsconfig.json")
  await node(["--test", "./test/devtools/_build/canvas-focus.test.js"], {
    BOKEH_TEST_CHROMIUM: executable,
    BOKEH_TEST_JS_DIR: paths.build_dir.js,
  })
})

task2("test:integration", [start, build_integration, test_canvas_focus], async (server_port) => {
  const baselines_root = (() => {
    if (platform == "linux") {
      return "test/baselines"
    } else {
      console.log(`${chalk.yellow("warning")}: baseline testing is not supported on this platform`)
      return undefined
    }
  })()
  await devtools(await chromium_executable(), server_port, "integration", baselines_root)
  return success(undefined)
})

async function copy_defaults() {
  const bokehjs_dir = process.cwd()
  const name = "defaults.json5"
  const src = join(bokehjs_dir, "..", "tests", "baselines", name)
  // Wrap the baseline in a JS module, so that `import "./defaults.json5"` resolves to it.
  const dir = join(bokehjs_dir, "build", "test", "defaults")
  const dst = join(dir, `${name}.js`)
  // Earlier builds copied the baseline as is, which would take precedence over the module.
  await fs.promises.rm(join(dir, name), {force: true})
  const json5 = await fs.promises.readFile(src, {encoding: "utf-8"})
  await fs.promises.writeFile(dst, `export default ${JSON.stringify(json5)};\n`)
}

task("test:defaults:compile", ["test:framework:compile"], async () => tsc("defaults"))
export const build_defaults = task("test:build:defaults", [passthrough("test:defaults:compile")], async () => {
  await copy_defaults()
  await bundle("defaults")
})

task2("test:defaults", [start, build_defaults], async (server_port) => {
  await devtools(await chromium_executable(), server_port, "defaults")
  return success(undefined)
})

task("test:build", ["test:build:defaults", "test:build:unit", "test:build:integration"])

const test_framework_packages = task("test:frameworks:packages", [build_frameworks], async () => {
  await node(["./test/frameworks/package_examples.mjs"])
})

task2("test:frameworks", [test_framework_packages], async () => {
  let devtools_port = 9222
  await retry(async () => {
    devtools_port = await find_port(devtools_port)
    const {process: proc} = await headless(devtools_port)
    terminate(proc)
  }, 3)
  await node(["./test/frameworks/run.mjs", `--devtools-port=${devtools_port}`])
  return success(undefined)
})

task("test:lib", ["test:unit", "test:integration"])
task("test", ["test:codebase", "test:defaults", "test:lib", "test:frameworks"])

task("baseline-test", async () => await run_baseline_test("run", baseline_test_options()))
task("baseline-test:review", async () => await run_baseline_test("review", baseline_test_review_options()))
task("baseline-test:accept", async () => await run_baseline_test("accept"))
