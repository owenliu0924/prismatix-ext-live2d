# Live2D for PrismatiX

Show Live2D (Cubism) models in a [PrismatiX](https://github.com/PrisX/PrismatiXEngine)
game: idle animation, motions, expressions, blinking, breathing, lip sync to
the voice (or the text), looking at the pointer or a point, fades, dimming,
mirroring, and save, load and rollback that put a model back exactly as it was.

Windows, macOS, Linux and Android (arm64); not the Web or iOS. Needs
PrismatiX Engine from `master` at commit `3503043` or later.

The guide, with a worked example: [docs/guide.md](docs/guide.md).

## 1. Install the extension

Download the files from [Releases](https://github.com/owenliu0924/prismatix-ext-live2d/releases):
the main package `owenliu0924-live2d-cubism-<version>.pxext` and the
`…-native-<platform>.pxext` for each platform you build for. Keep them in
one folder, then in your project:

```sh
prismatix extension add ./owenliu0924-live2d-cubism-0.4.0.pxext --allow-native
```

Add `--platform win32-x64,android-arm64` (every platform you need) to build
for more than this computer. The extension contains native code, which is
why `--allow-native` is needed.

## 2. Add Cubism Core

Live2D's Cubism Core is not in this extension and may not be: you download
it yourself and accept Live2D's licence (see [Licence](#licence) below).

1. Download the **Cubism SDK for Native** from
   [live2d.com](https://www.live2d.com/en/sdk/download/native/); the download
   asks you to agree to Live2D's licence agreements.
2. Copy the Core library for each platform into your project:

| Platform | From the SDK | To your project |
| --- | --- | --- |
| Windows | `Core/dll/windows/x86_64/Live2DCubismCore.dll` | `NativeUserFiles/live2d-cubism/win32-x64/` |
| macOS | `Core/dll/macos/libLive2DCubismCore.dylib` | `NativeUserFiles/live2d-cubism/darwin-arm64/` (and `darwin-x64/`) |
| Linux | `Core/dll/linux/x86_64/libLive2DCubismCore.so` | `NativeUserFiles/live2d-cubism/linux-x64/` |
| Android | `Core/dll/android/arm64-v8a/libLive2DCubismCore.so` | `NativeUserFiles/live2d-cubism/android-arm64/` |

`prismatix pack` and `run` put Core beside the plugin. Keep
`NativeUserFiles/` out of version control. In PrismatiX Studio, Extensions →
Live2D (Cubism) shows which platforms still need it.

## 3. Add a model

**In PrismatiX Studio:** Assets → the arrow next to Import → **Add Live2D
model…**, then pick the folder Cubism Editor exported. Studio copies the
`.model3.json` and the files it names into `Assets/Live2D/<name>/` and tells
you what is missing.

**By hand:** copy the folder with the `.model3.json`, its `.moc3`, textures,
motions and expressions to, say, `Assets/Live2D/Haru/`. Keep one model per
folder: the game ships every file in the folder of the model you show.

No model comes with this extension. To try one, download a sample model
yourself from [Live2D's sample page](https://www.live2d.com/en/learn/sample/)
under its Free Material License Agreement; Live2D does not let others
redistribute them.

## 4. Use it in your Story

```pxstory
[live2d.show id=春 model=Assets/Live2D/Haru/Haru.model3.json x=0.65 fade=0.4]
[live2d.look id=春 mode=pointer]
@春[voice=Assets/voice/haru-001.ogg] 早安！
[live2d.expression id=春 name=F01]
[live2d.motion id=春 group=TapBody wait=true]
[live2d.tint id=春 brightness=0.7]
[live2d.hide id=春 fade=0.5]
```

| Command | What it does |
| --- | --- |
| `live2d.show` | Shows a model (`id` is your name for it). `x`, `y` place its feet (0.5, 1 is bottom centre), `height` sizes it, `z` stacks it, `idle` loops a motion group, `mirror`, `fade`, `layer` (`stage` or `overlay`). |
| `live2d.motion` | Plays a motion `group` and `index` (-1 at random); `loop`; `wait` holds the Story until it ends. |
| `live2d.expression` | Sets an expression by `name`; empty clears it. |
| `live2d.look` | Looks at the pointer (`mode=pointer`), at `x`, `y` (`point`), or ahead (`off`). |
| `live2d.lipsync` | Whose lines move the mouth (`speaker`, default the `id`), with the voice or the text (`mode`), how wide (`gain`). |
| `live2d.tint` | Brightness and opacity, over `duration` seconds. |
| `live2d.move` | Moves, resizes, restacks or mirrors; only what you write changes; `duration`. |
| `live2d.param` | Holds a parameter at a `value`; `release=true` lets go. |
| `live2d.hide` | Fades a model out (`fade`) and removes it. |

Every command and parameter has its name and description in 繁體中文,
简体中文, 日本語 and English, which Studio shows in its language.

## In PrismatiX Studio

- **Add Live2D model…** in Assets (step 3).
- Select a `.model3.json` in Assets: a preview of each motion and expression
  (a schematic face that moves with the file's head, eye, brow and mouth
  parameters, with the motion's curves), its textures, and whether Cubism
  Core is in place for each platform. The model itself is drawn only in the
  game, because Cubism Core never runs inside Studio.
- The motion, expression and parameter fields of the commands are dropdowns
  read from the model's `.model3.json`.

Studio asks once before it runs this part. It can only read your project.

## Limits

- Physics (hair and clothes swaying) is not run: those parts move only as
  the motions move them.
- A model draws over the Stage (backgrounds and sprites) and under the
  game's screens, or over everything with `layer=overlay`; it cannot stand
  behind a sprite. The Stage's camera (`[camera]`) and a `[flash]` do not
  reach it: fade it with `live2d.tint` or `live2d.hide` around them.
- Lip sync reads WAV and Ogg Vorbis voices; for Opus, MP3 or FLAC (and a
  build that transcodes voices to Opus) the mouth follows the text.
- More than 16 masks on one drawable; Web and iOS builds.

## Licence

This extension's own code is MIT licensed ([LICENSE](LICENSE)). It does not
contain Cubism Core, the Cubism SDK or any Live2D model, and nothing here
gives you a right to them. Below is what Live2D's own pages say, as read on
2026-12-13. Terms change: **check Live2D's current terms** before you
release a game.

### English

- **Cubism Core is proprietary software of Live2D Inc.** It is licensed under
  the [Live2D Proprietary Software License Agreement](https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html)
  (also in [Japanese](https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_jp.html),
  which prevails, and [Chinese](https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_cn.html)).
  You download it yourself from the [Cubism SDK for Native page](https://www.live2d.com/en/sdk/download/native/),
  and downloading it means agreeing to that agreement and the
  [Live2D Open Software License Agreement](https://www.live2d.com/eula/live2d-open-software-license-agreement_en.html).
- **Nobody else may hand it to you.** The agreement does not let a licensee
  distribute Core except the files it calls Redistributable Code, and only
  as part of the licensee's own work. That is why this extension makes you
  supply Core, and why your game may carry it: check which files the SDK
  lists as redistributable before you ship.
- **Releasing a game:** Live2D's [SDK Release License page](https://www.live2d.com/en/sdk/license/)
  says a publication licence is needed when you release content made with
  the SDK (not while you develop), arranged at least a month before release,
  and that individuals and small-scale enterprises are exempt from the
  licence and its fee, except for Expandable Applications
  ([what those are](https://www.live2d.com/en/sdk/license/expandable/)).
  The Proprietary Software License Agreement defines small-scale as sales
  under 10 million yen in the most recent fiscal year, and says Live2D may
  grant the exemption at its discretion. Live2D's own GitHub licence text
  words the threshold differently, so check Live2D's current terms for your
  case.
- **Showing Live2D's logo:** Live2D's [trademark and showcase guide](https://www.live2d.com/en/sdk/guidelines/)
  asks published titles to show the Live2D logo on a startup screen and to
  name Live2D on store pages; it does not say whether this applies to
  exempt individuals. Check it.
- **Sample models** (Haru, Hiyori, …) are under the
  [Free Material License Agreement](https://www.live2d.com/eula/live2d-free-material-license-agreement_en.html),
  which does not let you redistribute them to others; individuals and
  small-scale enterprises may use them in commercial works, with a
  copyright notice, and some models carry further limits (see the agreement). Download them from [Live2D's sample page](https://www.live2d.com/en/learn/sample/).

### 繁體中文

- **Cubism Core 是 Live2D 公司的專有軟體**，依
  [Live2D Proprietary Software License Agreement](https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_cn.html)
  授權（以[日文版](https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_jp.html)為準）。
  請自己到 [Cubism SDK for Native 頁面](https://www.live2d.com/en/sdk/download/native/)下載；下載即表示同意該協議與
  [Live2D Open Software License Agreement](https://www.live2d.com/eula/live2d-open-software-license-agreement_cn.html)。
- **別人不能轉發給你。**協議只允許被授權人把它列為「可再散布代碼」的檔案，放在自己的作品裡散布。所以這個擴充要你自己準備 Core；你的遊戲可以帶著它，但發行前請確認 SDK 列為可再散布的是哪些檔案。
- **發行遊戲：**Live2D 的[出版授權頁](https://www.live2d.com/en/sdk/license/)說，用 SDK 做的內容在發行時需要出版授權（開發期間不需要），須在發行至少一個月前辦好；個人與小規模企業免授權、免費用，但「擴充性應用程式」（[定義](https://www.live2d.com/en/sdk/license/expandable/)）除外。專有軟體授權協議把小規模定義為最近一個會計年度營收未滿 1,000 萬日圓，並說明 Live2D 可自行決定是否給予豁免。Live2D 在 GitHub 上的授權文字對門檻的寫法不同，請依你的情況確認 Live2D 目前的條款。
- **顯示 Live2D 標誌：**Live2D 的[商標與展示指南](https://www.live2d.com/en/sdk/guidelines/)要求發行作品在啟動畫面顯示 Live2D 標誌，並在商店頁面註明 Live2D；指南沒有說明是否也適用於免授權的個人，請自行確認。
- **範例模型**（Haru、Hiyori 等）依 [Free Material License Agreement](https://www.live2d.com/eula/live2d-free-material-license-agreement_en.html)，不得轉發給他人；個人與小規模企業可用於商業作品，但須標示著作權聲明，部分模型另有限制（見協議）。請從 [Live2D 範例頁](https://www.live2d.com/en/learn/sample/)自行下載。

### 简体中文

- **Cubism Core 是 Live2D 公司的专有软件**，依
  [Live2D Proprietary Software License Agreement](https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_cn.html)
  授权（以[日文版](https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_jp.html)为准）。
  请自己到 [Cubism SDK for Native 页面](https://www.live2d.com/en/sdk/download/native/)下载；下载即表示同意该协议与
  [Live2D Open Software License Agreement](https://www.live2d.com/eula/live2d-open-software-license-agreement_cn.html)。
- **别人不能转发给你。**协议只允许被授权人把其中列为“可再分发代码”的文件，作为自己作品的一部分分发。所以这个扩展要你自己准备 Core；你的游戏可以带着它，但发行前请确认 SDK 列为可再分发的是哪些文件。
- **发行游戏：**Live2D 的[出版许可页](https://www.live2d.com/en/sdk/license/)说，用 SDK 制作的内容在发行时需要出版许可（开发期间不需要），须在发行至少一个月前办妥；个人与小规模企业免许可、免费用，但“扩展性应用程序”（[定义](https://www.live2d.com/en/sdk/license/expandable/)）除外。专有软件许可协议把小规模定义为最近一个会计年度营收不满 1,000 万日元，并说明 Live2D 可自行决定是否给予豁免。Live2D 在 GitHub 上的许可文字对门槛的写法不同，请按你的情况确认 Live2D 当前的条款。
- **显示 Live2D 标志：**Live2D 的[商标与展示指南](https://www.live2d.com/en/sdk/guidelines/)要求发行作品在启动画面显示 Live2D 标志，并在商店页面注明 Live2D；指南没有说明是否也适用于免许可的个人，请自行确认。
- **示例模型**（Haru、Hiyori 等）依 [Free Material License Agreement](https://www.live2d.com/eula/live2d-free-material-license-agreement_en.html)，不得转发给他人；个人与小规模企业可用于商业作品，但须标示版权声明，部分模型另有限制（见协议）。请从 [Live2D 示例页](https://www.live2d.com/en/learn/sample/)自行下载。

### 日本語

- **Cubism Core は株式会社 Live2D のプロプライエタリソフトウェアです。**
  [Live2D Proprietary Software License Agreement](https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_jp.html)
  （日本語版が優先）で許諾されています。[Cubism SDK for Native のページ](https://www.live2d.com/en/sdk/download/native/)から各自ダウンロードしてください。ダウンロードすると、この契約と
  [Live2D Open Software License Agreement](https://www.live2d.com/eula/live2d-open-software-license-agreement_jp.html)に同意したことになります。
- **第三者が配布することはできません。**契約が配布を認めるのは「再頒布可能コード」とされたファイルを、利用者自身の成果物の一部として配布する場合だけです。そのためこの拡張では Core を各自で用意します。ゲームに同梱できますが、リリース前に SDK が再頒布可能としているファイルを確認してください。
- **ゲームのリリース：**Live2D の[出版許諾契約のページ](https://www.live2d.com/sdk/license/)によると、SDK で作ったコンテンツをリリースするときに出版許諾が必要で（開発中は不要）、リリースの 1 か月以上前に契約します。個人と小規模事業者は許諾と費用が免除されますが、拡張性アプリケーション（[定義](https://www.live2d.com/en/sdk/license/expandable/)）は除きます。Proprietary Software 使用許諾契約は小規模を直近の事業年度の売上高 1,000 万円未満と定め、免除は Live2D の判断によるとしています。Live2D の GitHub のライセンス文では基準の書き方が異なるため、ご自身の場合について Live2D の最新の規約を確認してください。
- **Live2D ロゴの表示：**Live2D の[商標・ショーケースガイドライン](https://www.live2d.com/en/sdk/guidelines/)は、リリース作品に起動画面での Live2D ロゴ表示とストアページでの Live2D の明記を求めています。免除される個人にも適用されるかは書かれていないので、確認してください。
- **サンプルモデル**（Haru、Hiyori など）は [Free Material License Agreement](https://www.live2d.com/eula/live2d-free-material-license-agreement_en.html) の対象で、第三者への再配布はできません。個人と小規模事業者は著作権表示をすれば商用作品に使えますが、一部のモデルには別の制限があります（契約を参照）。[Live2D のサンプルページ](https://www.live2d.com/en/learn/sample/)から各自ダウンロードしてください。

To build, test or release the extension itself, see [DEVELOPMENT.md](DEVELOPMENT.md).
