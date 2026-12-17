// @vitest-environment happy-dom
import { createInstance } from 'i18next';
import { act, useEffect } from 'react';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { describe, expect, it } from 'vite-plus/test';
import { setupDomRender } from '../../../lib/render-in-dom';
import { useBlockEditor } from './useBlockEditor';

const renderInDom = setupDomRender();

const i18n = createInstance();

void i18n.use(initReactI18next).init({
  lng: 'en',
  resources: { mn: { ui: { editor: { blocknote: { bold: 'Тод' } } } } },
  initAsync: false,
});

/** Makes an editor and hands it to `onEditor`. */
const Probe = ({ onEditor }: { onEditor: (editor: unknown) => void }) => {
  const editor: unknown = useBlockEditor();

  useEffect(() => onEditor(editor), [editor, onEditor]);

  return null;
};

const BOLD = ['dictionary', 'formatting_toolbar', 'bold', 'tooltip'];

describe("a block editor's toolbar texts", () => {
  it('follow a language picked after the editor is made', async () => {
    let editor: unknown;

    renderInDom(
      <I18nextProvider i18n={i18n}>
        <Probe
          onEditor={(made) => {
            editor = made;
          }}
        />
      </I18nextProvider>,
    );

    expect(editor).toHaveProperty(BOLD, 'Bold');

    await act(() => i18n.changeLanguage('mn'));

    expect(editor).toHaveProperty(BOLD, 'Тод');
  });
});
