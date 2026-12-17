import { en } from '@blocknote/core/locales';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

type FileType = 'image' | 'video' | 'audio' | 'file';

const dictionaryOf = (t: ReturnType<typeof useTranslation>['t']) => {
  const toolbar = en.formatting_toolbar;

  const perType = (key: string, english: Record<FileType, string>) => ({
    image: t(`${key}.image`, english.image),
    video: t(`${key}.video`, english.video),
    audio: t(`${key}.audio`, english.audio),
    file: t(`${key}.file`, english.file),
  });

  const tooltip = <T extends { tooltip: string }>(key: string, entry: T): T => ({
    ...entry,
    tooltip: t(key, entry.tooltip),
  });

  return {
    ...en,
    formatting_toolbar: {
      ...toolbar,
      bold: tooltip('bold', toolbar.bold),
      italic: tooltip('italic', toolbar.italic),
      underline: tooltip('underline', toolbar.underline),
      strike: tooltip('strike', toolbar.strike),
      code: tooltip('code', toolbar.code),
      colors: tooltip('colors', toolbar.colors),
      link: tooltip('link', toolbar.link),
      file_caption: {
        tooltip: t('caption', toolbar.file_caption.tooltip),
        input_placeholder: t('caption', toolbar.file_caption.input_placeholder),
      },
      file_replace: { tooltip: perType('replace', toolbar.file_replace.tooltip) },
      file_rename: {
        tooltip: perType('rename', toolbar.file_rename.tooltip),
        input_placeholder: perType('rename', toolbar.file_rename.input_placeholder),
      },
      file_download: { tooltip: perType('download', toolbar.file_download.tooltip) },
      file_delete: { tooltip: perType('delete', toolbar.file_delete.tooltip) },
      file_preview_toggle: tooltip('preview-toggle', toolbar.file_preview_toggle),
      nest: tooltip('nest', toolbar.nest),
      unnest: tooltip('unnest', toolbar.unnest),
      align_left: tooltip('align-left', toolbar.align_left),
      align_center: tooltip('align-center', toolbar.align_center),
      align_right: tooltip('align-right', toolbar.align_right),
      align_justify: tooltip('align-justify', toolbar.align_justify),
      table_cell_merge: tooltip('merge-cells', toolbar.table_cell_merge),
    },
    file_panel: {
      upload: {
        title: t('upload', en.file_panel.upload.title),
        file_placeholder: perType('upload-type', en.file_panel.upload.file_placeholder),
        upload_error: t('upload-error', en.file_panel.upload.upload_error),
      },
      embed: {
        title: t('embed', en.file_panel.embed.title),
        embed_button: perType('embed-type', en.file_panel.embed.embed_button),
        url_placeholder: t('url', en.file_panel.embed.url_placeholder),
      },
    },
    file_blocks: { add_button_text: perType('add', en.file_blocks.add_button_text) },
    link_toolbar: {
      delete: tooltip('remove-link', en.link_toolbar.delete),
      edit: {
        text: t('edit-link', en.link_toolbar.edit.text),
        tooltip: t('edit', en.link_toolbar.edit.tooltip),
      },
      open: tooltip('open-link', en.link_toolbar.open),
      form: {
        title_placeholder: t('link-title', en.link_toolbar.form.title_placeholder),
        url_placeholder: t('link-url', en.link_toolbar.form.url_placeholder),
      },
    },
  };
};

/**
 * BlockNote's own texts in the UI's language: the formatting toolbar, with an image's caption,
 * replace, download and delete; the upload panel; and the link toolbar. BlockNote has no
 * Mongolian, and its other menus stay in its English.
 */
export const useEditorDictionary = () => {
  const { t } = useTranslation('ui', { keyPrefix: 'editor.blocknote' });

  // `t` changes with the language, and only then.
  return useMemo(() => dictionaryOf(t), [t]);
};
