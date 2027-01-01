import { Navigate, Route, Routes } from 'react-router-dom';
import { PageSpinner } from '~/components/PageSpinner';
import { i18n } from '~/i18n';
import { lazyNamed } from '~/lib/lazyNamed';
import { paths } from '~/lib/paths';
import { ChatLink } from '~/modules/chat/ChatLink';
import { SectionLink } from '~/modules/chat/SectionLink';
import { pluginApps, pluginBasePath } from '~/modules/plugins/pluginConfig';
import { usePlugins } from '~/modules/plugins/usePlugins';
import { OnboardingGuard } from '~/modules/onboarding/OnboardingGuard';
import { MainLayout } from './MainLayout';
import { NotFoundPage } from './NotFoundPage';
import { StartRoute } from './StartRoute';

// Every page is its own chunk, fetched the first time it opens.
const HomePage = lazyNamed(() => import('~/modules/home/HomePage'), 'HomePage');

const ContactsRoutes = lazyNamed(
  () => import('~/modules/contacts/ContactsRoutes'),
  'ContactsRoutes',
);

const ProductsRoutes = lazyNamed(
  () => import('~/modules/products/ProductsRoutes'),
  'ProductsRoutes',
);

const AutomationsRoutes = lazyNamed(
  () => import('~/modules/automations/AutomationsRoutes'),
  'AutomationsRoutes',
);

const BroadcastsRoutes = lazyNamed(
  () => import('~/modules/broadcasts/BroadcastsRoutes'),
  'BroadcastsRoutes',
);

const ReportsRoutes = lazyNamed(() => import('~/modules/reports/ReportsRoutes'), 'ReportsRoutes');

const ObjectsRoutes = lazyNamed(
  () => import('~/modules/dataExtensions/records/ObjectsRoutes'),
  'ObjectsRoutes',
);

const ConnectAppPage = lazyNamed(() => import('~/modules/auth/ConnectAppPage'), 'ConnectAppPage');

// The settings pages' words load beside their code, so they never show untranslated.
const withSettingsWords = async <T,>(code: Promise<T>) => {
  const [loaded] = await Promise.all([code, i18n.loadNamespaces('settings')]);

  return loaded;
};

const SettingsRoutes = lazyNamed(
  () => withSettingsWords(import('~/modules/settings/SettingsRoutes')),
  'SettingsRoutes',
);

const AssistantPage = lazyNamed(() => import('~/modules/assistant/AssistantPage'), 'AssistantPage');

const AiTeamPage = lazyNamed(() => import('~/modules/home/AiTeamPage'), 'AiTeamPage');

const HomeShell = lazyNamed(() => import('~/modules/home/HomeShell'), 'HomeShell');

// An AI employee's pages open beside Home's rail; their words are among the settings'.
const NewAgentPage = lazyNamed(
  () => withSettingsWords(import('~/modules/settings/agents/NewAgentPage')),
  'NewAgentPage',
);

const AgentPage = lazyNamed(
  () => withSettingsWords(import('~/modules/settings/agents/AgentPage')),
  'AgentPage',
);

// Chat's words load beside its code, as they do for its panel.
const ChannelPage = lazyNamed(async () => {
  const [page] = await Promise.all([
    import('~/modules/chat/ChannelPage'),
    i18n.loadNamespaces('chat'),
  ]);

  return page;
}, 'ChannelPage');

const NotificationsPage = lazyNamed(
  () => import('~/modules/notifications/NotificationsPage'),
  'NotificationsPage',
);

const MainOnboardingPage = lazyNamed(
  () => import('~/modules/onboarding/MainOnboardingPage'),
  'MainOnboardingPage',
);

const PluginPage = lazyNamed(() => import('~/modules/plugins/PluginPage'), 'PluginPage');

/** Each plugin app's pages mount at its `/<path>/*` once the plugin's config has loaded. */
const PluginRoutes = () => {
  const { plugins, loading } = usePlugins();

  return (
    <Routes>
      {plugins.flatMap((plugin) =>
        pluginApps(plugin.config).map((app) => {
          const key = `${plugin.remote}/${app.name}`;

          return (
            <Route
              key={key}
              path={`${pluginBasePath(app.path)}/*`}
              element={<PluginPage key={key} plugin={plugin} module={app.name} />}
            />
          );
        }),
      )}
      <Route path="*" element={loading ? <PageSpinner /> : <NotFoundPage />} />
    </Routes>
  );
};

export const AppRoutes = () => (
  <Routes>
    {/* First sign-in steps, full screen. */}
    <Route path="welcome" element={<MainOnboardingPage />} />
    {/* An app asking to act as the member: full screen, before onboarding too. */}
    <Route path="connect" element={<ConnectAppPage />} />
    {/* The module's name, so the URL people guess goes there too. */}
    <Route path="onboarding" element={<Navigate to={paths.welcome} replace />} />
    <Route
      element={
        <OnboardingGuard>
          <MainLayout />
        </OnboardingGuard>
      }
    >
      <Route element={<HomeShell />}>
        <Route index element={<StartRoute home={<HomePage />} />} />
        <Route path="ai-team" element={<AiTeamPage />} />
        <Route path="ai-team/new" element={<NewAgentPage />} />
        <Route path="ai-team/:id" element={<AgentPage />} />
        <Route path="channels/:channelId" element={<ChannelPage />} />
        <Route path="assistant" element={<AssistantPage />} />
      </Route>
      <Route path="contacts/*" element={<ContactsRoutes notFound={<NotFoundPage />} />} />
      <Route path="products/*" element={<ProductsRoutes notFound={<NotFoundPage />} />} />
      <Route path="automations/*" element={<AutomationsRoutes />} />
      {/* Chat is a panel over every page; its links open it there. */}
      <Route path="chat/:channelId?" element={<ChatLink />} />
      <Route path="chat/section/:messageId/:sectionId" element={<SectionLink />} />
      <Route path="broadcasts/*" element={<BroadcastsRoutes />} />
      <Route path="reports/*" element={<ReportsRoutes />} />
      <Route path="objects/*" element={<ObjectsRoutes />} />
      <Route path="settings/*" element={<SettingsRoutes />} />
      <Route path="notifications" element={<NotificationsPage />} />
      <Route path="notifications/:source" element={<NotificationsPage />} />
      <Route path="*" element={<PluginRoutes />} />
    </Route>
  </Routes>
);
