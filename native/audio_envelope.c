/*
 * Loudness envelope of a voice file, for lip sync: the RMS of every 1/rate
 * second of the sound, all channels mixed. Reads WAV (PCM 8, 16, 24 and 32 bit,
 * 32-bit float) and Ogg Vorbis (stb_vorbis, vendored, MIT or public domain).
 * Opus, MP3 and FLAC are not decoded: the script falls back to moving the
 * mouth with the text.
 */
#include "audio_envelope.h"

#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define STB_VORBIS_NO_STDIO 1
#define STB_VORBIS_NO_PUSHDATA_API 1
#define STB_VORBIS_HEADER_ONLY 1
#include "vendor/stb_vorbis/stb_vorbis.h"

/* At most ten minutes of voice per file. */
#define AE_MAX_SECONDS 600u

static void SetError(char* error, size_t size, const char* message) {
    if (error && size) snprintf(error, size, "%s", message);
}

static uint32_t U32(const uint8_t* p) { return (uint32_t)p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24; }
static uint16_t U16(const uint8_t* p) { return (uint16_t)(p[0] | p[1] << 8); }

typedef struct Accumulator {
    float* levels;
    uint32_t capacity;
    uint32_t count;
    uint32_t window; /* frames (samples per channel) per level */
    uint32_t filled;
    double sum;
} Accumulator;

static int AccumulatorInit(Accumulator* acc, uint32_t sample_rate, uint32_t rate, uint64_t frames) {
    memset(acc, 0, sizeof *acc);
    acc->window = sample_rate / rate;
    if (acc->window == 0) acc->window = 1;
    const uint64_t capacity = frames / acc->window + 2;
    if (capacity > (uint64_t)AE_MAX_SECONDS * rate + 2) return 0;
    acc->capacity = (uint32_t)capacity;
    acc->levels = (float*)malloc(sizeof(float) * acc->capacity);
    return acc->levels != NULL;
}

/* One frame, already mixed to mono in -1..1. */
static void AccumulatorPush(Accumulator* acc, float sample) {
    acc->sum += (double)sample * sample;
    if (++acc->filled < acc->window) return;
    if (acc->count < acc->capacity) acc->levels[acc->count++] = (float)sqrt(acc->sum / acc->filled);
    acc->sum = 0;
    acc->filled = 0;
}

static void AccumulatorFinish(Accumulator* acc) {
    if (acc->filled > 0 && acc->count < acc->capacity) acc->levels[acc->count++] = (float)sqrt(acc->sum / acc->filled);
}

static int WavEnvelope(const uint8_t* data, size_t size, uint32_t rate, AeEnvelope* out, char* error, size_t error_size) {
    uint16_t format = 0, channels = 0, bits = 0;
    uint32_t sample_rate = 0;
    const uint8_t* samples = NULL;
    size_t sample_bytes = 0;
    for (size_t at = 12; at + 8 <= size;) {
        const uint32_t length = U32(data + at + 4);
        const uint8_t* body = data + at + 8;
        if (length > size - at - 8) break;
        if (memcmp(data + at, "fmt ", 4) == 0 && length >= 16) {
            format = U16(body);
            channels = U16(body + 2);
            sample_rate = U32(body + 4);
            bits = U16(body + 14);
            if (format == 0xFFFE && length >= 26) format = U16(body + 24); /* WAVE_FORMAT_EXTENSIBLE: the subformat */
        } else if (memcmp(data + at, "data", 4) == 0) {
            samples = body;
            sample_bytes = length;
        }
        at += 8 + length + (length & 1u);
    }
    const int pcm = format == 1 && (bits == 8 || bits == 16 || bits == 24 || bits == 32);
    const int real = format == 3 && bits == 32;
    if (!samples || channels == 0 || sample_rate == 0 || (!pcm && !real)) {
        SetError(error, error_size, "not a WAV this reads (PCM 8/16/24/32-bit or 32-bit float)");
        return 0;
    }
    const size_t frame_bytes = (size_t)channels * (bits / 8u);
    const uint64_t frames = sample_bytes / frame_bytes;
    Accumulator acc;
    if (!AccumulatorInit(&acc, sample_rate, rate, frames)) {
        SetError(error, error_size, "the voice is too long or memory ran out");
        return 0;
    }
    for (uint64_t f = 0; f < frames; ++f) {
        const uint8_t* frame = samples + f * frame_bytes;
        float mixed = 0.0f;
        for (uint16_t c = 0; c < channels; ++c) {
            const uint8_t* s = frame + (size_t)c * (bits / 8u);
            float value;
            if (real) {
                uint32_t raw = U32(s);
                memcpy(&value, &raw, sizeof value);
            } else if (bits == 8) {
                value = ((float)s[0] - 128.0f) / 128.0f;
            } else if (bits == 16) {
                value = (float)(int16_t)U16(s) / 32768.0f;
            } else if (bits == 24) {
                int32_t v = (int32_t)((uint32_t)s[0] << 8 | (uint32_t)s[1] << 16 | (uint32_t)s[2] << 24) >> 8;
                value = (float)v / 8388608.0f;
            } else {
                value = (float)(int32_t)U32(s) / 2147483648.0f;
            }
            mixed += value;
        }
        AccumulatorPush(&acc, mixed / channels);
    }
    AccumulatorFinish(&acc);
    out->levels = acc.levels;
    out->count = acc.count;
    return 1;
}

static int VorbisEnvelope(const uint8_t* data, size_t size, uint32_t rate, AeEnvelope* out, char* error, size_t error_size) {
    if (size > 0x7FFFFFFF) {
        SetError(error, error_size, "the voice file is too large");
        return 0;
    }
    int failure = 0;
    stb_vorbis* vorbis = stb_vorbis_open_memory(data, (int)size, &failure, NULL);
    if (!vorbis) {
        SetError(error, error_size, "an Ogg file this cannot decode (Ogg Vorbis is read; Opus is not)");
        return 0;
    }
    const stb_vorbis_info info = stb_vorbis_get_info(vorbis);
    const unsigned int total = stb_vorbis_stream_length_in_samples(vorbis);
    Accumulator acc;
    if (info.channels <= 0 || info.sample_rate == 0 ||
        !AccumulatorInit(&acc, info.sample_rate, rate, total ? total : (uint64_t)info.sample_rate * AE_MAX_SECONDS / 4)) {
        stb_vorbis_close(vorbis);
        SetError(error, error_size, "the voice is too long or memory ran out");
        return 0;
    }
    float buffer[4096];
    for (;;) {
        const int frames = stb_vorbis_get_samples_float_interleaved(vorbis, 1, buffer, (int)(sizeof buffer / sizeof buffer[0]));
        if (frames <= 0) break;
        for (int f = 0; f < frames; ++f) AccumulatorPush(&acc, buffer[f]);
    }
    AccumulatorFinish(&acc);
    stb_vorbis_close(vorbis);
    out->levels = acc.levels;
    out->count = acc.count;
    return 1;
}

int ae_envelope(const uint8_t* data, size_t size, uint32_t rate, AeEnvelope* out, char* error, size_t error_size) {
    if (!out) return 0;
    out->levels = NULL;
    out->count = 0;
    if (rate == 0 || rate > 1000) {
        SetError(error, error_size, "the envelope rate must be 1 to 1000 per second");
        return 0;
    }
    if (data && size >= 12 && memcmp(data, "RIFF", 4) == 0 && memcmp(data + 8, "WAVE", 4) == 0)
        return WavEnvelope(data, size, rate, out, error, error_size);
    if (data && size >= 4 && memcmp(data, "OggS", 4) == 0) return VorbisEnvelope(data, size, rate, out, error, error_size);
    SetError(error, error_size, "not a WAV or Ogg Vorbis file");
    return 0;
}

void ae_envelope_free(AeEnvelope* envelope) {
    if (!envelope) return;
    free(envelope->levels);
    envelope->levels = NULL;
    envelope->count = 0;
}
