import type { AssistantPage } from '@erxes/core-contract';
import { IconLayoutDashboard, IconX } from '@tabler/icons-react';
import { skipToken, useQuery } from '@tanstack/react-query';
import { IconTip } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { orpc } from '@erxes/core-contract/client';
import { paths } from '~/lib/paths';
import { appOfPath, SETTINGS_APP, useNavApps } from '~/modules/navigation/apps';
import { RecordIcon } from './RecordChip';
import { NEW_RECORD_ID } from '~/modules/side-panel/sidePanelPaths';
import { useSidePanel } from '~/modules/side-panel/useSidePanel';
import { pageOfPath, recordOfContentType } from './recordPages';

export const usePageContext = () => {
  const { pathname } = useLocation();
  const { record } = useSidePanel();
  const [hidden, setHidden] = useState<string | null>(null);
  const page = pathname === paths.assistant ? null : pageOfPath(pathname);
  const saved = record && record.contentId !== NEW_RECORD_ID ? record : null;
  const opened = saved && recordOfContentType(saved.contentType, saved.contentId);
  const shown = page && opened ? { ...page, record: opened } : page;
  const key = opened ? `${pathname}#${opened.id}` : pathname;

  return {
    page: shown && key !== hidden ? shown : null,
    hide: () => setHidden(key),
  };
};

const usePageLabel = (page: AssistantPage) => {
  const { t } = useTranslation('assistant');
  const apps = useNavApps();
  const record = useQuery(orpc.assistant.record.queryOptions({ input: page.record ?? skipToken }));

  if (record.data?.available) return record.data.label;

  if (page.path === '/') return t('page.home', 'Home');

  return appOfPath([...apps, SETTINGS_APP], page.path)?.label ?? page.path;
};

export const PageContextChip = ({
  page,
  onRemove,
}: {
  page: AssistantPage;
  onRemove: () => void;
}) => {
  const { t } = useTranslation('assistant');
  const label = usePageLabel(page);
  const remove = t('page.remove', "Don't send this page");

  return (
    <div className="flex min-w-0">
      <span
        className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-border/60 bg-muted/60 py-0.5 pr-1 pl-2.5 text-xs text-muted-foreground"
        title={page.path}
      >
        {page.record ? (
          <RecordIcon type={page.record.type} />
        ) : (
          <IconLayoutDashboard aria-hidden className="size-3.5 shrink-0" />
        )}
        <span className="shrink-0">{t('page.viewing', 'Viewing')}</span>
        <span className="truncate font-medium text-foreground">{label}</span>
        <IconTip label={remove}>
          <button
            type="button"
            aria-label={remove}
            onClick={onRemove}
            className="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-background hover:text-foreground focus-visible:shadow-focus"
          >
            <IconX aria-hidden className="size-3" />
          </button>
        </IconTip>
      </span>
    </div>
  );
};
