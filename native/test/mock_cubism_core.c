/*
 * A stand-in for Cubism Core used by the tests and the sample: the same
 * exported csm* functions over two tiny fixed models, so the bridge, the
 * plugin, the script's wire format and a whole game run without Live2D's
 * proprietary library. It is not a moc3 reader. A "moc" here is 8 bytes:
 * "MOCK" + u32 version (the test model) or "PUPP" + u32 version (the puppet).
 *
 * The test model (canvas 200x400 px, origin 100,200, 100 px per unit):
 *   parameters ParamAngleX (-30..30, 0) and ParamOpacity (0..1, 1)
 *   part       PartBody
 *   drawables  0 Body   texture 0, normal
 *              1 Glow   texture 0, additive, masked by drawable 3, hidden at ParamOpacity 0
 *              2 Cheek  texture 1, multiplicative
 *              3 Mask   texture 0
 *   ParamAngleX shifts drawables 0 and 1 by 0.01 unit per degree and, past 15,
 *   draws Cheek below Body (render orders swap).
 *
 * The puppet (canvas 1000x1500 px, origin at the bottom centre, 500 px per
 * unit): a simple character drawn from one 1024x1024 texture page (the
 * sample's puppet.png, written for this repository), with Cubism's standard
 * parameter ids so every feature of the extension shows on it: head and body
 * turn (ParamAngleX/Y/Z, ParamBodyAngleX), breath, eyes that close
 * (ParamEyeLOpen/ROpen, the irises masked by the eye whites), eyeballs
 * (ParamEyeBallX/Y), brows, a mouth that opens and smiles (ParamMouthOpenY,
 * ParamMouthForm), a blush (ParamCheek), and two arm poses in parts PartArmA
 * and PartArmB for pose3.json.
 */
#include "../cubism_core_api.h"

#include <math.h>
#include <stdint.h>
#include <string.h>

#if defined(_WIN32)
#define MOCK_EXPORT __declspec(dllexport)
#else
#define MOCK_EXPORT __attribute__((visibility("default")))
#endif

enum { kMaxParameters = 16, kMaxParts = 4, kMaxDrawables = 16, kVertices = 4, kIndices = 6 };

typedef struct ModelDef {
    int parameterCount, partCount, drawableCount;
    const char* const* parameterIds;
    const float* minimum;
    const float* maximum;
    const float* defaults;
    const char* const* partIds;
    const char* const* drawableIds;
    const csmFlags* constantFlags;
    const int* textures;
    const int* maskCounts;
    const int* maskOf; /* the drawable masking each one, or -1 */
    csmVector2 canvas, origin;
    float pixelsPerUnit;
} ModelDef;

typedef struct MockModel {
    const ModelDef* def;
    float parameterValues[kMaxParameters];
    float partOpacities[kMaxParts];
    csmFlags dynamicFlags[kMaxDrawables];
    int renderOrders[kMaxDrawables];
    float opacities[kMaxDrawables];
    csmVector2 positions[kMaxDrawables][kVertices];
    const csmVector2* positionPointers[kMaxDrawables];
    csmVector2 uvs[kMaxDrawables][kVertices];
    const csmVector2* uvPointers[kMaxDrawables];
    unsigned short indices[kMaxDrawables][kIndices];
    const unsigned short* indexPointers[kMaxDrawables];
    int maskArrays[kMaxDrawables][1];
    const int* maskPointers[kMaxDrawables];
    float previousParameters[kMaxParameters];
    float previousParts[kMaxParts];
    float previousOpacity[kMaxDrawables];
    int previousVisible[kMaxDrawables];
    int previousOrder[kMaxDrawables];
    int updated;
} MockModel;

/* ---- the test model ---------------------------------------------------- */

static const char* const kTestParameterIds[] = {"ParamAngleX", "ParamOpacity"};
static const float kTestMinimum[] = {-30.0f, 0.0f};
static const float kTestMaximum[] = {30.0f, 1.0f};
static const float kTestDefault[] = {0.0f, 1.0f};
static const char* const kTestPartIds[] = {"PartBody"};
static const char* const kTestDrawableIds[] = {"Body", "Glow", "Cheek", "Mask"};
static const csmFlags kTestFlags[] = {0, PX_CSM_BLEND_ADDITIVE, PX_CSM_BLEND_MULTIPLICATIVE, 0};
static const int kTestTextures[] = {0, 0, 1, 0};
static const int kTestMaskCounts[] = {0, 1, 0, 0};
static const int kTestMaskOf[] = {-1, 3, -1, -1};
/* Left, bottom, right, top in units. */
static const float kTestBounds[][4] = {{-1, -2, 1, 2}, {-0.5f, -1, 0.5f, 1}, {-0.4f, -0.4f, 0.4f, 0.4f}, {-0.5f, -1, 0.5f, 1}};

static const ModelDef kTest = {
    2, 1, 4, kTestParameterIds, kTestMinimum, kTestMaximum, kTestDefault, kTestPartIds, kTestDrawableIds,
    kTestFlags, kTestTextures, kTestMaskCounts, kTestMaskOf, {200.0f, 400.0f}, {100.0f, 200.0f}, 100.0f,
};

static void SetQuad(MockModel* model, int d, float left, float bottom, float right, float top) {
    const csmVector2 corners[kVertices] = {{left, bottom}, {right, bottom}, {right, top}, {left, top}};
    memcpy(model->positions[d], corners, sizeof corners);
}

static void UpdateTest(MockModel* model) {
    const float angle = model->parameterValues[0];
    const float glow = model->parameterValues[1];
    const int swapped = angle > 15.0f;
    for (int d = 0; d < 4; ++d) {
        const float shift = d < 2 ? angle * 0.01f : 0.0f;
        const float* b = kTestBounds[d];
        SetQuad(model, d, b[0] + shift, b[1], b[2] + shift, b[3]);
        model->opacities[d] = d == 1 ? glow : 1.0f;
        model->renderOrders[d] = d == 0 ? (swapped ? 2 : 0) : d == 2 ? (swapped ? 0 : 2) : d;
    }
}

/* ---- the puppet ---------------------------------------------------------- */

enum {
    P_ANGLE_X, P_ANGLE_Y, P_ANGLE_Z, P_BODY_X, P_BREATH, P_EYE_L, P_EYE_R, P_BALL_X, P_BALL_Y, P_BROW,
    P_MOUTH_FORM, P_MOUTH_OPEN, P_CHEEK, P_COUNT
};
static const char* const kPuppetParameterIds[P_COUNT] = {
    "ParamAngleX", "ParamAngleY", "ParamAngleZ", "ParamBodyAngleX", "ParamBreath", "ParamEyeLOpen", "ParamEyeROpen",
    "ParamEyeBallX", "ParamEyeBallY", "ParamBrowLY", "ParamMouthForm", "ParamMouthOpenY", "ParamCheek",
};
static const float kPuppetMinimum[P_COUNT] = {-30, -30, -30, -10, 0, 0, 0, -1, -1, -1, -1, 0, 0};
static const float kPuppetMaximum[P_COUNT] = {30, 30, 30, 10, 1, 1, 1, 1, 1, 1, 1, 1, 1};
static const float kPuppetDefault[P_COUNT] = {0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0};
static const char* const kPuppetPartIds[] = {"PartBody", "PartArmA", "PartArmB"};

enum {
    D_HAIR_BACK, D_ARM_A, D_ARM_B, D_BODY, D_FACE, D_EYE_L, D_IRIS_L, D_EYE_R, D_IRIS_R, D_LASH_L, D_LASH_R,
    D_BROWS, D_MOUTH, D_CHEEK, D_HAIR_FRONT, D_COUNT
};
static const char* const kPuppetDrawableIds[D_COUNT] = {
    "HairBack", "ArmA", "ArmB", "Body", "Face", "EyeWhiteL", "IrisL", "EyeWhiteR", "IrisR", "LashL", "LashR",
    "Brows", "Mouth", "Cheek", "HairFront",
};
static const csmFlags kPuppetFlags[D_COUNT] = {0};
static const int kPuppetTextures[D_COUNT] = {0};
static const int kPuppetMaskCounts[D_COUNT] = {0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0};
static const int kPuppetMaskOf[D_COUNT] = {-1, -1, -1, -1, -1, -1, D_EYE_L, -1, D_EYE_R, -1, -1, -1, -1, -1, -1};
/* Where each drawable's picture is on the 1024x1024 page: left, top, right, bottom in pixels. */
static const float kPuppetAtlas[D_COUNT][4] = {
    {0, 0, 512, 512},       /* hair, back */
    {768, 512, 896, 768},   /* arm down */
    {896, 512, 1024, 768},  /* arm raised */
    {512, 0, 1024, 512},    /* body */
    {0, 512, 256, 768},     /* face */
    {256, 512, 384, 640},   /* eye white */
    {384, 512, 512, 640},   /* iris */
    {256, 512, 384, 640},
    {384, 512, 512, 640},
    {256, 640, 384, 704},   /* lashes */
    {256, 640, 384, 704},
    {384, 640, 512, 704},   /* brows */
    {512, 512, 640, 640},   /* mouth */
    {640, 512, 768, 640},   /* blush */
    {0, 768, 512, 1024},    /* hair, front */
};

static const ModelDef kPuppet = {
    P_COUNT, 3, D_COUNT, kPuppetParameterIds, kPuppetMinimum, kPuppetMaximum, kPuppetDefault, kPuppetPartIds,
    kPuppetDrawableIds, kPuppetFlags, kPuppetTextures, kPuppetMaskCounts, kPuppetMaskOf,
    {1000.0f, 1500.0f}, {500.0f, 1500.0f}, 500.0f,
};

typedef struct Frame {
    float dx, dy, angle, px, py; /* translate, then rotate by angle (radians) about (px, py) */
} Frame;

static csmVector2 Place(const Frame* frame, float x, float y) {
    const float c = cosf(frame->angle), s = sinf(frame->angle);
    const float rx = x - frame->px, ry = y - frame->py;
    const csmVector2 out = {frame->px + rx * c - ry * s + frame->dx, frame->py + rx * s + ry * c + frame->dy};
    return out;
}

static void PuppetQuad(MockModel* model, int d, const Frame* frame, float left, float bottom, float right, float top) {
    const csmVector2 corners[kVertices] = {
        Place(frame, left, bottom), Place(frame, right, bottom), Place(frame, right, top), Place(frame, left, top),
    };
    memcpy(model->positions[d], corners, sizeof corners);
}

static void UpdatePuppet(MockModel* model) {
    const float* p = model->parameterValues;
    const float body = p[P_BODY_X] * 0.006f;
    const float breath = p[P_BREATH];
    const Frame bodyFrame = {body, 0, -p[P_BODY_X] * 0.004f, 0, 0};
    /* The head turns about the neck; its features move further than its outline, which reads as turning. */
    const Frame head = {body + p[P_ANGLE_X] * 0.004f, p[P_ANGLE_Y] * 0.003f + breath * 0.01f, -p[P_ANGLE_Z] * 0.006f, 0, 1.62f};
    const Frame face = {head.dx + p[P_ANGLE_X] * 0.0035f, head.dy + p[P_ANGLE_Y] * 0.0035f, head.angle, 0, 1.62f};

    PuppetQuad(model, D_HAIR_BACK, &head, -0.58f, 1.45f, 0.58f, 2.88f);
    PuppetQuad(model, D_BODY, &bodyFrame, -0.62f, 0.0f, 0.62f, 1.62f + breath * 0.02f);
    PuppetQuad(model, D_ARM_A, &bodyFrame, 0.30f, 0.50f, 0.62f, 1.45f);
    PuppetQuad(model, D_ARM_B, &bodyFrame, 0.30f, 1.20f, 0.72f, 2.15f);
    PuppetQuad(model, D_FACE, &head, -0.48f, 1.62f, 0.48f, 2.62f);
    for (int side = 0; side < 2; ++side) {
        const float sign = side == 0 ? -1.0f : 1.0f;
        const float open = p[side == 0 ? P_EYE_L : P_EYE_R];
        const float cx = sign * 0.19f, cy = 2.15f, halfW = 0.11f, halfH = 0.13f * (0.06f + 0.94f * open);
        PuppetQuad(model, side == 0 ? D_EYE_L : D_EYE_R, &face, cx - halfW, cy - halfH, cx + halfW, cy + halfH);
        const float ix = cx + p[P_BALL_X] * 0.05f, iy = cy + p[P_BALL_Y] * 0.04f;
        PuppetQuad(model, side == 0 ? D_IRIS_L : D_IRIS_R, &face, ix - 0.08f, iy - 0.12f, ix + 0.08f, iy + 0.12f);
        const float lash = cy + halfH;
        PuppetQuad(model, side == 0 ? D_LASH_L : D_LASH_R, &face, cx - 0.13f, lash - 0.05f, cx + 0.13f, lash + 0.03f);
    }
    const float brow = 2.40f + p[P_BROW] * 0.03f;
    PuppetQuad(model, D_BROWS, &face, -0.32f, brow - 0.04f, 0.32f, brow + 0.04f);
    const float mouthW = 0.08f * (1.0f + 0.35f * p[P_MOUTH_FORM]), mouthH = 0.012f + 0.085f * p[P_MOUTH_OPEN];
    PuppetQuad(model, D_MOUTH, &face, -mouthW, 1.86f - mouthH, mouthW, 1.86f + mouthH);
    PuppetQuad(model, D_CHEEK, &face, -0.40f, 1.90f, 0.40f, 2.06f);
    PuppetQuad(model, D_HAIR_FRONT, &head, -0.52f, 2.20f, 0.52f, 2.88f);

    for (int d = 0; d < D_COUNT; ++d) {
        model->renderOrders[d] = d;
        model->opacities[d] = 1.0f;
    }
    /* Core multiplies a drawable's opacity by its part's; the arms are in parts of their own. */
    model->opacities[D_BODY] = model->opacities[D_HAIR_BACK] = model->partOpacities[0];
    model->opacities[D_ARM_A] = model->partOpacities[1];
    model->opacities[D_ARM_B] = model->partOpacities[2];
    model->opacities[D_CHEEK] = p[P_CHEEK];
}

/* ---- the Core API over either ------------------------------------------ */

static const ModelDef* DefOfMoc(const void* moc) {
    return memcmp(moc, "PUPP", 4) == 0 ? &kPuppet : &kTest;
}

static MockModel* Mock(csmModel* model) { return (MockModel*)model; }
static const MockModel* MockConst(const csmModel* model) { return (const MockModel*)model; }

MOCK_EXPORT unsigned int csmGetVersion(void) { return 0x05000000u; }
MOCK_EXPORT unsigned int csmGetLatestMocVersion(void) { return 1u; }

MOCK_EXPORT unsigned int csmGetMocVersion(const void* address, const unsigned int size) {
    if (!address || size < 8 || (memcmp(address, "MOCK", 4) != 0 && memcmp(address, "PUPP", 4) != 0)) return 0u;
    uint32_t version;
    memcpy(&version, (const uint8_t*)address + 4, sizeof version);
    return version;
}

MOCK_EXPORT csmMoc* csmReviveMocInPlace(void* address, const unsigned int size) {
    /* Core requires this alignment; the mock enforces it so a bridge that forgets fails here. */
    if (!address || ((uintptr_t)address % PX_CSM_ALIGN_MOC) != 0 || size < 8) return NULL;
    return (csmMoc*)address;
}

MOCK_EXPORT unsigned int csmGetSizeofModel(const csmMoc* moc) {
    (void)moc;
    return (unsigned int)sizeof(MockModel);
}

MOCK_EXPORT csmModel* csmInitializeModelInPlace(const csmMoc* moc, void* address, const unsigned int size) {
    if (!moc || !address || ((uintptr_t)address % PX_CSM_ALIGN_MODEL) != 0 || size < sizeof(MockModel)) return NULL;
    MockModel* model = (MockModel*)address;
    memset(model, 0, sizeof *model);
    model->def = DefOfMoc(moc);
    const ModelDef* def = model->def;
    for (int p = 0; p < def->parameterCount; ++p) {
        model->parameterValues[p] = def->defaults[p];
        model->previousParameters[p] = 1e9f; /* never equal: the first update changes everything */
    }
    for (int p = 0; p < def->partCount; ++p) {
        model->partOpacities[p] = 1.0f;
        model->previousParts[p] = -1.0f;
    }
    for (int d = 0; d < def->drawableCount; ++d) {
        model->positionPointers[d] = model->positions[d];
        model->uvPointers[d] = model->uvs[d];
        model->indexPointers[d] = model->indices[d];
        model->maskArrays[d][0] = def->maskOf[d];
        model->maskPointers[d] = def->maskCounts[d] ? model->maskArrays[d] : NULL;
        model->opacities[d] = 1.0f;
        model->renderOrders[d] = d;
        model->previousVisible[d] = -1;
        model->previousOrder[d] = -1;
        model->previousOpacity[d] = -1.0f;
        if (def == &kPuppet) {
            /* Cubism UVs have a bottom-left origin; the page's pixels count from the top. */
            const float* a = kPuppetAtlas[d];
            const csmVector2 uv[kVertices] = {
                {a[0] / 1024.0f, 1.0f - a[3] / 1024.0f}, {a[2] / 1024.0f, 1.0f - a[3] / 1024.0f},
                {a[2] / 1024.0f, 1.0f - a[1] / 1024.0f}, {a[0] / 1024.0f, 1.0f - a[1] / 1024.0f},
            };
            memcpy(model->uvs[d], uv, sizeof uv);
        } else {
            const csmVector2 uv[kVertices] = {{0, 0}, {1, 0}, {1, 1}, {0, 1}};
            memcpy(model->uvs[d], uv, sizeof uv);
        }
        const unsigned short quad[kIndices] = {0, 1, 2, 0, 2, 3};
        memcpy(model->indices[d], quad, sizeof quad);
    }
    return (csmModel*)model;
}

MOCK_EXPORT void csmUpdateModel(csmModel* handle) {
    MockModel* model = Mock(handle);
    const ModelDef* def = model->def;
    int moved = !model->updated;
    for (int p = 0; p < def->parameterCount; ++p) moved |= model->parameterValues[p] != model->previousParameters[p];
    for (int p = 0; p < def->partCount; ++p) moved |= model->partOpacities[p] != model->previousParts[p];
    if (def == &kPuppet) UpdatePuppet(model);
    else UpdateTest(model);
    for (int d = 0; d < def->drawableCount; ++d) {
        const int visible = model->opacities[d] > 0.0f;
        csmFlags flags = (csmFlags)(visible ? PX_CSM_IS_VISIBLE : 0);
        if (model->previousVisible[d] != visible) flags |= PX_CSM_VISIBILITY_DID_CHANGE;
        if (model->previousOpacity[d] != model->opacities[d]) flags |= PX_CSM_OPACITY_DID_CHANGE;
        if (model->previousOrder[d] != model->renderOrders[d]) flags |= PX_CSM_RENDER_ORDER_DID_CHANGE;
        /* The test model moves only Body and Glow; the puppet moves whatever its parameters changed. */
        const int shifts = def == &kPuppet ? moved : (d < 2 && model->previousParameters[0] != model->parameterValues[0]);
        if (shifts || !model->updated) flags |= PX_CSM_VERTEX_POSITIONS_DID_CHANGE;
        model->dynamicFlags[d] = flags;
        model->previousVisible[d] = visible;
        model->previousOrder[d] = model->renderOrders[d];
        model->previousOpacity[d] = model->opacities[d];
    }
    for (int p = 0; p < def->parameterCount; ++p) model->previousParameters[p] = model->parameterValues[p];
    for (int p = 0; p < def->partCount; ++p) model->previousParts[p] = model->partOpacities[p];
    model->updated = 1;
}

MOCK_EXPORT void csmReadCanvasInfo(const csmModel* model, csmVector2* size, csmVector2* origin, float* pixelsPerUnit) {
    const ModelDef* def = MockConst(model)->def;
    *size = def->canvas;
    *origin = def->origin;
    *pixelsPerUnit = def->pixelsPerUnit;
}

MOCK_EXPORT int csmGetParameterCount(const csmModel* model) { return MockConst(model)->def->parameterCount; }
MOCK_EXPORT const char** csmGetParameterIds(const csmModel* model) { return (const char**)MockConst(model)->def->parameterIds; }
MOCK_EXPORT const float* csmGetParameterMinimumValues(const csmModel* model) { return MockConst(model)->def->minimum; }
MOCK_EXPORT const float* csmGetParameterMaximumValues(const csmModel* model) { return MockConst(model)->def->maximum; }
MOCK_EXPORT const float* csmGetParameterDefaultValues(const csmModel* model) { return MockConst(model)->def->defaults; }
MOCK_EXPORT float* csmGetParameterValues(csmModel* model) { return Mock(model)->parameterValues; }
MOCK_EXPORT int csmGetPartCount(const csmModel* model) { return MockConst(model)->def->partCount; }
MOCK_EXPORT const char** csmGetPartIds(const csmModel* model) { return (const char**)MockConst(model)->def->partIds; }
MOCK_EXPORT float* csmGetPartOpacities(csmModel* model) { return Mock(model)->partOpacities; }
MOCK_EXPORT int csmGetDrawableCount(const csmModel* model) { return MockConst(model)->def->drawableCount; }
MOCK_EXPORT const char** csmGetDrawableIds(const csmModel* model) { return (const char**)MockConst(model)->def->drawableIds; }
MOCK_EXPORT const csmFlags* csmGetDrawableConstantFlags(const csmModel* model) { return MockConst(model)->def->constantFlags; }
MOCK_EXPORT const csmFlags* csmGetDrawableDynamicFlags(const csmModel* model) { return MockConst(model)->dynamicFlags; }
MOCK_EXPORT const int* csmGetDrawableTextureIndices(const csmModel* model) { return MockConst(model)->def->textures; }
MOCK_EXPORT const int* csmGetDrawableRenderOrders(const csmModel* model) { return MockConst(model)->renderOrders; }
MOCK_EXPORT const float* csmGetDrawableOpacities(const csmModel* model) { return MockConst(model)->opacities; }
MOCK_EXPORT const int* csmGetDrawableMaskCounts(const csmModel* model) { return MockConst(model)->def->maskCounts; }
MOCK_EXPORT const int** csmGetDrawableMasks(const csmModel* model) { return (const int**)MockConst(model)->maskPointers; }
MOCK_EXPORT const int* csmGetDrawableVertexCounts(const csmModel* model) {
    static const int counts[kMaxDrawables] = {4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4};
    (void)model;
    return counts;
}
MOCK_EXPORT const csmVector2** csmGetDrawableVertexPositions(const csmModel* model) {
    return (const csmVector2**)MockConst(model)->positionPointers;
}
MOCK_EXPORT const csmVector2** csmGetDrawableVertexUvs(const csmModel* model) {
    return (const csmVector2**)MockConst(model)->uvPointers;
}
MOCK_EXPORT const int* csmGetDrawableIndexCounts(const csmModel* model) {
    static const int counts[kMaxDrawables] = {6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6};
    (void)model;
    return counts;
}
MOCK_EXPORT const unsigned short** csmGetDrawableIndices(const csmModel* model) {
    return (const unsigned short**)MockConst(model)->indexPointers;
}

MOCK_EXPORT void csmResetDrawableDynamicFlags(csmModel* handle) {
    MockModel* model = Mock(handle);
    for (int d = 0; d < model->def->drawableCount; ++d) model->dynamicFlags[d] &= PX_CSM_IS_VISIBLE;
}
