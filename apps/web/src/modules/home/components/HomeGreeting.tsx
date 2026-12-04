import { useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useGreeting } from '~/lib/useGreeting';

export const HomeGreeting = () => {
  const { t } = useTranslation('common', { keyPrefix: 'home' });
  const fmt = useFormat();
  const { now, greeting } = useGreeting();

  return (
    <div className="space-y-1">
      <p className="text-sm text-muted-foreground">{fmt.date(now, 'EEEE, MMMM d')}</p>
      <h1 className="text-2xl font-semibold tracking-tight">{greeting}</h1>
      <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
    </div>
  );
};
