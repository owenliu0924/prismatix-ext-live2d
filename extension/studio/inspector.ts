// The Live2D model inspector: draws a ModelReport (model.ts) in the frame
// Studio gives it, in Studio's light or dark theme and its locale, with a
// preview of each motion and expression (preview.ts). Textures are shown
// from their bytes through blob: URLs, which the frame's CSP allows.

import {type Locale, type ModelReport, type Problem} from "./model.ts";
import {Preview, previewStyle} from "./preview.ts";

const en = {
  loading: "Reading the model...",
  failed: "Could not read this model: {0}",
  preview: "Preview",
  play: "Play",
  pause: "Pause",
  schematic: "A schematic of the standard parameters (head, eyes, brows, mouth). The model itself draws in the game.",
  noStandard: "This motion moves no standard parameter.",
  unreadable: "cannot be read",
  files: "Files",
  moc: "Moc",
  mocVersion: "moc3 v{0}",
  cubism: "Cubism {0}",
  mock: "mock Core stand-in",
  textures: "Textures",
  noTextures: "The model names no textures.",
  motions: "Motions",
  noMotions: "No motions. live2d.motion and the idle group have nothing to play.",
  groups: "{0} groups, {1} motions",
  loop: "loop",
  expressions: "Expressions",
  noExpressions: "No expressions.",
  features: "Features",
  physics: "Physics",
  pose: "Pose",
  blink: "Eye blink",
  lipSync: "Lip sync",
  runs: "runs",
  notRun: "not run yet: hair and clothes follow the motions only",
  none: "none",
  broken: "named, but missing or broken",
  params: "{0} parameters",
  param: "1 parameter",
  lipSyncFallback: "ParamMouthOpenY, if the model has it",
  parameters: "Parameters",
  fromCdi: "{0} from {1}",
  fromUsed: "{0} used by its motions and expressions (no cdi3.json)",
  noParameters: "No parameter ids found.",
  core: "Cubism Core",
  coreIntro: "pack and run copy it from NativeUserFiles/ beside the plugin.",
  coreMissing: "missing: put {0} at {1}",
  coreEnv: "A folder in PRISMATIX_NATIVE_USER_FILES also works; Studio cannot see those. Live2D's license applies to Core.",
  problems: "Problems",
  problem: {
    notJson: "{0} is not valid JSON ({1})",
    noMoc: "{0} names no FileReferences.Moc",
    missing: "{0} is missing",
    notMoc3: "{0} is not a .moc3 file",
    notImage: "{0} is not a PNG or JPEG image",
  },
};

const zhTW: typeof en = {
  loading: "正在讀取模型…",
  failed: "無法讀取這個模型：{0}",
  preview: "預覽",
  play: "播放",
  pause: "暫停",
  schematic: "標準參數（頭、眼睛、眉毛、嘴巴）的示意圖。模型本身會在遊戲裡畫出來。",
  noStandard: "這個動作沒有用到標準參數。",
  unreadable: "無法讀取",
  files: "檔案",
  moc: "Moc",
  mocVersion: "moc3 v{0}",
  cubism: "Cubism {0}",
  mock: "mock Core 用的替身",
  textures: "貼圖",
  noTextures: "模型沒有列出貼圖。",
  motions: "動作",
  noMotions: "沒有動作，live2d.motion 與待機群組無可播放。",
  groups: "{0} 個群組，{1} 個動作",
  loop: "循環",
  expressions: "表情",
  noExpressions: "沒有表情。",
  features: "功能",
  physics: "物理",
  pose: "姿勢",
  blink: "眨眼",
  lipSync: "對嘴",
  runs: "會執行",
  notRun: "尚未執行：頭髮和衣服只跟著動作動",
  none: "無",
  broken: "有列出，但檔案缺少或損壞",
  params: "{0} 個參數",
  param: "1 個參數",
  lipSyncFallback: "模型有 ParamMouthOpenY 時用它",
  parameters: "參數",
  fromCdi: "{0} 個，來自 {1}",
  fromUsed: "{0} 個，取自動作與表情（沒有 cdi3.json）",
  noParameters: "找不到參數 id。",
  core: "Cubism Core",
  coreIntro: "pack 與 run 會把它從 NativeUserFiles/ 複製到外掛旁。",
  coreMissing: "缺少：把 {0} 放在 {1}",
  coreEnv: "也可以放在 PRISMATIX_NATIVE_USER_FILES 列出的資料夾，Studio 看不到那裡。Core 適用 Live2D 的授權條款。",
  problems: "問題",
  problem: {
    notJson: "{0} 不是有效的 JSON（{1}）",
    noMoc: "{0} 沒有 FileReferences.Moc",
    missing: "缺少 {0}",
    notMoc3: "{0} 不是 .moc3 檔",
    notImage: "{0} 不是 PNG 或 JPEG 圖片",
  },
};

const zhCN: typeof en = {
  loading: "正在读取模型…",
  failed: "无法读取这个模型：{0}",
  preview: "预览",
  play: "播放",
  pause: "暂停",
  schematic: "标准参数（头、眼睛、眉毛、嘴巴）的示意图。模型本身会在游戏里画出来。",
  noStandard: "这个动作没有用到标准参数。",
  unreadable: "无法读取",
  files: "文件",
  moc: "Moc",
  mocVersion: "moc3 v{0}",
  cubism: "Cubism {0}",
  mock: "mock Core 用的替身",
  textures: "贴图",
  noTextures: "模型没有列出贴图。",
  motions: "动作",
  noMotions: "没有动作，live2d.motion 与待机组无可播放。",
  groups: "{0} 个组，{1} 个动作",
  loop: "循环",
  expressions: "表情",
  noExpressions: "没有表情。",
  features: "功能",
  physics: "物理",
  pose: "姿势",
  blink: "眨眼",
  lipSync: "对嘴",
  runs: "会运行",
  notRun: "尚未运行：头发和衣服只跟着动作动",
  none: "无",
  broken: "有列出，但文件缺失或损坏",
  params: "{0} 个参数",
  param: "1 个参数",
  lipSyncFallback: "模型有 ParamMouthOpenY 时用它",
  parameters: "参数",
  fromCdi: "{0} 个，来自 {1}",
  fromUsed: "{0} 个，取自动作与表情（没有 cdi3.json）",
  noParameters: "找不到参数 id。",
  core: "Cubism Core",
  coreIntro: "pack 与 run 会把它从 NativeUserFiles/ 复制到插件旁。",
  coreMissing: "缺少：把 {0} 放在 {1}",
  coreEnv: "也可以放在 PRISMATIX_NATIVE_USER_FILES 列出的文件夹，Studio 看不到那里。Core 适用 Live2D 的许可条款。",
  problems: "问题",
  problem: {
    notJson: "{0} 不是有效的 JSON（{1}）",
    noMoc: "{0} 没有 FileReferences.Moc",
    missing: "缺少 {0}",
    notMoc3: "{0} 不是 .moc3 文件",
    notImage: "{0} 不是 PNG 或 JPEG 图片",
  },
};

const ja: typeof en = {
  loading: "モデルを読み込み中…",
  failed: "このモデルを読み込めません：{0}",
  preview: "プレビュー",
  play: "再生",
  pause: "一時停止",
  schematic: "標準パラメータ（頭・目・眉・口）の模式図です。モデル自体はゲーム内で描画されます。",
  noStandard: "このモーションは標準パラメータを動かしません。",
  unreadable: "読み込めません",
  files: "ファイル",
  moc: "Moc",
  mocVersion: "moc3 v{0}",
  cubism: "Cubism {0}",
  mock: "mock Core 用の代用品",
  textures: "テクスチャ",
  noTextures: "モデルにテクスチャの指定がありません。",
  motions: "モーション",
  noMotions: "モーションがありません。live2d.motion と待機グループで再生するものがありません。",
  groups: "{0} グループ、{1} モーション",
  loop: "ループ",
  expressions: "表情",
  noExpressions: "表情がありません。",
  features: "機能",
  physics: "物理演算",
  pose: "ポーズ",
  blink: "まばたき",
  lipSync: "口パク",
  runs: "実行します",
  notRun: "未実行：髪や服はモーションどおりにだけ動きます",
  none: "なし",
  broken: "指定はあるが、ファイルがないか壊れています",
  params: "パラメータ {0} 個",
  param: "パラメータ 1 個",
  lipSyncFallback: "モデルに ParamMouthOpenY があればそれを使います",
  parameters: "パラメータ",
  fromCdi: "{0} 個（{1} より）",
  fromUsed: "{0} 個（モーションと表情から。cdi3.json なし）",
  noParameters: "パラメータ ID が見つかりません。",
  core: "Cubism Core",
  coreIntro: "pack と run が NativeUserFiles/ からプラグインの隣にコピーします。",
  coreMissing: "不足：{0} を {1} に置いてください",
  coreEnv: "PRISMATIX_NATIVE_USER_FILES のフォルダーでも構いません（Studio からは見えません）。Core には Live2D のライセンスが適用されます。",
  problems: "問題",
  problem: {
    notJson: "{0} は正しい JSON ではありません（{1}）",
    noMoc: "{0} に FileReferences.Moc がありません",
    missing: "{0} がありません",
    notMoc3: "{0} は .moc3 ファイルではありません",
    notImage: "{0} は PNG でも JPEG でもありません",
  },
};

type Strings = typeof en;
const strings: Record<string, Strings> = {"en": en, "zh-TW": zhTW, "zh-CN": zhCN, "ja": ja};
type Key = Exclude<keyof Strings, "problem">;

const format = (template: string, ...values: (string | number)[]) =>
  template.replace(/\{(\d)\}/gu, (_, index: string) => String(values[Number(index)] ?? ""));

const style = `
:root{--fg:#ededed;--muted:#a1a1a1;--faint:#7c7c7c;--edge:#1f1f1f;--edge-strong:#2e2e2e;--chip:#111;--ok:#45c47a;--warn:#f5b544;--bad:#ff6166;--accent:#52a8ff;--check:#161616}
:root[data-theme="light"]{--fg:#171717;--muted:#666;--faint:#8f8f8f;--edge:#eaeaea;--edge-strong:#d4d4d4;--chip:#f5f5f5;--ok:#1a7f45;--warn:#a35200;--bad:#d8262d;--accent:#0068d6;--check:#ececec}
*{box-sizing:border-box}
html,body{height:100%}
body{margin:0;color:var(--fg);font:13px/1.5 "Geist Variable","Geist",system-ui,"Microsoft JhengHei UI","PingFang TC",sans-serif;-webkit-font-smoothing:antialiased}
#root{height:100%;overflow:auto}
.l2{padding:10px 12px 14px;display:flex;flex-direction:column;gap:12px}
.mono{font-family:"Geist Mono Variable","Geist Mono",ui-monospace,"Cascadia Mono",Consolas,monospace;font-size:12px}
.head{display:flex;flex-direction:column;gap:2px}
.title{display:flex;align-items:center;gap:6px;min-width:0}
.title h1{margin:0;font-size:15px;font-weight:600;letter-spacing:-.01em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.path{color:var(--faint);overflow-wrap:anywhere}
.badge{flex:none;border:1px solid var(--edge-strong);border-radius:999px;padding:0 7px;font-size:12px;color:var(--muted)}
section{display:flex;flex-direction:column;gap:6px}
h2{margin:0;display:flex;justify-content:space-between;gap:8px;font-size:12px;font-weight:500;color:var(--faint)}
h2 span+span{font-weight:400}
.rows{display:flex;flex-direction:column;border:1px solid var(--edge);border-radius:6px}
.row{display:flex;flex-direction:column;gap:2px;padding:6px 8px;min-width:0}
.row+.row{border-top:1px solid var(--edge)}
.line{display:flex;align-items:center;gap:6px;min-width:0}
.row .k{min-width:0;color:var(--muted);font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.row .n{margin-left:auto;flex:none;color:var(--faint);font-variant-numeric:tabular-nums}
.row .v{min-width:0;overflow-wrap:anywhere}
.row .v.chips{margin-top:2px}
.empty{color:var(--faint)}
.thumbs{display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:6px}
figure{margin:0;display:flex;flex-direction:column;gap:3px;min-width:0}
.img{aspect-ratio:1;border:1px solid var(--edge);border-radius:6px;overflow:hidden;background:repeating-conic-gradient(var(--check) 0 25%,transparent 0 50%) 0 0/12px 12px;display:flex;align-items:center;justify-content:center}
.img img{max-width:100%;max-height:100%;display:block}
.img.gone{background:none;color:var(--bad);font-size:16px}
figcaption{color:var(--faint);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.chips{display:flex;flex-wrap:wrap;gap:4px}
.chip{border:1px solid var(--edge);background:var(--chip);border-radius:4px;padding:0 5px;line-height:18px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.chip small{color:var(--faint);font-size:12px;margin-left:3px}
button.chip{font:inherit;color:inherit;cursor:pointer;line-height:20px}
button.chip:hover{border-color:var(--edge-strong)}
button.chip[aria-pressed="true"]{border-color:var(--accent);color:var(--fg)}
details summary{cursor:pointer;color:var(--muted);list-style:none;user-select:none}
details summary::-webkit-details-marker{display:none}
details summary::before{content:"\\25B8";display:inline-block;width:12px;color:var(--faint);transition:transform .15s}
details[open] summary::before{transform:rotate(90deg)}
details>.chips{margin-top:6px}
.dot{flex:none;width:6px;height:6px;border-radius:50%;background:var(--faint);align-self:center}
.dot.ok{background:var(--ok)}.dot.warn{background:var(--warn)}.dot.bad{background:var(--bad)}
.warn-text{color:var(--warn)}.bad-text{color:var(--bad)}
.problems{border:1px solid color-mix(in srgb,var(--bad) 35%,transparent);background:color-mix(in srgb,var(--bad) 8%,transparent);border-radius:6px;padding:6px 8px;display:flex;flex-direction:column;gap:3px}
.problems div{display:flex;gap:6px;color:var(--bad);overflow-wrap:anywhere}
.note{color:var(--faint);margin:0}
.status{padding:12px;color:var(--muted)}
.sticky{position:sticky;top:0;z-index:1;background:Canvas;padding-bottom:4px}
${previewStyle}`;

/** A tiny element builder: `el("div", {class: "row"}, child, "text")`. */
function el(tag: string, attributes: Record<string, string> = {}, ...children: (Node | string | null | undefined | false)[]): HTMLElement {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  for (const child of children) if (child !== null && child !== undefined && child !== false) element.append(child);
  return element;
}

/** Text with a line-break opportunity after each "/", so long paths wrap at folders. */
const breakable = (text: string): (string | Node)[] =>
  text.split("/").flatMap((part, index, parts) => (index < parts.length - 1 ? [`${part}/`, document.createElement("wbr")] : [part]));
const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const bytes = (size: number) => (size < 1024 ? `${size} B` : size < 1024 * 1024 ? `${(size / 1024).toFixed(0)} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`);
const seconds = (value: number) => `${value.toFixed(value < 10 ? 1 : 0)} s`;

export class ModelInspector {
  private readonly urls: string[] = [];
  private readonly root: HTMLElement;
  private readonly text: Strings;
  private readonly read: (path: string) => Promise<string>;
  private preview: Preview | null = null;
  private picked: HTMLElement | null = null;

  /** `read`: reads a project file as text (the motions and expressions the preview shows). */
  constructor(root: HTMLElement, locale: Locale, read: (path: string) => Promise<string>) {
    this.root = root;
    this.text = strings[locale] ?? en;
    this.read = read;
    root.replaceChildren(el("style", {}, style), el("div", {class: "status"}, this.text.loading));
  }

  /** Shows a motion or expression file in the preview, marking its chip. */
  private async pick(chip: HTMLElement, kind: "motion" | "expression", label: string, file: string, loop: boolean): Promise<void> {
    const preview = this.preview;
    if (!preview) return;
    this.picked?.setAttribute("aria-pressed", "false");
    chip.setAttribute("aria-pressed", "true");
    this.picked = chip;
    const token = preview.token;
    let source = "";
    try {
      source = await this.read(file);
    } catch {
      source = "";
    }
    if (preview.token !== token || this.preview !== preview) return;
    if (kind === "motion") preview.showMotion(label, source, loop);
    else preview.showExpression(label, source);
  }

  /** A chip that previews a file when pressed. */
  private pickChip(kind: "motion" | "expression", label: string, file: string, loop: boolean, ...content: (Node | string | null)[]): HTMLElement {
    const chip = el("button", {type: "button", class: kind === "expression" ? "chip mono" : "chip", title: file, "aria-pressed": "false"},
      ...content);
    chip.addEventListener("click", () => void this.pick(chip, kind, label, file, loop));
    return chip;
  }

  private t(key: Key, ...values: (string | number)[]): string {
    return format(this.text[key], ...values);
  }

  private count(parameters: number): string {
    return parameters === 1 ? this.t("param") : this.t("params", parameters);
  }

  private problem(problem: Problem): string {
    return format(this.text.problem[problem.kind], problem.path, "detail" in problem ? problem.detail : "");
  }

  fail(error: unknown): void {
    this.root.replaceChildren(el("style", {}, style),
      el("div", {class: "status bad-text"}, this.t("failed", error instanceof Error ? error.message : String(error))));
  }

  render(report: ModelReport): void {
    const {summary} = report;
    const section = (title: string, aside: string | null, ...body: (Node | null | false)[]) =>
      el("section", {}, el("h2", {}, el("span", {}, title), aside === null ? null : el("span", {}, aside)), ...body);
    // A row: the key (with a status dot and a note on the right) over its value;
    // the inspector is often under 300 px wide, so nothing sits side by side.
    const row = (key: string, value: Node | string, aside?: string, dot?: string) =>
      el("div", {class: "row"},
        el("div", {class: "line"}, dot ? el("span", {class: `dot ${dot}`}) : null, el("span", {class: "k"}, key),
          aside ? el("span", {class: "n"}, aside) : null),
        value instanceof HTMLElement && value.classList.contains("chips") ? (value.classList.add("v"), value) : el("div", {class: "v"}, value));

    const head = el("div", {class: "head"},
      el("div", {class: "title"}, el("h1", {}, summary.name),
        report.moc?.cubism ? el("span", {class: "badge"}, this.t("cubism", report.moc.cubism))
          : report.moc?.mock ? el("span", {class: "badge"}, this.t("mock")) : null),
      el("div", {class: "path mono"}, summary.path));

    const problems = report.problems.length === 0 ? null : el("div", {class: "problems", role: "alert", "aria-label": this.t("problems")},
      ...report.problems.map((problem) => el("div", {}, el("span", {}, "!"), el("span", {}, this.problem(problem)))));

    const files = section(this.t("files"), null, el("div", {class: "rows"},
      row(this.t("moc"), el("span", {class: "mono"}, report.moc ? fileName(report.moc.path) : summary.moc ? fileName(summary.moc) : "-"),
        report.moc ? [report.moc.version === null ? null : this.t("mocVersion", report.moc.version), bytes(report.moc.size)].filter(Boolean).join(" · ") : undefined,
        report.moc && report.moc.version !== null ? "ok" : "bad")));

    const textures = section(this.t("textures"), String(report.textures.length),
      report.textures.length === 0 ? el("p", {class: "note"}, this.t("noTextures")) :
        el("div", {class: "thumbs"}, ...report.textures.map((texture) => this.thumbnail(texture))));

    let firstMotion: HTMLElement | undefined;
    let idleMotion: HTMLElement | undefined;
    const motionTotal = report.motions.reduce((sum, group) => sum + group.motions.length, 0);
    const motions = section(this.t("motions"), report.motions.length ? this.t("groups", report.motions.length, motionTotal) : null,
      report.motions.length === 0 ? el("p", {class: "note"}, this.t("noMotions")) :
        el("div", {class: "rows"}, ...report.motions.map((group) => row(group.group,
          el("span", {class: "chips"}, ...group.motions.map((motion, index) => {
            const chip = this.pickChip("motion", `${group.group}[${index}]`, motion.file, motion.loop,
              motion.duration === null ? fileName(motion.file) : seconds(motion.duration),
              motion.loop ? el("small", {title: this.t("loop")}, "↻") : null);
            firstMotion ??= chip;
            if (group.group.toLowerCase() === "idle") idleMotion ??= chip;
            return chip;
          })),
          String(group.motions.length)))));

    const expressions = section(this.t("expressions"), report.expressions.length ? String(report.expressions.length) : null,
      report.expressions.length === 0 ? el("p", {class: "note"}, this.t("noExpressions")) :
        el("div", {class: "chips"}, ...report.expressions.map((entry) => this.pickChip("expression", entry.name, entry.file, false, entry.name))));

    const optional = (file: {path: string; ok: boolean} | null, runs: boolean) => file === null
      ? {text: this.t("none"), dot: ""}
      : !file.ok ? {text: this.t("broken"), dot: "bad"} : runs ? {text: this.t("runs"), dot: "ok"} : {text: this.t("notRun"), dot: "warn"};
    const physics = optional(report.physics, false);
    const pose = optional(report.pose, true);
    const features = section(this.t("features"), null, el("div", {class: "rows"},
      row(this.t("physics"), physics.text, report.physics ? fileName(report.physics.path) : undefined, physics.dot || undefined),
      row(this.t("pose"), pose.text, report.pose ? fileName(report.pose.path) : undefined, pose.dot || undefined),
      row(this.t("blink"), summary.eyeBlink.length ? this.count(summary.eyeBlink.length) : this.t("none"), undefined, summary.eyeBlink.length ? "ok" : undefined),
      row(this.t("lipSync"), summary.lipSync.length ? this.count(summary.lipSync.length) : this.t("lipSyncFallback"), undefined, summary.lipSync.length ? "ok" : undefined)));

    const list = report.parameters.parameters;
    const parameters = section(this.t("parameters"), null, list.length === 0 ? el("p", {class: "note"}, this.t("noParameters")) :
      el("details", {}, el("summary", {}, report.parameters.source === "cdi3" && summary.displayInfo
        ? this.t("fromCdi", list.length, fileName(summary.displayInfo)) : this.t("fromUsed", list.length)),
      el("div", {class: "chips"}, ...list.map((parameter) => el("span", {class: "chip", title: parameter.name || parameter.id},
        el("span", {class: "mono"}, parameter.id), parameter.name ? el("small", {}, parameter.name) : null)))));

    const core = section(this.t("core"), null,
      el("p", {class: "note"}, this.t("coreIntro")),
      el("div", {class: "rows"}, ...report.core.map((status) => row(status.platform,
        status.found ? el("span", {class: "mono"}, ...breakable(status.found))
          : el("span", {class: "warn-text"}, ...breakable(this.t("coreMissing", status.name, status.expected))),
        undefined, status.found ? "ok" : "warn"))),
      el("p", {class: "note"}, this.t("coreEnv")));

    this.preview?.dispose();
    this.preview = new Preview(this.text);
    const hasPreview = report.motions.length > 0 || report.expressions.length > 0;
    const preview = hasPreview ? section(this.t("preview"), null, this.preview.element) : null;
    preview?.classList.add("sticky");

    this.root.replaceChildren(el("style", {}, style),
      el("div", {class: "l2"}, head, problems, preview, motions, expressions, textures, features, files, parameters, core));
    // Start on an idle motion, else the first one, else the first expression.
    const start = idleMotion ?? firstMotion ?? this.root.querySelector<HTMLElement>("button.chip");
    start?.click();
  }

  private thumbnail(texture: ModelReport["textures"][number]): HTMLElement {
    const name = fileName(texture.path);
    if (texture.bytes === null || texture.type === null)
      return el("figure", {title: texture.path}, el("div", {class: "img gone"}, "!"), el("figcaption", {class: "mono"}, name));
    const url = URL.createObjectURL(new Blob([texture.bytes as Uint8Array<ArrayBuffer>], {type: texture.type}));
    this.urls.push(url);
    const caption = el("figcaption", {class: "mono"}, name);
    const image = el("img", {src: url, alt: name}) as HTMLImageElement;
    image.addEventListener("load", () => {
      caption.textContent = `${image.naturalWidth}×${image.naturalHeight}`;
      caption.title = name;
    });
    return el("figure", {title: texture.path}, el("div", {class: "img"}, image), caption);
  }

  dispose(): void {
    this.preview?.dispose();
    this.preview = null;
    for (const url of this.urls.splice(0)) URL.revokeObjectURL(url);
  }
}
