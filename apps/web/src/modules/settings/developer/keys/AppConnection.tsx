import { type ApiKey, OAuthRedirectUri } from '@erxes/core-contract';
import { Dialog, Form, Label, StringArrayInput } from 'erxes-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { CopyField } from '~/components/CopyField';
import type { KeyDraft } from './keyDraft';
import type { DraftProps } from './keyParts';

const badRedirects = (draft: KeyDraft) =>
  draft.redirectUris.filter((address) => !OAuthRedirectUri.safeParse(address).success);

export const redirectsReady = (draft: KeyDraft) => badRedirects(draft).length === 0;

export const RedirectSection = ({ draft, onChange }: DraftProps) => {
  const { t } = useTranslation('settings', { keyPrefix: 'api-keys.app' });
  const id = useId();
  const bad = badRedirects(draft);

  return (
    <Form.Section title={t('redirects', 'Redirect URLs')}>
      <StringArrayInput
        id={id}
        value={draft.redirectUris}
        onValueChange={(redirectUris) => onChange({ ...draft, redirectUris })}
        placeholder={
          draft.redirectUris.length
            ? 'https://your-app.com/oauth/callback'
            : t('redirect-auto', 'Saved when you first connect')
        }
      />
      {bad.length > 0 && (
        <p className="text-xs text-destructive">
          {t('redirect-invalid', '{{address}} must be https, or http on localhost', {
            address: bad[0],
          })}
        </p>
      )}
    </Form.Section>
  );
};

const Field = ({ label, value }: { label: string; value: string }) => {
  const id = useId();

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <CopyField id={id} value={value} label={label} />
    </div>
  );
};

export const AppConnection = ({ app }: { app: ApiKey }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'api-keys.app' });
  const base = `${window.location.origin}/core/v1/oauth`;

  return (
    <Form.Section title={t('connection', 'Connection')}>
      <Field label={t('client-id', 'Client ID')} value={app.id} />
      <Field label={t('authorize-url', 'Authorization URL')} value={`${base}/authorize`} />
      <Field label={t('token-url', 'Token URL')} value={`${base}/token`} />
    </Form.Section>
  );
};

export const AppSecret = ({
  id,
  secret,
  onClose,
}: {
  id: string;
  secret: string;
  onClose: () => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'api-keys.app' });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Content>
        <Dialog.HeaderCombined
          title={t('secret-title', 'Your app is ready')}
          description={t('secret-description', "Copy the secret now: it won't be shown again.")}
        />
        <div className="space-y-4">
          <Field label={t('client-id', 'Client ID')} value={id} />
          <Field label={t('client-secret', 'Client secret · shown once')} value={secret} />
        </div>
      </Dialog.Content>
    </Dialog>
  );
};
