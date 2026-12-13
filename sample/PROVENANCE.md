# Sample provenance

Everything in `sample/` was made for this repository and is released under
CC0-1.0:

- `Assets/Live2D/Puppet/`: the puppet's texture page (`puppet.png`), its
  `model3.json`, motions, expressions and pose, and `puppet.moc3`, which is
  not a Cubism moc at all but the 8-byte stand-in the repository's mock Core
  reads (`native/test/mock_cubism_core.c` draws the puppet). All of it is
  written by `tools/sample-assets.mjs`.
- `Assets/voice/puppet-hello.wav`: a synthetic "voice" (tones shaped into
  syllables), also written by `tools/sample-assets.mjs`, for lip sync.
- `Story/` and `tests/journeys/`: written for this sample.

The background and the character 白音 are the Starter's, which every new
PrismatiX project has (see the Starter's `ASSET_PROVENANCE.md`).

The puppet runs only with the mock Core. No Live2D sample model, Cubism Core
or Cubism SDK file is in this repository.
