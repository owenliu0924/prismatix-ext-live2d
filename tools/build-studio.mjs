#!/usr/bin/env node
// Rebuilds what the engine's CLI generates from extension/: the Studio side's
// bundle (extension/dist/studio.js, from studio.ts) and the handler types
// (extension/prismatix-extension.d.ts, from the manifest). Both are committed,
// so a source copy of extension/ works in Studio and type-checks as it is.
// With --check it writes nothing and fails when either is stale (CI).
//
//   node tools/build-studio.mjs --engine <PrismatiXEngine checkout, built> [--check]
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";

import {addExtension, prismatix, removeProject, repository, starter} from "./lib/project.mjs";

const args = process.argv.slice(2);
const at = args.indexOf("--engine");
if (at < 0) {
  console.error("usage: node tools/build-studio.mjs --engine <PrismatiXEngine checkout> [--check]");
  process.exit(2);
}
const engine = resolve(args[at + 1]);
const check = args.includes("--check");
const work = mkdtempSync(join(tmpdir(), "px-live2d-studio-"));
const project = join(work, "project");
let stale = [];
try {
  await starter(engine, project, "live2d studio build");
  const target = addExtension(project, null);
  prismatix(engine, project, ["extension", "build", "live2d-cubism"]);
  prismatix(engine, project, ["extension", "types", "live2d-cubism"]);
  for (const [built, committed] of [["dist/studio.js", "extension/dist/studio.js"], ["prismatix-extension.d.ts", "extension/prismatix-extension.d.ts"]]) {
    const fresh = readFileSync(join(target, built), "utf8");
    const path = join(repository, committed);
    let current = "";
    try {
      current = readFileSync(path, "utf8");
    } catch {
      current = "";
    }
    if (current.replaceAll("\r\n", "\n") === fresh.replaceAll("\r\n", "\n")) continue;
    stale.push(committed);
    if (!check) writeFileSync(path, fresh);
  }
} finally {
  removeProject(project);
  rmSync(work, {recursive: true, force: true});
}
if (check && stale.length > 0) {
  console.error(`out of date: ${stale.join(", ")}; run node tools/build-studio.mjs --engine <checkout> and commit them`);
  process.exit(1);
}
console.log(stale.length === 0 ? "extension/dist/studio.js and extension/prismatix-extension.d.ts are up to date"
  : `${check ? "stale" : "wrote"} ${stale.join(", ")}`);
