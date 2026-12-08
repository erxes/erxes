import { defineIntegration, oauthKeys } from '@erxes/plugin-sdk/integrations';
import { accountOf, GRAPH_VERSION, longLivedToken } from './facebookGraph';

export const facebook = defineIntegration({
  key: 'facebook',
  name: 'Facebook Pages',
  summary: 'Connect your Facebook pages and Instagram accounts for the plugins that use them.',
  category: 'social',
  countries: [],
  permission: 'integrations.manage',
  dashboard: 'https://developers.facebook.com/apps',
  keys: oauthKeys,
  oauth: {
    authorizeUrl: `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`,
    tokenUrl: `https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token`,
    scopes: [
      'pages_show_list',
      'pages_manage_metadata',
      'pages_read_engagement',
      'pages_read_user_content',
      'pages_manage_posts',
      'pages_manage_engagement',
      'leads_retrieval',
      'pages_messaging',
      // Plugins that use the connection (frontline's inbox): Instagram messages and comments.
      'business_management',
      'instagram_basic',
      'instagram_manage_messages',
      'instagram_manage_comments',
    ],
    scopeSeparator: ',',
    // Meta's dialog drops code_challenge for business apps, then refuses the code_verifier.
    pkce: false,
    account: (accessToken) => accountOf(accessToken),
    longLived: longLivedToken,
  },
  client: (keys) => keys,
  async verify(keys) {
    await accountOf(keys.accessToken);
  },
});
