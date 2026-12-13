// The inspector's preview of a motion or an expression: a schematic face
// that moves as the file's standard parameters say (head, body, eyes,
// eyeballs, brows, mouth, blush), the motion's curves with a playhead, play
// and a scrubber. It reads the model's own files; it does not draw the model,
// which needs Cubism Core (the game draws it).

import {
  chartCurves, defaults, expressionValues, motionValues, parseMotion, type ChartCurve, type Values,
} from "./preview-model.ts";
import {parseExpression, type Motion} from "../src/motion.ts";

export interface PreviewText {
  readonly play: string;
  readonly pause: string;
  readonly schematic: string;
  readonly noStandard: string;
  readonly unreadable: string;
}

const SVG = "http://www.w3.org/2000/svg";
const PALETTE = ["#52a8ff", "#f5b544", "#45c47a", "#ff6166", "#bf7af0", "#ff8f3f", "#2fc6c6", "#e65ca1"];

function svg(tag: string, attributes: Record<string, string | number> = {}): SVGElement {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  return element;
}

function html(tag: string, attributes: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElement {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}

/** The schematic face: a few shapes moved by the standard parameters. */
class Face {
  readonly element: SVGElement;
  private readonly body: SVGElement;
  private readonly head: SVGElement;
  private readonly features: SVGElement;
  private readonly eyes: {white: SVGElement; iris: SVGElement}[] = [];
  private readonly brows: SVGElement[] = [];
  private readonly mouth: SVGElement;
  private readonly cheeks: SVGElement[] = [];

  constructor() {
    this.element = svg("svg", {viewBox: "0 0 120 140", class: "face", role: "img"});
    this.body = svg("path", {d: "M30 140 L38 104 Q60 94 82 104 L90 140 Z", class: "f-body"});
    this.head = svg("g");
    this.features = svg("g");
    this.head.append(svg("ellipse", {cx: 60, cy: 62, rx: 34, ry: 36, class: "f-skin"}), this.features);
    for (const x of [47, 73]) {
      const white = svg("ellipse", {cx: x, cy: 60, rx: 7, ry: 8, class: "f-white"});
      const iris = svg("circle", {cx: x, cy: 60, r: 4, class: "f-iris"});
      this.eyes.push({white, iris});
      const brow = svg("line", {x1: x - 7, x2: x + 7, y1: 47, y2: 47, class: "f-line"});
      this.brows.push(brow);
      const cheek = svg("ellipse", {cx: x + (x < 60 ? -4 : 4), cy: 72, rx: 6, ry: 3, class: "f-cheek"});
      this.cheeks.push(cheek);
      this.features.append(white, iris, brow, cheek);
    }
    this.mouth = svg("path", {class: "f-mouth"});
    this.features.append(this.mouth);
    this.element.append(this.body, this.head);
  }

  draw(values: Values): void {
    const v = (id: string, fallback = 0) => values[id] ?? fallback;
    const turnX = v("ParamAngleX") / 30, turnY = v("ParamAngleY") / 30, tilt = v("ParamAngleZ");
    const sway = v("ParamBodyAngleX") / 10;
    this.body.setAttribute("transform", `rotate(${-sway * 4} 60 140)`);
    this.head.setAttribute("transform", `translate(${sway * 4 + turnX * 3} ${-turnY * 2}) rotate(${-tilt * 0.8} 60 96)`);
    this.features.setAttribute("transform", `translate(${turnX * 7} ${-turnY * 6})`);
    const open = [v("ParamEyeLOpen", 1), v("ParamEyeROpen", 1)];
    this.eyes.forEach(({white, iris}, side) => {
      const ry = Math.max(0.6, 8 * Math.min(1.3, Math.max(0, open[side]!)));
      white.setAttribute("ry", ry.toFixed(2));
      const x = Number(white.getAttribute("cx"));
      iris.setAttribute("cx", (x + v("ParamEyeBallX") * 3).toFixed(2));
      iris.setAttribute("cy", (60 - v("ParamEyeBallY") * 3).toFixed(2));
      iris.setAttribute("r", (Math.min(4, ry * 0.6)).toFixed(2));
    });
    const browY = [v("ParamBrowLY"), v("ParamBrowRY", v("ParamBrowLY"))];
    this.brows.forEach((brow, side) => {
      const y = 47 - browY[side]! * 3;
      brow.setAttribute("y1", y.toFixed(2));
      brow.setAttribute("y2", y.toFixed(2));
    });
    const form = v("ParamMouthForm"), mouthOpen = Math.max(0, v("ParamMouthOpenY"));
    const width = 8 + form * 2, corner = 82 - form * 3, depth = 82 + form * 2 + mouthOpen * 9;
    this.mouth.setAttribute("d", `M${60 - width} ${corner} Q60 ${depth + mouthOpen * 4} ${60 + width} ${corner}` +
      (mouthOpen > 0.05 ? ` Q60 ${corner - 1 + form} ${60 - width} ${corner} Z` : ""));
    this.mouth.classList.toggle("open", mouthOpen > 0.05);
    for (const cheek of this.cheeks) cheek.setAttribute("opacity", Math.max(0, Math.min(1, v("ParamCheek"))).toFixed(2));
  }
}

export class Preview {
  readonly element: HTMLElement;
  private readonly text: PreviewText;
  private readonly face = new Face();
  private readonly chart: SVGElement;
  private readonly legend: HTMLElement;
  private readonly playhead: SVGElement;
  private readonly scrub: HTMLInputElement;
  private readonly time: HTMLElement;
  private readonly button: HTMLButtonElement;
  private readonly title: HTMLElement;
  private readonly controls: HTMLElement;
  private readonly note: HTMLElement;
  private motion: Motion | null = null;
  private loop = false;
  private seconds = 0;
  private playing = false;
  private frame = 0;
  private last = 0;
  private request = 0;

  constructor(text: PreviewText) {
    this.text = text;
    this.title = html("span", {class: "p-title mono"});
    this.chart = svg("svg", {viewBox: "0 0 200 60", preserveAspectRatio: "none", class: "chart", "aria-hidden": "true"});
    this.playhead = svg("line", {x1: 0, x2: 0, y1: 0, y2: 60, class: "playhead"});
    this.legend = html("div", {class: "legend"});
    this.button = html("button", {type: "button", class: "play"}) as HTMLButtonElement;
    this.button.addEventListener("click", () => this.toggle());
    this.scrub = html("input", {type: "range", min: "0", max: "1000", value: "0", class: "scrub", "aria-label": "time"}) as HTMLInputElement;
    this.scrub.addEventListener("input", () => {
      if (!this.motion) return;
      this.pause();
      this.seconds = (Number(this.scrub.value) / 1000) * this.motion.duration;
      this.drawMotion();
    });
    this.time = html("span", {class: "time mono"});
    this.controls = html("div", {class: "controls"}, this.button, this.scrub, this.time);
    this.note = html("p", {class: "note"}, text.schematic);
    this.element = html("div", {class: "preview"},
      html("div", {class: "stage"}, this.face.element, html("div", {class: "side"}, this.title, this.chart, this.legend)),
      this.controls, this.note);
    this.face.draw(defaults());
  }

  /** Shows a motion; it starts playing. */
  showMotion(label: string, source: string, loop: boolean): void {
    this.request += 1;
    this.title.textContent = label;
    try {
      this.motion = parseMotion(source);
    } catch {
      this.showError(label);
      return;
    }
    this.loop = loop || this.motion.loop;
    this.seconds = 0;
    this.chart.style.display = "";
    this.controls.hidden = false;
    this.drawChart(chartCurves(this.motion));
    this.drawMotion();
    this.play();
  }

  /** Shows an expression: its standard parameters on the face, no time. */
  showExpression(label: string, source: string): void {
    this.request += 1;
    this.pause();
    this.motion = null;
    this.title.textContent = label;
    this.controls.hidden = true;
    this.drawChart([]);
    this.chart.style.display = "none";
    try {
      this.face.draw(expressionValues(source));
      // What it changes, as the file says: = sets, × multiplies, + adds.
      const sign = {Overwrite: "=", Multiply: "×", Add: "+"} as const;
      this.legend.replaceChildren(...parseExpression(source).parameters.map((entry) =>
        html("span", {class: "key mono"}, `${entry.id.replace(/^Param/u, "")} ${sign[entry.blend]}${Number(entry.value.toFixed(2))}`)));
    } catch {
      this.showError(label);
    }
  }

  /** A token that changes with every show, so a late file read can tell it is stale. */
  get token(): number {
    return this.request;
  }

  private showError(label: string): void {
    this.motion = null;
    this.controls.hidden = true;
    this.drawChart([]);
    this.legend.replaceChildren(html("span", {class: "bad-text"}, `${label}: ${this.text.unreadable}`));
  }

  private drawChart(curves: readonly ChartCurve[]): void {
    this.chart.replaceChildren();
    this.legend.replaceChildren();
    const shown = curves.filter((curve) => curve.max - curve.min > 1e-6).slice(0, PALETTE.length);
    shown.forEach((curve, index) => {
      const points = curve.points.map((value, at) => `${((at / Math.max(1, curve.points.length - 1)) * 200).toFixed(1)},${(56 - value * 52).toFixed(1)}`);
      this.chart.append(svg("polyline", {points: points.join(" "), fill: "none", stroke: PALETTE[index]!, "stroke-width": 1.2,
        "vector-effect": "non-scaling-stroke"}));
      this.legend.append(html("span", {class: "key mono", title: `${curve.min.toFixed(2)} … ${curve.max.toFixed(2)}`},
        html("i", {style: `background:${PALETTE[index]}`}), curve.id.replace(/^Param/u, "").replace(/^Part/u, "Part ")));
    });
    if (curves.length > 0 && shown.length === 0) this.legend.append(html("span", {class: "faint"}, this.text.noStandard));
    this.chart.append(this.playhead);
  }

  private drawMotion(): void {
    if (!this.motion) return;
    const duration = Math.max(0.001, this.motion.duration);
    this.face.draw(motionValues(this.motion, this.seconds));
    const x = (Math.min(this.seconds, duration) / duration) * 200;
    this.playhead.setAttribute("x1", x.toFixed(2));
    this.playhead.setAttribute("x2", x.toFixed(2));
    this.scrub.value = String(Math.round((Math.min(this.seconds, duration) / duration) * 1000));
    this.time.textContent = `${this.seconds.toFixed(1)} / ${this.motion.duration.toFixed(1)} s`;
  }

  private toggle(): void {
    if (this.playing) this.pause();
    else {
      if (this.motion && this.seconds >= this.motion.duration) this.seconds = 0;
      this.play();
    }
  }

  private play(): void {
    if (!this.motion) return;
    this.playing = true;
    this.button.textContent = "❚❚";
    this.button.title = this.text.pause;
    this.button.setAttribute("aria-label", this.text.pause);
    this.last = 0;
    cancelAnimationFrame(this.frame);
    const step = (now: number) => {
      if (!this.playing || !this.motion) return;
      if (this.last !== 0) this.seconds += Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      if (this.seconds >= this.motion.duration) {
        if (this.loop && this.motion.duration > 0) this.seconds %= this.motion.duration;
        else {
          this.seconds = this.motion.duration;
          this.drawMotion();
          this.pause();
          return;
        }
      }
      this.drawMotion();
      this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  pause(): void {
    this.playing = false;
    cancelAnimationFrame(this.frame);
    this.button.textContent = "▶";
    this.button.title = this.text.play;
    this.button.setAttribute("aria-label", this.text.play);
  }

  dispose(): void {
    this.pause();
  }
}

export const previewStyle = `
.preview{display:flex;flex-direction:column;gap:8px;border:1px solid var(--edge);border-radius:8px;padding:10px}
.stage{display:flex;gap:10px;align-items:stretch;min-width:0}
.face{flex:none;width:96px;height:112px}
.f-body{fill:var(--accent);opacity:.55}
.f-skin{fill:color-mix(in srgb,var(--fg) 10%,transparent);stroke:var(--muted);stroke-width:1.2}
.f-white{fill:color-mix(in srgb,var(--fg) 92%,transparent);stroke:var(--muted);stroke-width:.8}
.f-iris{fill:var(--accent)}
.f-line{stroke:var(--fg);stroke-width:1.6;stroke-linecap:round}
.f-cheek{fill:#ff6f8f}
.f-mouth{fill:none;stroke:var(--fg);stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.f-mouth.open{fill:#c4404f}
.side{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}
.p-title{color:var(--fg);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.chart{width:100%;height:56px;border-bottom:1px solid var(--edge)}
.playhead{stroke:var(--fg);stroke-width:1;vector-effect:non-scaling-stroke;opacity:.6}
.legend{display:flex;flex-wrap:wrap;gap:4px 8px;color:var(--muted)}
.legend .key{display:inline-flex;align-items:center;gap:4px}
.legend i{display:inline-block;width:8px;height:2px;border-radius:1px}
.controls{display:flex;align-items:center;gap:8px}
.controls[hidden]{display:none}
.play{flex:none;width:28px;height:24px;border:1px solid var(--edge-strong);border-radius:6px;background:var(--chip);color:var(--fg);font:inherit;cursor:pointer}
.play:focus-visible,.scrub:focus-visible,.pick:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.scrub{flex:1;min-width:0;accent-color:var(--accent)}
.time{flex:none;color:var(--faint);font-variant-numeric:tabular-nums}
.faint{color:var(--faint)}
`;
