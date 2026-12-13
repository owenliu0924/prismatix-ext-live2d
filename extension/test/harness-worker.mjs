// The other half of HarnessNative (support.ts): a worker thread that owns the
// plugin harness process and its pipes, so the test's main thread can make a
// blocking call the way the Player's native.request is blocking. The main
// thread posts a request and waits on a shared word (Atomics.wait); this
// worker writes the frame to the harness, collects the answer from its stdout,
// copies it into shared memory and wakes the main thread.
//
// Shared words (Int32Array over `control`): 0 state (0 waiting, 1 answered,
// 2 failed, 3 closed), 1 status, 2 length. The answer's bytes go to `data`.

import {spawn} from "node:child_process";
import {parentPort, workerData} from "node:worker_threads";

const {harness, plugin, services, control, data} = workerData;
const words = new Int32Array(control);
const shared = new Uint8Array(data);

const child = spawn(harness, [plugin, services], {stdio: ["pipe", "pipe", "inherit"]});
let pending = Buffer.alloc(0);
let waiting = false;

function finish(state, status = 0, length = 0) {
  Atomics.store(words, 1, status);
  Atomics.store(words, 2, length);
  Atomics.store(words, 0, state);
  Atomics.notify(words, 0);
}

function drain() {
  if (!waiting || pending.length < 8) return;
  const status = pending.readUInt32LE(0);
  const length = pending.readUInt32LE(4);
  if (pending.length < 8 + length) return;
  if (length > shared.length) {
    waiting = false;
    finish(2, 0, 0);
    return;
  }
  shared.set(pending.subarray(8, 8 + length), 0);
  pending = pending.subarray(8 + length);
  waiting = false;
  finish(1, status, length);
}

child.stdout.on("data", (chunk) => {
  pending = pending.length === 0 ? chunk : Buffer.concat([pending, chunk]);
  drain();
});
child.on("exit", () => {
  if (waiting) {
    waiting = false;
    finish(2);
  } else {
    finish(3);
  }
});

parentPort.on("message", (message) => {
  if (message.type === "close") {
    child.stdin.end();
    return;
  }
  waiting = true;
  child.stdin.write(Buffer.from(message.frame));
  drain();
});
