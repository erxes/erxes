import { isApiError, messageOf, orpc } from '@erxes/core-contract/client';
import { IconHash, IconLock, IconSpeakerphone } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Dialog, InputGroup, Label, Switch, Textarea } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { OptionCards } from '~/components/OptionCards';
import { paths } from '~/lib/paths';
import { useCan } from '~/modules/auth/session';
import { PeoplePicker } from './PeoplePicker';
import { useChatAction } from './useChat';

/** `Product Launch!` → `product-launch`, as channel names read. */
export const channelSlug = (text: string) =>
  text.toLowerCase().replace(/[#@]/g, '').replace(/\s+/g, '-').replace(/-{2,}/g, '-').slice(0, 80);

interface Draft {
  name: string;
  description: string;
  visibility: 'public' | 'private';
  announcement: boolean;
  roles: string[];
  people: string[];
}

const EMPTY: Draft = {
  name: '',
  description: '',
  visibility: 'public',
  announcement: false,
  roles: [],
  people: [],
};

type SetDraft = (changes: Partial<Draft>) => void;

const RolesChoice = ({
  value,
  onChange,
}: {
  value: string[];
  onChange: (keys: string[]) => void;
}) => {
  const { t } = useTranslation('chat');
  const roles = useQuery(orpc.roles.list.queryOptions({ staleTime: 60_000 }));

  return (
    <OptionCards
      look="chip"
      multiple
      label={t('allowed-roles', 'Who can find it')}
      options={(roles.data?.data ?? []).map((role) => ({ key: role.key, label: role.name }))}
      selected={value}
      onPick={(key) =>
        onChange(value.includes(key) ? value.filter((item) => item !== key) : [...value, key])
      }
    />
  );
};

/** Advanced options for members with chat.manage: announcement and role-limited channels. */
const ManagedOptions = ({ draft, set }: { draft: Draft; set: SetDraft }) => {
  const { t } = useTranslation('chat');
  const id = useId();

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-muted/40 p-3">
      <div className="flex items-start gap-3">
        <IconSpeakerphone className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="flex min-w-0 flex-1 flex-col">
          <Label htmlFor={id}>{t('announcement', 'Announcement channel')}</Label>
          <span className="text-xs text-muted-foreground">
            {t('announcement-hint', 'Only its admins post; everyone else replies in threads.')}
          </span>
        </div>
        <Switch
          id={id}
          checked={draft.announcement}
          onCheckedChange={(announcement) => set({ announcement })}
        />
      </div>
      {draft.visibility === 'public' && (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-foreground">
            {t('allowed-roles', 'Who can find it')}
          </span>
          <span className="text-xs text-muted-foreground">
            {t('allowed-roles-hint', 'Pick roles to keep it to them; none picked: the whole team.')}
          </span>
          <RolesChoice value={draft.roles} onChange={(roles) => set({ roles })} />
        </div>
      )}
    </div>
  );
};

/** The channel's name (as `#a-slug`) and what it is for. */
const NameFields = ({ draft, set, taken }: { draft: Draft; set: SetDraft; taken: boolean }) => {
  const { t } = useTranslation('chat');
  const ids = { name: useId(), description: useId() };

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={ids.name}>{t('name', 'Name')}</Label>
        <InputGroup>
          <InputGroup.Addon>
            <IconHash className="size-4" />
          </InputGroup.Addon>
          <InputGroup.Input
            id={ids.name}
            required
            value={draft.name}
            aria-invalid={taken}
            placeholder={t('name-placeholder', 'e.g. product-launch')}
            onChange={(event) => set({ name: channelSlug(event.target.value) })}
          />
        </InputGroup>
        {taken && (
          <span role="alert" className="text-xs text-destructive-text">
            {t('name-taken', 'A channel already has this name.')}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={ids.description}>
          {t('description', 'What is it for?')}{' '}
          <span className="font-normal text-muted-foreground">{t('optional', '(optional)')}</span>
        </Label>
        <Textarea
          id={ids.description}
          value={draft.description}
          rows={2}
          onChange={(event) => set({ description: event.target.value })}
        />
      </div>
    </>
  );
};

const VisibilityChoice = ({ draft, set }: { draft: Draft; set: SetDraft }) => {
  const { t } = useTranslation('chat');

  return (
    <OptionCards
      label={t('visibility', 'Visibility')}
      options={[
        {
          key: 'public',
          label: t('public', 'Public'),
          hint: t('public-hint', 'Anyone on the team can find and join it'),
          icon: IconHash,
        },
        {
          key: 'private',
          label: t('private', 'Private'),
          hint: t('private-hint', 'Only the people you add see it'),
          icon: IconLock,
        },
      ]}
      selected={[draft.visibility]}
      onPick={(visibility) => set({ visibility })}
    />
  );
};

/** Makes a channel: its name, what it is for, who sees it and who is in it. */
export const CreateChannelDialog = ({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const { t } = useTranslation('chat');
  const navigate = useNavigate();
  const manages = useCan()('chat.manage');
  const { refresh } = useChatAction();
  const [draft, setDraft] = useState(EMPTY);
  const set: SetDraft = (changes) => setDraft((current) => ({ ...current, ...changes }));

  const create = useMutation(
    orpc.chat.create.mutationOptions({
      onSuccess: (channel) => {
        void refresh();
        setDraft(EMPTY);
        onOpenChange(false);
        void navigate(paths.chat.channel(channel.id));
      },
    }),
  );

  const taken = isApiError(create.error, 'TAKEN');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className="sm:max-w-lg">
        <Dialog.Header>
          <Dialog.Title>{t('create-channel', 'Create a channel')}</Dialog.Title>
          <Dialog.Description>
            {t('create-channel-hint', 'Channels keep conversations about one topic in one place.')}
          </Dialog.Description>
        </Dialog.Header>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            create.mutate({
              name: draft.name.replace(/-+$/, ''),
              description: draft.description || undefined,
              visibility: draft.visibility,
              posting: draft.announcement ? 'admins' : 'everyone',
              allowedRoles: draft.visibility === 'public' ? draft.roles : [],
              memberIds: draft.people,
            });
          }}
        >
          {/* The fields scroll on short screens; the buttons below stay in reach. */}
          <div className="-mx-1 flex max-h-96 flex-col gap-4 overflow-y-auto px-1 py-0.5">
            <NameFields draft={draft} set={set} taken={taken} />
            <VisibilityChoice draft={draft} set={set} />
            {manages && <ManagedOptions draft={draft} set={set} />}
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-foreground">
                {t('add-people', 'Add people')}
              </span>
              <PeoplePicker value={draft.people} onValueChange={(people) => set({ people })} />
            </div>
          </div>
          {create.isError && !taken && (
            <p role="alert" className="text-sm text-destructive-text">
              {messageOf(create.error)}
            </p>
          )}
          <Dialog.Footer>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={!draft.name || create.isPending}>
              {t('create', 'Create channel')}
            </Button>
          </Dialog.Footer>
        </form>
      </Dialog.Content>
    </Dialog>
  );
};
