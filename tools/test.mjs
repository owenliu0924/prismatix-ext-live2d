#!/usr/bin/env node
// Builds the plugin, the mock Core and the plugin harness for this computer,
// then runs every test of the extension (unit, renderer, the script side
// against the real plugin and the mock Core, the Studio side). Windows,
// Linux and macOS; needs CMake, a C compiler and Node.js 22.18 or newer.
//
//   node tools/test.mjs [--engine <folder holding Engine/Native/PxPluginAbi.h>] [--keep <build folder>]
//
// Without --engine the vendored copy of the ABI header is used (native/vendor).
import {spawnSync} from "node:child_process";
import {existsSync, mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath} from "node:url";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const option = (name) => {
  const at = args.indexOf(`--${name}`);
  return at < 0 ? undefined : args[at + 1];
};
const engine = option("engine") ?? join(here, "native", "vendor");
const kept = option("keep");
const build = kept ? resolve(kept) : mkdtempSync(join(tmpdir(), "px-live2d-build-"));

function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, {stdio: options.quiet ? ["ignore", "pipe", "pipe"] : "inherit",
    encoding: "utf8", ...options});
  if (result.status !== 0) {
    if (options.quiet) process.stderr.write(`${result.stdout ?? ""}${result.stderr ?? ""}`);
    throw new Error(`${command} ${commandArgs.join(" ")} exited with ${result.status}`);
  }
  return result;
}

const platform = process.platform === "win32" ? "win32-x64"
  : process.platform === "darwin" ? (process.arch === "arm64" ? "darwin-arm64" : "darwin-x64")
    : process.arch === "arm64" ? "linux-arm64" : "linux-x64";
const library = process.platform === "win32" ? "px_live2d.dll" : process.platform === "darwin" ? "libpx_live2d.dylib" : "libpx_live2d.so";

try {
  run("cmake", ["-S", join(here, "native"), "-B", build, `-DPX_ENGINE_INCLUDE=${engine}`, "-DPX_LIVE2D_TESTS=ON",
    "-DCMAKE_BUILD_TYPE=Release"], {quiet: true});
  run("cmake", ["--build", build, "--config", "Release"], {quiet: true});
  // Multi-config generators (Visual Studio, Xcode) put the tools in Release/.
  const tools = existsSync(join(build, "Release")) ? join(build, "Release") : build;
  const plugin = join(here, "extension", "native", platform, library);
  if (!existsSync(plugin)) throw new Error(`the build did not write ${plugin}`);
  run(process.execPath, ["--test", "test/*.test.ts"], {
    cwd: join(here, "extension"),
    env: {...process.env, LIVE2D_NATIVE_BUILD: tools, LIVE2D_PLUGIN: plugin},
  });
} finally {
  if (!kept) rmSync(build, {recursive: true, force: true});
}
