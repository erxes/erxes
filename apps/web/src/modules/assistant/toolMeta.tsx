import {
  type Icon,
  IconBolt,
  IconBook,
  IconBook2,
  IconBrain,
  IconCompass,
  IconEraser,
  IconFileText,
  IconFlagCheck,
  IconListCheck,
  IconMessageQuestion,
  IconPlug,
  IconPlugConnected,
  IconPlugConnectedX,
  IconSearch,
  IconTerminal2,
  IconTool,
  IconTrash,
  IconWorld,
} from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { createElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useConnectors } from '~/modules/settings/assistant/connectors/useConnectors';
import { ConnectorIcon } from './ConnectorIcon';
import type { Step } from './transcriptRows';

const WRITE_VERB =
  /^(create|add|update|edit|patch|delete|remove|send|post|set|assign|tag|merge|archive|publish|connect|sync|toggle|move)/i;

const TOOL_ICONS: Record<string, Icon> = {
  webSearch: IconSearch,
  readWebPage: IconWorld,
  searchApi: IconCompass,
  loadSkill: IconBook,
  saveSkill: IconBook,
  removeSkill: IconTrash,
  remember: IconBrain,
  forget: IconEraser,
  listConnectable: IconPlug,
  checkMcpServer: IconPlug,
  runCode: IconTerminal2,
  createArtifact: IconFileText,
  updatePlan: IconListCheck,
  setThinking: IconBrain,
  reportSteps: IconListCheck,
  askTeam: IconMessageQuestion,
  finishWork: IconFlagCheck,
  write: IconBolt,
  read: IconBook2,
};

const writes = (procedure: string) => WRITE_VERB.test(procedure.split('.').at(-1) ?? '');

export const toolKey = (step: Step) => {
  if (step.mcp) return `mcp:${step.mcp.slug}`;

  if (step.tool === 'callApi') return writes(step.name) ? 'write' : 'read';

  return step.tool;
};

const iconOf = (step: Step) => TOOL_ICONS[toolKey(step)] ?? IconTool;

export const STATUS_TONE = {
  running: 'text-primary-text',
  done: 'text-muted-foreground',
  failed: 'text-destructive-text',
} as const;

export const useConnectorIcon = (slug: string) => {
  const connectors = useConnectors();
  const server = connectors.data?.data.find((row) => row.slug === slug);

  return {
    connector: server ? { iconUrl: server.iconUrl, name: server.name } : null,
    failed: connectors.isError && !connectors.data,
  };
};

const McpGlyph = ({ slug, className }: { slug: string; className?: string }) => {
  const { t } = useTranslation('assistant');
  const { connector, failed } = useConnectorIcon(slug);

  if (failed) {
    const label = t('step.connectors-failed', 'Could not load connectors');

    return (
      <span title={label} className="inline-grid place-items-center">
        <IconPlugConnectedX
          aria-hidden
          className={cn('size-3.5 text-destructive-text', className)}
        />
        <span className="sr-only">{label}</span>
      </span>
    );
  }

  if (!connector?.iconUrl) {
    return <IconPlugConnected aria-hidden className={cn('size-3.5', className)} />;
  }

  return <ConnectorIcon iconUrl={connector.iconUrl} name={connector.name} size="xs" />;
};

export const ToolIcon = ({ step, className }: { step: Step; className?: string }) => {
  if (step.mcp) return <McpGlyph slug={step.mcp.slug} className={className} />;

  return createElement(iconOf(step), {
    'aria-hidden': true,
    className: cn('size-3.5', className),
  });
};
