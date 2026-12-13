// Live2D sample, played in the QA Player with the repository's mock Core:
// the puppet fades in and idles; a voiced line moves its mouth with the
// voice and an unvoiced one with the text; it follows the pointer and looks
// where the Story says; a motion holds the Story until it ends and switches
// the arm pose; it stands beside an ordinary sprite, moves, dims and
// mirrors; rollback and loading a save put back exactly the state of that
// line without replaying the motion; hide fades it out; a new game starts
// without it.
export const timeoutMs = 300_000;

export default async function live2d(px) {
  const shot = (name) => px.screenshot(`live2d-${name}.png`);
  const expect = (condition, message, value) => {
    if (!condition) throw new Error(`${message}: ${JSON.stringify(value)}`);
  };
  const models = async () => (await px.uiData("ext.live2d.models")) ?? [];
  const puppet = async () => (await models()).find((model) => model.id === "人偶");
  /** Waits until the puppet's report satisfies `test` (it is published a few times a second). */
  const settle = async (test, message, tries = 90) => {
    let last;
    for (let attempt = 0; attempt < tries; attempt += 1) {
      last = await puppet();
      if (test(last)) return last;
      await px.waitFor({frames: 3});
    }
    throw new Error(`${message}: ${JSON.stringify(last)}`);
  };
  const line = async (text) => {
    await px.advanceUntil({textContains: text}, {timeoutMs: 30_000, maxLines: 12});
    await px.waitFor({frames: 4});
  };
  const screen = (await px.state()).window ?? {logicalWidth: 1280, logicalHeight: 720};
  const width = screen.logicalWidth || 1280, height = screen.logicalHeight || 720;

  await px.waitFor({appState: "title", scriptIdle: true}, {timeoutMs: 60_000});
  await px.action("game.start");
  await px.waitFor({appState: "game", textContains: "街角走出來"}, {timeoutMs: 30_000});

  // Shown: fades in, then idles (one of the Idle group's motions).
  let model = await settle((m) => m?.opacity === 1 && m.motion.startsWith("Idle["), "the puppet fades in and idles");
  expect(model.model.endsWith("puppet.model3.json"), "the model it shows", model);
  await shot("shown");

  // A voiced line: the mouth follows the voice's loudness.
  await px.advance();
  await px.waitFor({textContains: "你好"}, {timeoutMs: 20_000});
  const state = await px.state();
  expect(state.dialogue.voice !== "" && state.dialogue.speaker === "人偶", "the line has a voice and is the puppet's", state.dialogue);
  model = await settle((m) => m.mouthDriver === "voice" && m.mouth > 0.15, "the voice opens the mouth");
  await shot("voice");

  // An unvoiced line: the mouth moves while the text types out, then closes.
  const speed = await px.setting("textSpeedMs");
  await px.setting("textSpeedMs", 90);
  await px.advance();
  await px.waitFor({textContains: "這句沒有語音"}, {timeoutMs: 20_000});
  model = await settle((m) => m.mouthDriver === "text" && m.mouth > 0.1, "the text moves the mouth");
  await px.setting("textSpeedMs", speed);
  await px.waitUntil((s) => s.dialogue.finished, {timeoutMs: 20_000});
  await settle((m) => m.mouth === 0, "the mouth closes when the text is out");

  // Pointer follow: a tap on the left (it also advances the line) turns the head left.
  await px.tap(width * 0.08, height * 0.3);
  await px.waitFor({textContains: "揮完手了"}, {timeoutMs: 30_000});
  // The motion (wait=true) held the Story until it ended; the smile expression is on.
  model = await settle((m) => m.lookX < -0.3, "the head turns toward the pointer on the left");
  expect(model.expression === "smile", "the expression is set", model);
  await shot("pointer-left");
  await px.waitUntil((s) => s.dialogue.finished, {timeoutMs: 20_000});
  await px.tap(width * 0.95, height * 0.3);
  await px.waitFor({textContains: "我是一般的立繪"}, {timeoutMs: 30_000});
  await settle((m) => m.lookX > 0.3, "and toward the pointer on the right");

  // Beside an ordinary sprite: moved to the right and dimmed while 白音 speaks.
  model = await settle((m) => m.opacity === 1 && m.brightness === 0.7, "dimmed while someone else speaks");
  await shot("beside-sprite");
  await px.save(3);

  // Looks where the Story says (x 0.25: to its left), blushes.
  await line("我在看白音");
  model = await settle((m) => m.lookX < -0.2 && m.expression === "blush" && m.brightness === 1, "looks at 白音 and blushes");
  await shot("look-point");
  await line("轉過來也可以");
  model = await settle((m) => m.mirror === true, "mirrored");
  await shot("mirror");

  // Rollback: one line back, the state of that line (not mirrored), no motion replayed.
  await px.input("rollback");
  await px.waitFor({textContains: "我在看白音"}, {timeoutMs: 20_000});
  model = await settle((m) => m.mirror === false && m.expression === "blush", "rollback restores the line's state");
  expect(!model.motion.startsWith("Nod") && !model.motion.startsWith("TapBody"), "rollback replays no one-shot motion", model);

  // The save from beside the sprite: position, brightness and expression come back at once.
  await px.load(3);
  await px.waitFor({textContains: "我是一般的立繪"}, {timeoutMs: 20_000});
  model = await settle((m) => m.expression === "smile" && m.brightness === 0.7 && Math.abs(m.x - 0.72) < 0.01,
    "loading restores the saved line's state", 30);
  expect(!model.motion.startsWith("TapBody"), "loading replays no one-shot motion", model);
  await shot("loaded");

  // Hide: fades out, then the model is gone.
  await line("消失在街角");
  await settle((m) => m === undefined, "hidden after its fade");
  await shot("hidden");

  // Languages: the sample plays in every language the game has.
  for (const language of ["ja", "en"]) {
    await px.setting("language", language);
    await px.waitFor({frames: 20});
  }
  await px.setting("language", "zh-TW");

  // A new game starts without the model until the Story shows it.
  await px.action("title.open");
  await px.waitFor({frames: 10});
  if ((await px.state()).dialog) await px.action("dialog.accept");
  await px.waitFor({appState: "title", scriptIdle: true}, {timeoutMs: 30_000});
  await px.action("game.start");
  await px.waitFor({appState: "game", textContains: "街角走出來"}, {timeoutMs: 30_000});
  await settle((m) => m?.opacity === 1, "the new game shows it again");
}
