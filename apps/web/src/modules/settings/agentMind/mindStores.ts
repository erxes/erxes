import type {
  AgentMemory,
  AgentSkill,
  MemoryInput,
  SkillInput,
  SkillSummary,
} from '@erxes/core-contract/agentMemory';
import type { z } from 'zod';
import { orpc } from '@erxes/core-contract/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFailed } from '../agents/useFailed';

export type MemoryDraft = z.input<typeof MemoryInput>;

export type SkillDraft = z.input<typeof SkillInput>;

export type SkillScope = 'member' | 'org';

export interface MemoryStore {
  enabled: boolean | undefined;
  rows: AgentMemory[] | undefined;
  loading: boolean;
  busy: boolean;
  setEnabled: (enabled: boolean) => void;
  save: (draft: MemoryDraft, done?: () => void) => void;
  remove: (id: string) => void;
  clear: () => void;
}

export interface SkillsStore {
  own: AgentSkill[] | undefined;
  org: AgentSkill[];
  fixed: SkillSummary[];
  canManageOrg: boolean;
  busy: boolean;
  save: (draft: SkillDraft, scope: SkillScope, done?: () => void) => void;
  remove: (id: string) => void;
}

const useRefetch = (...keys: readonly unknown[][]) => {
  const client = useQueryClient();

  return () => Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey })));
};

export const useAgentMemory = (agentId: string, enabled: boolean): MemoryStore => {
  const input = { id: agentId };
  const query = useQuery(orpc.agents.memories.queryOptions({ input }));
  const refetch = useRefetch(orpc.agents.memories.key(), orpc.agents.key());
  const options = { onSuccess: () => void refetch(), onError: useFailed() };
  const save = useMutation(orpc.agents.saveMemory.mutationOptions(options));
  const remove = useMutation(orpc.agents.removeMemory.mutationOptions(options));
  const clear = useMutation(orpc.agents.clearMemories.mutationOptions(options));
  const update = useMutation(orpc.agents.update.mutationOptions(options));

  return {
    enabled,
    rows: query.data?.data,
    loading: query.isPending,
    busy: save.isPending || remove.isPending || clear.isPending || update.isPending,
    setEnabled: (memory) => update.mutate({ ...input, memory }),
    save: (draft, done) => save.mutate({ ...input, ...draft }, { onSuccess: done }),
    remove: (memoryId) => remove.mutate({ ...input, memoryId }),
    clear: () => clear.mutate(input),
  };
};

export const useAssistantMemory = (): MemoryStore => {
  const query = useQuery(orpc.assistant.memories.queryOptions());
  const refetch = useRefetch(orpc.assistant.memories.key());
  const options = { onSuccess: () => void refetch(), onError: useFailed() };
  const save = useMutation(orpc.assistant.saveMemory.mutationOptions(options));
  const remove = useMutation(orpc.assistant.removeMemory.mutationOptions(options));
  const clear = useMutation(orpc.assistant.clearMemories.mutationOptions(options));
  const setEnabled = useMutation(orpc.assistant.setMemory.mutationOptions(options));

  return {
    enabled: query.data?.enabled,
    rows: query.data?.data,
    loading: query.isPending,
    busy: save.isPending || remove.isPending || clear.isPending || setEnabled.isPending,
    setEnabled: (enabled) => setEnabled.mutate({ enabled }),
    save: (draft, done) => save.mutate(draft, { onSuccess: done }),
    remove: (id) => remove.mutate({ id }),
    clear: () => clear.mutate({}),
  };
};

export const useAgentSkills = (agentId: string): SkillsStore => {
  const input = { id: agentId };
  const query = useQuery(orpc.agents.skills.queryOptions({ input }));
  const refetch = useRefetch(orpc.agents.skills.key());
  const options = { onSuccess: () => void refetch(), onError: useFailed() };
  const save = useMutation(orpc.agents.saveSkill.mutationOptions(options));
  const remove = useMutation(orpc.agents.removeSkill.mutationOptions(options));

  return {
    own: query.data?.own,
    org: query.data?.org ?? [],
    fixed: [...(query.data?.builtIn ?? []), ...(query.data?.plugin ?? [])],
    canManageOrg: false,
    busy: save.isPending || remove.isPending,
    save: (draft, _scope, done) => save.mutate({ ...input, ...draft }, { onSuccess: done }),
    remove: (skillId) => remove.mutate({ ...input, skillId }),
  };
};

export const useAssistantSkills = (): SkillsStore => {
  const query = useQuery(orpc.assistant.skills.queryOptions());
  const refetch = useRefetch(orpc.assistant.skills.key());
  const options = { onSuccess: () => void refetch(), onError: useFailed() };
  const save = useMutation(orpc.assistant.saveSkill.mutationOptions(options));
  const remove = useMutation(orpc.assistant.removeSkill.mutationOptions(options));

  return {
    own: query.data?.personal,
    org: query.data?.org ?? [],
    fixed: [...(query.data?.builtIn ?? []), ...(query.data?.plugin ?? [])],
    canManageOrg: query.data?.canManageOrg ?? false,
    busy: save.isPending || remove.isPending,
    save: (draft, scope, done) => save.mutate({ ...draft, scope }, { onSuccess: done }),
    remove: (id) => remove.mutate({ id }),
  };
};
