import {
  installPlugin,
  listPlugins,
  pluginSession,
  pluginSignal,
  uninstallPlugin,
} from '~/modules/plugins/installations.service';
import { memberChatToken } from '~/modules/plugins/memberChat';
import {
  checkMemberPassword,
  memberSignIn,
  sendMemberPasswordReset,
  setMemberPassword,
} from '~/modules/plugins/memberSignIn';
import { pluginCallToken } from '~/modules/plugins/pluginCalls';
import { issuePluginToken, registerManifest } from '~/modules/plugins/plugins.service';
import { scoped, unscoped } from '~/orpc';

export const pluginsRouter = {
  token: unscoped.plugins.token.handler(({ input }) => issuePluginToken(input)),
  registerManifest: unscoped.plugins.registerManifest.handler(({ input }) =>
    registerManifest(input),
  ),
  list: scoped.plugins.list.handler(() => listPlugins()),
  install: scoped.plugins.install.handler(({ input }) => installPlugin(input.name)),
  uninstall: scoped.plugins.uninstall.handler(({ input }) => uninstallPlugin(input.name)),
  session: scoped.plugins.session.handler(({ input }) => pluginSession(input.name)),
  callToken: scoped.plugins.callToken.handler(({ input }) => pluginCallToken(input.name)),
  memberToken: scoped.plugins.memberToken.handler(({ input }) => memberChatToken(input.userId)),
  checkMemberPassword: scoped.plugins.checkMemberPassword.handler(({ input }) =>
    checkMemberPassword(input),
  ),
  memberSignIn: scoped.plugins.memberSignIn.handler(({ input }) => memberSignIn(input.userId)),
  setMemberPassword: scoped.plugins.setMemberPassword.handler(({ input }) =>
    setMemberPassword(input),
  ),
  sendMemberPasswordReset: scoped.plugins.sendMemberPasswordReset.handler(({ input }) =>
    sendMemberPasswordReset(input.userId),
  ),
  signal: scoped.plugins.signal.handler(({ input }) => pluginSignal(input)),
};
