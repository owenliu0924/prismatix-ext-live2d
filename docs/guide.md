# Live2D (Cubism) for PrismatiX: guide

A Live2D character in a PrismatiX game breathes, blinks, idles, looks at the
player's pointer, moves its mouth with its voice, plays motions and
expressions on cue, fades, dims while others speak, and comes back exactly
as it was after a load or a rollback. This guide walks through one scene;
[the README](../README.md) has installation and the command table.

```sh
prismatix extension add ./owenliu0924-live2d-cubism-0.4.0.pxext --allow-native
```

(the `.pxext` files from the repository's Releases page; it is not in an
extension registry), then put
Live2D's Cubism Core in `NativeUserFiles/live2d-cubism/<platform>/`
([Licence](#licence) explains why you download it yourself).

## How it works

- `[live2d.show]` puts a model on screen under an `id` you choose. Everything
  else names that `id`. Showing the same `id` again replaces the model (or,
  with the same model, keeps where it looks and who it speaks for).
- The model is saved with the game: which model, where, its expression, its
  held parameters, its gaze and lip-sync settings, its brightness and
  opacity. A load, a rollback or a new game shows that state at once; a
  one-shot motion that already played is not played again, a looping one
  goes on.
- It draws over the Stage (backgrounds and sprites) and under the message
  window and menus; `layer=overlay` draws it over those too.
- Blinking uses the model's `EyeBlink` group and lip sync its `LipSync` group
  (else `ParamMouthOpenY`). Looking turns `ParamAngleX/Y/Z`,
  `ParamBodyAngleX` and `ParamEyeBallX/Y`, on top of the motion. A
  `pose3.json` is run, so a model shows one of its alternative parts (two arm
  poses, say) at a time.

## Worked example

The repository's `sample/` is this scene, played by its journey in the QA
Player. Its puppet is drawn by the repository's mock Core; with your own
model and Live2D's Core the Story is the same.

```pxstory
*開場
[bg street]
[live2d.show id=人偶 model=Assets/Live2D/Puppet/puppet.model3.json x=0.5 y=1.05 height=0.95 fade=0.5]
街角走出來一個小小的人偶。
```

`x` and `y` place the model's feet as fractions of the screen (0.5, 1 is the
bottom centre), `height` is its canvas as a fraction of the screen height.
`fade=0.5` fades it in over half a second. Its `Idle` motions take turns.

```pxstory
[live2d.look id=人偶 mode=pointer]
@人偶[voice=Assets/voice/puppet-hello.wav] 你好！我是 Live2D 擴充畫出來的人偶。
@人偶 這句沒有語音，所以嘴巴跟著文字動。
```

From now on it turns toward the mouse or the last touch. The line is spoken
by `人偶`, the model's `id`, so its mouth moves: with the voice's loudness on
the first line, while the text types out on the second. For a speaker with
another name, or several, use `[live2d.lipsync id=人偶 speaker=白音,Shirone]`
(names as the name box shows them, or character ids). `mode=voice`,
`text` or `off` choose the source; `gain` opens the mouth wider or less.

```pxstory
[live2d.expression id=人偶 name=smile]
[live2d.motion id=人偶 group=TapBody wait=true]
@人偶 揮完手了，接著回到待機動作。
```

The expression stays until another one (or `name=` empty). The motion
plays once and the idle motions resume; `wait=true` holds the Story until it
ends (Skip does not wait), `index=-1` picks one of the group at random and
`loop=true` keeps it going.

```pxstory
[show shirone left]
[live2d.move id=人偶 x=0.72 duration=0.6]
[live2d.tint id=人偶 brightness=0.7]
@白音 我是一般的立繪，站在人偶旁邊。
[live2d.tint id=人偶 brightness=1]
```

`live2d.move` changes only what you write (`x`, `y`, `height`, `z`,
`mirror`), here over 0.6 s. `live2d.tint` dims the model while the sprite
speaks, the way the Player dims sprites that are not speaking.

```pxstory
[live2d.expression id=人偶 name=blush]
[live2d.look id=人偶 mode=point x=0.25 y=0.45]
@人偶 我在看白音喔。
[live2d.motion id=人偶 group=Nod]
[live2d.move id=人偶 mirror=true]
@人偶 轉過來也可以。
[hide shirone]
[live2d.hide id=人偶 fade=0.5]
人偶揮揮手，消失在街角。
```

`mode=point` looks at a point of the screen (0, 0 top-left). `mirror=true`
flips the model; its gaze stays on the same side of the screen.
`live2d.hide` fades it out.

To try it yourself: `node tools/sample.mjs --engine <PrismatiXEngine
checkout>` packs the extension, installs it into a new project with this
sample and validates it; add `--player <PrismatiXPlayerQA> --packager
<PrismatiXPackager>` to play the journey and keep its screenshots.

## In PrismatiX Studio

- Assets → Import → **Add Live2D model…** copies an exported model folder
  into `Assets/Live2D/<name>/` and says what is missing.
- Selecting a `.model3.json` shows a preview of each motion and expression:
  a schematic face that moves as the file's standard parameters say (head,
  body, eyes, eyeballs, brows, mouth, blush), with the motion's curves, play
  and a scrubber. It shows what the files contain; the model itself is drawn
  only in the game, because Cubism Core does not run in Studio.
- In the Story editor, `group` and `idle` list the model's motion groups,
  `name` its expressions and `param` its parameters, read from the
  `.model3.json` the Story shows under that `id`.

## Things to know

- Physics (hair and clothes swaying) is not run yet.
- The Stage's camera and `[flash]` do not reach the model (it is drawn after
  the Stage): around a flash to black or a camera move, fade the model with
  `live2d.tint` or hide it.
- Lip sync measures WAV and Ogg Vorbis voices. For other formats, or a build
  that transcodes voices to Opus, the mouth follows the text.
- A model whose parts overlap shows them through each other while it fades.

## Licence

The extension's code is MIT licensed. Cubism Core, the Cubism SDK and
Live2D's sample models belong to Live2D Inc. and are not part of it; the
[README's licence section](../README.md#licence) has the details and links.
In short, as Live2D's pages read on 2026-12-13 (check Live2D's current terms
before you release):

- **English.** Download Cubism Core yourself from the
  [Cubism SDK for Native page](https://www.live2d.com/en/sdk/download/native/),
  agreeing to the [Live2D Proprietary Software License Agreement](https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html);
  nobody else may distribute it to you. Releasing a game needs Live2D's
  [publication licence](https://www.live2d.com/en/sdk/license/) unless you
  are an individual or a small-scale enterprise (sales under 10 million yen
  in the latest fiscal year, at Live2D's discretion; Expandable Applications
  are never exempt). Sample models may not be redistributed: download them
  from [Live2D](https://www.live2d.com/en/learn/sample/).
- **繁體中文。**請自己到 [Cubism SDK for Native 頁面](https://www.live2d.com/en/sdk/download/native/)下載 Cubism Core，並同意
  [Live2D Proprietary Software License Agreement](https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_cn.html)；別人不能轉發給你。發行遊戲需要 Live2D 的[出版授權](https://www.live2d.com/en/sdk/license/)，個人與小規模企業（最近會計年度營收未滿 1,000 萬日圓，由 Live2D 決定）除外；擴充性應用程式一律不豁免。範例模型不得轉發，請從 [Live2D](https://www.live2d.com/en/learn/sample/) 自行下載。
- **简体中文。**请自己到 [Cubism SDK for Native 页面](https://www.live2d.com/en/sdk/download/native/)下载 Cubism Core，并同意
  [Live2D Proprietary Software License Agreement](https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_cn.html)；别人不能转发给你。发行游戏需要 Live2D 的[出版许可](https://www.live2d.com/en/sdk/license/)，个人与小规模企业（最近会计年度营收不满 1,000 万日元，由 Live2D 决定）除外；扩展性应用程序一律不豁免。示例模型不得转发，请从 [Live2D](https://www.live2d.com/en/learn/sample/) 自行下载。
- **日本語。**Cubism Core は [Cubism SDK for Native のページ](https://www.live2d.com/en/sdk/download/native/)から各自ダウンロードし、
  [Live2D Proprietary Software License Agreement](https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_jp.html) に同意してください。第三者からの配布はできません。ゲームのリリースには Live2D の[出版許諾](https://www.live2d.com/sdk/license/)が必要です（個人と小規模事業者は除く。直近の事業年度の売上高 1,000 万円未満、Live2D の判断による。拡張性アプリケーションは免除されません）。サンプルモデルは再配布できないので、[Live2D](https://www.live2d.com/en/learn/sample/) から各自ダウンロードしてください。
