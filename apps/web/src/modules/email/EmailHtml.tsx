import DOMPurify from 'dompurify';
import { cn } from 'erxes-ui';
import { useLayoutEffect, useRef } from 'react';
import { useAppliedTheme } from '~/modules/app/ThemeEffect';
import { adaptHtmlFragmentForDark } from './emailDarkInk';

/**
 * The email in the app's theme, as the editor shows it: `all: initial` keeps the page's styles
 * out, and the theme's colour tokens, which are custom properties, still reach in. Colours the
 * email sets itself stay as they are, except core's footer (`data-footer`, `render.ts`) and dark
 * inline text on an unpainted canvas, which lifts to a readable tone in dark mode.
 */
const INBOX_STYLE = `:host { all: initial; display: block; color: var(--foreground);
  font-family: -apple-system, Segoe UI, Roboto, sans-serif; }
a { color: var(--primary-text); }
[data-footer], [data-footer] a { color: var(--muted-foreground) !important; }
:host([data-dark]) [data-mly-dark-ink] { color: var(--mly-dark-ink, var(--foreground)) !important; }
:host([data-dark]) [data-mly-light-surface] { color: var(--mly-light-ink) !important; }`;

/**
 * The email's HTML in a shadow root, so its inline styles and the app's stay apart. Core renders
 * it from the saved email document, with no raw HTML and only web, mail and phone links;
 * DOMPurify strips anything that could run all the same, since the copy shows in the app's page.
 */
export const EmailHtml = ({
  html,
  label,
  className,
}: {
  html: string;
  label: string;
  className?: string;
}) => {
  const theme = useAppliedTheme();
  const hostRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const host = hostRef.current;

    if (!host) return;

    const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');

    style.textContent = INBOX_STYLE;
    // DOMPurify 3.5 types the fragment as nullable (no DOM to build one in).
    const body = DOMPurify.sanitize(html, { RETURN_DOM_FRAGMENT: true });

    if (body) adaptHtmlFragmentForDark(body);

    root.replaceChildren(style, ...(body ? [body] : []));
  }, [html]);

  return (
    <div
      ref={hostRef}
      role="document"
      aria-label={label}
      data-dark={theme === 'dark' ? '' : undefined}
      className={cn('h-130 overflow-auto bg-background p-6', className)}
    />
  );
};
