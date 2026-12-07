import type { EbarimtProductRule, EbarimtSettings } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { IconPencil, IconPlus } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Badge, Button, Dialog, Spinner } from 'erxes-ui';
import { type ReactElement, type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EbarimtListTab, RemoveButton } from './EbarimtListTab';
import { draftOf, inputOf, KEY_PREFIX, RuleFields, TAX_LABELS } from './EbarimtRuleFields';
import { useIntegrationsSaved } from './useIntegrationsSaved';

const useRulesSaved = (failed: string, onSaved?: () => void) =>
  useIntegrationsSaved(failed, onSaved, orpc.ebarimt.productRules.key());

/** Adds a rule, or changes `rule`; `button` opens it. */
const RuleDialog = ({
  rule,
  configs,
  button,
  children,
}: {
  rule: EbarimtProductRule | null;
  configs: EbarimtSettings[];
  button: ReactElement;
  children?: ReactNode;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: KEY_PREFIX });
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => draftOf(rule));
  const saved = useRulesSaved(t('save-failed', 'Could not save the rule'), () => setOpen(false));
  const create = useMutation(orpc.ebarimt.createProductRule.mutationOptions(saved));
  const update = useMutation(orpc.ebarimt.updateProductRule.mutationOptions(saved));
  const pending = create.isPending || update.isPending;
  const covers = draft.productIds.length > 0 || draft.categoryIds.length > 0;

  const change = (next: boolean) => {
    if (next) setDraft(draftOf(rule));
    setOpen(next);
  };

  const submit = () => {
    const input = inputOf(draft);

    if (rule) update.mutate({ id: rule.id, rule: input });
    else create.mutate(input);
  };

  return (
    <Dialog open={open} onOpenChange={change}>
      <Dialog.Trigger render={button}>{children}</Dialog.Trigger>
      <Dialog.Content className="sm:max-w-2xl">
        <Dialog.HeaderCombined
          title={rule ? t('edit', 'Edit product rule') : t('new', 'New product rule')}
          description={t(
            'dialog-description',
            'Products it lists, and those in its categories and below them, except the ones left out.',
          )}
        />
        <RuleFields configs={configs} draft={draft} onChange={setDraft} />
        <Dialog.Footer>
          <Button variant="outline" onClick={() => change(false)} disabled={pending}>
            {t('cancel', 'Cancel')}
          </Button>
          <Button disabled={pending || !draft.title.trim() || !covers} onClick={submit}>
            {pending && <Spinner size="sm" />}
            {t('save', 'Save rule')}
          </Button>
        </Dialog.Footer>
      </Dialog.Content>
    </Dialog>
  );
};

/** What a rule sets: a tax type and code, or a city tax percent. */
const useTaxText = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt' });

  return (rule: EbarimtProductRule) =>
    rule.kind === 'ctax'
      ? t('product-rules.city-tax', 'City tax {{percent}}%', { percent: rule.taxPercent ?? 0 })
      : [rule.taxType && t(`tax-type.${rule.taxType}`, TAX_LABELS[rule.taxType]), rule.taxCode]
          .filter(Boolean)
          .join(' · ');
};

/** What a rule covers, what it leaves out and the configs it is for. */
const useCoverText = (configs: EbarimtSettings[]) => {
  const { t } = useTranslation('settings', { keyPrefix: KEY_PREFIX });

  return (rule: EbarimtProductRule) => {
    const names = configs
      .filter((config) => rule.settingsIds.includes(config.id))
      .map((config) => config.name);

    const excluded = rule.excludeProductIds.length + rule.excludeCategoryIds.length;

    return [
      t('product-count', {
        count: rule.productIds.length,
        defaultValue_one: '{{count}} product',
        defaultValue_other: '{{count}} products',
      }),
      t('category-count', {
        count: rule.categoryIds.length,
        defaultValue_one: '{{count}} category',
        defaultValue_other: '{{count}} categories',
      }),
      ...(excluded ? [t('excluded-count', '{{count}} left out', { count: excluded })] : []),
      names.length ? names.join(', ') : t('every-config', 'Every config'),
    ].join(' · ');
  };
};

const RuleRow = ({ rule, configs }: { rule: EbarimtProductRule; configs: EbarimtSettings[] }) => {
  const { t } = useTranslation('settings', { keyPrefix: KEY_PREFIX });
  const taxText = useTaxText();
  const coverText = useCoverText(configs);

  const remove = useMutation(
    orpc.ebarimt.removeProductRule.mutationOptions(
      useRulesSaved(t('remove-failed', 'Could not remove the rule')),
    ),
  );

  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1 space-y-0.5">
        <span className="flex items-center gap-2 text-sm font-medium">
          {rule.title}
          <Badge variant="secondary">{taxText(rule)}</Badge>
        </span>
        <span className="block truncate text-xs text-muted-foreground">{coverText(rule)}</span>
      </div>
      <RuleDialog
        rule={rule}
        configs={configs}
        button={<Button size="icon" variant="ghost" aria-label={t('edit', 'Edit product rule')} />}
      >
        <IconPencil />
      </RuleDialog>
      <RemoveButton
        label={t('remove', 'Remove rule')}
        confirmMessage={t('remove-confirm', 'Remove {{title}}?', { title: rule.title })}
        pending={remove.isPending}
        onRemove={() => remove.mutate({ id: rule.id })}
      />
    </li>
  );
};

/**
 * The organisation's product rules: products taxed otherwise than their config, VAT-free, at
 * 0%, left off, or with a city tax of their own. The oldest matching rule of each kind wins.
 */
export const EbarimtProductRules = ({ configs }: { configs: EbarimtSettings[] }) => {
  const { t } = useTranslation('settings', { keyPrefix: KEY_PREFIX });

  return (
    <EbarimtListTab<EbarimtProductRule>
      help={t(
        'help',
        'Tax some products otherwise than their config: VAT-free, at 0%, left off the receipt, or with a city tax of their own. When two rules cover a product, the older one wins.',
      )}
      add={
        <RuleDialog rule={null} configs={configs} button={<Button size="sm" />}>
          <IconPlus />
          {t('add', 'Add rule')}
        </RuleDialog>
      }
      empty={t('empty', 'No rules: every product is taxed as its config says.')}
      query={useQuery(orpc.ebarimt.productRules.queryOptions())}
    >
      {(rules) => rules.map((rule) => <RuleRow key={rule.id} rule={rule} configs={configs} />)}
    </EbarimtListTab>
  );
};
