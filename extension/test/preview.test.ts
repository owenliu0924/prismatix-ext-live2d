// The inspector preview's logic (studio/preview-model.ts) on the sample's puppet files.

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {test} from "node:test";
import {fileURLToPath} from "node:url";

import {chartCurves, defaults, expressionValues, motionValues, parseMotion} from "../studio/preview-model.ts";

const puppet = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "sample", "Assets", "Live2D", "Puppet");
const read = (path: string) => readFileSync(join(puppet, path), "utf8");

test("motion values follow the curves and stay inside the standard ranges", () => {
  const wave = parseMotion(read("motions/wave.motion3.json"));
  assert.equal(motionValues(wave, 0).ParamMouthForm, 0);
  assert.ok(motionValues(wave, 1.2).ParamMouthForm! > 0.9, "smiles mid-wave");
  assert.equal(motionValues(wave, 99).ParamMouthForm, motionValues(wave, wave.duration).ParamMouthForm, "clamped to the duration");
  assert.equal(motionValues(wave, 1).ParamEyeLOpen, 1, "untouched parameters keep their defaults");
});

test("expressions blend over the defaults: Overwrite, Multiply, Add", () => {
  const smile = expressionValues(read("expressions/smile.exp3.json"));
  assert.equal(smile.ParamMouthForm, 1);
  assert.equal(smile.ParamEyeLOpen, 0.75);
  const blush = expressionValues(read("expressions/blush.exp3.json"));
  assert.equal(blush.ParamCheek, 1);
  assert.equal(blush.ParamBrowLY, 0.4);
  assert.deepEqual(expressionValues("{}"), defaults());
});

test("chart curves: standard parameters first, each scaled to 0-1, part opacities kept", () => {
  const curves = chartCurves(parseMotion(read("motions/wave.motion3.json")), 50);
  assert.deepEqual(curves.map((curve) => curve.id),
    ["ParamAngleZ", "ParamBrowLY", "ParamMouthForm", "PartArmA", "PartArmB"]);
  for (const curve of curves) {
    assert.equal(curve.points.length, 50);
    assert.ok(curve.points.every((value) => value >= 0 && value <= 1));
  }
  assert.equal(curves.find((curve) => curve.id === "PartArmB")!.target, "PartOpacity");
});
