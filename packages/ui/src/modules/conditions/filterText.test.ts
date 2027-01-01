import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vite-plus/test';
import { useRuleText } from './filterText';

import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';

const Chip = ({ value }: { value: boolean | number }) => {
  const field = { type: typeof value, label: 'Field', path: 'field' };

  const { op, value: shown } = useRuleText(
    { path: 'field', op: typeof value === 'number' ? 'gte' : 'eq', value },
    field,
    {},
  );

  return op + ' ' + shown;
};

it('renders both boolean choices as words and keeps numeric zero', async () => {
  const i18n = createInstance();
  await i18n.init({ lng: 'en', resources: { en: { views: {} } } });
  const client = new QueryClient();

  const show = (value: boolean | number) =>
    renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(QueryClientProvider, { client }, createElement(Chip, { value })),
      ),
    );

  try {
    expect(show(false)).toBe('is No');
    expect(show(true)).toBe('is Yes');
    expect(show(0)).toBe('≥ 0');
  } finally {
    client.clear();
  }
});
