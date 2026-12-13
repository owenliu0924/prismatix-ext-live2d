// Live2D (Cubism) for PrismatiX Studio: the Studio side. Games never include it.
//
// Studio loads dist/studio.js (bundled from this file by `prismatix extension
// build` and `pack`) in a sandboxed frame after each user allows it, with
// read access to the project only (studio.permissions). It adds:
//   - an inspector for *.model3.json (asset type live2d.model) with a
//     preview of each motion and expression (studio/preview.ts);
//   - "Add Live2D model…" in Assets (the `model` importer, studio/import.ts);
//   - the choices for the commands' dropdowns (parameterOptions): motions,
//     expressions, parameters, named in the manifest as
//     owenliu0924/live2d-cubism:<id>. `model` is a resource parameter, so
//     Studio's own file picker lists the .model3.json files.
// The logic is in studio/model.ts (unit-tested); this file only wires it up.

import {planModelImport} from "./studio/import.ts";
import {ModelInspector} from "./studio/inspector.ts";
import {
  expressionChoices, inspectModel, motionChoices, parameterChoices, type ProjectReader,
} from "./studio/model.ts";
import type {Activate} from "./studio/sdk.ts";

export const activate: Activate = (studio) => {
  const project: ProjectReader = studio.project;

  studio.inspectors.register("live2d.model", {
    async mount(element, ctx) {
      const inspector = new ModelInspector(element, ctx.locale, (path) => project.readText(path));
      mounted?.dispose();
      mounted = inspector;
      try {
        inspector.render(await inspectModel(project, ctx.asset.path));
      } catch (error) {
        inspector.fail(error);
      }
    },
    unmount() {
      mounted?.dispose();
      mounted = null;
    },
  });

  studio.importers.register("model", (ctx) => planModelImport(ctx.source, project, ctx.locale));
  studio.parameterOptions.register("motions", (ctx) => motionChoices(project, ctx.parameters, ctx.locale));
  studio.parameterOptions.register("expressions", (ctx) => expressionChoices(project, ctx.parameters));
  studio.parameterOptions.register("parameters", (ctx) => parameterChoices(project, ctx.parameters));
};

let mounted: ModelInspector | null = null;
