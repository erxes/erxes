import {
  IconChevronDown,
  IconFileSpreadsheet,
  IconMinus,
  IconPercentage,
  IconPlus,
  IconPrinter,
  IconX,
} from '@tabler/icons-react';
import { useAtom } from 'jotai';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { Button } from 'erxes-ui/components/button';
import { Checkbox } from 'erxes-ui/components/checkbox';
import { Input } from 'erxes-ui/components/input';
import { Label } from 'erxes-ui/components/label';
import { Popover } from 'erxes-ui/components/popover';
import { ScrollArea } from 'erxes-ui/components/scroll-area';
import { Separator } from 'erxes-ui/components/separator';
import { toast } from 'erxes-ui/hooks/use-toast';
import { stored } from 'erxes-ui/lib/stored';
import { cn } from 'erxes-ui/lib/utils';
import { errorMessage } from 'erxes-ui/utils/file-storage';
import { PageContainer } from 'erxes-ui/modules/layout/components/Page';

/** How a member prints reports, kept in this browser. */
const printSettingsState = stored({
  key: 'erxes:ui:report-print',
  schema: z.object({ printsize: z.number(), showTableLayoutOnEveryPage: z.boolean() }),
  initial: { printsize: 100, showTableLayoutOnEveryPage: true },
});

const MIN_PRINTSIZE = 60;
const MAX_PRINTSIZE = 160;

/** 100% prints at 12px; each 10% step is a pixel. */
const fontSizeOf = (printsize: number) => `${12 - (100 - printsize) / 10}px`;

/** The print size, a step at a time, between 60% and 160%. */
const PrintSize = () => {
  const { t } = useTranslation('ui', { keyPrefix: 'report' });
  const [settings, setSettings] = useAtom(printSettingsState);

  const change = (printsize: number) => {
    if (printsize < MIN_PRINTSIZE || printsize > MAX_PRINTSIZE) return;

    setSettings({ ...settings, printsize });
  };

  return (
    <div className="flex items-center gap-3">
      <Button
        variant="secondary"
        size="icon"
        aria-label={t('smaller', 'Smaller')}
        onClick={() => change(settings.printsize - 10)}
      >
        <IconMinus />
      </Button>
      <div className="relative">
        <Input
          readOnly
          aria-label={t('print-size', 'Print size')}
          className="w-20 pr-8 text-center"
          value={settings.printsize}
        />
        <span className="pointer-events-none absolute right-0.5 top-0.5 flex size-6 items-center justify-center text-muted-foreground [&>svg]:size-4">
          <IconPercentage />
        </span>
      </div>
      <Button
        variant="secondary"
        size="icon"
        aria-label={t('larger', 'Larger')}
        onClick={() => change(settings.printsize + 10)}
      >
        <IconPlus />
      </Button>
    </div>
  );
};

/** Print, and the print settings beside it. */
const PrintButton = () => {
  const { t } = useTranslation('ui', { keyPrefix: 'report' });
  const [settings, setSettings] = useAtom(printSettingsState);

  return (
    <div className="inline-flex rounded shadow-sm">
      <Button onClick={() => window.print()} variant="ghost">
        <IconPrinter />
        {t('print', 'Print')}
      </Button>
      <Separator orientation="vertical" className="h-7" />
      <Popover>
        <Popover.Trigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('print-settings', 'Print settings')}
            />
          }
        >
          <IconChevronDown />
        </Popover.Trigger>
        <Popover.Content>
          <span className="text-sm font-medium">{t('print-settings', 'Print settings')}</span>
          <div className="flex flex-col gap-2 pb-2 pt-4">
            <span className="text-sm font-medium">{t('table', 'Table')}</span>
            <div className="flex items-center gap-2">
              <Checkbox
                id="show-table-header-on-every-page"
                checked={settings.showTableLayoutOnEveryPage}
                onCheckedChange={(checked) =>
                  setSettings({ ...settings, showTableLayoutOnEveryPage: checked })
                }
              />
              <Label variant="peer" htmlFor="show-table-header-on-every-page">
                {t('every-page', 'Show table layout on every page')}
              </Label>
            </div>
          </div>
        </Popover.Content>
      </Popover>
    </div>
  );
};

/** Export to Excel, busy until the export settles; a failed export says why. */
const ExportButton = ({ onExport }: { onExport: () => Promise<void> | void }) => {
  const { t } = useTranslation('ui', { keyPrefix: 'report' });
  const [exporting, setExporting] = useState(false);

  const run = async () => {
    setExporting(true);

    try {
      await onExport();
    } catch (error) {
      toast({
        title: t('not-exported', 'Not exported'),
        description: errorMessage(error, t('export-failed', 'The export failed.')),
        variant: 'destructive',
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <Button variant="outline" disabled={exporting} onClick={() => void run()}>
      <IconFileSpreadsheet />
      {t('export-excel', 'Export to excel')}
    </Button>
  );
};

/**
 * Closes the report's tab. A browser keeps a tab open that no script opened (a pasted address,
 * or any tab in Firefox): then the report goes back, or to its app when there is no back.
 */
const closeReport = () => {
  window.close();

  if (window.closed) return;

  if (window.history.length > 1) window.history.back();
  else window.location.assign(`/${window.location.pathname.split('/')[1] ?? ''}`);
};

/**
 * A printable report page, opened in its own tab at the app's print address
 * (`/<app>/print/...`, which prints without core's frame): a toolbar to zoom, export, print and
 * close the tab, then the sheet. The sheet's text follows the print size, which `ReportTable`
 * scales with. `title` names the toolbar, Export to Excel shows with `onExport`, and a
 * `landscape` report prints on A4 landscape.
 */
export const ReportPageContainer = ({
  children,
  title,
  onExport,
  orientation = 'portrait',
}: {
  children: ReactNode;
  title?: ReactNode;
  onExport?: () => Promise<void> | void;
  orientation?: 'portrait' | 'landscape';
}) => {
  const { t } = useTranslation('ui', { keyPrefix: 'report' });
  const [{ printsize, showTableLayoutOnEveryPage }] = useAtom(printSettingsState);

  return (
    // The paper's orientation sits on the outer box: a box inside the scrolling sheet can't
    // choose the printed page.
    <PageContainer
      className={cn(
        'h-full print:block print:h-auto',
        orientation === 'landscape' && 'print-landscape',
      )}
    >
      <header className="styled-scroll box-border flex h-10 shrink-0 items-center justify-between gap-8 overflow-auto bg-sidebar px-3 print:hidden">
        <span className="truncate px-3 text-sm font-medium">{title ?? t('report', 'Report')}</span>
        <PrintSize />
        <div className="flex items-center gap-3">
          {onExport && <ExportButton onExport={onExport} />}
          <PrintButton />
          <Button variant="ghost" onClick={closeReport}>
            <IconX />
            {t('close', 'Close')}
          </Button>
        </div>
      </header>
      <Separator />
      <ScrollArea className="flex-auto bg-sidebar">
        <div className="p-4 print:p-0">
          <div
            className={cn(
              '[&_td]:break-inside-avoid [&_tr]:break-inside-avoid mx-auto bg-background p-8 pl-15 text-(length:--report-font-size) shadow-sm print:shadow-none',
              orientation === 'landscape' ? 'max-w-7xl' : 'max-w-5xl',
              !showTableLayoutOnEveryPage && 'print:[&_thead]:table-row-group',
            )}
            style={{ '--report-font-size': fontSizeOf(printsize) }}
          >
            {children}
          </div>
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
