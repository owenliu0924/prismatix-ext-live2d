// pose3.json: groups of parts of which one shows at a time (a model's two arm
// poses, say). A motion picks one by raising its part opacity; the pose fades
// that one in over FadeInTime and the others of its group out, so the
// alternatives never show together. The parts it replaces stay opaque until
// the new one is half in, then fade with it, so nothing behind them shows
// through during the change. Written from the file format's description.

import type {ParameterBank} from "./parameters.ts";

export interface PoseGroup {
  /** Part ids, in the order the file lists them; each with the parts linked to it. */
  readonly parts: readonly {readonly id: string; readonly links: readonly string[]}[];
}

export interface Pose {
  readonly fadeIn: number;
  readonly groups: readonly PoseGroup[];
}

interface RawPose {
  FadeInTime?: number;
  Groups?: {Id?: string; Link?: string[]}[][];
}

export function parsePose(text: string): Pose {
  const json = JSON.parse(text) as RawPose;
  const fadeIn = typeof json.FadeInTime === "number" && json.FadeInTime >= 0 ? json.FadeInTime : 0.5;
  const groups = (json.Groups ?? [])
    .map((group) => ({
      parts: group.filter((part) => typeof part.Id === "string" && part.Id !== "")
        .map((part) => ({id: part.Id!, links: (part.Link ?? []).filter((link) => typeof link === "string")})),
    }))
    .filter((group) => group.parts.length > 0);
  return {fadeIn, groups};
}

/** The shown part's opacity at which the parts it replaces start to fade. */
const HALF = 0.5;

export class PosePlayer {
  private readonly pose: Pose;
  /** The opacity each part of a group shows with, as the pose fades. */
  private readonly opacity = new Map<string, number>();

  constructor(pose: Pose) {
    this.pose = pose;
  }

  /**
   * As a model starts: the first part of each group shown, the others hidden.
   * Call it before the bank's first `save`, so motions start from that too.
   */
  reset(bank: ParameterBank): void {
    for (const group of this.pose.groups) {
      group.parts.forEach((part, at) => {
        const value = at === 0 ? 1 : 0;
        this.opacity.set(part.id, value);
        bank.setPart(part.id, value);
        for (const link of part.links) bank.setPart(link, value);
      });
    }
  }

  /**
   * After the motions ran (and the bank saved their pose): the part of each group a motion raised highest is
   * the one to show; fade toward it and write every part's opacity.
   */
  apply(bank: ParameterBank, deltaSeconds: number): void {
    for (const group of this.pose.groups) {
      let shown = -1;
      let best = 0.001;
      group.parts.forEach((part, at) => {
        const wanted = bank.part(part.id) ?? 0;
        if (wanted > best) {
          best = wanted;
          shown = at;
        }
      });
      if (shown < 0) shown = Math.max(0, group.parts.findIndex((part) => (this.opacity.get(part.id) ?? 0) >= 1));
      const shownId = group.parts[shown]!.id;
      let shownOpacity = this.opacity.get(shownId) ?? 0;
      shownOpacity = this.pose.fadeIn <= 0 ? 1 : Math.min(1, shownOpacity + deltaSeconds / this.pose.fadeIn);
      this.opacity.set(shownId, shownOpacity);
      // The others fade as the shown one rises past half.
      const back = shownOpacity <= HALF ? 1 : (1 - shownOpacity) / (1 - HALF);
      group.parts.forEach((part, at) => {
        if (at !== shown) this.opacity.set(part.id, Math.max(0, Math.min(this.opacity.get(part.id) ?? 0, back)));
      });
      for (const part of group.parts) {
        const value = this.opacity.get(part.id) ?? 0;
        bank.setPart(part.id, value);
        for (const link of part.links) bank.setPart(link, value);
      }
    }
  }
}
