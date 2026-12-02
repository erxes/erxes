/**
 * The address of core's chat with a plugin's agent about one thing.
 * `assistantAgentPath({ plugin: 'shop', agentKey: 'helper', instance: order.id })` opens a chat
 * bound to that agent; its first message starts the conversation.
 */
export const assistantAgentPath = ({
  plugin,
  agentKey,
  instance,
}: {
  plugin: string;
  agentKey: string;
  instance: string;
}) => {
  const query = new URLSearchParams({ agent: `${plugin}.${agentKey}`, instance });

  return `/assistant?${query.toString()}`;
};
