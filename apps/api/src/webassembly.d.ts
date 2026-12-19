/**
 * Node has WebAssembly, but its types come only with TypeScript's browser library, which the
 * API leaves out. This is the part the program sandbox uses.
 */
declare namespace WebAssembly {
  class Memory {
    constructor(descriptor: { initial: number; maximum?: number });
    readonly buffer: ArrayBuffer;
  }
}
