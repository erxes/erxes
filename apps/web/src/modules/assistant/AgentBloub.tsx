import type { Agent, AssistantAppearance } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconPencil } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { cn, Popover, useToast } from 'erxes-ui';
import { type ComponentProps, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { lazyNamed } from '~/lib/lazyNamed';
import { useRefreshAgent } from '~/modules/settings/agents/savedAgent';
import { SteadyBloub } from './AssistantAvatar';
import type { BloubAvatarProps } from './bloub/BloubAvatar';

const BloubPicker = lazyNamed(() => import('./BloubPicker'), 'BloubPicker');

type AgentLook = Pick<Agent, 'avatarBody' | 'avatarColor' | 'avatarExpression'>;

/** The look an AI employee's row stores, as the avatar takes it; a part it lacks gets a default. */
export const agentAppearance = (agent?: Partial<AgentLook> | null): AssistantAppearance => ({
  body: agent?.avatarBody ?? 'squircle',
  color: agent?.avatarColor ?? 'blue',
  expression: agent?.avatarExpression ?? 'attentive',
});

/** A look as an AI employee's row stores it. */
export const avatarOf = ({ body, color, expression }: AssistantAppearance): AgentLook => ({
  avatarBody: body,
  avatarColor: color,
  avatarExpression: expression,
});

/** `corner` is where the dot sits on the drawn body's edge. */
const SIZES = {
  xs: { frame: 'size-5', avatar: 18, dot: 'size-1.5', corner: 'right-0 bottom-0' },
  sm: { frame: 'size-7', avatar: 24, dot: 'size-2', corner: 'right-0 bottom-0' },
  md: { frame: 'size-9', avatar: 32, dot: 'size-2.5', corner: 'right-0 bottom-0' },
  lg: { frame: 'size-12', avatar: 44, dot: 'size-3', corner: 'right-0.5 bottom-0.5' },
  xl: { frame: 'size-20', avatar: 72, dot: 'size-3.5', corner: 'right-2 bottom-2' },
} as const;

const DOTS = {
  working: 'bg-primary',
  needs: 'bg-warning',
  scheduled: 'bg-success',
} as const;

interface AgentBloubProps extends Omit<BloubAvatarProps, 'size'> {
  size: keyof typeof SIZES;
  /** What it does now, as a dot on its corner. */
  dot?: keyof typeof DOTS | null;
}

/**
 * An AI employee's face: its own avatar, with nothing around it. At work it reads and plays,
 * whatever its size; at rest the large ones look about and the small ones wait to be greeted.
 */
export const AgentBloub = ({
  appearance,
  size,
  state = 'idle',
  animated,
  dot = null,
  ...avatar
}: AgentBloubProps) => {
  const { frame, avatar: avatarSize, dot: dotSize, corner } = SIZES[size];
  const active = state === 'thinking' || dot === 'working';

  return (
    <span className={cn('relative inline-flex shrink-0 items-center justify-center', frame)}>
      <SteadyBloub
        {...avatar}
        appearance={appearance}
        size={avatarSize}
        state={state === 'idle' && dot === 'working' ? 'working' : state}
        animated={animated ?? (size === 'lg' || size === 'xl' || active)}
      />
      {dot && (
        <span
          aria-hidden
          className={cn('absolute rounded-full ring-2 ring-background', corner, dotSize, DOTS[dot])}
        />
      )}
    </span>
  );
};

/** A face as a button: it grows a little and shows a pencil, to say it can be changed. */
const FaceButton = ({
  'aria-label': label,
  size,
  children,
  ...props
}: Omit<ComponentProps<'button'>, 'type' | 'className'> &
  Pick<AgentBloubProps, 'size'> & { 'aria-label': string }) => (
  <button
    {...props}
    type="button"
    aria-label={label}
    className="group relative inline-flex shrink-0 cursor-pointer rounded-full transition-transform outline-none hover:scale-105 focus-visible:shadow-focus motion-reduce:transition-none"
  >
    {children}
    <span
      aria-hidden
      className={cn(
        'absolute grid size-4 translate-1/3 place-items-center rounded-full border bg-background text-muted-foreground opacity-0 shadow-xs transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 group-data-popup-open:opacity-100',
        SIZES[size].corner,
      )}
    >
      <IconPencil className="size-2.5" />
    </span>
  </button>
);

/** A face that opens its picker on a click. */
export const PickableBloub = ({
  look,
  onPick,
  ...bloub
}: Omit<AgentBloubProps, 'appearance'> & {
  look: AssistantAppearance;
  onPick: (look: AssistantAppearance) => void;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'appearance' });

  return (
    <Popover>
      <Popover.Trigger
        render={<FaceButton size={bloub.size} aria-label={t('edit', 'Change its look')} />}
      >
        <AgentBloub {...bloub} appearance={look} />
      </Popover.Trigger>
      <Popover.Content
        aria-label={t('edit', 'Change its look')}
        collisionPadding={8}
        className="max-h-(--available-height) w-88 max-w-(--available-width) overflow-y-auto"
      >
        <Suspense fallback={null}>
          <div className="flex flex-col gap-3">
            <BloubPicker
              compact
              value={look}
              onChange={onPick}
              preview={
                <div className="flex justify-center pt-1">
                  <AgentBloub appearance={look} size="xl" follow label={t('preview', 'Preview')} />
                </div>
              }
            />
          </div>
        </Suspense>
      </Popover.Content>
    </Popover>
  );
};

/** The employee's face as the button that restyles it: each pick shows at once and is saved. */
const RestyleBloub = ({
  agent,
  ...bloub
}: Omit<AgentBloubProps, 'appearance'> & { agent: AgentLook & Pick<Agent, 'id'> }) => {
  const { toast } = useToast();
  const refresh = useRefreshAgent(agent.id);

  const update = useMutation(
    orpc.agents.update.mutationOptions({
      // Quick picks save in the order they were made, so the last one stays.
      scope: { id: `agent-look-${agent.id}` },
      onSuccess: refresh,
      onError: (error) => toast({ variant: 'destructive', title: messageOf(error) }),
    }),
  );

  const look = agentAppearance(update.isPending && update.variables ? update.variables : agent);

  return (
    <PickableBloub
      {...bloub}
      look={look}
      onPick={(next) => update.mutate({ id: agent.id, ...avatarOf(next) })}
    />
  );
};

/** An AI employee's face, which a member who manages AI employees (`canManage`) can restyle. */
export const EditableAgentBloub = ({
  agent,
  canManage,
  ...bloub
}: Omit<AgentBloubProps, 'appearance'> & {
  agent: AgentLook & Pick<Agent, 'id'>;
  canManage: boolean;
}) =>
  canManage ? (
    <RestyleBloub agent={agent} {...bloub} />
  ) : (
    <AgentBloub appearance={agentAppearance(agent)} {...bloub} />
  );
