// "Add Live2D model…" in Studio's Assets (the `model` importer): the user picks
// the folder Cubism Editor exported (or the SDK's sample folder); this plans
// the copy Studio shows and performs. Only the .model3.json and the files it
// names are copied, keeping their layout, into Assets/Live2D/<name>/; editor
// sources (.cmo3, .can3, .psd) stay behind. live2d.show's `model` parameter
// bundles that folder (resourceBundle), so the game ships it with no
// resourceIncludes. Pure: the unit tests run it against an in-memory folder.

import {folderOf, resolvePath} from "../src/model3.ts";
import {coreStatus, findFiles, NATIVE_USER_FILES, type Locale, type ProjectReader} from "./model.ts";

/** What Studio hands an importer: the picked folder's files, readable while it plans. */
export interface PickedFolder {
  readonly name: string;
  readonly files: readonly {readonly path: string; readonly size: number}[];
  readText(path: string): Promise<string>;
}

export interface ImportNote {
  level: "error" | "warning" | "info";
  message: string;
}

export interface ImportPlan {
  folder: string;
  files: {from: string; to: string}[];
  open: string;
  snippet: string;
  notes: ImportNote[];
}

const strings = {
  "en": {
    noModel: "The folder has no .model3.json. Pick the folder Cubism Editor exported for the game (it holds the .model3.json, the .moc3 and the textures).",
    notJson: (path: string, detail: string) => `${path} is not valid JSON: ${detail}`,
    noMoc: (path: string) => `${path} names no .moc3 (FileReferences.Moc).`,
    missing: (path: string) => `${path} is named by the model but is not in the folder.`,
    missingOptional: (path: string) => `${path} is named by the model but is not in the folder; the model still shows, without what uses it.`,
    outside: (path: string) => `${path} is outside the model's folder; it is not copied.`,
    several: (chosen: string, others: string) => `The folder holds more than one model; this imports ${chosen}. Import the others (${others}) from their own folders.`,
    physics: "Physics (hair and clothes swaying) is copied, but the extension does not run it yet: those parts follow the motions only.",
    noCore: "Cubism Core is not in NativeUserFiles/ yet: the game cannot show Live2D until it is. Extensions → Live2D (Cubism) lists the file each platform needs.",
  },
  "zh-TW": {
    noModel: "資料夾裡沒有 .model3.json。請選 Cubism Editor 為遊戲匯出的資料夾（裡面有 .model3.json、.moc3 和貼圖）。",
    notJson: (path: string, detail: string) => `${path} 不是有效的 JSON：${detail}`,
    noMoc: (path: string) => `${path} 沒有指定 .moc3（FileReferences.Moc）。`,
    missing: (path: string) => `模型用到 ${path}，但資料夾裡沒有這個檔案。`,
    missingOptional: (path: string) => `模型用到 ${path}，但資料夾裡沒有；模型仍會顯示，只是用到它的動作、表情或效果不會作用。`,
    outside: (path: string) => `${path} 在模型資料夾之外，不會複製。`,
    several: (chosen: string, others: string) => `資料夾裡有不只一個模型，這次匯入 ${chosen}。其他的（${others}）請從各自的資料夾匯入。`,
    physics: "物理（頭髮、衣服擺動）會一起複製，但擴充目前還不會執行：那些部位只跟著動作動。",
    noCore: "NativeUserFiles/ 裡還沒有 Cubism Core，放進去之前遊戲無法顯示 Live2D。擴充 → Live2D (Cubism) 會列出各平台需要的檔案。",
  },
  "zh-CN": {
    noModel: "文件夹里没有 .model3.json。请选择 Cubism Editor 为游戏导出的文件夹（里面有 .model3.json、.moc3 和贴图）。",
    notJson: (path: string, detail: string) => `${path} 不是有效的 JSON：${detail}`,
    noMoc: (path: string) => `${path} 没有指定 .moc3（FileReferences.Moc）。`,
    missing: (path: string) => `模型用到 ${path}，但文件夹里没有这个文件。`,
    missingOptional: (path: string) => `模型用到 ${path}，但文件夹里没有；模型仍会显示，只是用到它的动作、表情或效果不会生效。`,
    outside: (path: string) => `${path} 在模型文件夹之外，不会复制。`,
    several: (chosen: string, others: string) => `文件夹里有不止一个模型，这次导入 ${chosen}。其他的（${others}）请从各自的文件夹导入。`,
    physics: "物理（头发、衣服摆动）会一起复制，但扩展目前还不会运行：那些部位只跟着动作动。",
    noCore: "NativeUserFiles/ 里还没有 Cubism Core，放进去之前游戏无法显示 Live2D。扩展 → Live2D (Cubism) 会列出各平台需要的文件。",
  },
  "ja": {
    noModel: "フォルダーに .model3.json がありません。Cubism Editor がゲーム用に書き出したフォルダー（.model3.json、.moc3、テクスチャがあるもの）を選んでください。",
    notJson: (path: string, detail: string) => `${path} は正しい JSON ではありません：${detail}`,
    noMoc: (path: string) => `${path} に .moc3（FileReferences.Moc）の指定がありません。`,
    missing: (path: string) => `モデルが使う ${path} がフォルダーにありません。`,
    missingOptional: (path: string) => `モデルが使う ${path} がフォルダーにありません。モデルは表示されますが、それを使うモーションや表情は動きません。`,
    outside: (path: string) => `${path} はモデルのフォルダーの外にあるのでコピーしません。`,
    several: (chosen: string, others: string) => `フォルダーに複数のモデルがあります。今回は ${chosen} を取り込みます。ほか（${others}）はそれぞれのフォルダーから取り込んでください。`,
    physics: "物理演算（髪や服の揺れ）はコピーされますが、この拡張はまだ実行しません。その部分はモーションどおりにだけ動きます。",
    noCore: "NativeUserFiles/ に Cubism Core がまだありません。置くまでゲームは Live2D を表示できません。拡張機能 → Live2D (Cubism) に各プラットフォームで必要なファイルが出ます。",
  },
} as const;

const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const stem = (path: string) => nameOf(path).replace(/\.model3\.json$/iu, "");

/** A folder or Story id from a name: letters, digits, `_` and `-`. */
export function safeName(value: string, fallback: string): string {
  const cleaned = value.normalize("NFKC").replace(/[^\p{L}\p{N}_-]+/gu, "_").replace(/^_+|_+$/gu, "");
  return cleaned || fallback;
}

/** A Story id for the snippet: ASCII, starting with a letter. */
export function storyId(name: string): string {
  const ascii = name.toLowerCase().replace(/[^a-z0-9_]+/gu, "_").replace(/^[^a-z]+|_+$/gu, "");
  return ascii || "model";
}

/** Every file path a model3.json names: Moc, Textures, Physics, Pose, DisplayInfo, UserData, motions with their sounds, expressions. */
export function referencedFiles(json: unknown): string[] {
  const references = json !== null && typeof json === "object" ? (json as Record<string, unknown>).FileReferences : undefined;
  const found: string[] = [];
  const walk = (value: unknown) => {
    if (typeof value === "string") {
      if (/\.[A-Za-z0-9]+$/u.test(value)) found.push(value);
    } else if (Array.isArray(value)) value.forEach(walk);
    else if (value !== null && typeof value === "object") Object.values(value).forEach(walk);
  };
  walk(references);
  return [...new Set(found)];
}

/** The model to import when the folder holds several: the shallowest, then by name. */
function choose(models: readonly string[]): string {
  return [...models].sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b, "en"))[0]!;
}

export async function planModelImport(source: PickedFolder, project: ProjectReader, locale: Locale): Promise<ImportPlan> {
  const text = strings[locale as keyof typeof strings] ?? strings.en;
  const models = source.files.map((file) => file.path).filter((path) => /\.model3\.json$/iu.test(path));
  if (models.length === 0) throw new Error(text.noModel);
  const model = choose(models);
  const notes: ImportNote[] = [];
  if (models.length > 1) notes.push({level: "info", message: text.several(model, models.filter((path) => path !== model).join(", "))});

  let json: unknown;
  try {
    json = JSON.parse(await source.readText(model));
  } catch (error) {
    throw new Error(text.notJson(model, error instanceof Error ? error.message : String(error)));
  }
  const base = folderOf(model);
  const present = new Set(source.files.map((file) => file.path));
  const references = json !== null && typeof json === "object" ? (json as {FileReferences?: Record<string, unknown>}).FileReferences ?? {} : {};
  const moc = typeof references.Moc === "string" ? resolvePath(base, references.Moc) : null;
  if (moc === null) notes.push({level: "error", message: text.noMoc(model)});
  // The model cannot show without its .moc3 and textures; anything else missing only loses what uses it.
  const required = new Set([moc, ...(Array.isArray(references.Textures) ? references.Textures : [])
    .filter((file): file is string => typeof file === "string").map((file) => resolvePath(base, file))]);

  const files = [{from: model, to: nameOf(model)}];
  for (const reference of referencedFiles(json)) {
    const path = resolvePath(base, reference);
    const inside = base === "" ? !reference.split("/").includes("..") : path.startsWith(`${base}/`);
    if (!inside) {
      notes.push({level: "warning", message: text.outside(reference)});
      continue;
    }
    if (!present.has(path)) {
      notes.push(required.has(path) ? {level: "error", message: text.missing(path)} : {level: "warning", message: text.missingOptional(path)});
      continue;
    }
    files.push({from: path, to: base === "" ? path : path.slice(base.length + 1)});
  }
  if (typeof references.Physics === "string") notes.push({level: "warning", message: text.physics});

  const core = coreStatus(await findFiles(project, () => true, NATIVE_USER_FILES, {includeSkipped: true}));
  if (core.every((entry) => entry.found === null)) notes.push({level: "warning", message: text.noCore});

  const generic = /^(?:runtime|export|exports?|model|models|live2d|)$/iu;
  const name = safeName(generic.test(source.name) ? stem(model) : source.name, "model");
  return {
    folder: `Assets/Live2D/${name}`,
    files,
    open: nameOf(model),
    snippet: `[live2d.show id=${storyId(name)} model="{folder}/${nameOf(model)}"]`,
    notes,
  };
}
