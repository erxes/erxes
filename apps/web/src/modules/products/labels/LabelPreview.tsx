import type { ProductLabelSettings } from '@erxes/core-contract';
import DOMPurify from 'dompurify';
import { useLabelsT } from './i18n';
import { labelPreview, type PrintedLabel } from './labelPage';

const BOX = { width: 260, height: 340 };

/**
 * The first label, or the first A4 sheet, as it prints. Its styles and the app's stay apart in a
 * shadow root; DOMPurify strips anything that could run, since it shows in the app's page.
 */
export const LabelPreview = ({
  labels,
  settings,
  startAt = 1,
}: {
  labels: PrintedLabel[];
  settings: ProductLabelSettings;
  startAt?: number;
}) => {
  const t = useLabelsT();

  const { css, html, width, height } = labelPreview(labels, settings, { startAt, box: BOX });

  return (
    <div className="flex items-center justify-center rounded-lg border bg-muted/40 p-4">
      <div
        role="document"
        aria-label={t('preview')}
        className="h-(--preview-height) w-(--preview-width) shrink-0 overflow-hidden bg-white shadow-sm"
        style={{ '--preview-width': `${width}px`, '--preview-height': `${height}px` }}
        ref={(host) => {
          if (!host) return;

          const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
          const style = document.createElement('style');

          style.textContent = css;

          const body = DOMPurify.sanitize(html, { RETURN_DOM_FRAGMENT: true });

          root.replaceChildren(style, ...(body ? [body] : []));
        }}
      />
    </div>
  );
};
