import variant from '@jitl/quickjs-wasmfile-release-sync';
import {
  newQuickJSWASMModuleFromVariant,
  newVariant,
  type QuickJSContext,
  type QuickJSDeferredPromise,
  type QuickJSHandle,
  type QuickJSRuntime,
} from 'quickjs-emscripten-core';
import { parentPort, workerData } from 'node:worker_threads';
import { z } from 'zod';
import type { FromProgram } from './codeMode';

const ProgramJob = z.object({
  code: z.string(),
  prelude: z.string(),
  hosts: z.array(z.string()),
  memoryBytes: z.int().min(1),
  stackBytes: z.int().min(1),
  outputChars: z.int().min(1),
});

export type ProgramJob = z.infer<typeof ProgramJob>;

const HostAnswer = z.object({
  id: z.int(),
  answer: z.discriminatedUnion('ok', [
    z.object({ ok: z.literal(true), json: z.string() }),
    z.object({ ok: z.literal(false), message: z.string() }),
  ]),
});

export type HostAnswer = z.infer<typeof HostAnswer>;

const PRELUDE = `
const __logs = [];
globalThis.console = { log: (...items) => { if (__logs.length < 20) __logs.push(items.map((item) => typeof item === 'string' ? item : JSON.stringify(item)).join(' ').slice(0, 500)); } };
const __B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
globalThis.btoa = (input) => {
  const s = String(input);
  let out = '';
  for (let i = 0; i < s.length; i += 3) {
    const a = s.charCodeAt(i);
    const b = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
    const c = i + 2 < s.length ? s.charCodeAt(i + 2) : 0;
    if (a > 255 || b > 255 || c > 255) throw new Error('btoa: non-Latin1 character');
    const n = (a << 16) | (b << 8) | c;
    out += __B64[(n >> 18) & 63] + __B64[(n >> 12) & 63] + (i + 1 < s.length ? __B64[(n >> 6) & 63] : '=') + (i + 2 < s.length ? __B64[n & 63] : '=');
  }
  return out;
};
globalThis.atob = (input) => {
  const s = String(input).replace(/[\\t\\n\\f\\r ]+/g, '').replace(/=+$/, '');
  if (s.length % 4 === 1) throw new Error('atob: invalid base64');
  let out = '';
  for (let i = 0; i < s.length; i += 4) {
    const a = __B64.indexOf(s[i]);
    const b = __B64.indexOf(s[i + 1]);
    const c = i + 2 < s.length ? __B64.indexOf(s[i + 2]) : 0;
    const d = i + 3 < s.length ? __B64.indexOf(s[i + 3]) : 0;
    if (a < 0 || b < 0 || c < 0 || d < 0) throw new Error('atob: invalid base64');
    const n = (a << 18) | (b << 12) | (c << 6) | d;
    out += String.fromCharCode((n >> 16) & 255);
    if (i + 2 < s.length) out += String.fromCharCode((n >> 8) & 255);
    if (i + 3 < s.length) out += String.fromCharCode(n & 255);
  }
  return out;
};
globalThis.TextEncoder = class TextEncoder {
  encoding = 'utf-8';
  encode(input = '') {
    const encoded = encodeURIComponent(String(input));
    const bytes = [];
    for (let i = 0; i < encoded.length; i += 1) {
      if (encoded[i] === '%') { bytes.push(parseInt(encoded.slice(i + 1, i + 3), 16)); i += 2; }
      else bytes.push(encoded.charCodeAt(i));
    }
    return new Uint8Array(bytes);
  }
};
globalThis.TextDecoder = class TextDecoder {
  encoding = 'utf-8';
  decode(input) {
    if (!input) return '';
    const bytes = input instanceof Uint8Array ? input : ArrayBuffer.isView(input) ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength) : new Uint8Array(input);
    let pct = '';
    for (let i = 0; i < bytes.length; i += 1) pct += '%' + bytes[i].toString(16).padStart(2, '0');
    return decodeURIComponent(pct);
  }
};
`;

const wrap = (code: string) =>
  `(async () => {\n${code}\n})().then((value) => JSON.stringify({ value: value === undefined ? null : value, logs: __logs }))`;

const send = (message: FromProgram) => parentPort?.postMessage(message, []);

const messageOf = (vm: QuickJSContext, error: QuickJSHandle) => {
  if (vm.typeof(error) !== 'object') return vm.getString(error);

  const handle = vm.getProp(error, 'message');
  const message = vm.typeof(handle) === 'string' ? vm.getString(handle) : 'The program failed';

  handle.dispose();

  return message;
};

const failureOf = (vm: QuickJSContext, error: QuickJSHandle, full: boolean): FromProgram => {
  // With no memory left QuickJS cannot make the error it throws, and throws null.
  const message = full && vm.sameValue(error, vm.null) ? 'out of memory' : messageOf(vm, error);

  error.dispose();

  if (/out of memory/i.test(message)) return { type: 'out-of-memory' };

  return {
    type: 'done',
    result: { ok: false, code: 'PROGRAM_ERROR', message: message.slice(0, 1000) },
  };
};

const outputOf = (json: string, outputChars: number): FromProgram => {
  const parsed: unknown = JSON.parse(json);

  const value =
    typeof parsed === 'object' && parsed !== null && 'value' in parsed ? parsed.value : null;

  const logs = typeof parsed === 'object' && parsed !== null && 'logs' in parsed ? parsed.logs : [];
  const extra = Array.isArray(logs) && logs.length ? { logs: logs.map(String) } : {};
  const text = JSON.stringify(value);

  return {
    type: 'done',
    result:
      text.length > outputChars
        ? {
            ok: true,
            truncated: true,
            result: text.slice(0, outputChars),
            note: 'The result was truncated. Return less: aggregate, filter or pick fields.',
            ...extra,
          }
        : { ok: true, result: value, ...extra },
  };
};

const calls = { made: 0, pending: new Map<number, QuickJSDeferredPromise>() };

const exposeHost = (vm: QuickJSContext, name: string) => {
  const fn = vm.newFunction(`__host_${name}`, (...handles) => {
    const deferred = vm.newPromise();

    calls.made += 1;
    calls.pending.set(calls.made, deferred);
    send({
      type: 'call',
      id: calls.made,
      name,
      args: handles.map((handle) => vm.getString(handle)),
    });

    return deferred.handle;
  });

  vm.setProp(vm.global, `__host_${name}`, fn);
  fn.dispose();
};

const deliver = (runtime: QuickJSRuntime, vm: QuickJSContext, message: unknown) => {
  const { id, answer } = HostAnswer.parse(message);
  const deferred = calls.pending.get(id);

  if (!deferred) return;

  calls.pending.delete(id);

  const handle = answer.ok ? vm.newString(answer.json) : vm.newError(answer.message);

  if (answer.ok) deferred.resolve(handle);
  else deferred.reject(handle);

  handle.dispose();
  runtime.executePendingJobs();
};

const WASM_PAGE_BYTES = 65_536;

/** What this build of QuickJS starts with. */
const SANDBOX_START_BYTES = 16 * 1024 * 1024;

/** What the interpreter and its allocator take beside the program's own values. */
const SANDBOX_OWN_BYTES = 8 * 1024 * 1024;

/** The sandbox grows in steps, so it is full this close to its maximum. */
const FULL_WITHIN_BYTES = 4 * 1024 * 1024;

/**
 * The sandbox's whole memory, which cannot grow past the program's limit. QuickJS's limit
 * refuses one large allocation; this one holds however a program allocates.
 */
const sandboxMemory = (memoryBytes: number) => {
  const maximum = Math.ceil(
    Math.max(SANDBOX_START_BYTES, memoryBytes + SANDBOX_OWN_BYTES) / WASM_PAGE_BYTES,
  );

  const memory = new WebAssembly.Memory({
    initial: SANDBOX_START_BYTES / WASM_PAGE_BYTES,
    maximum,
  });

  const isFull = () => memory.buffer.byteLength + FULL_WITHIN_BYTES > maximum * WASM_PAGE_BYTES;

  return { memory, isFull };
};

const run = async (job: ProgramJob): Promise<FromProgram> => {
  const { memory, isFull } = sandboxMemory(job.memoryBytes);
  const sandbox = newVariant(variant, { wasmMemory: memory });
  const runtime = (await newQuickJSWASMModuleFromVariant(sandbox)).newRuntime();

  runtime.setMemoryLimit(job.memoryBytes);
  runtime.setMaxStackSize(job.stackBytes);

  const vm = runtime.newContext();

  parentPort?.on('message', (message: unknown) => deliver(runtime, vm, message));

  for (const name of job.hosts) exposeHost(vm, name);

  vm.unwrapResult(vm.evalCode(`${PRELUDE}\n${job.prelude}`, 'prelude.js')).dispose();

  const started = vm.evalCode(wrap(job.code), 'program.js');

  if (started.error) return failureOf(vm, started.error, isFull());

  const resolved = vm.resolvePromise(started.value);

  runtime.executePendingJobs();

  const outcome = await resolved;

  started.value.dispose();

  if (outcome.error) return failureOf(vm, outcome.error, isFull());

  const json = vm.getString(outcome.value);

  outcome.value.dispose();

  return outputOf(json, job.outputChars);
};

void run(ProgramJob.parse(workerData)).then(send);
