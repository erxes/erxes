import { z } from 'zod';

const QueryInput = z.object({ query: z.string() });

const UrlOf = z.object({ url: z.string() });

const McpProcedure = /^mcp:([^:]+):(.+)$/;

const QUERY_TOOLS = new Set(['searchApi', 'webSearch']);

const mcpOf = (procedure: string | undefined) => {
  const match = procedure ? McpProcedure.exec(procedure) : null;
  const [, slug, tool] = match ?? [];

  return slug && tool ? { slug, tool } : null;
};

export const stepFields = (
  tool: string,
  input: unknown,
  output: unknown,
  procedure: string | undefined,
) => ({
  query: QUERY_TOOLS.has(tool) ? (QueryInput.safeParse(input).data?.query ?? null) : null,
  url:
    tool === 'readWebPage'
      ? (UrlOf.safeParse(output).data?.url ?? UrlOf.safeParse(input).data?.url ?? null)
      : null,
  mcp: mcpOf(procedure),
});
