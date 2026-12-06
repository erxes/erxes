import { paths } from '~/lib/paths';
import type { LeadReport } from '@erxes/core-contract';
import { IconChartFunnel, IconChartPie, type TablerIcon } from '@tabler/icons-react';
import {
  AppLayout,
  cn,
  PageContainer,
  ScrollArea,
  Select,
  Sidebar,
  Skeleton,
  Spinner,
  Tooltip,
  PageHeader,
  AppBreadcrumb,
} from 'erxes-ui';
import { useQueryState } from 'nuqs';
import { type ElementType, type ReactNode, Suspense } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { messageOf } from '@erxes/core-contract/client';
import { NotFoundPage } from '~/modules/app/NotFoundPage';
import { useCan } from '~/modules/auth/session';
import { PluginBoundary } from '~/modules/plugins/PluginBoundary';
import { pluginName, usePluginText } from '~/modules/plugins/pluginText';
import { usePlugins } from '~/modules/plugins/usePlugins';
import { type OpenableReport, pluginReportsOf, reportsByPlugin } from './pluginReports';
import {
  LeadOwners,
  LeadReasons,
  LeadSources,
  LeadStageFunnel,
  LeadSummary,
  REPORT_RANGES,
  useLeadReportFor,
} from './leads/leadReportParts';
import { useLeadsT } from '~/modules/leads/i18n';

const Waiting = () => (
  <div className="flex h-full items-center justify-center">
    <Spinner />
  </div>
);

/** Opens the first report the member may see, once plugins have loaded. */
const FirstReport = ({ to, loading }: { to: string | undefined; loading: boolean }) => {
  if (to) return <Navigate to={to} replace />;

  return loading ? <Waiting /> : <NotFoundPage />;
};

/** Core's reports, for members who may view contacts. */
const REPORTS: { to: string; label: string; icon: TablerIcon }[] = [
  { to: paths.reports.leads, label: 'report.leads', icon: IconChartFunnel },
];

const ReportLink = ({
  to,
  label,
  icon: Icon,
}: {
  to: string;
  label: string;
  icon: ElementType;
}) => {
  const { pathname } = useLocation();

  return (
    <Sidebar.MenuItem>
      <Sidebar.MenuButton isActive={pathname.startsWith(to)} render={<Link to={to} />}>
        <Icon />
        <span>{label}</span>
      </Sidebar.MenuButton>
    </Sidebar.MenuItem>
  );
};

/** Core's reports, then each plugin's under its name. */
const ReportsNavigation = ({ core, plugins }: { core: boolean; plugins: OpenableReport[] }) => {
  const t = useLeadsT();
  const text = usePluginText();

  return (
    <>
      {core && (
        <Sidebar.Group variant="flush">
          <Sidebar.GroupContent>
            <Sidebar.Menu>
              {REPORTS.map(({ to, label, icon }) => (
                <ReportLink key={to} to={to} label={t(label)} icon={icon} />
              ))}
            </Sidebar.Menu>
          </Sidebar.GroupContent>
        </Sidebar.Group>
      )}
      {reportsByPlugin(plugins).map(([name, reports]) => (
        <Sidebar.Group key={name} variant="compact">
          <Sidebar.GroupLabel>{pluginName(text, name)}</Sidebar.GroupLabel>
          <Sidebar.GroupContent>
            <Sidebar.Menu>
              {reports.map(({ report, path }) => (
                <ReportLink
                  key={path}
                  to={path}
                  label={text(name, report.title)}
                  icon={report.icon}
                />
              ))}
            </Sidebar.Menu>
          </Sidebar.GroupContent>
        </Sidebar.Group>
      ))}
    </>
  );
};

/** A plugin's report, with the trail Reports › the plugin; an unknown one is not found. */
const PluginReportPage = ({
  reports,
  loading,
}: {
  reports: OpenableReport[];
  loading: boolean;
}) => {
  const params = useParams();
  const t = useLeadsT();
  const text = usePluginText();

  const found = reports.find(
    ({ plugin, report }) => plugin.config.name === params.plugin && report.name === params.report,
  );

  if (!found) return loading ? <Waiting /> : <NotFoundPage />;

  const { plugin, report, path } = found;
  const Report = report.component;

  const crumbs = [
    { label: t('report.reports'), to: paths.reports.list, icon: IconChartPie },
    { label: pluginName(text, plugin.config.name), to: path },
  ];

  return (
    <PluginBoundary name={plugin.config.name} resetKey={path}>
      <Suspense fallback={<Waiting />}>
        <Report crumbs={crumbs} />
      </Suspense>
    </PluginBoundary>
  );
};

const ReportSection = ({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) => (
  <section className={cn('flex flex-col gap-3 rounded-lg border bg-background p-4', className)}>
    <div>
      <h2 className="text-sm font-semibold">{title}</h2>
      {description && <p className="text-xs text-muted-foreground">{description}</p>}
    </div>
    {children}
  </section>
);

/** A header select's trigger shows only its value, so it carries its label as a name and a tooltip. */
const LabelledTrigger = ({ label, className }: { label: string; className: string }) => (
  <Tooltip>
    <Tooltip.Trigger
      delay={300}
      render={<Select.Trigger aria-label={label} className={cn('h-8', className)} />}
    >
      <Select.Value />
    </Tooltip.Trigger>
    <Tooltip.Content>{label}</Tooltip.Content>
  </Tooltip>
);

/** The summary, then stages, sources, owners and reasons for losing. */
const LeadReportSections = ({ report }: { report: LeadReport }) => {
  const t = useLeadsT();

  return (
    <>
      <LeadSummary report={report} />
      <ReportSection title={t('report.stages')} description={t('report.stages-description')}>
        <LeadStageFunnel report={report} />
      </ReportSection>
      <div className="grid gap-4 md:grid-cols-2">
        <ReportSection title={t('report.sources')} description={t('report.sources-description')}>
          <LeadSources report={report} />
        </ReportSection>
        <ReportSection title={t('report.owners')} description={t('report.owners-description')}>
          <LeadOwners report={report} />
        </ReportSection>
      </div>
      <ReportSection title={t('report.lost')} description={t('report.lost-description')}>
        <LeadReasons report={report} />
      </ReportSection>
    </>
  );
};

/**
 * Reports › Leads: how many leads came, how many became customers, how long
 * it took, where good ones come from, who converts them, why others were lost.
 * People or companies (`?kind=companies`), over a period (`?days=`).
 */
export const LeadsReportPage = ({ inContacts = false }: { inContacts?: boolean }) => {
  const t = useLeadsT();
  const [kind, setKind] = useQueryState('kind');
  const [daysParam, setDays] = useQueryState('days');
  const recordType = kind === 'companies' ? 'company' : 'customer';
  const days = REPORT_RANGES.find((range) => range === daysParam) ?? '30';
  const { data: report, error, isPending } = useLeadReportFor(recordType, Number(days));

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={
              inContacts
                ? [
                    {
                      label: t('report.leads'),
                      to: paths.contacts.leads,
                      icon: IconChartFunnel,
                    },
                    { label: t('insights'), to: paths.contacts.insights },
                  ]
                : [
                    {
                      label: t('report.reports'),
                      to: paths.reports.list,
                      icon: IconChartFunnel,
                    },
                    { label: t('report.leads'), to: paths.reports.leads },
                  ]
            }
          />
        </PageHeader.Start>
        <PageHeader.End>
          <Select
            value={recordType}
            onValueChange={(next) => void setKind(next === 'company' ? 'companies' : null)}
          >
            <LabelledTrigger label={t('report.kind-label')} className="w-32" />
            <Select.Content>
              <Select.Item value="customer">{t('people')}</Select.Item>
              <Select.Item value="company">{t('companies')}</Select.Item>
            </Select.Content>
          </Select>
          <Select value={days} onValueChange={(next) => void setDays(next === '30' ? null : next)}>
            <LabelledTrigger label={t('report.period-label')} className="w-40" />
            <Select.Content>
              {REPORT_RANGES.map((range) => (
                <Select.Item key={range} value={range}>
                  {t(`report.ranges.${range}`)}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </PageHeader.End>
      </PageHeader>
      <ScrollArea className="flex-1">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4">
          {error && <p className="text-sm text-destructive-text">{messageOf(error)}</p>}
          {isPending || !report ? (
            <Skeleton className="h-96" />
          ) : (
            <LeadReportSections report={report} />
          )}
        </div>
      </ScrollArea>
    </PageContainer>
  );
};

/** The Reports app, mounted at `reports/*`: one place for every module's reports. */
export const ReportsRoutes = () => {
  const t = useLeadsT();
  const can = useCan();
  const { plugins, loading } = usePlugins();
  const core = can('contacts.view');
  const reports = pluginReportsOf(plugins, can);
  const first = core ? paths.reports.leads : reports[0]?.path;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
      <AppLayout
        id="reports"
        title={t('report.reports')}
        sidebar={<ReportsNavigation core={core} plugins={reports} />}
      >
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <Routes>
            <Route index element={<FirstReport to={first} loading={loading} />} />
            <Route path="leads" element={core ? <LeadsReportPage /> : <NotFoundPage />} />
            <Route
              path=":plugin/:report"
              element={<PluginReportPage reports={reports} loading={loading} />}
            />
            <Route path="*" element={<Navigate to={paths.reports.list} replace />} />
          </Routes>
        </div>
      </AppLayout>
    </div>
  );
};
