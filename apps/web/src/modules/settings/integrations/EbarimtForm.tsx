import type { EbarimtSettings } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { EBARIMT_TAXPAYER_URL } from '@erxes/core-contract/values';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Checkbox, Input, InputGroup, Label, Spinner, useToast } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EbarimtPointsAs } from './EbarimtPointsAs';
import { FormSection } from './FormSection';

const BUSINESS_FIELDS = [
  { key: 'companyName', label: 'Company name', placeholder: '' },
  { key: 'merchantTin', label: 'Merchant tax number (TIN)', placeholder: '11–14 digits' },
  { key: 'districtCode', label: 'District code', placeholder: '4 digits' },
  { key: 'posNo', label: 'POS number', placeholder: '' },
  { key: 'branchNo', label: 'Branch number', placeholder: '' },
  { key: 'classificationCode', label: 'Product classification code', placeholder: '' },
] as const;

/** Each tax: whether lines carry it, and at what percent (0 % is a rate, not none). */
const TAXES = [
  { flag: 'hasVat', key: 'vatPercent', label: 'VAT', placeholder: '10' },
  { flag: 'hasCityTax', key: 'cityTaxPercent', label: 'City tax', placeholder: '1' },
] as const;

type TextKey =
  | 'name'
  | 'posApiUrl'
  | 'taxpayerUrl'
  | (typeof BUSINESS_FIELDS)[number]['key']
  | (typeof TAXES)[number]['key'];

const draftOf = (saved: EbarimtSettings | null) => ({
  flags: { hasVat: saved?.hasVat ?? true, hasCityTax: saved?.hasCityTax ?? false },
  text: {
    name: saved?.name ?? '',
    posApiUrl: saved?.posApiUrl ?? '',
    taxpayerUrl: saved?.taxpayerUrl ?? EBARIMT_TAXPAYER_URL,
    companyName: saved?.companyName ?? '',
    merchantTin: saved?.merchantTin ?? '',
    districtCode: saved?.districtCode ?? '',
    posNo: saved?.posNo ?? '',
    branchNo: saved?.branchNo ?? '',
    classificationCode: saved?.classificationCode ?? '',
    vatPercent: String(saved?.vatPercent ?? 10),
    cityTaxPercent: String(saved?.cityTaxPercent ?? 0),
  } satisfies Record<TextKey, string>,
  pointsAs: saved?.pointsAs ?? 'payment',
});

type Draft = ReturnType<typeof draftOf>;

/** Asks the PosAPI at the typed address for its state. */
const TestConnection = ({ posApiUrl }: { posApiUrl: string }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt' });
  const { toast } = useToast();

  const test = useMutation(
    orpc.ebarimt.testConnection.mutationOptions({
      onSuccess: (result) =>
        toast(
          result.ok
            ? { title: t('test-ok', 'PosAPI answered') }
            : {
                variant: 'destructive',
                title: t('test-failed', 'PosAPI did not answer'),
                description: result.error ?? undefined,
              },
        ),
      onError: (error) =>
        toast({
          variant: 'destructive',
          title: t('test-failed', 'PosAPI did not answer'),
          description: messageOf(error),
        }),
    }),
  );

  return (
    <Button
      variant="secondary"
      size="sm"
      disabled={!posApiUrl || test.isPending}
      onClick={() => test.mutate({ posApiUrl })}
    >
      {test.isPending ? <Spinner size="sm" /> : t('test', 'Test connection')}
    </Button>
  );
};

/** Toasts what a save did, and refreshes the configs and the Integrations page. */
const useConfigSaved = (onSaved?: (config: EbarimtSettings) => void) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt' });
  const { toast } = useToast();
  const client = useQueryClient();

  return {
    onSuccess: (config: EbarimtSettings) => {
      void client.invalidateQueries({ queryKey: orpc.ebarimt.key() });
      void client.invalidateQueries({ queryKey: orpc.integrations.list.key() });
      toast({ title: t('saved', 'eBarimt settings saved') });
      onSaved?.(config);
    },
    onError: (error: unknown) =>
      toast({
        variant: 'destructive',
        title: t('save-failed', 'Could not save'),
        description: messageOf(error),
      }),
  };
};

/** What the form sends, numbers parsed. */
const inputOf = (draft: Draft) => ({
  ...draft.text,
  ...draft.flags,
  vatPercent: Number(draft.text.vatPercent || 0),
  cityTaxPercent: Number(draft.text.cityTaxPercent || 0),
  pointsAs: draft.pointsAs,
});

/** A tax on one line: checked, every line carries it at the percent beside it. */
const TaxRate = ({
  label,
  on,
  percent,
  placeholder,
  onToggle,
  onPercent,
}: {
  label: string;
  on: boolean;
  percent: string;
  placeholder: string;
  onToggle: (on: boolean) => void;
  onPercent: (value: string) => void;
}) => {
  const id = useId();

  return (
    <div className="flex items-center gap-3">
      <Checkbox id={id} checked={on} onCheckedChange={(checked) => onToggle(checked)} />
      <Label htmlFor={id} variant="plain" className="min-w-24">
        {label}
      </Label>
      <InputGroup className="w-28">
        <InputGroup.Input
          aria-label={`${label} %`}
          inputMode="decimal"
          value={percent}
          placeholder={placeholder}
          disabled={!on}
          onChange={(event) => onPercent(event.target.value)}
        />
        <InputGroup.Addon align="end">%</InputGroup.Addon>
      </InputGroup>
    </div>
  );
};

/** The form's groups: connection, business and taxes. */
const FormSections = ({
  draft,
  onChange: setDraft,
}: {
  draft: Draft;
  onChange: (draft: Draft) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt' });
  const id = useId();
  const { text } = draft;

  const field = (key: TextKey, label: string, placeholder: string) => (
    <div key={key} className="space-y-1.5">
      <Label htmlFor={`${id}-${key}`}>{t(`field.${key}`, label)}</Label>
      <Input
        id={`${id}-${key}`}
        value={text[key]}
        placeholder={placeholder}
        inputMode={key.endsWith('Percent') ? 'decimal' : undefined}
        onChange={(event) => setDraft({ ...draft, text: { ...text, [key]: event.target.value } })}
      />
    </div>
  );

  return (
    <>
      <FormSection
        title={t('section.connection', 'Connection')}
        description={t(
          'form-description',
          'Receipts go to your PosAPI 3.0, which reports them to the tax office.',
        )}
      >
        {field('name', 'Name', 'Main shop')}
        {field('posApiUrl', 'PosAPI address', 'https://posapi.example.mn')}
        <TestConnection posApiUrl={text.posApiUrl} />
        <div className="space-y-1.5">
          {field('taxpayerUrl', 'Taxpayer lookup address', EBARIMT_TAXPAYER_URL)}
          <p className="text-muted-foreground text-xs">
            {t(
              'taxpayer-url-help',
              'Where a company buyer’s registration number is checked and its name found.',
            )}
          </p>
        </div>
      </FormSection>
      <FormSection
        title={t('section.business', 'Business')}
        description={t('section.business-description', 'As registered with the tax office.')}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {BUSINESS_FIELDS.map(({ key, label, placeholder }) => field(key, label, placeholder))}
        </div>
      </FormSection>
      <FormSection
        title={t('section.taxes', 'Taxes')}
        description={t(
          'section.taxes-description',
          'The rates every line takes; Product rules tax some products otherwise.',
        )}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {TAXES.map((tax) => (
            <TaxRate
              key={tax.key}
              label={t(`field.${tax.flag}`, tax.label)}
              on={draft.flags[tax.flag]}
              percent={text[tax.key]}
              placeholder={tax.placeholder}
              onToggle={(on) => setDraft({ ...draft, flags: { ...draft.flags, [tax.flag]: on } })}
              onPercent={(value) => setDraft({ ...draft, text: { ...text, [tax.key]: value } })}
            />
          ))}
        </div>
        <EbarimtPointsAs
          value={draft.pointsAs}
          onChange={(pointsAs) => setDraft({ ...draft, pointsAs })}
        />
      </FormSection>
    </>
  );
};

/** Adds a config, or changes `saved`; the draft starts from it. */
export const EbarimtForm = ({
  saved,
  onSaved,
}: {
  saved: EbarimtSettings | null;
  onSaved?: (config: EbarimtSettings) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt' });
  const [draft, setDraft] = useState(() => draftOf(saved));
  const saveOptions = useConfigSaved(onSaved);
  const create = useMutation(orpc.ebarimt.createConfig.mutationOptions(saveOptions));
  const update = useMutation(orpc.ebarimt.updateConfig.mutationOptions(saveOptions));
  const pending = create.isPending || update.isPending;
  const { text } = draft;

  const incomplete =
    !text.name ||
    !text.posApiUrl ||
    !text.taxpayerUrl ||
    !text.companyName ||
    !text.merchantTin ||
    !text.districtCode;

  const submit = () => {
    const input = inputOf(draft);

    if (saved) update.mutate({ ...input, id: saved.id, status: saved.status });
    else create.mutate(input);
  };

  return (
    <div className="space-y-6">
      <FormSections draft={draft} onChange={setDraft} />
      <div className="flex justify-end">
        <Button disabled={pending || incomplete} onClick={submit}>
          {pending ? (
            <Spinner size="sm" />
          ) : saved ? (
            t('save', 'Save changes')
          ) : (
            t('create', 'Save config')
          )}
        </Button>
      </div>
    </div>
  );
};
