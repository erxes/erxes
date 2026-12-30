import { IconBookmarksFilled } from '@tabler/icons-react';
import { AppBreadcrumb } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { paths } from '~/lib/paths';

/** Contacts › the open list. */
export const ContactsBreadcrumb = () => {
  const { pathname } = useLocation();
  const { t } = useTranslation('contact');

  const sections = [
    { to: paths.contacts.customers, label: t('customers') },
    { to: paths.contacts.leads, label: t('leads') },
    { to: paths.contacts.companies, label: t('companies') },
  ];

  return (
    <AppBreadcrumb
      items={[
        {
          label: t('core-modules.contacts'),
          to: paths.contacts.customers,
          icon: IconBookmarksFilled,
        },
        ...sections.filter(({ to }) => pathname.startsWith(to)).slice(0, 1),
      ]}
    />
  );
};
