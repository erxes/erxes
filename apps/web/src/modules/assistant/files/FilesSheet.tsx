import { IconFolder } from '@tabler/icons-react';
import { Button, Sheet, Spinner } from 'erxes-ui';
import { Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { lazyNamed } from '~/lib/lazyNamed';

const AgentFilesView = lazyNamed(() => import('./AgentFilesView'), 'AgentFilesView');

/** The button over a chat that opens the files of whoever the chat is with. */
export const FilesSheet = ({
  actsAs,
  agentName,
}: {
  actsAs: string | undefined;
  agentName: string;
}) => {
  const { t } = useTranslation('assistant');
  const [open, setOpen] = useState(false);
  const label = t('files.title', 'Files');

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <Button
        variant="ghost"
        size="sm"
        tone="muted"
        aria-label={label}
        onClick={() => setOpen(true)}
      >
        <IconFolder />
        <span className="hidden sm:inline">{label}</span>
      </Button>
      <Sheet.View size="6xl" initialFocus>
        <Sheet.Header>
          <Sheet.Title>{t('files.of', "{{name}}'s files", { name: agentName })}</Sheet.Title>
          <Sheet.Close />
        </Sheet.Header>
        <div className="flex min-h-0 flex-1 bg-background">
          <Suspense fallback={<Spinner className="m-auto" />}>
            <AgentFilesView actsAs={actsAs} agentName={agentName} />
          </Suspense>
        </div>
      </Sheet.View>
    </Sheet>
  );
};
