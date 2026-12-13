// What the inspector's preview shows, without any DOM: a motion's curves
// sampled for a chart, and the values of Cubism's standard parameters at a
// moment of a motion or under an expression, which the preview draws as a
// schematic face. Studio cannot draw the model itself (that needs Cubism
// Core, which never runs in Studio), so this shows what the files say.

import {evaluateCurve, parseExpression, parseMotion, type Motion} from "../src/motion.ts";

/** The standard parameters the schematic draws, with Cubism's usual ranges and defaults. */
export const STANDARD: readonly {readonly id: string; readonly min: number; readonly max: number; readonly def: number}[] = [
  {id: "ParamAngleX", min: -30, max: 30, def: 0},
  {id: "ParamAngleY", min: -30, max: 30, def: 0},
  {id: "ParamAngleZ", min: -30, max: 30, def: 0},
  {id: "ParamBodyAngleX", min: -10, max: 10, def: 0},
  {id: "ParamEyeLOpen", min: 0, max: 1, def: 1},
  {id: "ParamEyeROpen", min: 0, max: 1, def: 1},
  {id: "ParamEyeBallX", min: -1, max: 1, def: 0},
  {id: "ParamEyeBallY", min: -1, max: 1, def: 0},
  {id: "ParamBrowLY", min: -1, max: 1, def: 0},
  {id: "ParamBrowRY", min: -1, max: 1, def: 0},
  {id: "ParamMouthForm", min: -1, max: 1, def: 0},
  {id: "ParamMouthOpenY", min: 0, max: 1, def: 0},
  {id: "ParamCheek", min: 0, max: 1, def: 0},
];

export type Values = Readonly<Record<string, number>>;

export function defaults(): Record<string, number> {
  return Object.fromEntries(STANDARD.map((entry) => [entry.id, entry.def]));
}

function clampTo(id: string, value: number): number {
  const range = STANDARD.find((entry) => entry.id === id);
  return range ? Math.min(range.max, Math.max(range.min, value)) : value;
}

/** Every Parameter curve's value at `seconds` (clamped into the motion), over the defaults. */
export function motionValues(motion: Motion, seconds: number): Values {
  const values = defaults();
  const time = Math.min(Math.max(0, seconds), motion.duration);
  for (const curve of motion.curves)
    if (curve.target === "Parameter") values[curve.id] = clampTo(curve.id, evaluateCurve(curve, time));
  return values;
}

/** The standard parameters under an expression (Add, Multiply, Overwrite over the defaults). */
export function expressionValues(source: string): Values {
  const values = defaults();
  for (const entry of parseExpression(source).parameters) {
    const base = values[entry.id] ?? 0;
    const value = entry.blend === "Add" ? base + entry.value : entry.blend === "Multiply" ? base * entry.value : entry.value;
    values[entry.id] = clampTo(entry.id, value);
  }
  return values;
}

export interface ChartCurve {
  readonly id: string;
  readonly target: string;
  /** Samples over the motion's duration, each 0 (the curve's lowest) to 1 (its highest). */
  readonly points: readonly number[];
  readonly min: number;
  readonly max: number;
}

/** Each curve sampled `count` times and scaled to its own range, the standard parameters first. */
export function chartCurves(motion: Motion, count = 96): ChartCurve[] {
  const order = (id: string) => {
    const at = STANDARD.findIndex((entry) => entry.id === id);
    return at < 0 ? STANDARD.length : at;
  };
  return [...motion.curves]
    .sort((a, b) => order(a.id) - order(b.id) || a.id.localeCompare(b.id))
    .map((curve) => {
      const raw: number[] = [];
      for (let step = 0; step < count; step += 1)
        raw.push(evaluateCurve(curve, (motion.duration * step) / Math.max(1, count - 1)));
      const min = Math.min(...raw), max = Math.max(...raw);
      const span = max - min;
      return {id: curve.id, target: curve.target, min, max, points: raw.map((value) => (span < 1e-6 ? 0.5 : (value - min) / span))};
    });
}

export {parseMotion};
