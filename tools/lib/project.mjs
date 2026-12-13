// Scratch PrismatiX projects for the tools: a Starter whose tools are links
// into an engine checkout (nothing is installed from a registry), the
// extension copied in as the project's own, and a removal that unlinks the
// engine links before it deletes anything, so it can never reach the engine.
import {spawnSync} from "node:child_process";
import {cpSync, lstatSync, mkdirSync, readFileSync, rmdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync} from "node:fs";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

export const repository = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TOOLS = [["cli", "packages/cli"], ["authoring-sdk", "packages/authoring-sdk"], ["runtime", "runtime-sdk"]];

/** Runs the engine checkout's CLI in `cwd`; throws with its output unless `allowFailure`. */
export function prismatix(engine, cwd, args, {allowFailure = false} = {}) {
  const cli = join(engine, "packages", "cli", "dist", "src", "cli.js");
  const result = spawnSync(process.execPath, [cli, ...args], {cwd, encoding: "utf8", windowsHide: true, maxBuffer: 64 * 1024 * 1024});
  if (result.status !== 0 && !allowFailure)
    throw new Error(`prismatix ${args.join(" ")} exited with ${result.status}\n${result.stdout}\n${result.stderr}`);
  return result;
}

/** A Starter project in `folder` with the engine's tools linked in. */
export async function starter(engine, folder, name) {
  const {createStarter} = await import(pathToFileURL(join(engine, "packages/cli/dist/src/starter.js")).href);
  await createStarter(folder, {
    name, id: name.toLowerCase().replace(/[^a-z0-9]+/gu, "-"), toolSource: "checkout",
    install: async (project) => {
      mkdirSync(join(project, "node_modules", "@prisx"), {recursive: true});
      for (const [tool, path] of TOOLS)
        symlinkSync(join(engine, path), join(project, "node_modules", "@prisx", `prismatix-${tool}`), "junction");
    },
  });
}

/** Unlinks the engine links (a junction goes with unlink, or rmdir, which never recurses), then deletes the project. */
export function removeProject(folder) {
  for (const [tool] of TOOLS) {
    const link = join(folder, "node_modules", "@prisx", `prismatix-${tool}`);
    let stat;
    try {
      stat = lstatSync(link);
    } catch {
      continue;
    }
    if (!stat.isSymbolicLink()) throw new Error(`${link} is not a link; not removing ${folder}`);
    try {
      unlinkSync(link);
    } catch {
      rmdirSync(link);
    }
  }
  rmSync(folder, {recursive: true, force: true, maxRetries: 10, retryDelay: 100});
}

/**
 * Copies extension/ into the project as Content/Extensions/live2d-cubism/ and
 * lists it in prismatix.json. `platforms`: the native libraries to copy
 * (others under extension/native/ are left out); null copies none.
 */
export function addExtension(folder, platforms) {
  const source = join(repository, "extension");
  const target = join(folder, "Content", "Extensions", "live2d-cubism");
  cpSync(source, target, {recursive: true, filter: (path) => {
    const relative = path.slice(source.length).replaceAll("\\", "/");
    if (/^\/(test|node_modules|\.engine)(\/|$)/u.test(relative)) return false;
    const native = /^\/native\/([^/]+)/u.exec(relative);
    return !native || (platforms ?? []).includes(native[1]);
  }});
  const projectFile = join(folder, "prismatix.json");
  const project = JSON.parse(readFileSync(projectFile, "utf8"));
  project.extensions = [...(project.extensions ?? []).filter((entry) => !entry.includes("live2d-cubism")),
    "Content/Extensions/live2d-cubism/live2d-cubism.pxextension"];
  writeFileSync(projectFile, `${JSON.stringify(project, null, 2)}\n`);
  return target;
}
