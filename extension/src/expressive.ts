// The parts of a model's life that follow the game rather than its files:
// where it looks (the pointer, or a point the Story names) and how its mouth
// moves with the line being spoken (the voice's loudness, or the text while it
// types out). Pure logic over a ParameterBank, so it runs in plain Node tests.

import type {ParameterBank} from "./parameters.ts";

export type LookMode = "off" | "pointer" | "point";

export type LookSpec = {
  readonly mode: LookMode;
  /** For "point": where to look, as fractions of the screen (0, 0 top-left). */
  readonly x: number;
  readonly y: number;
};

/** Eases toward the target like a head turning, about 0.4 s to settle. */
const LOOK_RATE = 7;

/**
 * Turns head, body and eyes toward a target, added on top of the motion the
 * way Cubism's own samples drag a model's gaze: AngleX/Y/Z by up to 30
 * degrees, BodyAngleX by 10, EyeBallX/Y by 1.
 */
export class Gaze {
  private x = 0;
  private y = 0;

  /** dx, dy: the target relative to the model's face on screen, -1 (left, down) to 1 (right, up). */
  advance(deltaSeconds: number, dx: number, dy: number): void {
    const k = 1 - Math.exp(-LOOK_RATE * Math.max(0, deltaSeconds));
    this.x += (clamp(dx, -1, 1) - this.x) * k;
    this.y += (clamp(dy, -1, 1) - this.y) * k;
  }

  /** Snaps to the target (after a load or rollback). */
  snap(dx: number, dy: number): void {
    this.x = clamp(dx, -1, 1);
    this.y = clamp(dy, -1, 1);
  }

  get value(): {readonly x: number; readonly y: number} {
    return {x: this.x, y: this.y};
  }

  /** `mirror`: the model is drawn flipped, so its own right is the screen's left. */
  apply(bank: ParameterBank, mirror = false): void {
    if (Math.abs(this.x) < 1e-4 && Math.abs(this.y) < 1e-4) return;
    const x = mirror ? -this.x : this.x;
    bank.add("ParamAngleX", x * 30);
    bank.add("ParamAngleY", this.y * 30);
    bank.add("ParamAngleZ", x * this.y * -30);
    bank.add("ParamBodyAngleX", x * 10);
    bank.add("ParamEyeBallX", x);
    bank.add("ParamEyeBallY", this.y);
  }
}

export function clamp(value: number, low: number, high: number): number {
  return value < low ? low : value > high ? high : value;
}

export type LipSyncMode = "auto" | "voice" | "text" | "off";

export type LipSyncSpec = {
  readonly mode: LipSyncMode;
  /**
   * Whose lines move this mouth: speaker names, separated by commas, as the
   * line's speaker reads (the name the name box shows, or the character id).
   * Empty: the model's id.
   */
  readonly speaker: string;
  /** How wide the mouth opens for a given loudness; 1 is the default. */
  readonly gain: number;
};

/** The line on screen, as `ctx.session.dialogue()` reports it. */
export interface LineInfo {
  readonly active: boolean;
  readonly speaker: string;
  readonly voice: string;
  readonly fullText: string;
  readonly finished: boolean;
}

/** Envelope levels per second the plugin is asked for. */
export const ENVELOPE_RATE = 60;
/** RMS that opens the mouth fully at gain 1 (speech peaks around 0.2-0.3). */
const FULL_OPEN_RMS = 0.18;

/** Normalises a speaker list for matching: trimmed, case-folded, no empties. */
export function speakers(list: string, fallback: string): string[] {
  const names = list.split(",").map((name) => name.trim().toLowerCase()).filter((name) => name !== "");
  return names.length > 0 ? names : [fallback.trim().toLowerCase()];
}

/**
 * The mouth of one model. Each new line restarts its clock; while the line's
 * speaker is this model's, the mouth follows the voice's loudness (when the
 * line has a voice the plugin could measure) or flaps while the text types
 * out. Values ease, so the mouth never snaps.
 */
export class Mouth {
  private lineKey = "";
  private clock = 0;
  private envelope: Float32Array | null = null;
  private source: "voice" | "text" | "none" = "none";
  private open = 0;

  /**
   * `measure(path)` returns the voice's envelope or null when it cannot be
   * read (the result is cached by the caller).
   */
  advance(deltaSeconds: number, spec: LipSyncSpec, ownName: string, line: LineInfo | null,
          voiceAudible: boolean, measure: (voice: string) => Float32Array | null): void {
    let target = 0;
    const speaking = spec.mode !== "off" && line !== null && line.active &&
      speakers(spec.speaker, ownName).includes(line.speaker.trim().toLowerCase());
    if (!speaking || line === null) {
      this.lineKey = "";
      this.source = "none";
    } else {
      const key = `${line.speaker}\u0000${line.voice}\u0000${line.fullText}`;
      if (key !== this.lineKey) {
        this.lineKey = key;
        this.clock = 0;
        this.envelope = null;
        this.source = "none";
        if (spec.mode !== "text" && line.voice !== "" && voiceAudible) {
          this.envelope = measure(line.voice);
          if (this.envelope) this.source = "voice";
        }
        if (this.source === "none" && spec.mode !== "voice") this.source = "text";
      } else {
        this.clock += deltaSeconds;
      }
      if (this.source === "voice" && this.envelope) {
        const at = Math.floor(this.clock * ENVELOPE_RATE);
        const level = at < this.envelope.length ? this.envelope[at]! : 0;
        target = clamp((level / FULL_OPEN_RMS) * spec.gain, 0, 1);
      } else if (this.source === "text" && !line.finished) {
        // About six syllables a second, never quite closing mid-word.
        const wave = 0.5 - 0.5 * Math.cos(this.clock * Math.PI * 2 * 3.2);
        target = clamp((0.15 + 0.75 * wave) * spec.gain, 0, 1);
      }
    }
    const rate = target > this.open ? 30 : 18;
    this.open += (target - this.open) * (1 - Math.exp(-rate * Math.max(0, deltaSeconds)));
    if (this.open < 0.002) this.open = 0;
  }

  /** How open the mouth is, 0 to 1. */
  get value(): number {
    return this.open;
  }

  /** What drives it now (tests, diagnostics). */
  get driver(): "voice" | "text" | "none" {
    return this.source;
  }

  reset(): void {
    this.lineKey = "";
    this.source = "none";
    this.open = 0;
  }

  /** Writes the opening into the model's lip-sync parameters (the model3.json's LipSync group). */
  apply(bank: ParameterBank, ids: readonly string[]): void {
    if (this.open <= 0) return;
    for (const id of ids) {
      const current = bank.get(id);
      if (current !== undefined) bank.set(id, Math.max(current, this.open));
    }
  }
}
