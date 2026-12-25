import { activitiesContract } from './activities';
import { agentsContract } from './agents';
import { pluginAgentsContract } from './pluginAgents';
import { assistantContract } from './assistant';
import { mcpServersContract } from './mcpServers';
import { assistantWorksContract } from './assistantWorks';
import { apiKeysContract } from './apiKeys';
import { automationsContract } from './automations';
import { broadcastsContract } from './broadcasts';
import { broadcastSchedulesContract } from './broadcastSchedules';
import { chatContract } from './chat';
import { chatBridgesContract } from './chatBridges';
import { chatCallsContract } from './chatCalls';
import { chatCategoriesContract } from './chatCategories';
import { chatMessagesContract } from './chatMessages';
import { suppressionsContract } from './suppressions';
import { auditContract } from './audit';
import { authContract } from './auth';
import { companiesContract } from './companies';
import { emailsContract } from './emails';
import { msdynamicsContract } from './msdynamics';
import { emailTemplatesContract } from './emailTemplates';
import { smsContract } from './sms';
import { eventsContract } from './events';
import { exchangeRatesContract } from './exchangeRates';
import { customersContract } from './customers';
import { dataFieldsContract, dataObjectsContract } from './dataExtensions';
import { dataChangesContract } from './dataChanges';
import { dataFieldGroupsContract } from './dataFieldGroups';
import { dataPluginsContract } from './dataPlugins';
import { dataRecordsContract, dataValuesContract } from './dataRecords';
import { favoritesContract } from './favorites';
import { customerAccountContract } from './customerAccount';
import { customerAuthContract } from './customerAuth';
import { customerNotificationsContract } from './customerNotifications';
import { filesContract } from './files';
import { notificationsContract } from './notifications';
import { oauthConsentContract } from './oauthConsent';
import { organizationsContract } from './organizations';
import { paymentImportRoutes } from './paymentImports';
import { paymentsContract } from './payments';
import { ebarimtContract } from './ebarimt';
import { pluginsContract } from './plugins';
import { productInventoriesContract } from './productInventories';
import { productLabelsContract } from './productLabels';
import { productCategoriesContract } from './productCategories';
import { productsContract } from './products';
import { recordTypesContract } from './recordTypes';
import { banksContract } from './banks';
import { integrationsContract } from './integrations';
import { githubAppContract } from './githubApp';
import { secretsContract } from './secrets';
import { rolesContract } from './roles';
import { searchContract } from './search';
import { stockLotsContract } from './stockLots';
import { stockMovesContract } from './stockMoves';
import { tagsContract } from './tags';
import { trashContract } from './trash';
import { unitTypesContract, unitsContract } from './units';
import { usersContract } from './users';
import { webhooksContract } from './webhooks';
import { portalAuthContract } from './portalKeys';
import { portalContactContract } from './portalContact';
import { customerAccountImportRoutes } from './customerAccountImports';
import { customerAccountsContract, portalsContract } from './portals';
import { saasContract } from './saas';
import { supportAccessContract } from './supportAccess';
import { viewsContract } from './views';
import { transferContract } from './transfer';
import { leadsContract } from './leads';
import { licenseContract } from './license';
import { loyaltyContract } from './loyalty';
import { loyaltyProgramsContract } from './loyaltyPrograms';

/** The whole core API's type, each module by name, so its declaration stays small. */
export type CoreContract = {
  activities: typeof activitiesContract;
  agents: typeof agentsContract & typeof pluginAgentsContract;
  assistant: typeof assistantContract & typeof mcpServersContract;
  assistantWorks: typeof assistantWorksContract;
  apiKeys: typeof apiKeysContract;
  automations: typeof automationsContract;
  audit: typeof auditContract;
  auth: typeof authContract;
  broadcasts: typeof broadcastsContract;
  broadcastSchedules: typeof broadcastSchedulesContract;
  chat: typeof chatContract;
  chatMessages: typeof chatMessagesContract;
  chatBridges: typeof chatBridgesContract;
  chatCategories: typeof chatCategoriesContract;
  chatCalls: typeof chatCallsContract;
  companies: typeof companiesContract;
  customers: typeof customersContract;
  dataFields: typeof dataFieldsContract;
  dataObjects: typeof dataObjectsContract;
  dataFieldGroups: typeof dataFieldGroupsContract;
  dataPlugins: typeof dataPluginsContract;
  dataChanges: typeof dataChangesContract;
  dataRecords: typeof dataRecordsContract;
  dataValues: typeof dataValuesContract;
  favorites: typeof favoritesContract;
  customerAccount: typeof customerAccountContract;
  customerAuth: typeof customerAuthContract;
  customerNotifications: typeof customerNotificationsContract;
  emails: typeof emailsContract;
  msdynamics: typeof msdynamicsContract;
  emailTemplates: typeof emailTemplatesContract;
  sms: typeof smsContract;
  events: typeof eventsContract;
  exchangeRates: typeof exchangeRatesContract;
  files: typeof filesContract;
  leads: typeof leadsContract;
  license: typeof licenseContract;
  loyalty: typeof loyaltyContract;
  loyaltyPrograms: typeof loyaltyProgramsContract;
  notifications: typeof notificationsContract;
  oauthConsent: typeof oauthConsentContract;
  organizations: typeof organizationsContract;
  payments: typeof paymentsContract & typeof paymentImportRoutes;
  ebarimt: typeof ebarimtContract;
  plugins: typeof pluginsContract;
  productCategories: typeof productCategoriesContract;
  productInventories: typeof productInventoriesContract;
  productLabels: typeof productLabelsContract;
  products: typeof productsContract;
  recordTypes: typeof recordTypesContract;
  roles: typeof rolesContract;
  saas: typeof saasContract;
  search: typeof searchContract;
  stockLots: typeof stockLotsContract;
  stockMoves: typeof stockMovesContract;
  suppressions: typeof suppressionsContract;
  supportAccess: typeof supportAccessContract;
  tags: typeof tagsContract;
  integrations: typeof integrationsContract;
  githubApp: typeof githubAppContract;
  banks: typeof banksContract;
  secrets: typeof secretsContract;
  units: typeof unitsContract;
  unitTypes: typeof unitTypesContract;
  trash: typeof trashContract;
  transfer: typeof transferContract;
  users: typeof usersContract;
  views: typeof viewsContract;
  webhooks: typeof webhooksContract;
  portals: typeof portalsContract;
  portalAuth: typeof portalAuthContract;
  portalContact: typeof portalContactContract;
  customerAccounts: typeof customerAccountsContract & typeof customerAccountImportRoutes;
};

/** The whole core API. Core implements it; plugins call it with a typed client. */
export const coreContract: CoreContract = {
  activities: activitiesContract,
  agents: { ...agentsContract, ...pluginAgentsContract },
  assistant: { ...assistantContract, ...mcpServersContract },
  assistantWorks: assistantWorksContract,
  apiKeys: apiKeysContract,
  automations: automationsContract,
  audit: auditContract,
  auth: authContract,
  broadcasts: broadcastsContract,
  broadcastSchedules: broadcastSchedulesContract,
  chat: chatContract,
  chatMessages: chatMessagesContract,
  chatBridges: chatBridgesContract,
  chatCategories: chatCategoriesContract,
  chatCalls: chatCallsContract,
  companies: companiesContract,
  customers: customersContract,
  dataFields: dataFieldsContract,
  dataObjects: dataObjectsContract,
  dataFieldGroups: dataFieldGroupsContract,
  dataPlugins: dataPluginsContract,
  dataChanges: dataChangesContract,
  dataRecords: dataRecordsContract,
  dataValues: dataValuesContract,
  favorites: favoritesContract,
  customerAccount: customerAccountContract,
  customerAuth: customerAuthContract,
  customerNotifications: customerNotificationsContract,
  emails: emailsContract,
  msdynamics: msdynamicsContract,
  emailTemplates: emailTemplatesContract,
  sms: smsContract,
  events: eventsContract,
  exchangeRates: exchangeRatesContract,
  files: filesContract,
  leads: leadsContract,
  license: licenseContract,
  loyalty: loyaltyContract,
  loyaltyPrograms: loyaltyProgramsContract,
  notifications: notificationsContract,
  oauthConsent: oauthConsentContract,
  organizations: organizationsContract,
  payments: { ...paymentsContract, ...paymentImportRoutes },
  ebarimt: ebarimtContract,
  plugins: pluginsContract,
  productCategories: productCategoriesContract,
  productInventories: productInventoriesContract,
  productLabels: productLabelsContract,
  products: productsContract,
  recordTypes: recordTypesContract,
  roles: rolesContract,
  saas: saasContract,
  search: searchContract,
  stockLots: stockLotsContract,
  stockMoves: stockMovesContract,
  suppressions: suppressionsContract,
  supportAccess: supportAccessContract,
  tags: tagsContract,
  integrations: integrationsContract,
  githubApp: githubAppContract,
  banks: banksContract,
  secrets: secretsContract,
  units: unitsContract,
  unitTypes: unitTypesContract,
  trash: trashContract,
  transfer: transferContract,
  users: usersContract,
  views: viewsContract,
  webhooks: webhooksContract,
  portals: portalsContract,
  portalAuth: portalAuthContract,
  portalContact: portalContactContract,
  customerAccounts: { ...customerAccountsContract, ...customerAccountImportRoutes },
};
