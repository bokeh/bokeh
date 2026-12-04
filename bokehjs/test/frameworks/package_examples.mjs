import {spawn} from "node:child_process"
import {cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync} from "node:fs"
import {join, relative, resolve} from "node:path"
import {fileURLToPath} from "node:url"
import {resolve_executable} from "./spawn.mjs"

const frameworks_dir = fileURLToPath(new URL(".", import.meta.url))
const bokehjs_dir = resolve(frameworks_dir, "../..")
const examples_dir = join(bokehjs_dir, "examples/frameworks")
const build_dir = join(bokehjs_dir, "build/test/frameworks/packaged")
const packages_dir = join(build_dir, "packages")
const workspace_dir = join(build_dir, "workspace")

const examples = [
  "react-next",
  "react-vite",
  "node-ssr-compat",
  "svelte-vite",
  "vanilla-rspack",
  "vanilla-vite",
  "vanilla-webpack",
  "vue-vite",
  "web-component-webpack",
]

const applications = [
  ...examples.map((name) => ({
    name,
    source: name,
    package_name: `@bokeh-example/${name}`,
  })),
  {
    name: "vue-minimum",
    source: "vue-vite",
    package_name: "@bokeh-test/vue-minimum",
    isolated: true,
    versions: {vue: "3.3.0"},
  },
]

function application_dir({name, isolated = false}) {
  return join(isolated ? build_dir : workspace_dir, name)
}

const npm_packages = JSON.parse(readFileSync(join(bokehjs_dir, "npm_packages.json"), "utf-8"))
const package_dirs = new Map(npm_packages.map(({name, workspace}) => [name, join(bokehjs_dir, workspace)]))

async function run(executable, args, cwd) {
  const [resolved_executable, resolved_args] = resolve_executable(executable, args)
  await new Promise((resolve, reject) => {
    const child = spawn(resolved_executable, resolved_args, {cwd, stdio: "inherit"})
    child.on("error", reject)
    child.on("exit", (code, signal) => {
      if (code == 0) {
        resolve()
      } else {
        reject(new Error(`${resolved_executable} ${resolved_args.join(" ")} failed with ${signal ?? `exit code ${code}`}`))
      }
    })
  })
}

async function pack(name, cwd) {
  await run("npm", ["pack", "--silent", "--ignore-scripts", `--pack-destination=${packages_dir}`], cwd)
  const {version} = JSON.parse(readFileSync(join(cwd, "package.json"), "utf-8"))
  const filename = `${name.replace("@", "").replace("/", "-")}-${version}.tgz`
  return join(packages_dir, filename)
}

function verify_bundle_budget(example, root) {
  const files = readdirSync(root, {recursive: true})
    .filter((file) => typeof file == "string" && file.endsWith(".js") && !file.replaceAll("\\", "/").startsWith("node_modules/"))
    .map((file) => ({file, bytes: statSync(join(root, file)).size}))
  if (files.length == 0) {
    return
  }

  const largest = files.reduce((left, right) => left.bytes >= right.bytes ? left : right)
  const total = files.reduce((sum, file) => sum + file.bytes, 0)
  const max_chunk_bytes = 2_100_000
  // The multi-page React example also ships the lazy full registry for server
  // documents, whose model types aren't known when the client is bundled. The
  // budget includes the icon data URIs used by boolean cell formatters.
  const max_total_bytes = example == "react-vite" ? 4_505_000 : example == "react-next" ? 4_250_000 : 4_000_000
  if (largest.bytes > max_chunk_bytes || total > max_total_bytes) {
    throw new Error(`${example} exceeded its JavaScript bundle budget: largest=${largest.file} (${largest.bytes}), total=${total}`)
  }
  console.log(`bundle budget passed: ${example} (largest ${largest.bytes} bytes, total ${total} bytes)`)
}

rmSync(build_dir, {recursive: true, force: true})
mkdirSync(packages_dir, {recursive: true})
mkdirSync(workspace_dir, {recursive: true})

const tarballs = new Map()
for (const [name, cwd] of package_dirs) {
  tarballs.set(name, await pack(name, cwd))
}

for (const application of applications) {
  const {source, package_name, isolated = false, versions = {}} = application
  const destination = application_dir(application)
  cpSync(join(examples_dir, source), destination, {recursive: true})

  const package_path = join(destination, "package.json")
  const pkg = JSON.parse(readFileSync(package_path, "utf-8"))
  pkg.name = package_name
  for (const section of ["dependencies", "devDependencies"]) {
    for (const name of Object.keys(pkg[section] ?? {})) {
      if (versions[name] != null) {
        pkg[section][name] = versions[name]
      }
      const tarball = tarballs.get(name)
      if (tarball != null) {
        pkg[section][name] = `file:${relative(destination, tarball)}`
      }
    }
  }
  if (isolated) {
    // Supply the unpublished controller dependency without a workspace parent.
    pkg.dependencies["@bokeh/framework"] = `file:${relative(destination, tarballs.get("@bokeh/framework"))}`
    const tsconfig_path = join(destination, "tsconfig.json")
    const tsconfig = JSON.parse(readFileSync(tsconfig_path, "utf-8"))
    tsconfig.compilerOptions.skipLibCheck = false
    // Browser consumers must not inherit ambient Node types from this checkout.
    tsconfig.compilerOptions.types = []
    writeFileSync(tsconfig_path, `${JSON.stringify(tsconfig, null, 2)}\n`)
  }
  writeFileSync(package_path, `${JSON.stringify(pkg, null, 2)}\n`)
}

writeFileSync(join(workspace_dir, "package.json"), `${JSON.stringify({
  name: "bokeh-framework-examples",
  private: true,
  version: "0.0.0",
  workspaces: applications.filter(({isolated}) => !isolated).map(({name}) => name),
  dependencies: Object.fromEntries([...tarballs].map(([name, tarball]) => [name, `file:${relative(workspace_dir, tarball)}`])),
}, null, 2)}\n`)

await run("npm", ["install", "--no-audit", "--no-fund"], workspace_dir)
cpSync(join(frameworks_dir, "package_exports.mjs"), join(workspace_dir, "package_exports.mjs"))
await run("node", ["package_exports.mjs"], workspace_dir)
for (const application of applications) {
  const {name, package_name, isolated = false} = application
  const destination = application_dir(application)
  if (isolated) {
    await run("npm", ["install", "--no-audit", "--no-fund"], destination)
    await run("npm", ["run", "build"], destination)
  } else {
    await run("npm", ["run", "build", "--workspace", package_name], workspace_dir)
  }
  const root = name == "react-next" ? join(destination, "out") : destination
  verify_bundle_budget(name, root)
}

console.log(`packed framework examples built in ${workspace_dir}`)
