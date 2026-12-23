import {
  type AssistantAppearance,
  AssistantAvatarBody,
  AssistantAvatarColor,
  AssistantAvatarExpression,
} from '@erxes/core-contract';
import { cn, IconTip, ToggleGroup } from 'erxes-ui';
import { type ComponentType, type ReactNode, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { BloubAvatar } from './AssistantAvatar';
import { COLORS } from './bloub/colors';

interface Choice {
  id: string;
  label: string;
  look: AssistantAppearance;
}

type ItemProps = { choice: Choice; compact: boolean };

const Picker = ({
  title,
  value,
  choices,
  compact,
  onPick,
  className = 'flex-wrap justify-start',
  item: Item,
}: {
  title: string;
  value: string;
  choices: Choice[];
  compact: boolean;
  onPick: (next: AssistantAppearance) => void;
  className?: string;
  item: ComponentType<ItemProps>;
}) => {
  const heading = useId();

  return (
    <section className={cn('flex flex-col', compact ? 'gap-1' : 'gap-2')}>
      <h2
        id={heading}
        className={compact ? 'text-xs font-medium text-muted-foreground' : 'text-sm font-medium'}
      >
        {title}
      </h2>
      <ToggleGroup
        aria-labelledby={heading}
        className={className}
        value={[value]}
        onValueChange={([next]) => {
          const picked = choices.find((choice) => choice.id === next);

          if (picked) onPick(picked.look);
        }}
      >
        {choices.map((choice) => (
          <Item key={choice.id} choice={choice} compact={compact} />
        ))}
      </ToggleGroup>
    </section>
  );
};

const BodyItem = ({ choice, compact }: ItemProps) => (
  <IconTip label={choice.label}>
    <ToggleGroup.Item
      value={choice.id}
      aria-label={choice.label}
      size="icon"
      className={compact ? 'size-8' : 'size-12'}
    >
      <span className="flex">
        <BloubAvatar size={compact ? 24 : 40} animated={false} appearance={choice.look} />
      </span>
    </ToggleGroup.Item>
  </IconTip>
);

const SwatchItem = ({ choice, compact }: ItemProps) => (
  <IconTip label={choice.label}>
    <ToggleGroup.Item
      value={choice.id}
      aria-label={choice.label}
      size="icon"
      className={compact ? 'size-6 min-w-6' : 'size-10'}
    >
      <span
        aria-hidden
        className={cn(
          'rounded-full ring-1 ring-border',
          compact ? 'size-4' : 'size-6',
          choice.look.color === 'ink'
            ? 'bg-linear-135 from-foreground from-50% to-background to-50%'
            : 'bg-(--swatch)',
        )}
        style={{ '--swatch': COLORS[choice.look.color] }}
      />
    </ToggleGroup.Item>
  </IconTip>
);

const FaceItem = ({ choice, compact }: ItemProps) => (
  <ToggleGroup.Item
    value={choice.id}
    aria-label={choice.label}
    size={compact ? 'icon' : 'default'}
    className={compact ? 'h-auto w-full' : 'h-auto'}
  >
    <span className={cn('flex min-w-0 flex-col items-center gap-1', compact ? 'py-0.5' : 'py-2')}>
      <BloubAvatar size={compact ? 28 : 56} animated={false} appearance={choice.look} />
      <span aria-hidden className={compact ? 'text-2xs' : 'text-xs'}>
        {choice.label}
      </span>
    </span>
  </ToggleGroup.Item>
);

/**
 * Picks how an assistant or an AI employee looks: its shape, color and resting expression, under
 * a `preview` when given one. `compact` fits a popover; the expressions scroll in it.
 */
export const BloubPicker = ({
  value,
  onChange,
  compact = false,
  preview,
}: {
  value: AssistantAppearance;
  onChange: (next: AssistantAppearance) => void;
  compact?: boolean;
  preview?: ReactNode;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'appearance' });
  const shared = { compact, onPick: onChange };

  return (
    <>
      {preview}
      <Picker
        {...shared}
        title={t('body', 'Shape')}
        value={value.body}
        choices={AssistantAvatarBody.options.map((id) => ({
          id,
          label: t(`bodies.${id}`),
          look: { ...value, body: id },
        }))}
        item={BodyItem}
      />
      <Picker
        {...shared}
        title={t('color', 'Color')}
        value={value.color}
        choices={AssistantAvatarColor.options.map((id) => ({
          id,
          label: t(`colors.${id}`),
          look: { ...value, color: id },
        }))}
        item={SwatchItem}
      />
      <Picker
        {...shared}
        title={t('expression', 'Resting expression')}
        value={value.expression}
        className={cn('grid grid-cols-4', compact ? 'max-h-60 overflow-y-auto' : 'sm:grid-cols-8')}
        choices={AssistantAvatarExpression.options.map((id) => ({
          id,
          label: t(`expressions.${id}`),
          look: { ...value, expression: id },
        }))}
        item={FaceItem}
      />
    </>
  );
};
