import { IconBarcode, IconCategory, IconHierarchy2, IconTag } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppSettingsLayout } from '~/components/AppSettingsLayout';
import { paths } from '~/lib/paths';
import { TagsSettingsPage } from '~/modules/settings/tags/TagsSettingsPage';
import { lazyNamed } from '~/lib/lazyNamed';
import { useCanManageProducts } from '../useProducts';
import { CategoriesPage } from './CategoriesPage';

// With the barcode drawing, only when opened.
const LabelSettingsPage = lazyNamed(
  () => import('../labels/LabelSettingsPage'),
  'LabelSettingsPage',
);

/** Products › Settings, as Contacts keeps its own: "Exit settings" goes back to the catalog. */
const ProductsSettingsLayout = () => {
  const { t } = useTranslation('product');
  const manage = useCanManageProducts();
  const { t: sidebarT } = useTranslation('common', { keyPrefix: 'sidebar' });

  return (
    <AppSettingsLayout
      id="products-settings"
      title={t('settings.title', 'Products settings')}
      exitTo={paths.products.list}
      items={[
        {
          name: t('settings.categories', 'Categories'),
          to: paths.products.categories,
          icon: IconCategory,
        },
        {
          name: sidebarT('data-fields', 'Fields'),
          to: paths.settings.dataFieldsOf('core.product'),
          icon: IconHierarchy2,
        },
        { name: sidebarT('tags', 'Tags'), to: paths.products.tags, icon: IconTag },
        ...(manage
          ? [
              {
                name: t('settings.labels', 'Barcode labels'),
                to: paths.products.labels,
                icon: IconBarcode,
              },
            ]
          : []),
      ]}
    />
  );
};

/**
 * Everything under `/products/settings/*`: categories, tags and, for members who manage products,
 * barcode labels; product fields are in the Data model.
 */
export const ProductsSettingsRoutes = () => {
  const manage = useCanManageProducts();

  return (
    <Routes>
      <Route element={<ProductsSettingsLayout />}>
        <Route index element={<Navigate to={paths.products.categories} replace />} />
        <Route path="categories" element={<CategoriesPage />} />
        <Route path="tags" element={<TagsSettingsPage type="product" />} />
        {manage && <Route path="labels" element={<LabelSettingsPage />} />}
        <Route path="*" element={<Navigate to={paths.products.categories} replace />} />
      </Route>
    </Routes>
  );
};
