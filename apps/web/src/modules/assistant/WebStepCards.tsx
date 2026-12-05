import { IconAlertTriangle, IconClock, IconScissors } from '@tabler/icons-react';
import { Badge, Button } from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { domainOf } from './stepLabels';
import type { Step } from './transcriptRows';

const SHOWN = 4;

const SearchResult = z.object({ title: z.string(), url: z.string(), snippet: z.string() });

type Result = Omit<z.infer<typeof SearchResult>, 'url'> & { url: URL };

const SearchOutput = z.object({ ok: z.literal(true), results: z.array(SearchResult) });

const PageOutput = z.object({
  ok: z.literal(true),
  url: z.string(),
  title: z.string(),
  description: z.string().nullish(),
  siteName: z.string().nullish(),
  image: z.string().nullish(),
  favicon: z.string().nullish(),
  published: z.string().nullish(),
  ttr: z.number().nullish(),
  truncated: z.boolean(),
});

const webHref = (url: string | null | undefined) => {
  const parsed = url ? URL.parse(url) : null;

  return parsed && /^https?:$/.test(parsed.protocol) ? parsed : null;
};

const ExternalLink = ({
  url,
  className,
  children,
}: {
  url: URL;
  className: string;
  children: ReactNode;
}) => (
  <a href={url.href} target="_blank" rel="noopener noreferrer" className={className}>
    {children}
  </a>
);

const Picture = ({ src, className }: { src: string | null | undefined; className: string }) => {
  const [broken, setBroken] = useState(false);
  const url = webHref(src);

  if (!url || broken) return null;

  return (
    <img
      src={url.href}
      alt=""
      referrerPolicy="no-referrer"
      loading="lazy"
      decoding="async"
      className={className}
      onError={() => setBroken(true)}
    />
  );
};

const readable = (part: string) => {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
};

const crumbsOf = (url: URL) =>
  url.pathname
    .split('/')
    .filter(Boolean)
    .map((part) => readable(part).replace(/[-_]+/g, ' '))
    .join(' › ');

const ResultCard = ({ title, url, snippet }: Result) => {
  const host = domainOf(url.href) ?? url.host;
  const crumbs = crumbsOf(url);

  return (
    <li className="step-reveal min-w-0">
      <ExternalLink
        url={url}
        className="flex h-full min-w-0 gap-2 rounded-md border bg-background p-2 transition-colors hover:bg-accent focus-visible:shadow-focus focus-visible:outline-none"
      >
        <span
          aria-hidden
          className="grid size-6 shrink-0 place-items-center rounded-sm bg-muted text-xs font-semibold text-muted-foreground uppercase"
        >
          {host.charAt(0)}
        </span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-xs text-muted-foreground">
            {host}
            {crumbs && <span> › {crumbs}</span>}
          </span>
          <span className="line-clamp-1 text-sm font-medium">{title || host}</span>
          {snippet && <span className="line-clamp-2 text-xs text-muted-foreground">{snippet}</span>}
        </span>
      </ExternalLink>
    </li>
  );
};

const SearchResults = ({ step }: { step: Step }) => {
  const { t } = useTranslation('assistant');
  const [all, setAll] = useState(false);

  const results = (SearchOutput.safeParse(step.output).data?.results ?? []).flatMap((result) => {
    const url = webHref(result.url);

    return url ? [{ ...result, url }] : [];
  });

  if (!results.length) {
    return <p className="text-xs text-muted-foreground">{t('web.no-results', 'No results')}</p>;
  }

  const shown = all ? results : results.slice(0, SHOWN);

  return (
    <div className="flex flex-col gap-1.5 @container">
      <p className="text-xs text-muted-foreground">
        {t('web.results', {
          count: results.length,
          defaultValue_one: '{{count}} result',
          defaultValue_other: '{{count}} results',
        })}
      </p>
      <ul className="grid gap-1.5 @md:grid-cols-2">
        {shown.map((result) => (
          <ResultCard key={result.url.href} {...result} />
        ))}
      </ul>
      {results.length > SHOWN && (
        <Button variant="ghost" size="xs" className="self-start" onClick={() => setAll(!all)}>
          {all
            ? t('web.show-less', 'Show less')
            : t('web.show-all', 'Show all {{count}}', { count: results.length })}
        </Button>
      )}
    </div>
  );
};

const PageCard = ({ step }: { step: Step }) => {
  const { t } = useTranslation('assistant');
  const page = PageOutput.safeParse(step.output).data;
  const url = webHref(page?.url ?? step.url);

  if (!page || !url) return null;

  const host = domainOf(url.href) ?? url.host;
  const minutes = page.ttr ? Math.max(1, Math.round(page.ttr / 60)) : null;

  return (
    <ExternalLink
      url={url}
      className="step-reveal flex min-w-0 overflow-hidden rounded-md border bg-background transition-colors hover:bg-accent focus-visible:shadow-focus focus-visible:outline-none"
    >
      <Picture src={page.image} className="w-24 shrink-0 border-r object-cover" />
      <span className="flex min-w-0 flex-1 flex-col gap-1 p-2.5">
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <Picture src={page.favicon} className="size-3.5 shrink-0 rounded-sm object-contain" />
          <span className="truncate">{page.siteName ?? host}</span>
        </span>
        <span className="line-clamp-2 text-sm font-medium">{page.title || host}</span>
        {page.description && (
          <span className="line-clamp-2 text-xs text-muted-foreground">{page.description}</span>
        )}
        {(minutes !== null || page.truncated) && (
          <span className="flex flex-wrap gap-1">
            {minutes !== null && (
              <Badge variant="muted" size="sm">
                <IconClock aria-hidden />
                {t('web.read-time', '{{minutes}} min read', { minutes })}
              </Badge>
            )}
            {page.truncated && (
              <Badge variant="muted" size="sm">
                <IconScissors aria-hidden />
                {t('web.truncated', 'Cut short')}
              </Badge>
            )}
          </span>
        )}
      </span>
    </ExternalLink>
  );
};

export const StepError = ({ step }: { step: Step }) =>
  step.error ? (
    <p className="flex items-start gap-1.5 text-xs text-destructive-text">
      <IconAlertTriangle aria-hidden className="mt-px size-3.5 shrink-0" />
      <span className="min-w-0 break-words">{step.error}</span>
    </p>
  ) : null;

export const isWebStep = (step: Step) =>
  step.status === 'done' && (step.tool === 'webSearch' || step.tool === 'readWebPage');

export const WebStepCard = ({ step }: { step: Step }) =>
  step.tool === 'webSearch' ? <SearchResults step={step} /> : <PageCard step={step} />;
