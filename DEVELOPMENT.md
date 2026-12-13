# Developing prismatix-ext-live2d

How the extension is built, tested and released. For using it, see [README.md](README.md).

## How it works

- **Layer 2, a native library** (`native/`) runs Cubism Core, which only
  native code can. It is a thin bridge: it loads Core, revives a `.moc3` and
  answers "describe the model" once and "update it" every frame.
- **Layer 1, raw meshes** (`extension/`) does everything else in TypeScript:
  parses `model3.json`, plays `motion3.json` and `exp3.json`, blinks and
  breathes, batches the drawables into a few meshes and masks them. It uses
  the engine's `ctx.assets.readBytes` (for the `.moc3`), `ctx.random` (blink
  timing), `raw.upload` (one batch per model per frame), mask lists and
  `maskInverted`, and mesh `transform` (placing the model uploads nothing).
- **The Studio side** (`extension/studio.ts`, see
  [docs/studio-extensions.md](https://github.com/PrisX/PrismatiXEngine/blob/master/docs/studio-extensions.md))
  runs only in Studio, never in a game: "Add Live2D model…", an inspector
  for `.model3.json` files with a preview of each motion and expression, and
  the dropdowns of the commands' motion, expression and parameter names.

```text
Story  [live2d.show id=haru model="Assets/Live2D/Haru/Haru.model3.json"]
  │ commands edit the saved scene state (ctx.state)
  ▼
frame.update ── Live2DScene.update ──► parameters (motion, expression, blink, breath, held)
                      │                       │ native.request("live2d.model.update")
                      │                       ▼
                      │               libpx_live2d ──► Cubism Core
                      │                       │ finished 8-float vertices (canvas pixels) of what changed
                      ▼                       ▼
                 ModelRenderer ──► raw.upload: one batch of meshes (runs of drawables,
                                   one hidden mesh per mask drawable); a mesh transform places the model
```

**Status.** 0.4.0 runs Live2D's sample models with the real Cubism Core in
the Windows QA Player (see "What has been tested"); physics is not
implemented.

Needs: PrismatiXEngine `3503043` or later (CI pins
`350304356704350f1454260eddfba5f6a1e0df6e`), PrismatiX Studio 0.1.0 or later
for the Studio side, CMake, a C compiler and Node.js 22.18+ for the tests.
Windows, macOS, Linux and Android (arm64) Players load the plugin; the Web
and iOS Players do not.

Everything a save needs is in the scene state (version 2: models, where,
motion request, expression, held parameters, mirror, opacity, brightness,
gaze, lip sync, layer); meshes, Core handles, motion clocks and fades in
progress are rebuilt from it every frame. The one special case: after
`state.restored` (load, rollback, new game) the next frame snaps every fade
and move to the saved state and does not replay a one-shot motion.

## Layout

| Path | What |
| --- | --- |
| `extension/` | The extension: manifest, `pxext.json`, `main.ts`, `src/*.ts`, tests, `screenshots/` |
| `extension/src/` | `scene.ts` (models, fades, restore), `renderer.ts` (raw meshes), `motion.ts`, `pose.ts`, `expressive.ts` (gaze, lip sync), `protocol.ts` (wire format) |
| `extension/studio.ts`, `extension/studio/` | The Studio side: `model.ts` (reading models and Stories, the dropdown choices; no DOM), `inspector.ts`, `preview.ts` and `preview-model.ts` (the motion and expression preview), `import.ts`, `sdk.ts` (a copy of Studio's `@prismatix/studio-sdk` types) |
| `extension/dist/studio.js` | The Studio side as Studio loads it, built from `studio.ts` by `tools/build-studio.mjs`; committed so a source copy works in Studio |
| `native/` | The C bridge (`cubism_bridge.c`), the voice envelope (`audio_envelope.c`), the plugin glue (`px_live2d_plugin.c`), `cubism_smoke`, and a mock Core + plugin harness for tests (`native/test/`) |
| `native/vendor/` | A copy of the engine's `PxPluginAbi.h`, so the plugin builds without an engine checkout, and stb_vorbis (MIT or public domain) |
| `sample/` | The sample: a puppet the mock Core draws, a Story and a journey (CC0, `sample/PROVENANCE.md`) |
| `docs/guide.md` | The guide with the worked example |
| `tools/test.mjs` | Builds the plugin, the mock Core and the harness and runs every test (Windows, Linux, macOS) |
| `tools/sample.mjs` | Packs the extension, installs it into a new project with the sample and validates it; with a QA Player, plays the journey |
| `tools/build-studio.mjs` | Rebuilds `extension/dist/studio.js` and `extension/prismatix-extension.d.ts` with the engine's CLI (`--check` for CI) |
| `tools/sample-assets.mjs` | Writes the sample's puppet, motions, expressions and voice |
| `DEVELOPMENT_NOTES.md` | What was awkward while building this, and what the engine has fixed since |

## Building from source

Build the plugin for this computer (it lands in `extension/native/<platform>/`):

```sh
cmake -S native -B build
cmake --build build
```

Run the tests (they build all of it in a temporary folder first):

```sh
node tools/test.mjs
```

Then copy `extension/` to `Content/Extensions/live2d-cubism/` in a project and
register it:

```json
"extensions": ["Content/Extensions/live2d-cubism/live2d-cubism.pxextension"]
```

Builds sign the library with the project's development key
(`.prismatix/native-development-key.pem`) unless you set another.

### Checking a Core against the bridge

The bridge declares the Core functions itself (`native/cubism_core_api.h`), checked against the
`Live2DCubismCore.h` of the Cubism SDK for Native 5-r.5. With another SDK,
build and run the smoke tool on a real `.moc3` first:

```sh
cmake -S native -B build
cmake --build build
build/cubism_smoke /path/to/Live2DCubismCore.dll Haru.moc3
```

It prints the model's description and one update, or fails. If it crashes
or prints nonsense, fix the prototype in `cubism_core_api.h` before going on.

### Android

The Android Player loads `android-arm64` libraries built with the NDK for
`arm64-v8a`, API 26, with 16 KB page alignment (the CMake file sets it):

```sh
cmake -S native -B build-android -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_TOOLCHAIN_FILE=$ANDROID_NDK_HOME/build/cmake/android.toolchain.cmake \
  -DANDROID_ABI=arm64-v8a -DANDROID_PLATFORM=android-26
cmake --build build-android --target px_live2d
```

The library lands in `extension/native/android-arm64/libpx_live2d.so`. With
Core in `NativeUserFiles/live2d-cubism/android-arm64/`, `prismatix pack
--target android` puts both into the APK's `assets/Plugins/live2d-cubism/`;
the Player copies them to its code cache, and `plugin_directory` (where the
plugin looks for Core) is that folder.

## The Studio side

`live2d.show`'s `model` is a `resource` parameter with `"resourceFilter":
"*.model3.json"` and `"resourceBundle": "directory"`: Studio offers its file
picker, and a build ships the model's whole folder. The Player hands it to
the script as `{id, path}`; `main.ts` keeps the path in the saved state, so
saves from the string era read the same.

The Studio side cannot draw the model: Studio runs it in a frame whose
Content Security Policy allows no WebAssembly and no network, and Cubism
Core never runs in Studio. Its preview therefore draws a schematic of the
standard parameters from the motion and expression files.

The providers are named `owenliu0924/live2d-cubism:<id>`, the package id this
extension is published under; Studio and the engine also accept that name
from a source copy whose manifest id is `live2d-cubism`.

After changing `studio.ts`, anything under `studio/` or the manifest,
rebuild the bundle Studio loads and the handler types with the engine's CLI:

```sh
node tools/build-studio.mjs --engine /path/to/PrismatiXEngine
```

CI checks that the committed `extension/dist/studio.js` and
`extension/prismatix-extension.d.ts` match their sources.

## Releasing a `.pxext`

**Automatically.** `.github/workflows/ci.yml` builds the plugin on Windows,
Linux, macOS (Intel and Apple Silicon) and, with the runner's NDK, Android;
packs and signs everything with the engine's CLI (built from the engine commit
pinned in `ENGINE_REF`, because the CLI is not on npm), installs the result
into a second project with the sample and validates it (`tools/sample.mjs`),
and for a tag creates the GitHub release.
Once:

1. `prismatix extension keygen ~/keys/owen-native.pem`, and keep that file safe:
   users who accepted this key are asked again if it ever changes.
2. In the repository's Settings, Secrets and variables, Actions, add a secret
   `PRISMATIX_SIGNING_KEY` holding the whole PEM.

Then for every release: raise `version` in `extension/live2d-cubism.pxextension`
(and `extension/pxext.json` is read from it), commit, and
`git tag v<version> && git push origin v<version>`. The tag must equal the
manifest version or the run stops. The release is created as a **draft** (set
`RELEASE_DRAFT` to `"false"` in the workflow to publish at once): look it over,
then publish. A tag without the secret fails on purpose; other runs without it
sign with a throwaway key and never publish.

**By hand.** `prismatix extension pack` makes what users install: one `.pxext` for the
extension and one native pack per platform whose library you built.

1. On each OS, build the plugin (`cmake -S native -B build && cmake --build build`;
   Android as above); it lands in `extension/native/<platform>/`.
2. Gather every platform's library into `extension/native/<platform>/` on one
   machine. The main package pins and signs each library, so pack needs them
   together; a platform whose library is missing is left out of the package
   (warning `PXCLIEXT2006`).
3. Make a signing key once and keep it out of this repository:
   `prismatix extension keygen ~/keys/owen-native.pem`.
4. From a PrismatiX project that lists the extension:

   ```sh
   prismatix extension pack live2d-cubism --owner owenliu0924 --signing-key ~/keys/owen-native.pem
   ```

   This writes `dist/extensions/owenliu0924-live2d-cubism-0.4.0.pxext` and
   `...-0.4.0-native-<platform>.pxext` for each platform. Core is never in a
   package: the manifest only names it, per platform, with a hint that says
   where it is in the SDK. `pxext.json` (in `extension/`) holds the package
   metadata, including its license (MIT).
5. Attach all the `.pxext` files to a GitHub release. Users install with
   `prismatix extension add <url or file> --allow-native` (a URL needs
   `--sha256`; the native packs are looked up beside the main package).

`prismatix extension inspect <file>` shows what an installer is asked to
trust: the native-code warning, the Studio side's permission and
contributions, and the Core file to supply for each platform.

## What has been tested

For 0.4.0, on 2026-12-13, against PrismatiXEngine `3503043` (CLI and SDK
built from that commit; Player, QA Player and Packager from an engine build
of the same Player sources):

- `node tools/test.mjs` on Windows (MSVC): 67 tests. They cover the wire
  format, `model3`, motion, expression and pose evaluation, blinking, the
  parameter bank, gaze and the mouth as plain unit tests; the renderer
  against a fake raw host that enforces the Player's rules; the whole script
  side against the **real plugin library** and the mock Core (the test model
  and the puppet): vertices, masks, blend modes, fades and colors, mirror,
  eased moves, draw order, hide with a fade, restore without replaying a
  motion, lip sync through the plugin's envelope service (8-, 16-bit and
  float WAV; an unreadable file falls back to the text), Core beside the
  plugin; and the Studio side's logic (models, Stories, dropdown choices,
  importer, inspector report, preview values). Ogg Vorbis decoding is built
  in but no test feeds it an Ogg file.
- `node tools/sample.mjs` with the QA Player on Windows: packs the extension
  (win32-x64 library), installs it into a fresh Starter (`extension
  inspect`, `add`, `verify`), validates the game with the sample and the mock
  Core (`validate --target desktop --platform win32-x64`), builds it and
  plays `sample/tests/journeys/live2d.mjs`: fade-in and idle, voice and text
  lip sync, pointer and point gaze, a motion that holds the Story, dimming
  beside a sprite, mirror, rollback and load restoring the line's state
  without replaying a motion, hide, a new game. Passed.
- **With Live2D's real Cubism Core** (Core 06.00.0001, a copy already on the
  development machine) and Live2D's Haru sample model, in the Windows QA
  Player, from a local copy of the sample that is never committed: Haru fades
  in, idles, moves her mouth with a voice, turns to the pointer, plays
  `TapBody` with an expression (the pose switches her arms), moves, dims,
  mirrors and fades out. `cubism_smoke` describes and updates Haru and
  Hiyori with that Core.
- Stage effects, with the mock Core: a `[camera]` zoom and a `[flash]` to
  black do not reach the model (it is drawn after the Stage).
- The Studio side: the built `dist/studio.js` loaded in a browser page with a
  stand-in for Studio's `studio` object over the sample (inspector and
  preview in zh-TW and en, dark and light; motion and expression previews;
  the dropdown providers; the importer's plan). **Not** loaded in PrismatiX
  Studio itself for 0.4.0.
- Android: the library builds with NDK r27 (arm64-v8a, API 26, 16 KB pages);
  **not run** on a device or emulator for 0.4.0.
- Linux and macOS: CI runs the tests there; no Player was run on them.

**Not tested:** macOS or Linux Players, a real Android device, iOS and the
Web (not supported), physics (not implemented), and whether masks and blend
modes match Cubism's own renderer pixel for pixel.

To type-check against the engine's real SDK types (`@prisx/prismatix-runtime`
is not on npm yet), link an engine checkout whose `runtime-sdk` is built and
run its `tsc`:

```sh
ln -s /path/to/PrismatiXEngine extension/.engine
/path/to/PrismatiXEngine/node_modules/.bin/tsc -p extension/tsconfig.check.json
/path/to/PrismatiXEngine/node_modules/.bin/tsc -p extension/tsconfig.studio.json
```

**Not tested:** macOS, Linux in a Player, a real device (only the emulator),
and whether masks and blend modes match Cubism's own renderer pixel for pixel.

**Engine workaround.** Before PrismatiXEngine `e16e850`, `ctx.frame.onUpdate`
reported 0 seconds every frame (`DEVELOPMENT_NOTES.md` item 25), so `main.ts`
reads `frame.update` itself and accepts both payload shapes.

## Licensing notes

This extension is MIT licensed (`LICENSE`, also copied into `extension/` so it
ships in the package). The engine
(and the vendored `PxPluginAbi.h`) is MIT. This repository contains no Live2D
code or data: the
Core prototypes in `native/cubism_core_api.h` are written out here as
declarations, and the mock Core is original. Cubism Core, the Cubism SDK and
any Live2D model are licensed by Live2D Inc. and their model authors on their
own terms.
