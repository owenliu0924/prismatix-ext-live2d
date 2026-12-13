// A stand-in for the Player's raw drawing host that enforces the rules this
// sample has to live with (docs/native-extensions.md and ScriptRawGraphics.cpp):
// vertices before indices, indices inside the vertices, 64 uploads a frame.

import {join} from "node:path";
import {Worker} from "node:worker_threads";

import type {MeshLike, MeshOptionsLike, RawLike, TextureSourceLike, UploadPartLike} from "../src/renderer.ts";

export const MAX_UPLOADS_PER_FRAME = 64;

export class FakeMesh implements MeshLike {
  readonly id: string;
  options: MeshOptionsLike = {};
  vertexCount = 0;
  vertexData = new Float32Array(0);
  indexData = new Uint16Array(0);
  destroyed = false;
  private readonly raw: FakeRaw;

  constructor(raw: FakeRaw, id: string, options: MeshOptionsLike) {
    this.raw = raw;
    this.id = id;
    this.options = {...options};
  }

  update(options: MeshOptionsLike): boolean {
    const masks = options.mask === undefined || options.mask === null ? [] : typeof options.mask === "string" ? [options.mask] : options.mask;
    if (masks.length > 16) throw new RangeError("PXJS7804: a mesh has at most 16 masks");
    this.options = {...this.options, ...options};
    return true;
  }

  destroy(): boolean {
    this.destroyed = true;
    return this.raw.meshes.delete(this.id);
  }
}

/**
 * The Player's raw drawing host as far as this extension uses it: meshes you
 * upload to in batches. A batch counts as one upload, is checked whole before
 * anything changes (indices against the vertices the mesh will have) and each
 * mesh may appear once.
 */
export class FakeRaw implements RawLike {
  readonly meshes = new Map<string, FakeMesh>();
  uploadsThisFrame = 0;
  maxUploadsInAFrame = 0;
  /** Makes the next batch fail, to test that nothing is lost. */
  failNext = false;

  beginFrame(): void {
    this.uploadsThisFrame = 0;
  }

  createMesh(id: string, options: MeshOptionsLike = {}): MeshLike {
    const mesh = new FakeMesh(this, id, options);
    this.meshes.set(id, mesh);
    return mesh;
  }

  asset(path: string): TextureSourceLike {
    return {kind: "asset", path};
  }

  upload(parts: readonly UploadPartLike[]): void {
    this.uploadsThisFrame += 1;
    this.maxUploadsInAFrame = Math.max(this.maxUploadsInAFrame, this.uploadsThisFrame);
    if (this.uploadsThisFrame > MAX_UPLOADS_PER_FRAME) throw new RangeError("PXJS7801: more than 64 uploads in a frame");
    if (this.failNext) {
      this.failNext = false;
      throw new RangeError("PXJS7801: injected failure");
    }
    const seen = new Set<string>();
    for (const part of parts) {
      const mesh = this.meshes.get(part.mesh);
      if (!mesh) throw new RangeError(`PXJS7802: no raw mesh '${part.mesh}'`);
      if (seen.has(part.mesh)) throw new RangeError(`PXJS7803: mesh '${part.mesh}' appears twice in a batch`);
      seen.add(part.mesh);
      if (part.vertices && part.vertices.length % 8 !== 0) throw new TypeError("vertices hold 8 floats each");
      if (part.indices && part.indices.length % 3 !== 0) throw new TypeError("indices describe triangles");
      const vertexCount = part.vertices ? part.vertices.length / 8 : mesh.vertexCount;
      const indices = part.indices ?? (part.vertices && mesh.indexData.some((index) => index >= vertexCount) ? new Uint16Array(0) : mesh.indexData);
      for (const index of indices) if (index >= vertexCount) throw new RangeError(`PXJS7802: index ${index} is past the mesh's ${vertexCount} vertices`);
    }
    for (const part of parts) {
      const mesh = this.meshes.get(part.mesh)!;
      if (part.vertices) {
        mesh.vertexData = part.vertices.slice();
        mesh.vertexCount = part.vertices.length / 8;
        if (mesh.indexData.some((index) => index >= mesh.vertexCount)) mesh.indexData = new Uint16Array(0);
      }
      if (part.indices) mesh.indexData = Uint16Array.from(part.indices);
    }
  }

  /** Meshes that draw, in draw order. */
  drawn(): FakeMesh[] {
    return [...this.meshes.values()]
      .filter((mesh) => mesh.options.visible === true && mesh.vertexCount > 0)
      .sort((a, b) => (a.options.order ?? 0) - (b.options.order ?? 0));
  }
}

/** Where a mesh's vertex `v` lands on screen: its transform applied to its stored position. */
export function screenPosition(mesh: FakeMesh, v: number): [number, number] {
  const x = mesh.vertexData[v * 8]!, y = mesh.vertexData[v * 8 + 1]!;
  const t = mesh.options.transform ?? {a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0};
  return [t.a * x + t.c * y + t.tx, t.b * x + t.d * y + t.ty];
}

const here = process.env.LIVE2D_NATIVE_BUILD ?? "";
const windows = process.platform === "win32";

/** The library and tools `tools/test.mjs` builds; tests that need them skip when it did not run. */
export const nativeBuild = here === "" ? null : {
  directory: here,
  plugin: process.env.LIVE2D_PLUGIN ?? "",
  core: join(here, windows ? "libmock_cubism_core.dll" : process.platform === "darwin" ? "libmock_cubism_core.dylib" : "libmock_cubism_core.so"),
  harness: join(here, windows ? "plugin_harness.exe" : "plugin_harness"),
};

export const SERVICES = "live2d.core.load,live2d.model.create,live2d.model.update,live2d.model.release,live2d.audio.envelope";

/** The Player's limit on a native response, and so the shared buffer's size. */
const MAX_RESPONSE = 16 * 1024 * 1024;

/**
 * The real plugin library behind a blocking call, like `native.request` in the
 * Player: a child process (native/test/plugin_harness.c) loads it, a worker
 * thread (harness-worker.mjs) talks to it over its pipes, and this thread
 * waits on shared memory until the answer is there. Works on Windows, Linux
 * and macOS alike.
 */
export class HarnessNative {
  private readonly worker: Worker;
  private readonly words = new Int32Array(new SharedArrayBuffer(12));
  private readonly data = new SharedArrayBuffer(MAX_RESPONSE);
  private closed = false;

  constructor(pluginPath: string, harnessPath: string, services = SERVICES) {
    this.worker = new Worker(new URL("./harness-worker.mjs", import.meta.url), {
      workerData: {harness: harnessPath, plugin: pluginPath, services, control: this.words.buffer, data: this.data},
    });
    this.worker.unref();
  }

  request(service: string, payload: Uint8Array): Uint8Array {
    if (this.closed) throw new Error("the plugin harness is closed");
    const name = Buffer.from(service, "utf8");
    const frame = Buffer.alloc(4 + name.length + 4 + payload.length);
    frame.writeUInt32LE(name.length, 0);
    name.copy(frame, 4);
    frame.writeUInt32LE(payload.length, 4 + name.length);
    Buffer.from(payload.buffer, payload.byteOffset, payload.byteLength).copy(frame, 8 + name.length);
    Atomics.store(this.words, 0, 0);
    this.worker.postMessage({type: "request", frame});
    if (Atomics.wait(this.words, 0, 0, 30_000) === "timed-out") throw new Error(`the plugin harness did not answer ${service}`);
    const state = Atomics.load(this.words, 0);
    if (state !== 1) throw new Error("the plugin harness closed its end");
    const status = Atomics.load(this.words, 1);
    const length = Atomics.load(this.words, 2);
    const body = new Uint8Array(this.data, 0, length).slice();
    // respond_error's message is the body of a failed response, like the Player's PXJS7902.
    if (status !== 0) throw new Error(`PXJS7902: The native service '${service}' failed: ${Buffer.from(body).toString("utf8")}`);
    return body;
  }

  /** Ends the harness and waits for it to exit (so its library file can be deleted on Windows). */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (Atomics.load(this.words, 0) !== 3) {
      Atomics.store(this.words, 0, 0);
      this.worker.postMessage({type: "close"});
      Atomics.wait(this.words, 0, 0, 10_000);
    }
    void this.worker.terminate();
  }
}
