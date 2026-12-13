// Content/Extensions/live2d-cubism/src/model3.ts
function resolvePath(base, relative) {
  const parts = base === "" ? [] : base.split("/").filter((part) => part !== "");
  for (const part of relative.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return parts.join("/");
}
function folderOf(path) {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? "" : path.slice(0, slash);
}

// Content/Extensions/live2d-cubism/studio/model.ts
var EXTENSION_ID = "live2d-cubism";
var CORE_FILES = [
  { platform: "win32-x64", name: "Live2DCubismCore.dll" },
  { platform: "linux-x64", name: "libLive2DCubismCore.so" },
  { platform: "darwin-x64", name: "libLive2DCubismCore.dylib" },
  { platform: "darwin-arm64", name: "libLive2DCubismCore.dylib" },
  { platform: "android-arm64", name: "libLive2DCubismCore.so" }
];
var NATIVE_USER_FILES = "NativeUserFiles";
var record = (value) => value !== null && typeof value === "object" && !Array.isArray(value) ? value : void 0;
var list = (value) => Array.isArray(value) ? value : [];
var text = (value) => typeof value === "string" && value !== "" ? value : void 0;
var finite = (value) => typeof value === "number" && Number.isFinite(value) ? value : null;
var errorText = (error) => error instanceof Error ? error.message : String(error);
function modelName(path) {
  const file = path.slice(path.lastIndexOf("/") + 1);
  return file.replace(/\.model3\.json$/iu, "") || file;
}
function summarizeModel3(source, path) {
  const empty = {
    path,
    name: modelName(path),
    version: null,
    moc: null,
    textures: [],
    motions: [],
    expressions: [],
    physics: null,
    pose: null,
    displayInfo: null,
    eyeBlink: [],
    lipSync: []
  };
  let json;
  try {
    json = record(JSON.parse(source));
    if (!json) throw new Error("not a JSON object");
  } catch (error) {
    return { ...empty, problems: [{ kind: "notJson", path, detail: errorText(error) }] };
  }
  const folder = folderOf(path);
  const at = (relative) => {
    const value = text(relative);
    return value === void 0 ? null : resolvePath(folder, value);
  };
  const references = record(json.FileReferences) ?? {};
  const moc = at(references.Moc);
  const motions = Object.entries(record(references.Motions) ?? {}).map(([group2, entries]) => ({
    group: group2,
    files: list(entries).map((entry) => at(record(entry)?.File)).filter((file) => file !== null)
  }));
  const expressions = list(references.Expressions).flatMap((entry) => {
    const name = text(record(entry)?.Name);
    const file = at(record(entry)?.File);
    return name === void 0 || file === null ? [] : [{ name, file }];
  });
  const group = (name) => list(json.Groups).map(record).filter((entry) => entry?.Target === "Parameter" && entry.Name === name).flatMap((entry) => list(entry?.Ids).filter((id) => typeof id === "string"));
  return {
    ...empty,
    version: finite(json.Version),
    moc,
    textures: list(references.Textures).map(at).filter((file) => file !== null),
    motions,
    expressions,
    physics: at(references.Physics),
    pose: at(references.Pose),
    displayInfo: at(references.DisplayInfo),
    eyeBlink: group("EyeBlink"),
    lipSync: group("LipSync"),
    problems: moc === null ? [{ kind: "noMoc", path }] : []
  };
}
function readMotionMeta(source) {
  const json = record(JSON.parse(source)) ?? {};
  const meta = record(json.Meta) ?? {};
  const parameterIds = list(json.Curves).map(record).filter((curve) => curve?.Target === "Parameter").map((curve) => text(curve?.Id)).filter((id) => id !== void 0);
  return { duration: finite(meta.Duration), loop: meta.Loop === true, parameterIds: [...new Set(parameterIds)] };
}
function expressionParameterIds(source) {
  const json = record(JSON.parse(source)) ?? {};
  return [...new Set(list(json.Parameters).map((entry) => text(record(entry)?.Id)).filter((id) => id !== void 0))];
}
function displayInfoParameters(source) {
  const json = record(JSON.parse(source)) ?? {};
  return list(json.Parameters).flatMap((entry) => {
    const id = text(record(entry)?.Id);
    return id === void 0 ? [] : [{ id, name: text(record(entry)?.Name) ?? "" }];
  });
}
var cubismOfMoc = { 1: "3.0", 2: "3.3", 3: "4.0", 4: "4.2", 5: "5.0", 6: "5.3" };
function mocVersion(bytes2) {
  const magic = String.fromCharCode(...bytes2.subarray(0, 4));
  if (bytes2.length === 8 && (magic === "MOCK" || magic === "PUPP")) return { version: bytes2[4], cubism: null, mock: true };
  if (bytes2.length < 5 || bytes2[0] !== 77 || bytes2[1] !== 79 || bytes2[2] !== 67 || bytes2[3] !== 51) return null;
  const version = bytes2[4];
  return { version, cubism: cubismOfMoc[version] ?? null };
}
function imageType(bytes2) {
  if (bytes2.length >= 8 && bytes2[0] === 137 && bytes2[1] === 80 && bytes2[2] === 78 && bytes2[3] === 71) return "image/png";
  if (bytes2.length >= 3 && bytes2[0] === 255 && bytes2[1] === 216 && bytes2[2] === 255) return "image/jpeg";
  return null;
}
function bracketLength(value, start) {
  let depth = 0;
  let quote = "";
  let escaped = false;
  for (let index = start; index < value.length; index += 1) {
    const character = value[index];
    if (escaped) escaped = false;
    else if (character === "\\" && quote !== "") escaped = true;
    else if (quote !== "") {
      if (character === quote) quote = "";
    } else if (character === '"' || character === "'") quote = character;
    else if (character === "[") depth += 1;
    else if (character === "]" && --depth === 0) return index - start + 1;
  }
  return void 0;
}
function words(value) {
  const result = [];
  let index = 0;
  while (index < value.length) {
    while (index < value.length && /\s/u.test(value[index])) index += 1;
    const start = index;
    let quote = "";
    let escaped = false;
    let depth = 0;
    for (; index < value.length; index += 1) {
      const character = value[index];
      if (escaped) escaped = false;
      else if (character === "\\" && quote !== "") escaped = true;
      else if (quote !== "") {
        if (character === quote) quote = "";
      } else if (character === '"' || character === "'") quote = character;
      else if (character === "[" || character === "{") depth += 1;
      else if (character === "]" || character === "}") depth -= 1;
      else if (/\s/u.test(character) && depth <= 0) break;
    }
    if (index > start) result.push(value.slice(start, index));
  }
  return result;
}
function unquote(raw) {
  if (raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"')) {
    try {
      const value = JSON.parse(raw);
      return typeof value === "string" ? value : raw.slice(1, -1);
    } catch {
      return raw.slice(1, -1);
    }
  }
  if (raw.length >= 2 && raw.startsWith("'") && raw.endsWith("'")) return raw.slice(1, -1).replace(/\\'/gu, "'").replace(/\\\\/gu, "\\");
  return raw;
}
function findShows(source) {
  const shows = [];
  source.split("\n").forEach((line, index) => {
    if (line.trim().startsWith(";")) return;
    for (let at = line.indexOf("[live2d.show"); at >= 0; at = line.indexOf("[live2d.show", at + 1)) {
      const after = line[at + "[live2d.show".length];
      if (after !== void 0 && after !== "]" && !/\s/u.test(after)) continue;
      const length = bracketLength(line, at);
      if (length === void 0) continue;
      const args = /* @__PURE__ */ new Map();
      for (const word of words(line.slice(at + "[live2d.show".length, at + length - 1))) {
        const equals = word.indexOf("=");
        if (equals > 0) args.set(word.slice(0, equals), unquote(word.slice(equals + 1)));
      }
      const id = args.get("id");
      const model = normalizeModelPath(args.get("model"));
      if (id !== void 0 && id !== "" && model !== null) shows.push({ id, model, line: index + 1 });
    }
  });
  return shows;
}
function normalizeModelPath(value) {
  if (typeof value !== "string") return null;
  const path = unquote(value.trim()).replaceAll("\\", "/").replace(/^(?:\.\/)+/u, "");
  if (path === "" || path.includes(":") || path.startsWith("/") || path.split("/").includes("..")) return null;
  return path;
}
var skipped = /* @__PURE__ */ new Set(["node_modules", "dist", NATIVE_USER_FILES.toLowerCase()]);
var maxFiles = 2e4;
async function findFiles(project, test, root = "", options = {}) {
  const found = [];
  let seen = 0;
  const walk = async (dir, depth) => {
    if (depth > 16 || seen > maxFiles) return;
    const entries = await project.list(dir).catch(() => []);
    seen += entries.length;
    const folders = [];
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      if (entry.kind === "directory") {
        if (options.includeSkipped || !skipped.has(entry.name.toLowerCase())) folders.push(entry.path);
      } else if (test(entry.name)) found.push(entry.path);
    }
    await Promise.all(folders.map((folder) => walk(folder, depth + 1)));
  };
  await walk(root, 0);
  return found.sort();
}
var isModel3 = (name) => /\.model3\.json$/iu.test(name);
var isStory = (name) => /\.pxstory$/iu.test(name);
var findModels = (project) => findFiles(project, isModel3);
async function modelsShownAs(project, id) {
  const stories = await findFiles(project, isStory);
  const texts = await Promise.all(stories.map((story) => project.readText(story).catch(() => "")));
  const models = texts.flatMap((source) => findShows(source).filter((show) => show.id === id).map((show) => show.model));
  return [...new Set(models)];
}
async function modelsFor(project, parameters) {
  const own = normalizeModelPath(parameters.model);
  if (own !== null) return { paths: [own], certain: true };
  const id = typeof parameters.id === "string" ? unquote(parameters.id.trim()) : "";
  if (id !== "") {
    const shown = await modelsShownAs(project, id);
    if (shown.length > 0) return { paths: shown, certain: shown.length === 1 };
  }
  return { paths: await findModels(project), certain: false };
}
function mergeChoices(sources, certain) {
  const merged = /* @__PURE__ */ new Map();
  for (const source of sources)
    for (const item of source.items) {
      const entry = merged.get(item.value) ?? { models: [], ...item.label === void 0 ? {} : { label: item.label } };
      if (!entry.models.includes(modelName(source.model))) entry.models.push(modelName(source.model));
      merged.set(item.value, entry);
    }
  return [...merged].map(([value, { label, models }]) => {
    if (certain) return label ? { value, label } : { value };
    return { value, label: `${label ?? value} · ${models.join(", ")}` };
  });
}
async function summaries(project, paths) {
  const read = await Promise.all(paths.map(async (path) => {
    try {
      return summarizeModel3(await project.readText(path), path);
    } catch {
      return null;
    }
  }));
  return read.filter((summary) => summary !== null && !summary.problems.some((problem) => problem.kind === "notJson"));
}
var motionCount = (count, locale) => locale === "zh-TW" ? `${count} 個動作` : locale === "zh-CN" ? `${count} 个动作` : locale === "ja" ? `モーション ${count} 個` : `${count} motion${count === 1 ? "" : "s"}`;
async function motionChoices(project, parameters, locale) {
  const { paths, certain } = await modelsFor(project, parameters);
  const models = await summaries(project, paths);
  return mergeChoices(models.map((model) => ({
    model: model.path,
    items: model.motions.map((group) => ({ value: group.group, label: `${group.group} · ${motionCount(group.files.length, locale)}` }))
  })), certain);
}
async function expressionChoices(project, parameters) {
  const { paths, certain } = await modelsFor(project, parameters);
  const models = await summaries(project, paths);
  return mergeChoices(models.map((model) => ({ model: model.path, items: model.expressions.map((entry) => ({ value: entry.name })) })), certain);
}
async function modelParameters(project, model) {
  if (model.displayInfo !== null) {
    try {
      const parameters = displayInfoParameters(await project.readText(model.displayInfo));
      if (parameters.length > 0) return { source: "cdi3", parameters };
    } catch {
    }
  }
  const ids = /* @__PURE__ */ new Set([...model.eyeBlink, ...model.lipSync]);
  const files = [...model.motions.flatMap((group) => group.files), ...model.expressions.map((entry) => entry.file)];
  await Promise.all(files.map(async (file) => {
    try {
      const source = await project.readText(file);
      const used = /\.exp3\.json$/iu.test(file) ? expressionParameterIds(source) : readMotionMeta(source).parameterIds;
      for (const id of used) ids.add(id);
    } catch {
    }
  }));
  return { source: "used", parameters: [...ids].sort().map((id) => ({ id, name: "" })) };
}
async function parameterChoices(project, parameters) {
  const { paths, certain } = await modelsFor(project, parameters);
  const models = await summaries(project, paths);
  const lists = await Promise.all(models.map(async (model) => ({
    model: model.path,
    items: (await modelParameters(project, model)).parameters.map(({ id, name }) => name ? { value: id, label: name } : { value: id })
  })));
  return mergeChoices(lists, certain);
}
function coreStatus(files) {
  const present = new Set(files);
  return CORE_FILES.map(({ platform, name }) => {
    const candidates = [`${EXTENSION_ID}/${platform}/${name}`, `${platform}/${name}`, name].map((path) => `${NATIVE_USER_FILES}/${path}`);
    return { platform, name, found: candidates.find((path) => present.has(path)) ?? null, expected: candidates[0] };
  });
}
async function inspectModel(project, path) {
  const problems = [];
  let summary;
  try {
    summary = summarizeModel3(await project.readText(path), path);
  } catch {
    summary = summarizeModel3("{}", path);
    problems.push({ kind: "missing", path });
  }
  if (!problems.length) problems.push(...summary.problems);
  const missing = (file) => problems.push({ kind: "missing", path: file });
  const json = async (file) => {
    try {
      const source = await project.readText(file);
      JSON.parse(source);
      return source;
    } catch (error) {
      if (error instanceof SyntaxError) problems.push({ kind: "notJson", path: file, detail: error.message });
      else missing(file);
      return null;
    }
  };
  const moc = summary.moc === null ? Promise.resolve(null) : project.readFile(summary.moc).then((bytes2) => {
    const version = mocVersion(bytes2);
    if (version === null) problems.push({ kind: "notMoc3", path: summary.moc });
    return {
      path: summary.moc,
      size: bytes2.length,
      version: version?.version ?? null,
      cubism: version?.cubism ?? null,
      ...version?.mock ? { mock: true } : {}
    };
  }, () => {
    missing(summary.moc);
    return null;
  });
  const textures = Promise.all(summary.textures.map((texture) => project.readFile(texture).then((bytes2) => {
    const type = imageType(bytes2);
    if (type === null) problems.push({ kind: "notImage", path: texture });
    return { path: texture, bytes: type === null ? null : bytes2, type };
  }, () => {
    missing(texture);
    return { path: texture, bytes: null, type: null };
  })));
  const motions = Promise.all(summary.motions.map(async (group) => ({
    group: group.group,
    motions: await Promise.all(group.files.map(async (file) => {
      const source = await json(file);
      const meta = source === null ? null : readMotionMeta(source);
      return { file, duration: meta?.duration ?? null, loop: meta?.loop ?? false };
    }))
  })));
  const expressions = Promise.all(summary.expressions.map(async (entry) => {
    await json(entry.file);
    return entry;
  }));
  const optional = async (file) => file === null ? null : { path: file, ok: await json(file) !== null };
  const nativeFiles = findFiles(project, () => true, NATIVE_USER_FILES, { includeSkipped: true });
  const report = {
    summary,
    moc: await moc,
    textures: await textures,
    motions: await motions,
    expressions: await expressions,
    physics: await optional(summary.physics),
    pose: await optional(summary.pose),
    parameters: summary.displayInfo !== null && await json(summary.displayInfo) === null ? await modelParameters(project, { ...summary, displayInfo: null }) : await modelParameters(project, summary),
    core: coreStatus(await nativeFiles)
  };
  return { ...report, problems: dedupe(problems) };
}
function dedupe(problems) {
  const seen = /* @__PURE__ */ new Set();
  return problems.filter((problem) => {
    const key = `${problem.kind}|${problem.path}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Content/Extensions/live2d-cubism/studio/import.ts
var strings = {
  "en": {
    noModel: "The folder has no .model3.json. Pick the folder Cubism Editor exported for the game (it holds the .model3.json, the .moc3 and the textures).",
    notJson: (path, detail) => `${path} is not valid JSON: ${detail}`,
    noMoc: (path) => `${path} names no .moc3 (FileReferences.Moc).`,
    missing: (path) => `${path} is named by the model but is not in the folder.`,
    missingOptional: (path) => `${path} is named by the model but is not in the folder; the model still shows, without what uses it.`,
    outside: (path) => `${path} is outside the model's folder; it is not copied.`,
    several: (chosen, others) => `The folder holds more than one model; this imports ${chosen}. Import the others (${others}) from their own folders.`,
    physics: "Physics (hair and clothes swaying) is copied, but the extension does not run it yet: those parts follow the motions only.",
    noCore: "Cubism Core is not in NativeUserFiles/ yet: the game cannot show Live2D until it is. Extensions → Live2D (Cubism) lists the file each platform needs."
  },
  "zh-TW": {
    noModel: "資料夾裡沒有 .model3.json。請選 Cubism Editor 為遊戲匯出的資料夾（裡面有 .model3.json、.moc3 和貼圖）。",
    notJson: (path, detail) => `${path} 不是有效的 JSON：${detail}`,
    noMoc: (path) => `${path} 沒有指定 .moc3（FileReferences.Moc）。`,
    missing: (path) => `模型用到 ${path}，但資料夾裡沒有這個檔案。`,
    missingOptional: (path) => `模型用到 ${path}，但資料夾裡沒有；模型仍會顯示，只是用到它的動作、表情或效果不會作用。`,
    outside: (path) => `${path} 在模型資料夾之外，不會複製。`,
    several: (chosen, others) => `資料夾裡有不只一個模型，這次匯入 ${chosen}。其他的（${others}）請從各自的資料夾匯入。`,
    physics: "物理（頭髮、衣服擺動）會一起複製，但擴充目前還不會執行：那些部位只跟著動作動。",
    noCore: "NativeUserFiles/ 裡還沒有 Cubism Core，放進去之前遊戲無法顯示 Live2D。擴充 → Live2D (Cubism) 會列出各平台需要的檔案。"
  },
  "zh-CN": {
    noModel: "文件夹里没有 .model3.json。请选择 Cubism Editor 为游戏导出的文件夹（里面有 .model3.json、.moc3 和贴图）。",
    notJson: (path, detail) => `${path} 不是有效的 JSON：${detail}`,
    noMoc: (path) => `${path} 没有指定 .moc3（FileReferences.Moc）。`,
    missing: (path) => `模型用到 ${path}，但文件夹里没有这个文件。`,
    missingOptional: (path) => `模型用到 ${path}，但文件夹里没有；模型仍会显示，只是用到它的动作、表情或效果不会生效。`,
    outside: (path) => `${path} 在模型文件夹之外，不会复制。`,
    several: (chosen, others) => `文件夹里有不止一个模型，这次导入 ${chosen}。其他的（${others}）请从各自的文件夹导入。`,
    physics: "物理（头发、衣服摆动）会一起复制，但扩展目前还不会运行：那些部位只跟着动作动。",
    noCore: "NativeUserFiles/ 里还没有 Cubism Core，放进去之前游戏无法显示 Live2D。扩展 → Live2D (Cubism) 会列出各平台需要的文件。"
  },
  "ja": {
    noModel: "フォルダーに .model3.json がありません。Cubism Editor がゲーム用に書き出したフォルダー（.model3.json、.moc3、テクスチャがあるもの）を選んでください。",
    notJson: (path, detail) => `${path} は正しい JSON ではありません：${detail}`,
    noMoc: (path) => `${path} に .moc3（FileReferences.Moc）の指定がありません。`,
    missing: (path) => `モデルが使う ${path} がフォルダーにありません。`,
    missingOptional: (path) => `モデルが使う ${path} がフォルダーにありません。モデルは表示されますが、それを使うモーションや表情は動きません。`,
    outside: (path) => `${path} はモデルのフォルダーの外にあるのでコピーしません。`,
    several: (chosen, others) => `フォルダーに複数のモデルがあります。今回は ${chosen} を取り込みます。ほか（${others}）はそれぞれのフォルダーから取り込んでください。`,
    physics: "物理演算（髪や服の揺れ）はコピーされますが、この拡張はまだ実行しません。その部分はモーションどおりにだけ動きます。",
    noCore: "NativeUserFiles/ に Cubism Core がまだありません。置くまでゲームは Live2D を表示できません。拡張機能 → Live2D (Cubism) に各プラットフォームで必要なファイルが出ます。"
  }
};
var nameOf = (path) => path.slice(path.lastIndexOf("/") + 1);
var stem = (path) => nameOf(path).replace(/\.model3\.json$/iu, "");
function safeName(value, fallback) {
  const cleaned = value.normalize("NFKC").replace(/[^\p{L}\p{N}_-]+/gu, "_").replace(/^_+|_+$/gu, "");
  return cleaned || fallback;
}
function storyId(name) {
  const ascii = name.toLowerCase().replace(/[^a-z0-9_]+/gu, "_").replace(/^[^a-z]+|_+$/gu, "");
  return ascii || "model";
}
function referencedFiles(json) {
  const references = json !== null && typeof json === "object" ? json.FileReferences : void 0;
  const found = [];
  const walk = (value) => {
    if (typeof value === "string") {
      if (/\.[A-Za-z0-9]+$/u.test(value)) found.push(value);
    } else if (Array.isArray(value)) value.forEach(walk);
    else if (value !== null && typeof value === "object") Object.values(value).forEach(walk);
  };
  walk(references);
  return [...new Set(found)];
}
function choose(models) {
  return [...models].sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b, "en"))[0];
}
async function planModelImport(source, project, locale) {
  const text2 = strings[locale] ?? strings.en;
  const models = source.files.map((file) => file.path).filter((path) => /\.model3\.json$/iu.test(path));
  if (models.length === 0) throw new Error(text2.noModel);
  const model = choose(models);
  const notes = [];
  if (models.length > 1) notes.push({ level: "info", message: text2.several(model, models.filter((path) => path !== model).join(", ")) });
  let json;
  try {
    json = JSON.parse(await source.readText(model));
  } catch (error) {
    throw new Error(text2.notJson(model, error instanceof Error ? error.message : String(error)));
  }
  const base = folderOf(model);
  const present = new Set(source.files.map((file) => file.path));
  const references = json !== null && typeof json === "object" ? json.FileReferences ?? {} : {};
  const moc = typeof references.Moc === "string" ? resolvePath(base, references.Moc) : null;
  if (moc === null) notes.push({ level: "error", message: text2.noMoc(model) });
  const required = /* @__PURE__ */ new Set([moc, ...(Array.isArray(references.Textures) ? references.Textures : []).filter((file) => typeof file === "string").map((file) => resolvePath(base, file))]);
  const files = [{ from: model, to: nameOf(model) }];
  for (const reference of referencedFiles(json)) {
    const path = resolvePath(base, reference);
    const inside = base === "" ? !reference.split("/").includes("..") : path.startsWith(`${base}/`);
    if (!inside) {
      notes.push({ level: "warning", message: text2.outside(reference) });
      continue;
    }
    if (!present.has(path)) {
      notes.push(required.has(path) ? { level: "error", message: text2.missing(path) } : { level: "warning", message: text2.missingOptional(path) });
      continue;
    }
    files.push({ from: path, to: base === "" ? path : path.slice(base.length + 1) });
  }
  if (typeof references.Physics === "string") notes.push({ level: "warning", message: text2.physics });
  const core = coreStatus(await findFiles(project, () => true, NATIVE_USER_FILES, { includeSkipped: true }));
  if (core.every((entry) => entry.found === null)) notes.push({ level: "warning", message: text2.noCore });
  const generic = /^(?:runtime|export|exports?|model|models|live2d|)$/iu;
  const name = safeName(generic.test(source.name) ? stem(model) : source.name, "model");
  return {
    folder: `Assets/Live2D/${name}`,
    files,
    open: nameOf(model),
    snippet: `[live2d.show id=${storyId(name)} model="{folder}/${nameOf(model)}"]`,
    notes
  };
}

// Content/Extensions/live2d-cubism/src/motion.ts
var TWO_PI = Math.PI * 2;
function parseSegments(raw) {
  const segments = [];
  if (raw.length < 2) return segments;
  let t0 = raw[0], v0 = raw[1];
  for (let at = 2; at < raw.length; ) {
    const type = raw[at];
    if (type === 1) {
      const t1 = raw[at + 5], v1 = raw[at + 6];
      segments.push({ type, t0, v0, t1, v1, c1t: raw[at + 1], c1v: raw[at + 2], c2t: raw[at + 3], c2v: raw[at + 4] });
      t0 = t1;
      v0 = v1;
      at += 7;
    } else if (type === 0 || type === 2 || type === 3) {
      const t1 = raw[at + 1], v1 = raw[at + 2];
      segments.push({ type, t0, v0, t1, v1, c1t: 0, c1v: 0, c2t: 0, c2v: 0 });
      t0 = t1;
      v0 = v1;
      at += 3;
    } else {
      throw new Error(`Live2D: unknown motion segment type ${type}`);
    }
  }
  return segments;
}
function parseMotion(text2) {
  const json = JSON.parse(text2);
  return {
    duration: json.Meta?.Duration ?? 0,
    loop: json.Meta?.Loop ?? false,
    fadeIn: json.Meta?.FadeInTime,
    fadeOut: json.Meta?.FadeOutTime,
    curves: (json.Curves ?? []).map((curve) => ({
      target: curve.Target,
      id: curve.Id,
      fadeIn: curve.FadeInTime,
      fadeOut: curve.FadeOutTime,
      segments: parseSegments(curve.Segments)
    }))
  };
}
function cubic(p0, p1, p2, p3, u) {
  const v = 1 - u;
  return v * v * v * p0 + 3 * v * v * u * p1 + 3 * v * u * u * p2 + u * u * u * p3;
}
function evaluateCurve(curve, time) {
  const segments = curve.segments;
  if (segments.length === 0) return 0;
  const first = segments[0];
  if (time <= first.t0) return first.v0;
  let low = 0, high = segments.length - 1;
  while (low < high) {
    const middle = low + high + 1 >> 1;
    if (segments[middle].t0 <= time) low = middle;
    else high = middle - 1;
  }
  const segment = segments[low];
  if (time >= segment.t1) return segment.v1;
  switch (segment.type) {
    case 0:
      return segment.v0 + (segment.v1 - segment.v0) * (time - segment.t0) / (segment.t1 - segment.t0);
    case 2:
      return segment.v0;
    case 3:
      return segment.v1;
    default: {
      let lo = 0, hi = 1;
      for (let step = 0; step < 24; step += 1) {
        const mid = (lo + hi) / 2;
        if (cubic(segment.t0, segment.c1t, segment.c2t, segment.t1, mid) < time) lo = mid;
        else hi = mid;
      }
      return cubic(segment.v0, segment.c1v, segment.c2v, segment.v1, (lo + hi) / 2);
    }
  }
}
function parseExpression(text2) {
  const json = JSON.parse(text2);
  return {
    fadeIn: json.FadeInTime ?? 1,
    fadeOut: json.FadeOutTime ?? 1,
    parameters: (json.Parameters ?? []).map((entry) => ({
      id: entry.Id,
      value: entry.Value,
      blend: entry.Blend === "Multiply" ? "Multiply" : entry.Blend === "Overwrite" ? "Overwrite" : "Add"
    }))
  };
}

// Content/Extensions/live2d-cubism/studio/preview-model.ts
var STANDARD = [
  { id: "ParamAngleX", min: -30, max: 30, def: 0 },
  { id: "ParamAngleY", min: -30, max: 30, def: 0 },
  { id: "ParamAngleZ", min: -30, max: 30, def: 0 },
  { id: "ParamBodyAngleX", min: -10, max: 10, def: 0 },
  { id: "ParamEyeLOpen", min: 0, max: 1, def: 1 },
  { id: "ParamEyeROpen", min: 0, max: 1, def: 1 },
  { id: "ParamEyeBallX", min: -1, max: 1, def: 0 },
  { id: "ParamEyeBallY", min: -1, max: 1, def: 0 },
  { id: "ParamBrowLY", min: -1, max: 1, def: 0 },
  { id: "ParamBrowRY", min: -1, max: 1, def: 0 },
  { id: "ParamMouthForm", min: -1, max: 1, def: 0 },
  { id: "ParamMouthOpenY", min: 0, max: 1, def: 0 },
  { id: "ParamCheek", min: 0, max: 1, def: 0 }
];
function defaults() {
  return Object.fromEntries(STANDARD.map((entry) => [entry.id, entry.def]));
}
function clampTo(id, value) {
  const range = STANDARD.find((entry) => entry.id === id);
  return range ? Math.min(range.max, Math.max(range.min, value)) : value;
}
function motionValues(motion, seconds2) {
  const values = defaults();
  const time = Math.min(Math.max(0, seconds2), motion.duration);
  for (const curve of motion.curves)
    if (curve.target === "Parameter") values[curve.id] = clampTo(curve.id, evaluateCurve(curve, time));
  return values;
}
function expressionValues(source) {
  const values = defaults();
  for (const entry of parseExpression(source).parameters) {
    const base = values[entry.id] ?? 0;
    const value = entry.blend === "Add" ? base + entry.value : entry.blend === "Multiply" ? base * entry.value : entry.value;
    values[entry.id] = clampTo(entry.id, value);
  }
  return values;
}
function chartCurves(motion, count = 96) {
  const order = (id) => {
    const at = STANDARD.findIndex((entry) => entry.id === id);
    return at < 0 ? STANDARD.length : at;
  };
  return [...motion.curves].sort((a, b) => order(a.id) - order(b.id) || a.id.localeCompare(b.id)).map((curve) => {
    const raw = [];
    for (let step = 0; step < count; step += 1)
      raw.push(evaluateCurve(curve, motion.duration * step / Math.max(1, count - 1)));
    const min = Math.min(...raw), max = Math.max(...raw);
    const span = max - min;
    return { id: curve.id, target: curve.target, min, max, points: raw.map((value) => span < 1e-6 ? 0.5 : (value - min) / span) };
  });
}

// Content/Extensions/live2d-cubism/studio/preview.ts
var SVG = "http://www.w3.org/2000/svg";
var PALETTE = ["#52a8ff", "#f5b544", "#45c47a", "#ff6166", "#bf7af0", "#ff8f3f", "#2fc6c6", "#e65ca1"];
function svg(tag, attributes = {}) {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  return element;
}
function html(tag, attributes = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}
var Face = class {
  element;
  body;
  head;
  features;
  eyes = [];
  brows = [];
  mouth;
  cheeks = [];
  constructor() {
    this.element = svg("svg", { viewBox: "0 0 120 140", class: "face", role: "img" });
    this.body = svg("path", { d: "M30 140 L38 104 Q60 94 82 104 L90 140 Z", class: "f-body" });
    this.head = svg("g");
    this.features = svg("g");
    this.head.append(svg("ellipse", { cx: 60, cy: 62, rx: 34, ry: 36, class: "f-skin" }), this.features);
    for (const x of [47, 73]) {
      const white = svg("ellipse", { cx: x, cy: 60, rx: 7, ry: 8, class: "f-white" });
      const iris = svg("circle", { cx: x, cy: 60, r: 4, class: "f-iris" });
      this.eyes.push({ white, iris });
      const brow = svg("line", { x1: x - 7, x2: x + 7, y1: 47, y2: 47, class: "f-line" });
      this.brows.push(brow);
      const cheek = svg("ellipse", { cx: x + (x < 60 ? -4 : 4), cy: 72, rx: 6, ry: 3, class: "f-cheek" });
      this.cheeks.push(cheek);
      this.features.append(white, iris, brow, cheek);
    }
    this.mouth = svg("path", { class: "f-mouth" });
    this.features.append(this.mouth);
    this.element.append(this.body, this.head);
  }
  draw(values) {
    const v = (id, fallback = 0) => values[id] ?? fallback;
    const turnX = v("ParamAngleX") / 30, turnY = v("ParamAngleY") / 30, tilt = v("ParamAngleZ");
    const sway = v("ParamBodyAngleX") / 10;
    this.body.setAttribute("transform", `rotate(${-sway * 4} 60 140)`);
    this.head.setAttribute("transform", `translate(${sway * 4 + turnX * 3} ${-turnY * 2}) rotate(${-tilt * 0.8} 60 96)`);
    this.features.setAttribute("transform", `translate(${turnX * 7} ${-turnY * 6})`);
    const open = [v("ParamEyeLOpen", 1), v("ParamEyeROpen", 1)];
    this.eyes.forEach(({ white, iris }, side) => {
      const ry = Math.max(0.6, 8 * Math.min(1.3, Math.max(0, open[side])));
      white.setAttribute("ry", ry.toFixed(2));
      const x = Number(white.getAttribute("cx"));
      iris.setAttribute("cx", (x + v("ParamEyeBallX") * 3).toFixed(2));
      iris.setAttribute("cy", (60 - v("ParamEyeBallY") * 3).toFixed(2));
      iris.setAttribute("r", Math.min(4, ry * 0.6).toFixed(2));
    });
    const browY = [v("ParamBrowLY"), v("ParamBrowRY", v("ParamBrowLY"))];
    this.brows.forEach((brow, side) => {
      const y = 47 - browY[side] * 3;
      brow.setAttribute("y1", y.toFixed(2));
      brow.setAttribute("y2", y.toFixed(2));
    });
    const form = v("ParamMouthForm"), mouthOpen = Math.max(0, v("ParamMouthOpenY"));
    const width = 8 + form * 2, corner = 82 - form * 3, depth = 82 + form * 2 + mouthOpen * 9;
    this.mouth.setAttribute("d", `M${60 - width} ${corner} Q60 ${depth + mouthOpen * 4} ${60 + width} ${corner}` + (mouthOpen > 0.05 ? ` Q60 ${corner - 1 + form} ${60 - width} ${corner} Z` : ""));
    this.mouth.classList.toggle("open", mouthOpen > 0.05);
    for (const cheek of this.cheeks) cheek.setAttribute("opacity", Math.max(0, Math.min(1, v("ParamCheek"))).toFixed(2));
  }
};
var Preview = class {
  element;
  text;
  face = new Face();
  chart;
  legend;
  playhead;
  scrub;
  time;
  button;
  title;
  controls;
  note;
  motion = null;
  loop = false;
  seconds = 0;
  playing = false;
  frame = 0;
  last = 0;
  request = 0;
  constructor(text2) {
    this.text = text2;
    this.title = html("span", { class: "p-title mono" });
    this.chart = svg("svg", { viewBox: "0 0 200 60", preserveAspectRatio: "none", class: "chart", "aria-hidden": "true" });
    this.playhead = svg("line", { x1: 0, x2: 0, y1: 0, y2: 60, class: "playhead" });
    this.legend = html("div", { class: "legend" });
    this.button = html("button", { type: "button", class: "play" });
    this.button.addEventListener("click", () => this.toggle());
    this.scrub = html("input", { type: "range", min: "0", max: "1000", value: "0", class: "scrub", "aria-label": "time" });
    this.scrub.addEventListener("input", () => {
      if (!this.motion) return;
      this.pause();
      this.seconds = Number(this.scrub.value) / 1e3 * this.motion.duration;
      this.drawMotion();
    });
    this.time = html("span", { class: "time mono" });
    this.controls = html("div", { class: "controls" }, this.button, this.scrub, this.time);
    this.note = html("p", { class: "note" }, text2.schematic);
    this.element = html(
      "div",
      { class: "preview" },
      html("div", { class: "stage" }, this.face.element, html("div", { class: "side" }, this.title, this.chart, this.legend)),
      this.controls,
      this.note
    );
    this.face.draw(defaults());
  }
  /** Shows a motion; it starts playing. */
  showMotion(label, source, loop) {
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
  showExpression(label, source) {
    this.request += 1;
    this.pause();
    this.motion = null;
    this.title.textContent = label;
    this.controls.hidden = true;
    this.drawChart([]);
    this.chart.style.display = "none";
    try {
      this.face.draw(expressionValues(source));
      const sign = { Overwrite: "=", Multiply: "×", Add: "+" };
      this.legend.replaceChildren(...parseExpression(source).parameters.map((entry) => html("span", { class: "key mono" }, `${entry.id.replace(/^Param/u, "")} ${sign[entry.blend]}${Number(entry.value.toFixed(2))}`)));
    } catch {
      this.showError(label);
    }
  }
  /** A token that changes with every show, so a late file read can tell it is stale. */
  get token() {
    return this.request;
  }
  showError(label) {
    this.motion = null;
    this.controls.hidden = true;
    this.drawChart([]);
    this.legend.replaceChildren(html("span", { class: "bad-text" }, `${label}: ${this.text.unreadable}`));
  }
  drawChart(curves) {
    this.chart.replaceChildren();
    this.legend.replaceChildren();
    const shown = curves.filter((curve) => curve.max - curve.min > 1e-6).slice(0, PALETTE.length);
    shown.forEach((curve, index) => {
      const points = curve.points.map((value, at) => `${(at / Math.max(1, curve.points.length - 1) * 200).toFixed(1)},${(56 - value * 52).toFixed(1)}`);
      this.chart.append(svg("polyline", {
        points: points.join(" "),
        fill: "none",
        stroke: PALETTE[index],
        "stroke-width": 1.2,
        "vector-effect": "non-scaling-stroke"
      }));
      this.legend.append(html(
        "span",
        { class: "key mono", title: `${curve.min.toFixed(2)} … ${curve.max.toFixed(2)}` },
        html("i", { style: `background:${PALETTE[index]}` }),
        curve.id.replace(/^Param/u, "").replace(/^Part/u, "Part ")
      ));
    });
    if (curves.length > 0 && shown.length === 0) this.legend.append(html("span", { class: "faint" }, this.text.noStandard));
    this.chart.append(this.playhead);
  }
  drawMotion() {
    if (!this.motion) return;
    const duration = Math.max(1e-3, this.motion.duration);
    this.face.draw(motionValues(this.motion, this.seconds));
    const x = Math.min(this.seconds, duration) / duration * 200;
    this.playhead.setAttribute("x1", x.toFixed(2));
    this.playhead.setAttribute("x2", x.toFixed(2));
    this.scrub.value = String(Math.round(Math.min(this.seconds, duration) / duration * 1e3));
    this.time.textContent = `${this.seconds.toFixed(1)} / ${this.motion.duration.toFixed(1)} s`;
  }
  toggle() {
    if (this.playing) this.pause();
    else {
      if (this.motion && this.seconds >= this.motion.duration) this.seconds = 0;
      this.play();
    }
  }
  play() {
    if (!this.motion) return;
    this.playing = true;
    this.button.textContent = "❚❚";
    this.button.title = this.text.pause;
    this.button.setAttribute("aria-label", this.text.pause);
    this.last = 0;
    cancelAnimationFrame(this.frame);
    const step = (now) => {
      if (!this.playing || !this.motion) return;
      if (this.last !== 0) this.seconds += Math.min(0.1, (now - this.last) / 1e3);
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
  pause() {
    this.playing = false;
    cancelAnimationFrame(this.frame);
    this.button.textContent = "▶";
    this.button.title = this.text.play;
    this.button.setAttribute("aria-label", this.text.play);
  }
  dispose() {
    this.pause();
  }
};
var previewStyle = `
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

// Content/Extensions/live2d-cubism/studio/inspector.ts
var en = {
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
    notImage: "{0} is not a PNG or JPEG image"
  }
};
var zhTW = {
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
    notImage: "{0} 不是 PNG 或 JPEG 圖片"
  }
};
var zhCN = {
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
    notImage: "{0} 不是 PNG 或 JPEG 图片"
  }
};
var ja = {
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
    notImage: "{0} は PNG でも JPEG でもありません"
  }
};
var strings2 = { "en": en, "zh-TW": zhTW, "zh-CN": zhCN, "ja": ja };
var format = (template, ...values) => template.replace(/\{(\d)\}/gu, (_, index) => String(values[Number(index)] ?? ""));
var style = `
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
function el(tag, attributes = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  for (const child of children) if (child !== null && child !== void 0 && child !== false) element.append(child);
  return element;
}
var breakable = (text2) => text2.split("/").flatMap((part, index, parts) => index < parts.length - 1 ? [`${part}/`, document.createElement("wbr")] : [part]);
var fileName = (path) => path.slice(path.lastIndexOf("/") + 1);
var bytes = (size) => size < 1024 ? `${size} B` : size < 1024 * 1024 ? `${(size / 1024).toFixed(0)} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`;
var seconds = (value) => `${value.toFixed(value < 10 ? 1 : 0)} s`;
var ModelInspector = class {
  urls = [];
  root;
  text;
  read;
  preview = null;
  picked = null;
  /** `read`: reads a project file as text (the motions and expressions the preview shows). */
  constructor(root, locale, read) {
    this.root = root;
    this.text = strings2[locale] ?? en;
    this.read = read;
    root.replaceChildren(el("style", {}, style), el("div", { class: "status" }, this.text.loading));
  }
  /** Shows a motion or expression file in the preview, marking its chip. */
  async pick(chip, kind, label, file, loop) {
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
  pickChip(kind, label, file, loop, ...content) {
    const chip = el(
      "button",
      { type: "button", class: kind === "expression" ? "chip mono" : "chip", title: file, "aria-pressed": "false" },
      ...content
    );
    chip.addEventListener("click", () => void this.pick(chip, kind, label, file, loop));
    return chip;
  }
  t(key, ...values) {
    return format(this.text[key], ...values);
  }
  count(parameters) {
    return parameters === 1 ? this.t("param") : this.t("params", parameters);
  }
  problem(problem) {
    return format(this.text.problem[problem.kind], problem.path, "detail" in problem ? problem.detail : "");
  }
  fail(error) {
    this.root.replaceChildren(
      el("style", {}, style),
      el("div", { class: "status bad-text" }, this.t("failed", error instanceof Error ? error.message : String(error)))
    );
  }
  render(report) {
    const { summary } = report;
    const section = (title, aside, ...body) => el("section", {}, el("h2", {}, el("span", {}, title), aside === null ? null : el("span", {}, aside)), ...body);
    const row = (key, value, aside, dot) => el(
      "div",
      { class: "row" },
      el(
        "div",
        { class: "line" },
        dot ? el("span", { class: `dot ${dot}` }) : null,
        el("span", { class: "k" }, key),
        aside ? el("span", { class: "n" }, aside) : null
      ),
      value instanceof HTMLElement && value.classList.contains("chips") ? (value.classList.add("v"), value) : el("div", { class: "v" }, value)
    );
    const head = el(
      "div",
      { class: "head" },
      el(
        "div",
        { class: "title" },
        el("h1", {}, summary.name),
        report.moc?.cubism ? el("span", { class: "badge" }, this.t("cubism", report.moc.cubism)) : report.moc?.mock ? el("span", { class: "badge" }, this.t("mock")) : null
      ),
      el("div", { class: "path mono" }, summary.path)
    );
    const problems = report.problems.length === 0 ? null : el(
      "div",
      { class: "problems", role: "alert", "aria-label": this.t("problems") },
      ...report.problems.map((problem) => el("div", {}, el("span", {}, "!"), el("span", {}, this.problem(problem))))
    );
    const files = section(this.t("files"), null, el(
      "div",
      { class: "rows" },
      row(
        this.t("moc"),
        el("span", { class: "mono" }, report.moc ? fileName(report.moc.path) : summary.moc ? fileName(summary.moc) : "-"),
        report.moc ? [report.moc.version === null ? null : this.t("mocVersion", report.moc.version), bytes(report.moc.size)].filter(Boolean).join(" · ") : void 0,
        report.moc && report.moc.version !== null ? "ok" : "bad"
      )
    ));
    const textures = section(
      this.t("textures"),
      String(report.textures.length),
      report.textures.length === 0 ? el("p", { class: "note" }, this.t("noTextures")) : el("div", { class: "thumbs" }, ...report.textures.map((texture) => this.thumbnail(texture)))
    );
    let firstMotion;
    let idleMotion;
    const motionTotal = report.motions.reduce((sum, group) => sum + group.motions.length, 0);
    const motions = section(
      this.t("motions"),
      report.motions.length ? this.t("groups", report.motions.length, motionTotal) : null,
      report.motions.length === 0 ? el("p", { class: "note" }, this.t("noMotions")) : el("div", { class: "rows" }, ...report.motions.map((group) => row(
        group.group,
        el("span", { class: "chips" }, ...group.motions.map((motion, index) => {
          const chip = this.pickChip(
            "motion",
            `${group.group}[${index}]`,
            motion.file,
            motion.loop,
            motion.duration === null ? fileName(motion.file) : seconds(motion.duration),
            motion.loop ? el("small", { title: this.t("loop") }, "↻") : null
          );
          firstMotion ??= chip;
          if (group.group.toLowerCase() === "idle") idleMotion ??= chip;
          return chip;
        })),
        String(group.motions.length)
      )))
    );
    const expressions = section(
      this.t("expressions"),
      report.expressions.length ? String(report.expressions.length) : null,
      report.expressions.length === 0 ? el("p", { class: "note" }, this.t("noExpressions")) : el("div", { class: "chips" }, ...report.expressions.map((entry) => this.pickChip("expression", entry.name, entry.file, false, entry.name)))
    );
    const optional = (file, runs) => file === null ? { text: this.t("none"), dot: "" } : !file.ok ? { text: this.t("broken"), dot: "bad" } : runs ? { text: this.t("runs"), dot: "ok" } : { text: this.t("notRun"), dot: "warn" };
    const physics = optional(report.physics, false);
    const pose = optional(report.pose, true);
    const features = section(this.t("features"), null, el(
      "div",
      { class: "rows" },
      row(this.t("physics"), physics.text, report.physics ? fileName(report.physics.path) : void 0, physics.dot || void 0),
      row(this.t("pose"), pose.text, report.pose ? fileName(report.pose.path) : void 0, pose.dot || void 0),
      row(this.t("blink"), summary.eyeBlink.length ? this.count(summary.eyeBlink.length) : this.t("none"), void 0, summary.eyeBlink.length ? "ok" : void 0),
      row(this.t("lipSync"), summary.lipSync.length ? this.count(summary.lipSync.length) : this.t("lipSyncFallback"), void 0, summary.lipSync.length ? "ok" : void 0)
    ));
    const list2 = report.parameters.parameters;
    const parameters = section(this.t("parameters"), null, list2.length === 0 ? el("p", { class: "note" }, this.t("noParameters")) : el(
      "details",
      {},
      el("summary", {}, report.parameters.source === "cdi3" && summary.displayInfo ? this.t("fromCdi", list2.length, fileName(summary.displayInfo)) : this.t("fromUsed", list2.length)),
      el("div", { class: "chips" }, ...list2.map((parameter) => el(
        "span",
        { class: "chip", title: parameter.name || parameter.id },
        el("span", { class: "mono" }, parameter.id),
        parameter.name ? el("small", {}, parameter.name) : null
      )))
    ));
    const core = section(
      this.t("core"),
      null,
      el("p", { class: "note" }, this.t("coreIntro")),
      el("div", { class: "rows" }, ...report.core.map((status) => row(
        status.platform,
        status.found ? el("span", { class: "mono" }, ...breakable(status.found)) : el("span", { class: "warn-text" }, ...breakable(this.t("coreMissing", status.name, status.expected))),
        void 0,
        status.found ? "ok" : "warn"
      ))),
      el("p", { class: "note" }, this.t("coreEnv"))
    );
    this.preview?.dispose();
    this.preview = new Preview(this.text);
    const hasPreview = report.motions.length > 0 || report.expressions.length > 0;
    const preview = hasPreview ? section(this.t("preview"), null, this.preview.element) : null;
    preview?.classList.add("sticky");
    this.root.replaceChildren(
      el("style", {}, style),
      el("div", { class: "l2" }, head, problems, preview, motions, expressions, textures, features, files, parameters, core)
    );
    const start = idleMotion ?? firstMotion ?? this.root.querySelector("button.chip");
    start?.click();
  }
  thumbnail(texture) {
    const name = fileName(texture.path);
    if (texture.bytes === null || texture.type === null)
      return el("figure", { title: texture.path }, el("div", { class: "img gone" }, "!"), el("figcaption", { class: "mono" }, name));
    const url = URL.createObjectURL(new Blob([texture.bytes], { type: texture.type }));
    this.urls.push(url);
    const caption = el("figcaption", { class: "mono" }, name);
    const image = el("img", { src: url, alt: name });
    image.addEventListener("load", () => {
      caption.textContent = `${image.naturalWidth}×${image.naturalHeight}`;
      caption.title = name;
    });
    return el("figure", { title: texture.path }, el("div", { class: "img" }, image), caption);
  }
  dispose() {
    this.preview?.dispose();
    this.preview = null;
    for (const url of this.urls.splice(0)) URL.revokeObjectURL(url);
  }
};

// Content/Extensions/live2d-cubism/studio.ts
var activate = (studio) => {
  const project = studio.project;
  studio.inspectors.register("live2d.model", {
    async mount(element, ctx) {
      const inspector = new ModelInspector(element, ctx.locale, (path) => project.readText(path));
      mounted?.dispose();
      mounted = inspector;
      try {
        inspector.render(await inspectModel(project, ctx.asset.path));
      } catch (error) {
        inspector.fail(error);
      }
    },
    unmount() {
      mounted?.dispose();
      mounted = null;
    }
  });
  studio.importers.register("model", (ctx) => planModelImport(ctx.source, project, ctx.locale));
  studio.parameterOptions.register("motions", (ctx) => motionChoices(project, ctx.parameters, ctx.locale));
  studio.parameterOptions.register("expressions", (ctx) => expressionChoices(project, ctx.parameters));
  studio.parameterOptions.register("parameters", (ctx) => parameterChoices(project, ctx.parameters));
};
var mounted = null;
export {
  activate
};
