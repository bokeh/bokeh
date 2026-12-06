import cp from "node:child_process"
import {fileURLToPath} from "node:url"

import {argv} from "../args.js"
import {task, BuildError} from "../task.js"
import * as paths from "../paths.js"

task("lint:scripts", async () => {
  const oxlint = fileURLToPath(new URL("./bin/oxlint", import.meta.resolve("oxlint/package.json")))

  function run(args: string[], stdout: "inherit" | "pipe") {
    const result = cp.spawnSync(process.execPath, [oxlint, ...args, "."], {
      stdio: ["inherit", stdout, "inherit"], cwd: paths.base_dir, encoding: "utf8", maxBuffer: 256*1024*1024,
    })
    if (result.error != null) {
      throw new BuildError("lint:scripts", `failed to start oxlint: ${result.error.message}`)
    }
    return result
  }

  let status: number | null
  if (!argv.fix) {
    ({status} = run([], "inherit"))
  } else {
    // oxlint applies only one of overlapping fixes per pass (e.g. of two rules that both
    // add imports) and reports problems as they were before its fixes. So, like ESLint,
    // fix until a pass changes nothing, i.e. reports the same problems as the previous
    // one, at most 10 times, and show the last report.
    let previous: string | null = null
    let result = run(["--fix"], "pipe")
    for (let pass = 1; pass < 10 && result.status != 0 && result.stdout != previous; pass++) {
      previous = result.stdout
      result = run(["--fix"], "pipe")
    }
    process.stdout.write(result.stdout)
    status = result.status
  }
  if (status != 0) {
    throw new BuildError("lint:scripts", "lint failed")
  }
})

task("lint:styles", async () => {
  const stylelint = fileURLToPath(new URL("./bin/stylelint.mjs", import.meta.resolve("stylelint/package.json")))
  const args = [stylelint, ...(argv.fix ? ["--fix"] : []), "src/less/**/*.less"]
  const {status, error} = cp.spawnSync(process.execPath, args, {stdio: "inherit", cwd: paths.base_dir})
  if (error != null) {
    throw new BuildError("lint:styles", `failed to start stylelint: ${error.message}`)
  }
  if (status != 0) {
    throw new BuildError("lint:styles", "lint failed")
  }
})

task("lint", ["lint:scripts", "lint:styles"])
