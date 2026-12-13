// The 0.4 features against the real plugin and the mock Core's puppet (the
// sample's model): fades, brightness, mirror, eased moves, draw order, look-at,
// lip sync (voice through the plugin's envelope service, and text), pose,
// restoring after a load or rollback, and the envelope service itself.
// Run through tools/test.mjs; skipped without LIVE2D_NATIVE_BUILD.

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {test, type TestContext} from "node:test";
import {fileURLToPath} from "node:url";

import {Gaze, Mouth, speakers, type LineInfo} from "../src/expressive.ts";
import {ParameterBank} from "../src/parameters.ts";
import {parsePose, PosePlayer} from "../src/pose.ts";
import {decodeEnvelope, encodeEnvelopeRequest} from "../src/protocol.ts";
import {Live2DScene, migrateState, SPEC_DEFAULTS, type ModelSpec, type SceneHost, type SceneState} from "../src/scene.ts";
import {FakeRaw, HarnessNative, nativeBuild} from "./support.ts";

const skip = nativeBuild === null || nativeBuild.plugin === "" ? "run tools/test.mjs (it builds the plugin, the mock Core and the harness)" : false;

const sample = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "sample");
const PUPPET = "Assets/Live2D/Puppet/puppet.model3.json";

/** The sample's puppet files, read from sample/ as the game would. */
function readSample(path: string): Buffer {
  return readFileSync(join(sample, path));
}

/** A 16-bit mono WAV: `seconds` of a sine at `amplitude` (0-1), silence after `silentAfter`. */
function wav(seconds: number, amplitude: number, silentAfter = seconds, rate = 8000, bits: 8 | 16 | 32 = 16): Uint8Array {
  const count = Math.round(seconds * rate);
  const bytesPerSample = bits / 8;
  const data = Buffer.alloc(count * bytesPerSample);
  for (let i = 0; i < count; i += 1) {
    const value = i / rate < silentAfter ? amplitude * Math.sin((2 * Math.PI * 220 * i) / rate) : 0;
    if (bits === 8) data.writeUInt8(Math.round(128 + value * 127), i);
    else if (bits === 16) data.writeInt16LE(Math.round(value * 32767), i * 2);
    else data.writeFloatLE(value, i * 4);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "latin1");
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8, "latin1");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(bits === 32 ? 3 : 1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * bytesPerSample, 28);
  header.writeUInt16LE(bytesPerSample, 32);
  header.writeUInt16LE(bits, 34);
  header.write("data", 36, "latin1");
  header.writeUInt32LE(data.length, 40);
  return new Uint8Array(Buffer.concat([header, data]));
}

function spec(overrides: Partial<ModelSpec> = {}): ModelSpec {
  return {
    model: PUPPET, x: 0.5, y: 1, height: 1, z: 0, idle: "", breath: false, blink: false, motion: null, expression: "",
    params: {}, ...SPEC_DEFAULTS, ...overrides,
  };
}

interface Setup {
  raw: FakeRaw;
  log: string[];
  scene: Live2DScene;
  native: HarnessNative;
  run(frames: number, state: SceneState, seconds?: number): void;
  state(models: Record<string, ModelSpec>): SceneState;
  line: {current: LineInfo | null};
  pointer: {current: {x: number; y: number} | null};
  files: Record<string, Uint8Array>;
}

function setup(context: TestContext): Setup {
  const native = new HarnessNative(nativeBuild!.plugin, nativeBuild!.harness);
  context.after(() => native.close());
  const raw = new FakeRaw();
  const log: string[] = [];
  const files: Record<string, Uint8Array> = {};
  const line: {current: LineInfo | null} = {current: null};
  const pointer: {current: {x: number; y: number} | null} = {current: null};
  const read = (path: string): Uint8Array => files[path] ?? new Uint8Array(readSample(path));
  let random = 1;
  const host: SceneHost = {
    readText: (path) => Buffer.from(read(path)).toString("utf8"),
    readBytes: read,
    random: () => (random = (random * 16807) % 2147483647) / 2147483647,
    native: (service, payload) => native.request(service, payload),
    raw,
    logicalSize: () => ({w: 1280, h: 720}),
    log: {info: (m) => log.push(`info ${m}`), warn: (m) => log.push(`warn ${m}`), error: (m) => log.push(`error ${m}`)},
    pointer: () => pointer.current,
    line: () => line.current,
    voiceAudible: () => true,
  };
  const scene = new Live2DScene(host);
  context.after(() => scene.dispose());
  return {
    raw, log, scene, native, line, pointer, files,
    state: (models) => ({core: nativeBuild!.core, models}),
    run: (frames, state, seconds = 1 / 60) => {
      for (let frame = 0; frame < frames; frame += 1) {
        raw.beginFrame();
        scene.update(seconds, state);
      }
    },
  };
}

const report = (scene: Live2DScene, id = "p") => scene.report().find((model) => model.id === id)!;
const meshesOf = (raw: FakeRaw) => [...raw.meshes.values()].filter((mesh) => !mesh.destroyed && mesh.vertexCount > 0);
/** The first vertex color (r, g, b, a) of the first drawn run. */
const firstColor = (raw: FakeRaw) => {
  const mesh = raw.drawn()[0]!;
  return [...mesh.vertexData.slice(4, 8)].map((value) => Math.round(value * 100) / 100);
};

test("the puppet loads with the mock Core: 15 drawables, irises masked by the eye whites", {skip}, (context) => {
  const {raw, log, run, state, scene} = setup(context);
  run(2, state({p: spec()}));
  assert.deepEqual(log.filter((line) => line.startsWith("error")), []);
  assert.deepEqual(scene.loaded, ["p"]);
  // ArmB is hidden by the pose (PartArmB starts at 0) and the blush (ParamCheek 0).
  const masked = raw.drawn().filter((mesh) => mesh.options.mask);
  assert.equal(masked.length, 2, "two runs are clipped: the irises");
  assert.ok(raw.drawn().every((mesh) => mesh.options.phase === undefined || mesh.options.phase === "after-stage"));
});

test("show fades in over `fade` seconds; brightness and opacity reach every vertex color", {skip}, (context) => {
  const {raw, run, state, scene} = setup(context);
  run(1, state({p: spec({fade: 1})}), 0.25);
  const early = report(scene).opacity;
  assert.ok(early > 0 && early < 0.5, `a quarter second into a one-second fade: ${early}`);
  run(5, state({p: spec({fade: 1})}), 0.25);
  assert.equal(report(scene).opacity, 1);
  assert.deepEqual(firstColor(raw), [1, 1, 1, 1]);
  run(3, state({p: spec({fade: 0, brightness: 0.5, opacity: 0.8})}));
  assert.deepEqual(firstColor(raw), [0.5, 0.5, 0.5, 0.8]);
});

test("hide with a fade keeps the model until it has faded, then releases it", {skip}, (context) => {
  const {raw, run, state, scene} = setup(context);
  run(2, state({p: spec()}));
  scene.exit("p", 0.5);
  run(1, state({}), 0.1);
  assert.equal(report(scene).leaving, true);
  assert.ok(meshesOf(raw).length > 0);
  run(10, state({}), 0.1);
  assert.equal(scene.report().length, 0);
  assert.equal(meshesOf(raw).length, 0, "every mesh destroyed");
});

test("hide without a fade, and a restore during a fade, remove at once", {skip}, (context) => {
  const {raw, run, state, scene} = setup(context);
  run(2, state({p: spec()}));
  run(1, state({}));
  assert.equal(meshesOf(raw).length, 0);
  run(2, state({p: spec()}));
  scene.exit("p", 2);
  run(1, state({}), 0.1);
  scene.restored();
  run(1, state({}), 0.1);
  assert.equal(scene.report().length, 0);
});

test("mirror flips the transform; move eases over its duration; z reorders the meshes", {skip}, (context) => {
  const {raw, run, state, scene} = setup(context);
  run(2, state({p: spec()}));
  assert.ok(raw.drawn()[0]!.options.transform!.a > 0);
  run(1, state({p: spec({mirror: true})}));
  assert.ok(raw.drawn()[0]!.options.transform!.a < 0);
  run(1, state({p: spec({mirror: true, x: 0.8, moveTime: 1})}), 0.5);
  const half = report(scene).x;
  assert.ok(half > 0.5 && half < 0.8, `half way: ${half}`);
  run(3, state({p: spec({mirror: true, x: 0.8, moveTime: 1})}), 0.5);
  assert.equal(report(scene).x, 0.8);
  const before = Math.min(...raw.drawn().map((mesh) => mesh.options.order ?? 0));
  run(1, state({p: spec({x: 0.8, z: 3})}));
  assert.equal(Math.min(...raw.drawn().map((mesh) => mesh.options.order ?? 0)), before + 3000);
});

test("look follows the pointer and a point, and eases back when off", {skip}, (context) => {
  const {run, state, scene, pointer} = setup(context);
  pointer.current = {x: 0, y: 100};
  run(60, state({p: spec({look: {mode: "pointer", x: 0.5, y: 0.5}})}));
  assert.ok(report(scene).lookX < -0.5, `left: ${report(scene).lookX}`);
  assert.ok(report(scene).lookY > 0, "up: the pointer is above the face");
  run(60, state({p: spec({look: {mode: "point", x: 1, y: 0.5}})}));
  assert.ok(report(scene).lookX > 0.5, `right: ${report(scene).lookX}`);
  run(90, state({p: spec({look: {mode: "off", x: 0.5, y: 0.5}})}));
  assert.ok(Math.abs(report(scene).lookX) < 0.01);
});

test("lip sync follows a voice's loudness through the plugin, then the text when there is no voice", {skip}, (context) => {
  const {run, state, scene, line, files} = setup(context);
  files["Assets/voice/a.wav"] = wav(0.5, 0.4, 0.25);
  line.current = {active: true, speaker: "p", voice: "Assets/voice/a.wav", fullText: "a", finished: false};
  run(6, state({p: spec()}));
  assert.equal(report(scene).mouthDriver, "voice");
  assert.ok(report(scene).mouth > 0.5, `loud: ${report(scene).mouth}`);
  run(45, state({p: spec()}));
  assert.equal(report(scene).mouth, 0, "closed again in the silence after 0.25 s");
  line.current = {active: true, speaker: "P", voice: "", fullText: "b", finished: false};
  run(5, state({p: spec()}));
  assert.equal(report(scene).mouthDriver, "text", "speaker names match ignoring case");
  line.current = {...line.current, finished: true};
  run(30, state({p: spec()}));
  assert.equal(report(scene).mouth, 0);
  line.current = {active: true, speaker: "someone else", voice: "", fullText: "c", finished: false};
  run(5, state({p: spec()}));
  assert.equal(report(scene).mouthDriver, "none");
});

test("a voice the plugin cannot read falls back to the text, with one warning", {skip}, (context) => {
  const {run, state, scene, line, files, log} = setup(context);
  files["Assets/voice/b.ogg"] = new Uint8Array(Buffer.from("OggS not really an ogg"));
  line.current = {active: true, speaker: "小春", voice: "Assets/voice/b.ogg", fullText: "x", finished: false};
  run(5, state({p: spec({lipsync: {mode: "auto", speaker: "白音, 小春", gain: 1}})}));
  assert.equal(report(scene).mouthDriver, "text");
  line.current = {...line.current, fullText: "y"};
  run(5, state({p: spec({lipsync: {mode: "auto", speaker: "白音, 小春", gain: 1}})}));
  assert.equal(log.filter((entry) => entry.includes("lip sync follows the text")).length, 1);
  line.current = {...line.current, fullText: "z"};
  run(5, state({p: spec({lipsync: {mode: "voice", speaker: "小春", gain: 1}})}));
  assert.equal(report(scene).mouthDriver, "none", "voice mode does not fall back");
});

test("the wave motion switches the arm pose; after a restore a one-shot motion is not replayed", {skip}, (context) => {
  const {run, state, scene} = setup(context);
  const waving = spec({motion: {group: "TapBody", index: 0, loop: false, serial: 1}, idle: "Idle"});
  run(60, state({p: waving}));
  assert.equal(report(scene).motion, "TapBody[0]");
  run(120, state({p: waving}));
  assert.match(report(scene).motion, /^Idle\[/u, "back to idle after 2.4 s");
  scene.restored();
  run(2, state({p: waving}));
  assert.match(report(scene).motion, /^Idle\[/u, "the restored state's motion is not played again");
  const looping = spec({motion: {group: "TapBody", index: 0, loop: true, serial: 2}, idle: "Idle"});
  run(2, state({p: looping}));
  scene.restored();
  run(2, state({p: looping}));
  assert.equal(report(scene).motion, "TapBody[0]", "a looping motion resumes");
});

test("pose: one arm at a time, crossfading", () => {
  const pose = parsePose(readSample("Assets/Live2D/Puppet/puppet.pose3.json").toString("utf8"));
  const bank = new ParameterBank([], ["PartBody", "PartArmA", "PartArmB"]);
  const player = new PosePlayer(pose);
  player.reset(bank);
  bank.save();
  assert.deepEqual([bank.part("PartArmA"), bank.part("PartArmB")], [1, 0]);
  // A motion raises ArmB: it fades in over 0.3 s, ArmA stays until ArmB is half in.
  bank.restore();
  bank.setPart("PartArmA", 0);
  bank.setPart("PartArmB", 1);
  player.apply(bank, 0.1);
  assert.ok(bank.part("PartArmB")! > 0.3 && bank.part("PartArmB")! < 0.4);
  assert.equal(bank.part("PartArmA"), 1);
  bank.setPart("PartArmA", 0);
  bank.setPart("PartArmB", 1);
  player.apply(bank, 0.3);
  assert.deepEqual([bank.part("PartArmA"), bank.part("PartArmB")], [0, 1]);
});

test("Gaze eases toward its target; mirror flips which way the model turns", () => {
  const bank = new ParameterBank([
    {id: "ParamAngleX", min: -30, max: 30, def: 0}, {id: "ParamEyeBallX", min: -1, max: 1, def: 0},
  ], []);
  const gaze = new Gaze();
  gaze.advance(1 / 60, 1, 0);
  assert.ok(gaze.value.x > 0 && gaze.value.x < 0.2);
  gaze.snap(1, 0);
  gaze.apply(bank);
  assert.equal(bank.get("ParamAngleX"), 30);
  bank.reset();
  gaze.apply(bank, true);
  assert.equal(bank.get("ParamEyeBallX"), -1);
});

test("Mouth: names are matched as written, any of a list, the id by default", () => {
  assert.deepEqual(speakers("", "人偶"), ["人偶"]);
  assert.deepEqual(speakers(" 白音 ,Koharu,", "x"), ["白音", "koharu"]);
  const mouth = new Mouth();
  const line: LineInfo = {active: true, speaker: "Koharu", voice: "", fullText: "hello", finished: false};
  for (let frame = 0; frame < 10; frame += 1)
    mouth.advance(1 / 60, {mode: "text", speaker: "白音,koharu", gain: 1}, "x", line, true, () => null);
  assert.equal(mouth.driver, "text");
  assert.ok(mouth.value > 0);
});

test("migrateState: a version-1 save gets the new fields' defaults", () => {
  const migrated = migrateState({core: "", models: {haru: {model: "a.model3.json", x: 0.3, y: 1, height: 1, z: 2, idle: "Idle",
    breath: true, blink: true, motion: null, expression: "F01", params: {}}}});
  assert.deepEqual(migrated.models.haru, {...spec({model: "a.model3.json", x: 0.3, z: 2, idle: "Idle", breath: true, blink: true,
    expression: "F01"})});
});

test("the envelope service measures WAV (8, 16-bit PCM, float) and refuses what it cannot read", {skip}, (context) => {
  const native = new HarnessNative(nativeBuild!.plugin, nativeBuild!.harness);
  context.after(() => native.close());
  for (const bits of [8, 16, 32] as const) {
    const levels = decodeEnvelope(native.request("live2d.audio.envelope", encodeEnvelopeRequest(60, wav(1, 0.5, 0.5, 8000, bits))));
    assert.ok(levels.length >= 59 && levels.length <= 61, `${bits}-bit: ${levels.length} levels for a second`);
    assert.ok(Math.abs(levels[10]! - 0.5 / Math.SQRT2) < 0.02, `${bits}-bit: RMS of a 0.5 sine is about 0.354: ${levels[10]}`);
    assert.ok(levels[50]! < 0.001, "silence after half a second");
  }
  assert.throws(() => native.request("live2d.audio.envelope", encodeEnvelopeRequest(60, new Uint8Array([1, 2, 3, 4]))),
    /not a WAV or Ogg Vorbis file/u);
  assert.throws(() => native.request("live2d.audio.envelope", encodeEnvelopeRequest(0, wav(0.1, 0.5))), /rate/u);
  // The sample's voice line: speech-like bursts and gaps.
  const voice = decodeEnvelope(native.request("live2d.audio.envelope",
    encodeEnvelopeRequest(60, new Uint8Array(readSample("Assets/voice/puppet-hello.wav")))));
  assert.ok(Math.max(...voice) > 0.1 && Math.min(...voice) < 0.01);
});
