import { IconSparkles } from '@tabler/icons-react';
import { Button, Dialog, Textarea } from 'erxes-ui';
import { type SyntheticEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAskAssistant } from '~/modules/assistant/useAskAssistant';
import { HeaderAction } from './AutomationKinds';

export const DescribeAutomation = ({ ai }: { ai: boolean }) => {
  const { t } = useTranslation('automations');
  const ask = useAskAssistant();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const request = text.trim();

  if (!ask) return null;

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();

    if (!request) return;

    ask(ai ? `Create an AI workflow: ${request}` : `Create an automation: ${request}`);
    setText('');
    setOpen(false);
  };

  return (
    <>
      <HeaderAction
        icon={<IconSparkles />}
        label={t('describe', 'Describe it')}
        onClick={() => setOpen(true)}
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <Dialog.Content className="sm:max-w-lg">
          <Dialog.HeaderCombined
            title={t('describe-title', 'Tell the assistant what should happen')}
            description={t(
              'describe-description',
              'It builds a draft for you to check. Nothing runs until you turn it on.',
            )}
          />
          <form className="space-y-3" onSubmit={submit}>
            <Textarea
              rows={4}
              value={text}
              aria-label={t('describe-title', 'Tell the assistant what should happen')}
              placeholder={
                ai
                  ? t(
                      'describe-ai-placeholder',
                      'Every Monday at 9:00, summarise last week’s new deals and email the summary to the sales team.',
                    )
                  : t(
                      'describe-placeholder',
                      'When a new customer is added, create a task for sales and send a welcome email two days later.',
                    )
              }
              onChange={(event) => setText(event.target.value)}
            />
            <div className="flex justify-end">
              <Button type="submit" disabled={!request}>
                <IconSparkles />
                {t('describe-submit', 'Build the draft')}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog>
    </>
  );
};
