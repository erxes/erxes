import { labelFits, type ProductLabelSettings } from '@erxes/core-contract';
import { IconBarcode, IconPrinter } from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Button,
  Input,
  Label,
  PageContainer,
  PageHeader,
  printHtml,
  ScrollArea,
  Spinner,
  Switch,
  useMoney,
} from 'erxes-ui';
import { useId, useState } from 'react';
import { QueryState } from '~/components/QueryState';
import { paths } from '~/lib/paths';
import { useSession } from '~/modules/auth/session';
import { FormSection } from '~/modules/settings/integrations/FormSection';
import { useLabelsT } from './i18n';
import { PaperField, SizeField, StyleField } from './LabelFields';
import { labelPage, type PrintedLabel, stickersOf } from './labelPage';
import { LabelPreview } from './LabelPreview';
import { useLabelSettings, useSaveLabelSettings } from './useLabelSettings';

/** A grey picture for the sample label. */
const SAMPLE_IMAGE =
  'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"%3E%3Crect width="24" height="24" rx="2" fill="%23ddd"/%3E%3Cpath d="M4 18l5-7 4 5 3-3 4 5z" fill="%23999"/%3E%3Ccircle cx="16" cy="8" r="2" fill="%23999"/%3E%3C/svg%3E';

type Measure = {
  [K in keyof ProductLabelSettings]: ProductLabelSettings[K] extends number ? K : never;
}[keyof ProductLabelSettings];

const MeasureField = ({
  label,
  value,
  min,
  max,
  scale = 2,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  scale?: number;
  onChange: (value: number) => void;
}) => {
  const id = useId();

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input.Number
        id={id}
        value={value}
        min={min}
        max={max}
        scale={scale}
        onChange={(next) => onChange(next || 0)}
      />
    </div>
  );
};

const useMeasures = (paper: ProductLabelSettings['paper']) => {
  const t = useLabelsT();

  const roll: { key: Measure; label: string; min: number; max: number; scale?: number }[] = [
    { key: 'widthMm', label: t('settings.width'), min: 15, max: 200 },
    { key: 'heightMm', label: t('settings.height'), min: 10, max: 300 },
  ];

  const sheet: typeof roll = [
    { key: 'sheetColumns', label: t('settings.columns'), min: 1, max: 30, scale: 0 },
    { key: 'sheetRows', label: t('settings.rows'), min: 1, max: 30, scale: 0 },
    { key: 'sheetMarginTopMm', label: t('settings.margin-top'), min: 0, max: 100 },
    { key: 'sheetMarginSideMm', label: t('settings.margin-side'), min: 0, max: 100 },
    { key: 'sheetColumnGapMm', label: t('settings.gap-column'), min: 0, max: 50 },
    { key: 'sheetRowGapMm', label: t('settings.gap-row'), min: 0, max: 50 },
  ];

  return paper === 'roll' ? roll : sheet;
};

/** The label the settings are previewed and tested with: a sheet full of them, or one. */
const useSample = (settings: ProductLabelSettings): PrintedLabel[] => {
  const t = useLabelsT();
  const money = useMoney();
  const { organization } = useSession();

  return [
    {
      name: t('settings.sample'),
      code: 'A-001',
      price: money(1_250_000, organization.currency),
      imageUrl: SAMPLE_IMAGE,
      barcode: '4006381333931',
      copies: settings.paper === 'sheet' ? stickersOf(settings) : 1,
    },
  ];
};

const TextFields = ({
  settings,
  onChange,
}: {
  settings: ProductLabelSettings;
  onChange: (change: Partial<ProductLabelSettings>) => void;
}) => {
  const t = useLabelsT();
  const id = useId();

  const texts = [
    { key: 'showName', label: t('settings.name') },
    { key: 'showPrice', label: t('settings.price') },
    { key: 'showCode', label: t('settings.code') },
  ] as const;

  return texts.map(({ key, label }) => (
    <div key={key} className="flex items-center justify-between">
      <Label htmlFor={`${id}-${key}`}>{label}</Label>
      <Switch
        id={`${id}-${key}`}
        checked={settings[key]}
        onCheckedChange={(checked) => onChange({ [key]: checked })}
      />
    </div>
  ));
};

const SettingsForm = ({ saved }: { saved: ProductLabelSettings }) => {
  const t = useLabelsT();
  const [draft, setDraft] = useState(saved);
  const save = useSaveLabelSettings();
  const measures = useMeasures(draft.paper);
  const sample = useSample(draft);
  // The sheet's measures are saved with a roll's too, so they always have to fit.
  const fits = labelFits(draft) && labelFits({ ...draft, paper: 'sheet' });
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  const change = (next: Partial<ProductLabelSettings>) =>
    setDraft((current) => ({ ...current, ...next }));

  return (
    <div className="grid gap-6 p-6 xl:grid-cols-5">
      {/* Nothing changes while it saves: what is saved replaces the form. */}
      <div inert={save.isPending} className="min-w-0 space-y-6 xl:col-span-3">
        <p className="text-sm text-muted-foreground">{t('settings.intro')}</p>
        <FormSection title={t('style')} description={t('settings.style-hint')}>
          <StyleField settings={draft} onChange={change} />
        </FormSection>
        <FormSection title={t('paper')} description={t('settings.paper-hint')}>
          <PaperField settings={draft} onChange={change} />
        </FormSection>
        <FormSection
          title={draft.paper === 'roll' ? t('size') : t('layout')}
          description={draft.paper === 'roll' ? t('settings.roll-hint') : t('settings.sheet-hint')}
        >
          <SizeField settings={draft} own={saved} onChange={change} />
          <div className="grid grid-cols-2 gap-3">
            {measures.map(({ key, ...measure }) => (
              <MeasureField
                key={key}
                {...measure}
                value={draft[key]}
                onChange={(value) => change({ [key]: value })}
              />
            ))}
          </div>
          {!fits && (
            <p role="alert" className="text-xs text-destructive-text">
              {t('does-not-fit')}
            </p>
          )}
        </FormSection>
        <FormSection title={t('settings.text')} description={t('settings.text-hint')}>
          <TextFields settings={draft} onChange={change} />
        </FormSection>
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="secondary"
            disabled={!dirty || save.isPending}
            onClick={() => setDraft(saved)}
          >
            {t('settings.discard')}
          </Button>
          <Button disabled={!dirty || !fits || save.isPending} onClick={() => save.mutate(draft)}>
            {save.isPending ? <Spinner size="sm" /> : t('settings.save')}
          </Button>
        </div>
      </div>
      <div className="min-w-0 space-y-2 xl:col-span-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-medium">{t('preview')}</h3>
          <Button
            variant="outline"
            size="sm"
            disabled={!fits}
            onClick={() => void printHtml(labelPage(sample, draft))}
          >
            <IconPrinter />
            {t('settings.test')}
          </Button>
        </div>
        {fits && <LabelPreview labels={sample} settings={draft} />}
      </div>
    </div>
  );
};

/** Products › Settings › Barcode labels: how product labels print, with a live preview. */
export const LabelSettingsPage = () => {
  const t = useLabelsT();
  const settings = useLabelSettings();

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('settings.title'), to: paths.products.labels, icon: IconBarcode }]}
          />
        </PageHeader.Start>
      </PageHeader>
      <ScrollArea className="min-h-0 flex-1">
        <QueryState query={settings}>
          {(saved) => <SettingsForm key={JSON.stringify(saved)} saved={saved} />}
        </QueryState>
      </ScrollArea>
    </PageContainer>
  );
};
