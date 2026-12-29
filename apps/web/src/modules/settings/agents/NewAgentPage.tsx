import type { AssistantAppearance } from '@erxes/core-contract';
import {
  AppBreadcrumb,
  Button,
  Input,
  Label,
  PageContainer,
  PageHeader,
  ScrollArea,
  Spinner,
} from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { paths } from '~/lib/paths';
import { PickableBloub } from '~/modules/assistant/AgentBloub';
import { useInviteRoles } from '../roles/useRoles';
import { MemberRoleField } from '../team-members/invite/MemberRoleField';
import { useHire } from './useHire';

const DEFAULT_LOOK: AssistantAppearance = {
  body: 'squircle',
  color: 'blue',
  expression: 'attentive',
};

/** Home › New AI employee: name it, pick a role, and start telling it what to do in chat. */
export const NewAgentPage = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { defaultRole } = useInviteRoles();
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [look, setLook] = useState<AssistantAppearance>(DEFAULT_LOOK);
  const role = picked ?? defaultRole;
  const { hire, pending } = useHire(role);
  const nameId = useId();
  const canHire = !pending && Boolean(name.trim()) && Boolean(role);

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              { label: t('today', 'Today'), to: paths.home },
              { label: t('add', 'New AI employee'), to: paths.aiTeam.new },
            ]}
          />
        </PageHeader.Start>
      </PageHeader>
      <ScrollArea className="flex-1">
        <div className="mx-auto flex w-full max-w-lg flex-col gap-6 p-6">
          <header className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">
              {t('hire-title', 'Hire an AI employee')}
            </h1>
            <p className="text-sm text-muted-foreground">
              {t(
                'hire-text',
                'Give it a name and a role. Tell it what to do in chat and it will remember.',
              )}
            </p>
          </header>
          <form
            className="flex flex-col gap-5 rounded-xl border bg-card p-6 shadow-xs"
            onSubmit={(event) => {
              event.preventDefault();

              if (canHire) hire({ name, look });
            }}
          >
            <div className="flex items-end gap-4">
              <PickableBloub look={look} onPick={setLook} size="lg" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Label htmlFor={nameId}>{t('name-label', 'Name')}</Label>
                <Input
                  id={nameId}
                  maxLength={100}
                  placeholder={t('hire-name-placeholder', 'e.g. Maya, Sales assistant')}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
            </div>
            <MemberRoleField role={role} onChange={setPicked} />
            <div className="flex justify-end">
              <Button type="submit" disabled={!canHire}>
                {pending && <Spinner size="sm" />}
                {t('hire-unnamed', 'Hire')}
              </Button>
            </div>
          </form>
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
