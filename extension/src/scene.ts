// The models on screen. `SceneState` is what a save holds (which models, where,
// what they were told to do); everything else (Core handles, meshes, the clock
// of a motion, fades in progress) is rebuilt from it by `Live2DScene.update`,
// which runs every frame. Commands only edit the state, so a load or rollback
// needs one rule only: the next frame makes the screen match whatever state
// came back, at once (`restored`), without replaying one-shot motions.

import {
  ENVELOPE_RATE, Gaze, Mouth, clamp,
  type LineInfo, type LipSyncSpec, type LookSpec,
} from "./expressive.ts";
import {parseModel3, type Model3} from "./model3.ts";
import {
  applyBreath, Blinker, ExpressionPlayer, MotionPlayer, parseExpression, parseMotion,
  type Expression, type Motion,
} from "./motion.ts";
import {ParameterBank} from "./parameters.ts";
import {parsePose, PosePlayer} from "./pose.ts";
import {
  decodeCoreLoaded, decodeCreate, decodeEnvelope, decodeUpdate, encodeEnvelopeRequest, encodeUpdate, encodeUtf8,
  type CreatedModel,
} from "./protocol.ts";
import {ModelRenderer, type RawLike, type RenderPhaseLike} from "./renderer.ts";

export type MotionRequest = {
  readonly group: string;
  readonly index: number;
  readonly loop: boolean;
  /** Changes with every command, so asking for the same motion again restarts it. */
  readonly serial: number;
};

/** Where a model draws: over the stage (backgrounds and sprites), or over the game's screens too. */
export type ModelLayer = "stage" | "overlay";

export type ModelSpec = {
  /** Project path of the .model3.json. */
  readonly model: string;
  /** Where the bottom centre of the canvas stands, as fractions of the screen (0.5, 1 is bottom centre). */
  readonly x: number;
  readonly y: number;
  /** How tall the canvas is, as a fraction of the screen height. */
  readonly height: number;
  readonly z: number;
  /** Motion group looped while nothing else plays ("" for none). */
  readonly idle: string;
  readonly breath: boolean;
  readonly blink: boolean;
  readonly motion: MotionRequest | null;
  /** Expression name from the model3.json ("" for none). */
  readonly expression: string;
  /** Parameters the script holds at a value (head turns, a fixed pose, ...). */
  readonly params: {readonly [id: string]: number};
  /** Drawn flipped left to right. */
  readonly mirror: boolean;
  /** 0 invisible ... 1 opaque. */
  readonly opacity: number;
  /** 0 black ... 1 as drawn (dims a character who is not speaking). */
  readonly brightness: number;
  /** Seconds the last change of opacity or brightness takes. */
  readonly fade: number;
  /** Seconds the last change of x, y or height takes. */
  readonly moveTime: number;
  readonly look: LookSpec;
  readonly lipsync: LipSyncSpec;
  readonly layer: ModelLayer;
};

export type SceneState = {
  /** Path of the Cubism Core library; empty uses the one beside the plugin. */
  readonly core: string;
  readonly models: {readonly [id: string]: ModelSpec};
};

/** The defaults for fields a version-1 save (extension 0.3 and older) does not have. */
export const SPEC_DEFAULTS = {
  mirror: false, opacity: 1, brightness: 1, fade: 0, moveTime: 0,
  look: {mode: "off", x: 0.5, y: 0.5} as LookSpec,
  lipsync: {mode: "auto", speaker: "", gain: 1} as LipSyncSpec,
  layer: "stage" as ModelLayer,
} as const;

/** Brings a saved state of any earlier version up to this one. */
export function migrateState(saved: unknown): SceneState {
  const state = (saved ?? {}) as {core?: unknown; models?: Record<string, Partial<ModelSpec>>};
  const models: Record<string, ModelSpec> = {};
  for (const [id, spec] of Object.entries(state.models ?? {})) {
    models[id] = {
      x: 0.5, y: 1, height: 1, z: 0, idle: "", breath: true, blink: true, motion: null, expression: "", params: {},
      ...SPEC_DEFAULTS, ...spec,
    } as ModelSpec;
  }
  return {core: typeof state.core === "string" ? state.core : "", models};
}

export interface SceneHost {
  readText(path: string): string;
  /** A packaged file's bytes (ctx.assets.readBytes). */
  readBytes(path: string): Uint8Array;
  /** A number in [0, 1) for blinking and idle picks (presentation only). */
  random(): number;
  /** Calls a native service synchronously. */
  native(service: string, payload: Uint8Array): Uint8Array;
  readonly raw: RawLike;
  /** The logical screen size the fractions in `ModelSpec` refer to. */
  logicalSize(): {readonly w: number; readonly h: number};
  readonly log: {info(message: string): void; warn(message: string): void; error(message: string): void};
  /** The pointer in logical pixels, or null where there is none. */
  pointer?(): {readonly x: number; readonly y: number} | null;
  /** The line on screen, or null outside the Story. */
  line?(): LineInfo | null;
  /** False when voices are muted (lip sync then follows the text). */
  voiceAudible?(): boolean;
}

/** Mesh ids are letters, digits, dot, dash and underscore. */
function meshPrefix(id: string, generation: number): string {
  return `l2d.${id.replace(/[^A-Za-z0-9._-]/gu, "_")}.${generation}`;
}

/** The idle motion to play next of `count`: any at random, but not `previous` again. `random` is in [0, 1). */
export function nextIdleIndex(count: number, previous: number, random: number): number {
  if (count <= 1) return 0;
  if (previous < 0 || previous >= count) return Math.min(count - 1, Math.floor(random * count));
  const pick = Math.min(count - 2, Math.floor(random * (count - 1)));
  return pick >= previous ? pick + 1 : pick;
}

/** A value that eases from where it is to a new target over a given time. */
class Tween {
  private from: number;
  private to: number;
  private elapsed = 0;
  private duration = 0;
  value: number;

  constructor(value: number) {
    this.from = this.to = this.value = value;
  }

  target(to: number, seconds: number): void {
    if (to === this.to) return;
    this.from = this.value;
    this.to = to;
    this.elapsed = 0;
    this.duration = Math.max(0, seconds);
    if (this.duration === 0) this.value = to;
  }

  snap(to: number): void {
    this.from = this.to = this.value = to;
    this.duration = 0;
  }

  advance(deltaSeconds: number): void {
    if (this.value === this.to) return;
    this.elapsed += deltaSeconds;
    const t = this.duration <= 0 ? 1 : Math.min(1, this.elapsed / this.duration);
    const eased = t * t * (3 - 2 * t);
    this.value = t >= 1 ? this.to : this.from + (this.to - this.from) * eased;
  }

  get settled(): boolean {
    return this.value === this.to;
  }
}

/** What the scene publishes about each model (screen data, tests). */
export interface ModelReport {
  readonly id: string;
  readonly model: string;
  readonly motion: string;
  readonly expression: string;
  readonly opacity: number;
  readonly brightness: number;
  readonly x: number;
  readonly y: number;
  readonly height: number;
  readonly mirror: boolean;
  readonly mouth: number;
  readonly mouthDriver: "voice" | "text" | "none";
  readonly lookX: number;
  readonly lookY: number;
  readonly leaving: boolean;
}

class ModelInstance {
  readonly id: string;
  readonly modelPath: string;
  readonly layer: ModelLayer;
  private readonly host: SceneHost;
  private readonly model3: Model3;
  private readonly created: CreatedModel;
  private readonly renderer: ModelRenderer;
  private readonly bank: ParameterBank;
  private readonly blinker: Blinker;
  private readonly pose: PosePlayer | null = null;
  private readonly lipIds: readonly string[];
  private readonly motions = new Map<string, Motion>();
  private readonly expressions = new Map<string, Expression>();
  private motion: MotionPlayer | null = null;
  private motionName = "";
  private motionSerial = -1;
  private idlePlaying = "";
  private idleIndex = -1;
  private expression: ExpressionPlayer | null = null;
  private expressionName = "";
  private clock = 0;
  private readonly warned = new Set<string>();
  private readonly x: Tween;
  private readonly y: Tween;
  private readonly height: Tween;
  private readonly opacity: Tween;
  private readonly brightness: Tween;
  private readonly gaze = new Gaze();
  private readonly mouth = new Mouth();
  private readonly envelopes: (voice: string) => Float32Array | null;
  /** The spec of the last frame, which a model fading out after `hide` keeps following. */
  private last: ModelSpec;
  /** Set by `hide` with a fade: the model fades out, then goes. */
  leaving = false;

  constructor(id: string, generation: number, spec: ModelSpec, host: SceneHost, fadeIn: boolean,
              envelopes: (voice: string) => Float32Array | null) {
    this.id = id;
    this.envelopes = envelopes;
    this.last = spec;
    this.host = host;
    this.modelPath = spec.model;
    this.layer = spec.layer;
    this.model3 = parseModel3(host.readText(spec.model), spec.model);
    this.created = decodeCreate(host.native("live2d.model.create", host.readBytes(this.model3.moc)));
    const description = this.created.description;
    this.bank = new ParameterBank(description.parameters, description.parts);
    if (this.model3.pose) {
      try {
        this.pose = new PosePlayer(parsePose(host.readText(this.model3.pose)));
        this.pose.reset(this.bank);
        this.bank.save();
      } catch (error) {
        this.warnOnce(`Live2D: ${this.modelPath}: its pose3.json cannot be read (${String(error)}); every part shows`);
      }
    }
    this.blinker = new Blinker(this.model3.eyeBlinkIds.filter((eye) => this.bank.has(eye)), () => host.random());
    const lips = this.model3.lipSyncIds.filter((lip) => this.bank.has(lip));
    this.lipIds = lips.length > 0 ? lips : this.bank.has("ParamMouthOpenY") ? ["ParamMouthOpenY"] : [];
    this.x = new Tween(spec.x);
    this.y = new Tween(spec.y);
    this.height = new Tween(spec.height);
    this.opacity = new Tween(fadeIn && spec.fade > 0 ? 0 : spec.opacity);
    this.opacity.target(spec.opacity, fadeIn ? spec.fade : 0);
    this.brightness = new Tween(spec.brightness);
    this.renderer = new ModelRenderer({
      name: meshPrefix(id, generation), raw: host.raw, description,
      textures: this.model3.textures.map((path) => host.raw.asset(path)),
      phase: phaseOf(spec.layer), order: spec.z * 1000,
      warn: (message) => host.log.warn(message),
    });
  }

  private warnOnce(message: string): void {
    if (this.warned.has(message)) return;
    this.warned.add(message);
    this.host.log.warn(message);
  }

  private loadMotion(group: string, index: number): {motion: Motion; fadeIn: number | undefined; fadeOut: number | undefined} | null {
    const entry = this.model3.motions[group]?.[index];
    if (!entry) {
      this.warnOnce(`Live2D: ${this.modelPath} has no motion ${group}[${index}]`);
      return null;
    }
    let motion = this.motions.get(entry.file);
    if (!motion) {
      motion = parseMotion(this.host.readText(entry.file));
      this.motions.set(entry.file, motion);
    }
    return {motion, fadeIn: entry.fadeIn, fadeOut: entry.fadeOut};
  }

  private play(group: string, index: number, loop: boolean): boolean {
    const loaded = this.loadMotion(group, index);
    if (!loaded) return false;
    this.motion = new MotionPlayer(loaded.motion, loop || loaded.motion.loop, loaded.fadeIn, loaded.fadeOut);
    this.motionName = `${group}[${index}]`;
    return true;
  }

  private chooseMotion(spec: ModelSpec): void {
    if (spec.motion && spec.motion.serial !== this.motionSerial) {
      this.motionSerial = spec.motion.serial;
      this.idlePlaying = "";
      this.play(spec.motion.group, spec.motion.index, spec.motion.loop);
    }
    if (this.motion?.finished) {
      this.motion = null;
      this.motionName = "";
    }
    if (!this.motion && spec.idle !== "") {
      // Like Cubism's samples: each idle motion plays once, then another of
      // the group (never the same one twice in a row), each fading in from
      // the pose the last one left.
      this.idlePlaying = spec.idle;
      this.idleIndex = nextIdleIndex(this.model3.motions[spec.idle]?.length ?? 0, this.idleIndex, this.host.random());
      this.play(spec.idle, this.idleIndex, false);
    } else if (this.motion && this.idlePlaying !== "" && spec.idle !== this.idlePlaying) {
      this.motion = null;
      this.motionName = "";
      this.idlePlaying = "";
    }
  }

  private chooseExpression(spec: ModelSpec): void {
    if (spec.expression === this.expressionName) return;
    this.expressionName = spec.expression;
    this.expression = null;
    if (spec.expression === "") return;
    const path = this.model3.expressions[spec.expression];
    if (!path) {
      this.warnOnce(`Live2D: ${this.modelPath} has no expression '${spec.expression}'`);
      return;
    }
    let expression = this.expressions.get(path);
    if (!expression) {
      expression = parseExpression(this.host.readText(path));
      this.expressions.set(path, expression);
    }
    this.expression = new ExpressionPlayer(expression);
  }

  /** The look target relative to this model's face on screen, -1..1 each way (x right, y up). */
  private lookTarget(spec: ModelSpec, screen: {w: number; h: number}): {dx: number; dy: number} {
    let point: {x: number; y: number} | null = null;
    if (spec.look.mode === "pointer") point = this.host.pointer?.() ?? null;
    else if (spec.look.mode === "point") point = {x: spec.look.x * screen.w, y: spec.look.y * screen.h};
    if (!point) return {dx: 0, dy: 0};
    // The face: the top fifth of the canvas, roughly, whatever the model.
    const faceX = this.x.value * screen.w;
    const faceY = (this.y.value - this.height.value * 0.8) * screen.h;
    const reach = Math.max(1, this.height.value * screen.h * 0.6);
    const dx = clamp((point.x - faceX) / reach, -1, 1);
    const dy = clamp((faceY - point.y) / reach, -1, 1);
    return {dx, dy};
  }

  /** After a load or rollback: everything where the state says, one-shot motions not replayed. */
  restore(spec: ModelSpec, screen: {w: number; h: number}): void {
    this.x.snap(spec.x);
    this.y.snap(spec.y);
    this.height.snap(spec.height);
    this.opacity.snap(spec.opacity);
    this.brightness.snap(spec.brightness);
    if (spec.motion) {
      this.motionSerial = spec.motion.serial;
      if (spec.motion.loop) this.play(spec.motion.group, spec.motion.index, true);
      else if (this.idlePlaying === "") {
        this.motion = null;
        this.motionName = "";
      }
    }
    const target = this.lookTarget(spec, screen);
    this.gaze.snap(spec.look.mode === "off" ? 0 : target.dx, spec.look.mode === "off" ? 0 : target.dy);
    this.mouth.reset();
    this.leaving = false;
  }

  /** Starts fading out; `true` once it is gone. */
  fadeOut(seconds: number): void {
    this.leaving = true;
    this.opacity.target(0, seconds);
  }

  get gone(): boolean {
    return this.leaving && this.opacity.settled && this.opacity.value <= 0;
  }

  tick(deltaSeconds: number, wanted: ModelSpec | null): void {
    const spec = this.leaving || wanted === null ? this.last : wanted;
    this.last = spec;
    this.clock += deltaSeconds;
    const screen = this.host.logicalSize();
    if (!this.leaving) {
      this.x.target(spec.x, spec.moveTime);
      this.y.target(spec.y, spec.moveTime);
      this.height.target(spec.height, spec.moveTime);
      this.opacity.target(spec.opacity, spec.fade);
      this.brightness.target(spec.brightness, spec.fade);
      this.renderer.setOrder(spec.z * 1000);
    }
    for (const tween of [this.x, this.y, this.height, this.opacity, this.brightness]) tween.advance(deltaSeconds);

    this.chooseMotion(spec);
    this.chooseExpression(spec);
    this.bank.restore();
    if (this.motion) {
      this.motion.advance(deltaSeconds);
      this.motion.apply(this.bank, 1);
    }
    this.bank.save();
    this.pose?.apply(this.bank, deltaSeconds);
    if (this.expression) {
      this.expression.advance(deltaSeconds);
      this.expression.apply(this.bank, 1);
    }
    if (spec.breath) applyBreath(this.bank, this.clock);
    const target = this.lookTarget(spec, screen);
    this.gaze.advance(deltaSeconds, target.dx, target.dy);
    this.gaze.apply(this.bank, spec.mirror);
    if (spec.blink) {
      this.blinker.advance(deltaSeconds);
      this.blinker.apply(this.bank, (parameter) => this.motion?.controls(parameter) ?? false);
    }
    this.mouth.advance(deltaSeconds, spec.lipsync, this.id, this.host.line?.() ?? null,
      this.host.voiceAudible?.() ?? true, this.envelopes);
    this.mouth.apply(this.bank, this.lipIds);
    for (const [parameter, value] of Object.entries(spec.params)) this.bank.set(parameter, value);

    // The native side returns vertices in canvas pixels (model units * ppu, y
    // down from the canvas's top-left; model space has y up and its origin at
    // (ox, oy)), so these never change; placing the model is a mesh transform.
    const canvas = this.created.description.canvas;
    const scale = (this.height.value * screen.h) / canvas.h;
    const sx = spec.mirror ? -scale : scale;
    this.renderer.setTransform({
      a: sx, b: 0, c: 0, d: scale,
      tx: this.x.value * screen.w - (canvas.w / 2) * sx,
      ty: this.y.value * screen.h - canvas.h * scale,
    });
    const light = this.brightness.value;
    const request = encodeUpdate({
      handle: this.created.handle, forceAll: false, transform: [canvas.ppu, -canvas.ppu, canvas.ox, canvas.oy],
      parameters: this.bank.values, partOpacities: this.bank.partValues,
      color: [light, light, light, this.opacity.value],
    });
    this.renderer.apply(decodeUpdate(this.host.native("live2d.model.update", request), this.created.description));
  }

  report(): ModelReport {
    const gaze = this.gaze.value;
    return {
      id: this.id, model: this.modelPath, motion: this.motionName, expression: this.expressionName,
      opacity: round(this.opacity.value), brightness: round(this.brightness.value),
      x: round(this.x.value), y: round(this.y.value), height: round(this.height.value), mirror: this.last.mirror,
      mouth: round(this.mouth.value), mouthDriver: this.mouth.driver,
      lookX: round(gaze.x), lookY: round(gaze.y), leaving: this.leaving,
    };
  }

  dispose(): void {
    this.renderer.dispose();
    const handle = new Uint8Array(4);
    new DataView(handle.buffer).setUint32(0, this.created.handle, true);
    try {
      this.host.native("live2d.model.release", handle);
    } catch (error) {
      this.host.log.warn(`Live2D: releasing a model failed: ${String(error)}`);
    }
  }
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function phaseOf(layer: ModelLayer): RenderPhaseLike {
  return layer === "overlay" ? "after-ui" : "after-stage";
}

export class Live2DScene {
  private readonly host: SceneHost;
  private readonly instances = new Map<string, ModelInstance>();
  /** Models fading out after `hide`, until they are gone. */
  private readonly leaving: ModelInstance[] = [];
  /** (id|model) pairs that failed to load, so a bad model is reported once, not every frame. */
  private readonly failed = new Set<string>();
  /** Fades the next frame applies to models that `hide` removed: id -> seconds. */
  private readonly exits = new Map<string, number>();
  /** Voice envelopes by path; null for a voice the plugin could not read. */
  private readonly envelopeCache = new Map<string, Float32Array | null>();
  private coreLoaded: string | null = null;
  private coreFailed: string | null = null;
  private restoring = false;
  private generation = 0;

  constructor(host: SceneHost) {
    this.host = host;
  }

  /** Models currently on screen (tests, diagnostics). */
  get loaded(): readonly string[] {
    return [...this.instances.keys()];
  }

  /** What each model is doing (published as screen data; tests). */
  report(): ModelReport[] {
    return [...this.instances.values(), ...this.leaving].map((instance) => instance.report());
  }

  /** `hide` with a fade: the next update fades the model out instead of removing it at once. */
  exit(id: string, seconds: number): void {
    if (seconds > 0) this.exits.set(id, seconds);
  }

  /** The saved state was replaced (load, rollback, new game): the next update shows it as it is. */
  restored(): void {
    this.restoring = true;
    this.exits.clear();
  }

  private ensureCore(path: string): boolean {
    if (this.coreLoaded === path) return true;
    if (this.coreFailed === path) return false;
    try {
      const version = decodeCoreLoaded(this.host.native("live2d.core.load", encodeUtf8(path)));
      this.host.log.info(`Live2D: Cubism Core 0x${version.toString(16)} loaded`);
      this.coreLoaded = path;
      return true;
    } catch (error) {
      this.coreFailed = path;
      this.host.log.error(`Live2D: ${String(error)}`);
      return false;
    }
  }

  private envelope(voice: string): Float32Array | null {
    if (this.envelopeCache.has(voice)) return this.envelopeCache.get(voice)!;
    let result: Float32Array | null = null;
    try {
      result = decodeEnvelope(this.host.native("live2d.audio.envelope", encodeEnvelopeRequest(ENVELOPE_RATE, this.host.readBytes(voice))));
    } catch (error) {
      this.host.log.warn(`Live2D: lip sync follows the text for ${voice}: ${String(error)}`);
    }
    if (this.envelopeCache.size >= 64) this.envelopeCache.delete(this.envelopeCache.keys().next().value!);
    this.envelopeCache.set(voice, result);
    return result;
  }

  update(deltaSeconds: number, state: SceneState): void {
    const restoring = this.restoring;
    this.restoring = false;
    if (restoring) {
      for (const instance of this.leaving) instance.dispose();
      this.leaving.length = 0;
    }
    for (const [id, instance] of this.instances) {
      const wanted = state.models[id];
      if (wanted && wanted.model === instance.modelPath && wanted.layer === instance.layer) continue;
      this.instances.delete(id);
      const fade = wanted ? 0 : this.exits.get(id) ?? 0;
      if (fade > 0 && !restoring) {
        instance.fadeOut(fade);
        this.leaving.push(instance);
      } else {
        instance.dispose();
      }
    }
    this.exits.clear();
    const screen = this.host.logicalSize();
    const wanted = Object.entries(state.models);
    if (wanted.length > 0 || this.leaving.length > 0) {
      if (!this.ensureCore(state.core)) return;
    }
    for (let at = this.leaving.length - 1; at >= 0; at -= 1) {
      const instance = this.leaving[at]!;
      try {
        instance.tick(deltaSeconds, null);
      } catch {
        instance.leaving = true;
      }
      if (instance.gone) {
        instance.dispose();
        this.leaving.splice(at, 1);
      }
    }
    for (const [id, spec] of wanted) {
      let instance = this.instances.get(id);
      const failure = `${id}|${spec.model}`;
      if (!instance) {
        if (this.failed.has(failure)) continue;
        try {
          this.generation += 1;
          instance = new ModelInstance(id, this.generation, spec, this.host, !restoring, (voice) => this.envelope(voice));
          this.instances.set(id, instance);
        } catch (error) {
          this.failed.add(failure);
          this.host.log.error(`Live2D: cannot load '${id}' (${spec.model}): ${String(error)}`);
          continue;
        }
      }
      try {
        if (restoring) instance.restore(spec, screen);
        instance.tick(deltaSeconds, spec);
      } catch (error) {
        this.failed.add(failure);
        instance.dispose();
        this.instances.delete(id);
        this.host.log.error(`Live2D: '${id}' stopped: ${String(error)}`);
      }
    }
  }

  dispose(): void {
    for (const instance of this.instances.values()) instance.dispose();
    for (const instance of this.leaving) instance.dispose();
    this.instances.clear();
    this.leaving.length = 0;
    this.coreLoaded = null;
  }
}
