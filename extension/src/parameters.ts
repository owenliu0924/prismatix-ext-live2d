import type {ParameterInfo} from "./protocol.ts";

/**
 * The model's parameters and part opacities for one frame. As in Cubism's
 * framework, motions blend from the pose they left last frame (`restore`,
 * then `save` once they are applied), so a motion fades in from where the
 * model is rather than from its default pose; the expression, blink, breath
 * and the script's overrides then write on top and never carry over.
 */
export class ParameterBank {
  readonly values: Float32Array;
  readonly partValues: Float32Array;
  private readonly savedValues: Float32Array;
  private readonly savedParts: Float32Array;
  private readonly index = new Map<string, number>();
  private readonly partIndex = new Map<string, number>();
  private readonly info: readonly ParameterInfo[];

  constructor(info: readonly ParameterInfo[], parts: readonly string[]) {
    this.info = info;
    this.values = new Float32Array(info.length);
    this.partValues = new Float32Array(parts.length).fill(1);
    info.forEach((parameter, at) => this.index.set(parameter.id, at));
    parts.forEach((part, at) => this.partIndex.set(part, at));
    this.reset();
    this.savedValues = this.values.slice();
    this.savedParts = this.partValues.slice();
  }

  reset(): void {
    for (let at = 0; at < this.info.length; at += 1) this.values[at] = this.info[at]!.def;
    this.partValues.fill(1);
  }

  /** Back to the pose the motions left last frame (the defaults before the first). */
  restore(): void {
    this.values.set(this.savedValues);
    this.partValues.set(this.savedParts);
  }

  /** Keeps the current values as the pose the next frame's motions start from. */
  save(): void {
    this.savedValues.set(this.values);
    this.savedParts.set(this.partValues);
  }

  has(id: string): boolean {
    return this.index.has(id);
  }

  get(id: string): number | undefined {
    const at = this.index.get(id);
    return at === undefined ? undefined : this.values[at];
  }

  /** Clamped to the parameter's range; unknown ids are ignored (models differ). */
  set(id: string, value: number): void {
    const at = this.index.get(id);
    if (at === undefined) return;
    const parameter = this.info[at]!;
    this.values[at] = Math.min(parameter.max, Math.max(parameter.min, value));
  }

  blendToward(id: string, target: number, weight: number): void {
    const current = this.get(id);
    if (current !== undefined) this.set(id, current + (target - current) * weight);
  }

  /** A part's opacity, or undefined for a part the model does not have. */
  part(id: string): number | undefined {
    const at = this.partIndex.get(id);
    return at === undefined ? undefined : this.partValues[at];
  }

  setPart(id: string, value: number): void {
    const at = this.partIndex.get(id);
    if (at !== undefined) this.partValues[at] = Math.min(1, Math.max(0, value));
  }

  /** Adds to a parameter (clamped); unknown ids are ignored. */
  add(id: string, delta: number): void {
    const current = this.get(id);
    if (current !== undefined) this.set(id, current + delta);
  }

  blendPart(id: string, target: number, weight: number): void {
    const at = this.partIndex.get(id);
    if (at !== undefined) this.partValues[at] = this.partValues[at]! + (target - this.partValues[at]!) * weight;
  }
}
