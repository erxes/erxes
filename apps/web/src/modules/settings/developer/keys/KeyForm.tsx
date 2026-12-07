import type { ApiKeyType } from '@erxes/core-contract';
import { Form, Input } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { AccessSection, KindSection } from './KeyAccess';
import { LimitsSection, type SavedExpiry } from './KeyLimits';
import { fitLimits, type KeyDraft } from './keyDraft';
import type { DraftProps } from './keyParts';

/** The whole key form: name, kind, access, limits. The page around it saves. */
export const KeyForm = ({
  draft,
  onChange,
  saved,
  type = 'api',
}: DraftProps & { saved?: SavedExpiry; type?: ApiKeyType }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'api-keys.form' });
  const change = (next: KeyDraft) => onChange(fitLimits(next));

  return (
    <div className="space-y-4">
      <Form.Section title={t('name-title', 'Name')}>
        <Input
          aria-label={t('name-title', 'Name')}
          value={draft.name}
          onChange={(event) => onChange({ ...draft, name: event.target.value })}
          placeholder={t('name-placeholder', 'What uses it, like "Website sync"')}
          maxLength={100}
        />
      </Form.Section>
      <KindSection draft={draft} onChange={change} app={type === 'oauth'} />
      <AccessSection draft={draft} onChange={change} />
      <LimitsSection draft={draft} onChange={change} saved={saved} app={type === 'oauth'} />
    </div>
  );
};
