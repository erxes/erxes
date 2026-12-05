import { paths } from '~/lib/paths';
import { useCan } from '~/modules/auth/session';

export const useAssistantSettingsPath = () =>
  useCan()('assistant.manage') ? paths.settings.assistantModel : paths.settings.assistantLook;
