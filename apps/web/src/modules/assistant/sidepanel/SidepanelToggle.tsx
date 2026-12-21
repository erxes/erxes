import { IconLayoutSidebarRight, IconLayoutSidebarRightFilled } from '@tabler/icons-react';
import { Button, IconTip } from 'erxes-ui';
import { use } from 'react';
import { useTranslation } from 'react-i18next';
import { ArtifactThreadContext, ChatArtifactsContext } from '../artifacts/canvasContext';
import { useSidepanel } from './sidepanelContext';
import { artifactTab, FILES_TAB } from './sidepanelTabs';

/** The button in a page's header that opens and closes the panel beside its chat. */
export const SidepanelToggle = () => {
  const { t } = useTranslation('assistant');
  const { active, personal, reopens, show, close } = useSidepanel();
  const threadId = use(ArtifactThreadContext);
  const latest = use(ChatArtifactsContext).at(-1);
  const made = threadId && latest ? artifactTab(threadId, latest) : null;
  const next = reopens ?? (personal ? made : FILES_TAB);
  const open = active !== null;
  const label = t('sidepanel.title', 'Side panel');

  if (!next) return null;

  return (
    <IconTip label={open ? t('sidepanel.close', 'Close side panel') : label}>
      <Button
        variant="ghost"
        size="icon"
        tone="muted"
        selected={open}
        aria-label={label}
        onClick={() => (open ? close() : show(next))}
      >
        {open ? <IconLayoutSidebarRightFilled /> : <IconLayoutSidebarRight />}
      </Button>
    </IconTip>
  );
};
