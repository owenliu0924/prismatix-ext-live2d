/*
 * Loudness envelopes of voice files for lip sync (audio_envelope.c).
 *
 *   live2d.audio.envelope  request: u32 levelsPerSecond | the file's bytes
 *                          response: u32 count | f32 level[count]
 *   A level is the RMS of 1/levelsPerSecond s of the sound (channels mixed),
 *   0 for silence and about 0.7 for a full-scale sine.
 */
#ifndef PX_AUDIO_ENVELOPE_H
#define PX_AUDIO_ENVELOPE_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct AeEnvelope {
    float* levels;
    uint32_t count;
} AeEnvelope;

/* WAV (PCM or float) or Ogg Vorbis; 0 and a message for anything else. */
int ae_envelope(const uint8_t* data, size_t size, uint32_t rate, AeEnvelope* out, char* error, size_t error_size);
void ae_envelope_free(AeEnvelope* envelope);

#ifdef __cplusplus
}
#endif

#endif /* PX_AUDIO_ENVELOPE_H */
