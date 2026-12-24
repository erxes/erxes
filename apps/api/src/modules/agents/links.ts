/** An AI employee's page in the web app, or one chat or tab of it. */
export const employeeLink = (agentId: string, open: { thread?: string; tab?: string } = {}) => {
  const query = new URLSearchParams(open).toString();

  return `/ai-team/${encodeURIComponent(agentId)}${query ? `?${query}` : ''}`;
};
