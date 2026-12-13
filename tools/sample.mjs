#!/usr/bin/env node
// The extension as a user gets it, end to end: packs extension/ with an
// engine checkout's CLI, installs the .pxext into a fresh Starter project the
// way `prismatix extension add` does (and verifies it), puts in the sample
// (sample/: Story, Assets, journeys) with a Cubism Core for this platform, and
// validates the game. With --player (a PrismatiXPlayerQA) and --packager it
// also builds the game and plays the sample's journeys, keeping their
// screenshots. Windows, Linux and macOS.
//
//   node tools/sample.mjs --engine <PrismatiXEngine checkout, built>
//        [--core <Core library>]       default: the mock Core from --build
//        [--build <native build dir>]  a `cmake -DPX_LIVE2D_TESTS=ON` build (default: a fresh one)
//        [--player <PrismatiXPlayerQA> --packager <PrismatiXPackager>]
//        [--signing-key <pem>]         default: a throwaway key
//        [--platforms win32-x64,...]   native libraries to pack (default: this computer's)
//        [--output <dir>]              default: out/sample
//        [--sample <dir>]              another sample folder laid out like sample/ (default: sample/)
//        [--keep]                      keep the scratch projects (their folder is printed)
//
// The mock Core draws the sample's puppet only; a real model needs Live2D's
// Cubism Core (see the README).
import {spawnSync} from "node:child_process";
import {cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";

import {addExtension, prismatix, removeProject, repository as here, starter} from "./lib/project.mjs";

const args = process.argv.slice(2);
const option = (name) => {
  const at = args.indexOf(`--${name}`);
  return at < 0 ? undefined : args[at + 1];
};
const engineArg = option("engine");
if (!engineArg) {
  console.error("usage: node tools/sample.mjs --engine <PrismatiXEngine checkout> [options]");
  process.exit(2);
}
const engine = resolve(engineArg);
const run = (cwd, cliArgs, options) => prismatix(engine, cwd, cliArgs, options);
const output = resolve(option("output") ?? join(here, "out", "sample"));
const player = option("player");
const packager = option("packager");
const keep = args.includes("--keep");
const thisPlatform = process.platform === "win32" ? "win32-x64"
  : process.platform === "darwin" ? (process.arch === "arm64" ? "darwin-arm64" : "darwin-x64") : "linux-x64";
const platforms = (option("platforms") ?? thisPlatform).split(",").filter(Boolean);
const manifest = JSON.parse(readFileSync(join(here, "extension", "live2d-cubism.pxextension"), "utf8"));
const coreName = {"win32-x64": "Live2DCubismCore.dll", "linux-x64": "libLive2DCubismCore.so",
  "darwin-x64": "libLive2DCubismCore.dylib", "darwin-arm64": "libLive2DCubismCore.dylib"}[thisPlatform];

function mockCore() {
  const given = option("core");
  if (given) return resolve(given);
  let build = option("build");
  if (!build) {
    build = mkdtempSync(join(tmpdir(), "px-live2d-mock-"));
    const configure = spawnSync("cmake", ["-S", join(here, "native"), "-B", build, "-DPX_LIVE2D_TESTS=ON", "-DCMAKE_BUILD_TYPE=Release"],
      {stdio: "inherit"});
    const compile = spawnSync("cmake", ["--build", build, "--config", "Release"], {stdio: "inherit"});
    if (configure.status !== 0 || compile.status !== 0) throw new Error("building the plugin and the mock Core failed");
  }
  const folder = existsSync(join(build, "Release")) ? join(build, "Release") : build;
  const file = readdirSync(folder).find((name) => /^libmock_cubism_core\.(dll|so|dylib)$/u.test(name));
  if (!file) throw new Error(`no mock Core in ${folder}`);
  return join(folder, file);
}

mkdirSync(output, {recursive: true});
const work = mkdtempSync(join(tmpdir(), "px-live2d-sample-"));
const summary = {ok: false, version: manifest.version, platforms, packs: [], validated: false};
try {
  const core = mockCore();

  // 1. Pack: extension/ as a project's own extension, with the libraries asked for.
  const authoring = join(work, "authoring");
  await starter(engine, authoring, "live2d authoring");
  const folder = addExtension(authoring, platforms);
  for (const platform of platforms)
    if (!existsSync(join(folder, "native", platform))) throw new Error(`no library for ${platform} in extension/native/${platform}`);
  run(authoring, ["extension", "types", "live2d-cubism"]);
  let key = option("signing-key");
  if (!key) {
    key = join(work, "throwaway-signing-key.pem");
    run(authoring, ["extension", "keygen", key]);
  }
  const packed = run(authoring, ["extension", "pack", "live2d-cubism", "--owner", "owenliu0924", "--signing-key", resolve(key),
    "--output", output, "--json"]);
  summary.packWarnings = packed.stderr.split("\n").filter((line) => /"severity":"warning"/u.test(line))
    .map((line) => JSON.parse(line)).map((record) => `${record.code} ${record.message}`);
  const packResult = JSON.parse(packed.stdout.trim().split("\n").at(-1));
  const main = packResult.file ?? join(output, `owenliu0924-live2d-cubism-${manifest.version}.pxext`);
  summary.packs = readdirSync(output).filter((name) => name.endsWith(".pxext") && name.includes(manifest.version));

  // 2. Install into a fresh Starter, add the sample and Core, validate.
  const game = join(work, "game");
  await starter(engine, game, "live2d sample");
  summary.inspect = JSON.parse(run(game, ["extension", "inspect", main, "--json"]).stdout);
  run(game, ["extension", "add", main, "--allow-native", "--platform", thisPlatform, "--yes", "--json"]);
  run(game, ["extension", "verify"]);
  const gameManifestPath = join(game, "prismatix.json");
  const gameManifest = JSON.parse(readFileSync(gameManifestPath, "utf8"));
  gameManifest.supportedLocales = ["zh-TW", "ja", "en"];
  writeFileSync(gameManifestPath, `${JSON.stringify(gameManifest, null, 2)}\n`);
  const base = JSON.parse(readFileSync(join(game, "Content", "Localization", "zh-TW.json"), "utf8"));
  for (const locale of ["ja", "en"])
    writeFileSync(join(game, "Content", "Localization", `${locale}.json`), `${JSON.stringify({...base, locale, fontChain: []}, null, 2)}\n`);
  run(game, ["add", "fonts", "--project", "."]);
  const sample = resolve(option("sample") ?? join(here, "sample"));
  for (const entry of readdirSync(sample, {withFileTypes: true}))
    if (entry.isDirectory()) cpSync(join(sample, entry.name), join(game, entry.name), {recursive: true, force: true});
  const scene = readdirSync(join(sample, "Story")).find((file) => file.endsWith(".pxstory"));
  if (scene) {
    // The sample's scene is the Story the game starts with.
    const text = readFileSync(join(game, "Story", scene), "utf8");
    rmSync(join(game, "Story", scene));
    rmSync(join(game, "Story", "main.pxstory.pxids.json"), {force: true});
    writeFileSync(join(game, "Story", "main.pxstory"), text);
  }
  const indexPath = join(game, "Story", "story.pxindex");
  if (!existsSync(indexPath))
    writeFileSync(indexPath, `${JSON.stringify({format: "PrismatiXStoryIndex", schemaRevision: 1, id: gameManifest.id ?? "sample",
      entryScene: "main", chapters: [{id: "main", title: "Main", scenes: ["main"]}],
      scenes: [{id: "main", sources: {"zh-TW": "Story/main.pxstory"}}]}, null, 2)}\n`);
  {
    // One Story for every language: the sample shows the game's words change around it.
    const index = JSON.parse(readFileSync(indexPath, "utf8"));
    for (const entry of index.scenes ?? []) {
      const source = entry.sources?.["zh-TW"] ?? Object.values(entry.sources ?? {})[0];
      entry.sources = {...entry.sources, ja: entry.sources?.ja ?? source, en: entry.sources?.en ?? source};
    }
    writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`);
  }
  const patchPath = join(sample, "prismatix.json");
  if (existsSync(patchPath)) {
    const patch = JSON.parse(readFileSync(patchPath, "utf8"));
    const merged = JSON.parse(readFileSync(gameManifestPath, "utf8"));
    for (const [name, value] of Object.entries(patch)) {
      if (Array.isArray(value)) merged[name] = [...new Set([...(merged[name] ?? []), ...value])];
      else if (value !== null && typeof value === "object") merged[name] = {...merged[name] ?? {}, ...value};
      else merged[name] = value;
    }
    writeFileSync(gameManifestPath, `${JSON.stringify(merged, null, 2)}\n`);
  }
  const userFiles = join(game, "NativeUserFiles", "live2d-cubism", thisPlatform);
  mkdirSync(userFiles, {recursive: true});
  cpSync(core, join(userFiles, coreName));
  run(game, ["ids", ".", "--write", "--json"]);
  const validated = run(game, ["validate", ".", "--target", "desktop", "--platform", thisPlatform, "--json"], {allowFailure: true});
  if (validated.status !== 0) throw new Error(`validate failed:\n${validated.stdout}\n${validated.stderr}`);
  summary.validated = true;

  // 3. Optionally: build with the QA Player and play the journeys.
  if (player) {
    const qa = join(work, "qa");
    run(game, ["build", ".", "--player", resolve(player), ...(packager ? ["--packager", resolve(packager)] : []),
      "--output", qa, "--no-transcode"]);
    const shots = join(output, "frames");
    rmSync(shots, {recursive: true, force: true});
    mkdirSync(shots, {recursive: true});
    const tested = run(game, ["test", "--project", ".", "--package", qa, "--output", shots, "--json"], {allowFailure: true});
    let played;
    try {
      played = JSON.parse(tested.stdout);
    } catch {
      played = {ok: false, stdout: tested.stdout};
    }
    writeFileSync(join(output, "journeys.json"), `${JSON.stringify(played, null, 2)}\n`);
    summary.played = played.ok === true;
    summary.frames = shots;
    if (tested.status !== 0) throw new Error(`the journeys failed:\n${tested.stdout}\n${tested.stderr}`);
  }
  summary.ok = true;
} finally {
  if (keep) summary.work = work;
  else {
    for (const project of ["authoring", "game"]) if (existsSync(join(work, project))) removeProject(join(work, project));
    rmSync(work, {recursive: true, force: true});
  }
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}
