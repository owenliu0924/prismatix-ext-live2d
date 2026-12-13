# Changelog

## 0.4.0

- Builds against PrismatiX Engine `3503043` (packages `@prisx/prismatix-*`).
- New commands: `live2d.look` (follow the pointer or look at a point),
  `live2d.lipsync` (the mouth follows the voice's loudness, measured by the
  plugin from WAV and Ogg Vorbis voices, else the text), `live2d.tint`
  (brightness and opacity over time).
- `live2d.show` takes `mirror`, `fade` and `layer`; `live2d.hide` fades out;
  `live2d.move` changes only what it names, takes `z`, `mirror` and a
  `duration`; `live2d.motion` takes `index=-1` (at random) and `wait`.
- `pose3.json` is run: one of a group's alternative parts shows at a time.
- A load, rollback or new game shows the saved state at once and does not
  replay a one-shot motion. Saved state version 2; version-1 saves migrate.
- Every command and parameter is labelled and described in zh-TW, zh-CN, ja
  and en; the package's name and description too, with screenshots.
- Studio: the model inspector previews each motion and expression; the Studio
  side speaks zh-TW, zh-CN, ja and en.
- A sample (a puppet for the mock Core) and a journey that plays it in the QA
  Player; a guide with a worked example; Live2D's licence terms stated with
  links in four languages.
- Tests run on Windows, Linux and macOS.

## 0.3.1

- "Add Live2D model" in Studio; a model's folder ships with the game by
  itself (`resourceBundle`); idle motions take turns.

## 0.2.1

- MIT licence for the extension and its package.
