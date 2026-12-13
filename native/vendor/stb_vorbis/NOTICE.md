# Vendored: stb_vorbis

`stb_vorbis.h` is stb_vorbis v1.22 by Sean Barrett and contributors
(https://github.com/nothings/stb), in the copy SDL_mixer 3 carries
(`src/stb_vorbis/stb_vorbis.h`, https://github.com/libsdl-org/SDL_mixer),
unchanged. Its own SDL hooks are off unless `STB_VORBIS_SDL` is defined, which
this build never does. It is available under the MIT license or as public
domain (Unlicense), at your choice; the full text is at the end of the file.

The plugin uses it only to measure how loud an Ogg Vorbis voice file is over
time, for lip sync (`native/audio_envelope.c`).
