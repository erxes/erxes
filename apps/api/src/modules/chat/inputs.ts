import type { coreContract } from '@erxes/core-contract';
import type { AnySchema, InferSchemaOutput } from '@orpc/contract';

type Contract = typeof coreContract;

type Group = 'chat' | 'chatMessages' | 'chatBridges' | 'chatCategories' | 'chatCalls';

type InputSchemaOf<P> = P extends { '~orpc': { inputSchema?: infer S } } ? S : never;

/** Each chat procedure's input as its handler gets it (parsed, defaults filled in), by name. */
export type ChatInputs<G extends Group> = {
  [K in keyof Contract[G]]: InferSchemaOutput<Extract<InputSchemaOf<Contract[G][K]>, AnySchema>>;
};
