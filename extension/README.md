# Live2D (Cubism) for PrismatiX

Shows Live2D Cubism models in a PrismatiX game: `live2d.show`,
`live2d.motion`, `live2d.expression`, `live2d.look`, `live2d.lipsync`,
`live2d.tint`, `live2d.move`, `live2d.param`, `live2d.hide` and
`live2d.core`. Models idle, blink, breathe, move their mouths with the
voice or the text, look at the pointer, fade and dim, and are saved with
the game (load and rollback put them back as they were).

**Native code.** The package carries a native library that runs Live2D's
Cubism Core; installing it needs `--allow-native`. It does not contain Core,
which is proprietary software of Live2D Inc.: download the Cubism SDK for
Native from Live2D yourself, accepting its licence, and put the Core library
for each platform in your project's `NativeUserFiles/live2d-cubism/<platform>/`;
`prismatix pack` and `run` copy it beside the plugin. Releasing a game may
need Live2D's publication licence: check Live2D's current terms.

Windows, macOS, Linux and Android (arm64); native extensions do not load in
the Web or iOS Players.

**In PrismatiX Studio** it adds "Add Live2D model…" to Assets, an inspector
for `.model3.json` files with a preview of each motion and expression, and
dropdowns of a model's motions, expressions and parameters. It only reads the
project; Studio asks before it loads it.

Guide with a worked example, setup, limits and the licence terms in four
languages: https://github.com/owenliu0924/prismatix-ext-live2d

在劇情裡顯示 Live2D 模型；Cubism Core 請自行向 Live2D 取得並同意其授權。／
在剧情里显示 Live2D 模型；Cubism Core 请自行向 Live2D 获取并同意其许可。／
ストーリーで Live2D モデルを表示します。Cubism Core は各自で Live2D から入手し、ライセンスに同意してください。
