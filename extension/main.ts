// Live2D (Cubism) for PrismatiX: Story commands over the native Core bridge
// and raw meshes. How it fits together: ../DEVELOPMENT.md

import {createPrismatiXContext, defineCommand, isAbortError} from "@prisx/prismatix-runtime";
import {createPrismatiXNative} from "@prisx/prismatix-runtime/native";
import {createPrismatiXRaw} from "@prisx/prismatix-runtime/raw";

import type {LipSyncMode, LookMode} from "./src/expressive.ts";
import {frameDelta} from "./src/frame.ts";
import {parseModel3} from "./src/model3.ts";
import {parseMotion} from "./src/motion.ts";
import {Live2DScene, migrateState, type ModelLayer, type ModelSpec, type SceneState} from "./src/scene.ts";

const ctx = createPrismatiXContext();
const raw = createPrismatiXRaw();
const native = createPrismatiXNative();

// Saved with the game and restored by load and rollback. Meshes, Core handles,
// motion clocks and fades in progress are not: the frame loop below rebuilds
// them from this. Version 2 added mirror, opacity, brightness, look, lip sync
// and layer; a version-1 save gets their defaults.
const scene = ctx.state.define<SceneState>("live2d.scene", {
  version: 2,
  initial: {core: "", models: {}},
  migrate: (saved) => migrateState(saved),
});

/** Replaces one model's spec; commands for a model that is not shown are ignored with a warning. */
function edit(id: string, change: (spec: ModelSpec) => ModelSpec): void {
  const current = scene.get().models[id];
  if (!current) {
    ctx.log.warn(`Live2D: no model '${id}' is shown; use live2d.show first`);
    return;
  }
  scene.update((state) => ({...state, models: {...state.models, [id]: change(current)}}));
}

const pathOf = (model: string | {readonly path: string}) => (typeof model === "string" ? model : model.path);

defineCommand("live2d.core", ({path}) => {
  scene.update((state) => ({...state, core: path}));
});

defineCommand("live2d.show", ({id, model, x, y, height, z, idle, breath, blink, mirror, fade, layer}) => {
  const previous = scene.get().models[id];
  const path = pathOf(model);
  const spec: ModelSpec = {
    // A resource parameter: the Player passes {id, path}; saves keep the path.
    model: path, x, y, height, z, idle, breath, blink, motion: null, expression: "", params: {},
    mirror, opacity: 1, brightness: 1, fade, moveTime: 0,
    // Showing the same model again keeps where it looks and who it speaks for.
    look: previous?.model === path ? previous.look : {mode: "off", x: 0.5, y: 0.5},
    lipsync: previous?.model === path ? previous.lipsync : {mode: "auto", speaker: "", gain: 1},
    layer: layer as ModelLayer,
  };
  scene.update((state) => ({...state, models: {...state.models, [id]: spec}}));
});

defineCommand("live2d.hide", ({id, fade}) => {
  if (!scene.get().models[id]) return;
  live2d.exit(id, fade);
  scene.update((state) => {
    const {[id]: _removed, ...rest} = state.models;
    return {...state, models: rest};
  });
});

defineCommand("live2d.move", ({id, x, y, height, z, mirror, duration}) => {
  edit(id, (spec) => ({
    ...spec,
    x: x ?? spec.x, y: y ?? spec.y, height: height ?? spec.height, z: z ?? spec.z, mirror: mirror ?? spec.mirror,
    moveTime: duration,
  }));
});

/** How long motion `index` of `group` lasts, read from the model's files (0 when it cannot be told). */
function motionLength(model: string, group: string, index: number): number {
  try {
    const entry = parseModel3(ctx.assets.readText(model), model).motions[group]?.[index];
    return entry ? parseMotion(ctx.assets.readText(entry.file)).duration : 0;
  } catch {
    return 0;
  }
}

defineCommand("live2d.motion", async ({id, group, index, loop, wait}) => {
  const spec = scene.get().models[id];
  if (!spec) {
    ctx.log.warn(`Live2D: no model '${id}' is shown; use live2d.show first`);
    return;
  }
  let pick = index;
  if (pick < 0) {
    // ctx.random inside a command is journaled, so a replay picks the same one.
    let count = 0;
    try {
      count = parseModel3(ctx.assets.readText(spec.model), spec.model).motions[group]?.length ?? 0;
    } catch {
      count = 0;
    }
    pick = count > 0 ? ctx.random.int(0, count - 1) : 0;
  }
  edit(id, (current) => ({...current, motion: {group, index: pick, loop, serial: (current.motion?.serial ?? 0) + 1}}));
  if (!wait || loop) return;
  const seconds = motionLength(spec.model, group, pick);
  if (seconds <= 0) return;
  try {
    await ctx.time.wait(seconds);
  } catch (error) {
    if (!isAbortError(error)) throw error;
  }
});

defineCommand("live2d.expression", ({id, name}) => {
  edit(id, (spec) => ({...spec, expression: name}));
});

defineCommand("live2d.look", ({id, mode, x, y}) => {
  edit(id, (spec) => ({...spec, look: {mode: mode as LookMode, x, y}}));
});

defineCommand("live2d.lipsync", ({id, mode, speaker, gain}) => {
  edit(id, (spec) => ({...spec, lipsync: {mode: mode as LipSyncMode, speaker, gain}}));
});

defineCommand("live2d.tint", ({id, brightness, opacity, duration}) => {
  edit(id, (spec) => ({...spec, brightness, opacity, fade: duration}));
});

// Holds a parameter at a value (ParamAngleX to look somewhere fixed, a pose
// switch, ...); `release` lets go of it.
defineCommand("live2d.param", ({id, param, value, release}) => {
  edit(id, (spec) => {
    const {[param]: _removed, ...rest} = spec.params;
    return {...spec, params: release ? rest : {...rest, [param]: value}};
  });
});

// Blinking and idle picks are presentation: a generator of their own, so they
// never move ctx.random, whose draws the Story's commands rely on.
let seed = 0x2545f491;
function presentationRandom(): number {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return (seed >>> 0) / 4294967296;
}

let voiceVolume = 1;
ctx.settings.observe((settings) => {
  voiceVolume = settings.voiceVolume;
});

const live2d = new Live2DScene({
  readText: (path) => ctx.assets.readText(path),
  readBytes: (path) => ctx.assets.readBytes(path),
  random: presentationRandom,
  native: (service, payload) => native.request(service, payload),
  raw,
  logicalSize: () => ctx.renderer.logicalSize(),
  log: {info: (m) => ctx.log.info(m), warn: (m) => ctx.log.warn(m), error: (m) => ctx.log.error(m)},
  pointer: () => ({x: ctx.input.mouseX(), y: ctx.input.mouseY()}),
  line: () => {
    const line = ctx.session.dialogue();
    return line.active ? line : null;
  },
  voiceAudible: () => voiceVolume > 0,
});

// A load, a rollback or a new game replaced the saved state: show it as it is.
ctx.events.on("state.restored", () => live2d.restored());

// What each model is doing, for the game's own screens and for tests:
// ext.live2d.models is a list of {id, model, motion, expression, opacity,
// mouth, mouthDriver, lookX, lookY, leaving}. Published a few times a second.
let sinceReport = 0;
let lastReport = "";

// Not ctx.frame.onUpdate: Players before engine e16e850 handed it 0 seconds
// (src/frame.ts reads both payload shapes).
ctx.events.on("frame.update", (payload) => {
  const delta = frameDelta(payload);
  live2d.update(delta, scene.get());
  sinceReport += delta;
  if (sinceReport >= 0.1) {
    sinceReport = 0;
    const report = live2d.report();
    const text = JSON.stringify(report);
    if (text !== lastReport) {
      lastReport = text;
      ctx.ui.setData("ext.live2d.models", report as unknown as Parameters<typeof ctx.ui.setData>[1]);
    }
  }
});

ctx.events.on("engine.shutdown", () => {
  live2d.dispose();
});
