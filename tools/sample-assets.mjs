#!/usr/bin/env node
// Writes the sample's puppet: the texture page the mock Core's puppet is drawn
// from, its model3.json, motions, expressions and pose, a stand-in "moc" for
// the mock Core, and a synthetic voice line for lip sync. Everything is drawn
// or computed here, so the sample carries nobody else's work (CC0-1.0, see
// sample/PROVENANCE.md). Run it again only to change the puppet:
//
//   node tools/sample-assets.mjs
import {mkdirSync, writeFileSync} from "node:fs";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {deflateSync} from "node:zlib";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const model = join(here, "sample", "Assets", "Live2D", "Puppet");
const voice = join(here, "sample", "Assets", "voice");
mkdirSync(join(model, "motions"), {recursive: true});
mkdirSync(join(model, "expressions"), {recursive: true});
mkdirSync(voice, {recursive: true});

// ---- the texture page: 1024x1024 RGBA, shapes as signed distances ----------

const SIZE = 1024;
const pixels = new Float32Array(SIZE * SIZE * 4); // premultiplied while drawing

const hex = (value, alpha = 1) => [parseInt(value.slice(1, 3), 16) / 255, parseInt(value.slice(3, 5), 16) / 255,
  parseInt(value.slice(5, 7), 16) / 255, alpha];
const ellipse = (cx, cy, rx, ry) => (x, y) => (Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry);
const box = (x0, y0, x1, y1, r = 0) => (x, y) => {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hx = (x1 - x0) / 2 - r, hy = (y1 - y0) / 2 - r;
  const dx = Math.abs(x - cx) - hx, dy = Math.abs(y - cy) - hy;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
};
const union = (...shapes) => (x, y) => Math.min(...shapes.map((shape) => shape(x, y)));
const cut = (a, b) => (x, y) => Math.max(a(x, y), -b(x, y));
const polygon = (points) => (x, y) => {
  let d = Infinity, inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i], [xj, yj] = points[j];
    const ex = xj - xi, ey = yj - yi, wx = x - xi, wy = y - yi;
    const t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey)));
    d = Math.min(d, Math.hypot(wx - ex * t, wy - ey * t));
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside ? -d : d;
};

/** Paints `shape` in `color` (a function of x, y for gradients) inside the clip rectangle, anti-aliased. */
function paint(clip, shape, color, soft = 1) {
  const [x0, y0, x1, y1] = clip;
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const d = shape(x + 0.5, y + 0.5);
      const coverage = Math.max(0, Math.min(1, 0.5 - d / soft));
      if (coverage <= 0) continue;
      const [r, g, b, a] = typeof color === "function" ? color(x + 0.5, y + 0.5) : color;
      const alpha = a * coverage;
      const at = (y * SIZE + x) * 4;
      pixels[at] = r * alpha + pixels[at] * (1 - alpha);
      pixels[at + 1] = g * alpha + pixels[at + 1] * (1 - alpha);
      pixels[at + 2] = b * alpha + pixels[at + 2] * (1 - alpha);
      pixels[at + 3] = alpha + pixels[at + 3] * (1 - alpha);
    }
  }
}
const outline = (shape, width) => (x, y) => Math.abs(shape(x, y)) - width / 2;
const mix = (a, b, t) => a.map((value, at) => value + (b[at] - value) * t);

const HAIR = hex("#5b3a33"), HAIR_DARK = hex("#40261f"), HAIR_LIGHT = hex("#8a5a4c");
const SKIN = hex("#ffe6d8"), SKIN_SHADE = hex("#f6c9b6"), LINE = hex("#3a2320");
const DRESS = hex("#33507f"), DRESS_DARK = hex("#263c61"), COLLAR = hex("#fbfaf7"), RIBBON = hex("#d9455f");

// Hair, back (0,0)-(512,512).
{
  // A bob: a round crown, sides that fall to the shoulders and curl in.
  const back = union(ellipse(256, 215, 238, 206), box(40, 170, 472, 498, 150), polygon([[34, 230], [478, 230], [430, 498], [82, 498]]));
  paint([0, 0, 512, 512], back, (x, y) => mix(HAIR, HAIR_DARK, Math.min(1, y / 520)));
  paint([0, 0, 512, 512], outline(back, 5), LINE);
}
// Body (512,0)-(1024,512): neck, dress with a sailor collar and ribbon.
{
  paint([512, 0, 1024, 512], box(733, 0, 803, 70, 10), SKIN_SHADE);
  const dress = polygon([[650, 40], [886, 40], [1010, 508], [526, 508]]);
  paint([512, 0, 1024, 512], dress, (x, y) => mix(DRESS, DRESS_DARK, Math.max(0, (y - 120) / 520)));
  paint([512, 0, 1024, 512], outline(dress, 5), LINE);
  const collar = polygon([[650, 40], [886, 40], [830, 150], [768, 210], [706, 150]]);
  paint([512, 0, 1024, 512], collar, COLLAR);
  paint([512, 0, 1024, 512], outline(collar, 4), LINE);
  paint([512, 0, 1024, 512], polygon([[742, 40], [794, 40], [768, 150]]), SKIN_SHADE);
  const bow = union(polygon([[768, 175], [720, 150], [722, 205]]), polygon([[768, 175], [816, 150], [814, 205]]), ellipse(768, 176, 14, 14));
  paint([512, 0, 1024, 512], bow, RIBBON);
  paint([512, 0, 1024, 512], outline(bow, 3), LINE);
}
// Face (0,512)-(256,768).
{
  const face = union(ellipse(128, 632, 116, 112), ellipse(128, 690, 70, 70));
  paint([0, 512, 256, 768], face, SKIN);
  paint([0, 512, 256, 768], outline(face, 4), LINE);
}
// Eye white (256,512)-(384,640) and iris (384,512)-(512,640).
{
  const white = ellipse(320, 576, 54, 58);
  paint([256, 512, 384, 640], white, hex("#ffffff"));
  paint([384, 512, 512, 640], ellipse(448, 578, 48, 58), (x, y) => mix(hex("#2f4f9a"), hex("#7ea7ee"), Math.max(0, (y - 530) / 100)));
  paint([384, 512, 512, 640], ellipse(448, 584, 22, 30), hex("#16203a"));
  paint([384, 512, 512, 640], ellipse(432, 556, 11, 13), hex("#ffffff", 0.95));
  paint([384, 512, 512, 640], ellipse(464, 606, 6, 6), hex("#ffffff", 0.8));
}
// Lashes (256,640)-(384,704): a curved stroke.
{
  const lash = (x, y) => {
    const cx = 320, base = 690 - 26 * (1 - ((x - cx) / 60) ** 2);
    return Math.max(Math.abs(y - base) - 6, Math.abs(x - cx) - 60);
  };
  paint([256, 640, 384, 704], lash, LINE);
}
// Brows (384,640)-(512,704): both brows, one each side.
{
  paint([384, 640, 512, 704], box(396, 664, 430, 674, 5), HAIR_DARK);
  paint([384, 640, 512, 704], box(466, 664, 500, 674, 5), HAIR_DARK);
}
// Mouth (512,512)-(640,640).
{
  const mouth = ellipse(576, 576, 58, 56);
  paint([512, 512, 640, 640], mouth, hex("#8c2c3a"));
  paint([512, 512, 640, 640], ellipse(576, 612, 38, 22), hex("#e86f7f"));
  paint([512, 512, 640, 640], outline(mouth, 6), LINE);
}
// Blush (640,512)-(768,640): one soft oval each side.
{
  const soft = (cx) => (x, y) => Math.hypot((x - cx) / 22, (y - 576) / 14) * 14 - 14;
  paint([640, 512, 768, 640], soft(668), hex("#ff8aa1", 0.55), 14);
  paint([640, 512, 768, 640], soft(740), hex("#ff8aa1", 0.55), 14);
}
// Hair, front (0,768)-(512,1024): bangs with a scalloped edge, side locks.
{
  const scallop = (x, y) => {
    const edge = 900 + 60 * Math.abs(Math.sin(((x - 16) / 480) * Math.PI * 3.5)) ** 0.7;
    return y - edge;
  };
  const top = cut(union(ellipse(256, 830, 250, 120), box(6, 770, 506, 900, 40)), (x, y) => -scallop(x, y));
  const locks = union(box(6, 800, 70, 1020, 30), box(442, 800, 506, 1020, 30));
  const bangs = union(top, locks);
  paint([0, 768, 512, 1024], bangs, (x, y) => mix(HAIR_LIGHT, HAIR, Math.min(1, (y - 770) / 160)));
  paint([0, 768, 512, 1024], outline(bangs, 5), LINE);
}
// Arms: down (768,512)-(896,768) and raised (896,512)-(1024,768).
{
  const sleeveDown = box(782, 520, 882, 700, 40);
  paint([768, 512, 896, 768], ellipse(832, 718, 34, 38), SKIN);
  paint([768, 512, 896, 768], outline(ellipse(832, 718, 34, 38), 4), LINE);
  paint([768, 512, 896, 768], sleeveDown, DRESS);
  paint([768, 512, 896, 768], outline(sleeveDown, 5), LINE);
  const sleeveUp = box(910, 580, 1010, 760, 40);
  paint([896, 512, 1024, 768], ellipse(960, 556, 34, 38), SKIN);
  paint([896, 512, 1024, 768], outline(ellipse(960, 556, 34, 38), 4), LINE);
  paint([896, 512, 1024, 768], sleeveUp, DRESS);
  paint([896, 512, 1024, 768], outline(sleeveUp, 5), LINE);
}

function png(width, height, rgba) {
  const crcTable = new Uint32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes) => {
    let c = 0xffffffff;
    for (const byte of bytes) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, "latin1");
    data.copy(out, 8);
    out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0;
    for (let x = 0; x < width * 4; x += 1) raw[y * (width * 4 + 1) + 1 + x] = rgba[y * width * 4 + x];
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, {level: 9})), chunk("IEND", Buffer.alloc(0))]);
}

const bytes = new Uint8Array(SIZE * SIZE * 4);
for (let at = 0; at < SIZE * SIZE; at += 1) {
  const alpha = pixels[at * 4 + 3];
  for (let c = 0; c < 3; c += 1) bytes[at * 4 + c] = alpha > 0 ? Math.round(Math.min(1, pixels[at * 4 + c] / alpha) * 255) : 0;
  bytes[at * 4 + 3] = Math.round(alpha * 255);
}
writeFileSync(join(model, "puppet.png"), png(SIZE, SIZE, bytes));

// ---- the mock Core's "moc": magic and version, nothing else ----------------
writeFileSync(join(model, "puppet.moc3"), Buffer.from("PUPP\u0001\u0000\u0000\u0000", "latin1"));

// ---- motions, expressions, pose, model3.json -------------------------------

const FPS = 30;
/** A motion3.json from curves sampled every 0.1 s as linear segments. */
function motion(duration, loop, curves, fade = {}) {
  let segments = 0, points = 0;
  const out = curves.map(({target = "Parameter", id, at}) => {
    const values = [0, round(at(0))];
    points += 1;
    const steps = Math.round(duration / 0.1);
    for (let step = 1; step <= steps; step += 1) {
      const t = round((step * duration) / steps);
      values.push(0, t, round(at(t)));
      segments += 1;
      points += 1;
    }
    return {Target: target, Id: id, Segments: values};
  });
  return {
    Version: 3,
    Meta: {Duration: duration, Fps: FPS, Loop: loop, AreBeziersRestricted: true, CurveCount: out.length,
      TotalSegmentCount: segments, TotalPointCount: points, UserDataCount: 0, TotalUserDataSize: 0,
      ...(fade.in === undefined ? {} : {FadeInTime: fade.in}), ...(fade.out === undefined ? {} : {FadeOutTime: fade.out})},
    Curves: out,
  };
}
const round = (value) => Math.round(value * 1000) / 1000;
const wave = (period, amount, phase = 0) => (t) => amount * Math.sin(((t / period) + phase) * Math.PI * 2);
const json = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);

json(join(model, "motions", "idle_sway.motion3.json"), motion(4, true, [
  {id: "ParamAngleX", at: wave(4, 6)}, {id: "ParamAngleY", at: wave(2, 2.5)}, {id: "ParamBodyAngleX", at: wave(4, 2.5, 0.25)},
]));
json(join(model, "motions", "idle_look.motion3.json"), motion(4, true, [
  {id: "ParamAngleY", at: wave(4, 5)}, {id: "ParamEyeBallY", at: wave(4, 0.3)}, {id: "ParamAngleZ", at: wave(4, 4, 0.5)},
]));
const ease = (t) => t * t * (3 - 2 * t);
const window = (t, start, end, ramp = 0.2) => Math.min(ease(Math.max(0, Math.min(1, (t - start) / ramp))),
  ease(Math.max(0, Math.min(1, (end - t) / ramp))));
json(join(model, "motions", "wave.motion3.json"), motion(2.4, false, [
  {target: "PartOpacity", id: "PartArmA", at: (t) => 1 - window(t, 0.1, 2.2)},
  {target: "PartOpacity", id: "PartArmB", at: (t) => window(t, 0.1, 2.2)},
  {id: "ParamAngleZ", at: (t) => 10 * Math.sin(t * Math.PI * 2.5) * window(t, 0.2, 2.2)},
  {id: "ParamMouthForm", at: (t) => window(t, 0.1, 2.3)},
  {id: "ParamBrowLY", at: (t) => 0.6 * window(t, 0.1, 2.3)},
], {in: 0.3, out: 0.3}));
json(join(model, "motions", "nod.motion3.json"), motion(1.2, false, [
  {id: "ParamAngleY", at: (t) => -14 * Math.abs(Math.sin(t * Math.PI * 2 / 1.2 * 1))},
], {in: 0.2, out: 0.2}));

const expression = (parameters) => ({Type: "Live2D Expression", FadeInTime: 0.3, FadeOutTime: 0.3, Parameters: parameters});
json(join(model, "expressions", "smile.exp3.json"), expression([
  {Id: "ParamMouthForm", Value: 1, Blend: "Overwrite"}, {Id: "ParamEyeLOpen", Value: 0.75, Blend: "Multiply"},
  {Id: "ParamEyeROpen", Value: 0.75, Blend: "Multiply"},
]));
json(join(model, "expressions", "blush.exp3.json"), expression([
  {Id: "ParamCheek", Value: 1, Blend: "Overwrite"}, {Id: "ParamBrowLY", Value: 0.4, Blend: "Add"},
]));
json(join(model, "expressions", "sad.exp3.json"), expression([
  {Id: "ParamBrowLY", Value: -0.8, Blend: "Overwrite"}, {Id: "ParamMouthForm", Value: -0.8, Blend: "Overwrite"},
]));
json(join(model, "puppet.pose3.json"), {Type: "Live2D Pose", FadeInTime: 0.3, Groups: [[{Id: "PartArmA", Link: []}, {Id: "PartArmB", Link: []}]]});
json(join(model, "puppet.model3.json"), {
  Version: 3,
  FileReferences: {
    Moc: "puppet.moc3",
    Textures: ["puppet.png"],
    Pose: "puppet.pose3.json",
    Expressions: [
      {Name: "smile", File: "expressions/smile.exp3.json"},
      {Name: "blush", File: "expressions/blush.exp3.json"},
      {Name: "sad", File: "expressions/sad.exp3.json"},
    ],
    Motions: {
      Idle: [{File: "motions/idle_sway.motion3.json", FadeInTime: 0.5, FadeOutTime: 0.5},
        {File: "motions/idle_look.motion3.json", FadeInTime: 0.5, FadeOutTime: 0.5}],
      TapBody: [{File: "motions/wave.motion3.json"}],
      Nod: [{File: "motions/nod.motion3.json"}],
    },
  },
  Groups: [
    {Target: "Parameter", Name: "EyeBlink", Ids: ["ParamEyeLOpen", "ParamEyeROpen"]},
    {Target: "Parameter", Name: "LipSync", Ids: ["ParamMouthOpenY"]},
  ],
});

// ---- a voice line: 2.4 s of syllable-like bursts (16-bit mono WAV) ---------
{
  const rate = 22050, seconds = 2.4, count = Math.round(rate * seconds);
  const data = Buffer.alloc(count * 2);
  let noise = 12345;
  const syllables = [[0.10, 0.32], [0.38, 0.58], [0.66, 0.95], [1.10, 1.30], [1.36, 1.62], [1.70, 2.10]];
  for (let i = 0; i < count; i += 1) {
    const t = i / rate;
    let level = 0;
    for (const [start, end] of syllables) if (t >= start && t < end) level = Math.sin(((t - start) / (end - start)) * Math.PI) ** 2;
    noise = (Math.imul(noise, 1103515245) + 12345) >>> 0;
    const pitch = 190 + 25 * Math.sin(t * 3);
    const tone = 0.6 * Math.sin(2 * Math.PI * pitch * t) + 0.3 * Math.sin(4 * Math.PI * pitch * t) + 0.1 * ((noise / 4294967296) * 2 - 1);
    data.writeInt16LE(Math.round(tone * level * 0.35 * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "latin1");
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8, "latin1");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36, "latin1");
  header.writeUInt32LE(data.length, 40);
  writeFileSync(join(voice, "puppet-hello.wav"), Buffer.concat([header, data]));
}
console.log(`wrote ${model} and ${voice}`);
