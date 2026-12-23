import type { ChatSection } from '@erxes/core-contract';
import { useToast } from 'erxes-ui';
import { atom, useAtom, useSetAtom } from 'jotai';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { titleOf } from '~/modules/assistant/pageSelection';
import { chatOpenState } from './chatState';

/** How long the page has to draw the part before erxes says it isn't there. */
const FIND_FOR_MS = 8000;

/** How long the found part stays outlined. */
const SHOW_FOR_MS = 4000;

const PHONE = '(max-width: 767px)';

/** The part someone opened from chat, until it is found on its page. */
const sectionJumpState = atom<ChatSection | null>(null);

const onPage = (element: Element) =>
  !element.closest('#assistant-panel, #chat-dock') && element.getClientRects().length > 0;

/** Down the remembered child positions from `body`; null where the page has changed. */
const byPosition = (steps: number[]) => {
  let at: Element | undefined = document.body;

  for (const step of steps) at = at?.children[step];

  return at ?? null;
};

/**
 * The part on the page as it is now: where it was, when it still bears its label; else the
 * element with that label whose words are closest in length to what was sent.
 */
const findPart = ({ locator, text }: Pick<ChatSection, 'locator' | 'text'>) => {
  const placed = byPosition(locator.steps);

  if (placed && onPage(placed) && titleOf(placed, '') === locator.label) return placed;

  if (!locator.label) return null;

  const labelled = [...document.body.querySelectorAll('*')].filter(
    (element) => onPage(element) && titleOf(element, '') === locator.label,
  );

  const distance = (element: Element) => Math.abs((element.textContent?.length ?? 0) - text.length);

  return labelled.toSorted((a, b) => distance(a) - distance(b))[0] ?? null;
};

/** Opens a part someone sent: its page, then the part, scrolled to and outlined. */
export const useOpenSection = () => {
  const setSection = useSetAtom(sectionJumpState);
  const setChatOpen = useSetAtom(chatOpenState);
  const navigate = useNavigate();

  return (section: ChatSection, { replace = false } = {}) => {
    // On a phone chat covers the page: the page is what they came to see.
    if (window.matchMedia(PHONE).matches) setChatOpen(false);

    setSection(section);
    void navigate(section.path, { replace });
  };
};

const Outline = ({ element }: { element: Element }) => {
  const [rect, setRect] = useState(() => element.getBoundingClientRect());

  // The outline follows the part while the page scrolls to it.
  useEffect(() => {
    let frame = requestAnimationFrame(function follow() {
      setRect(element.getBoundingClientRect());
      frame = requestAnimationFrame(follow);
    });

    return () => cancelAnimationFrame(frame);
  }, [element]);

  return createPortal(
    <div
      aria-hidden
      data-section-outline
      style={{
        '--part-top': `${rect.top - 4}px`,
        '--part-left': `${rect.left - 4}px`,
        '--part-width': `${rect.width + 8}px`,
        '--part-height': `${rect.height + 8}px`,
      }}
      className="pointer-events-none fixed top-(--part-top) left-(--part-left) z-20 h-(--part-height) w-(--part-width) animate-pulse rounded-md border-2 border-primary bg-primary/10 ring-4 ring-primary/20 motion-reduce:animate-none"
    />,
    document.body,
  );
};

/**
 * Finds the opened part once its page has drawn it, scrolls to it and outlines it for a few
 * seconds; says so when the page no longer has it.
 */
export const SectionJump = () => {
  const [section, setSection] = useAtom(sectionJumpState);
  const [found, setFound] = useState<Element | null>(null);
  const { pathname, search } = useLocation();
  const { toast } = useToast();
  const { t } = useTranslation('chat');
  const arrived = section !== null && `${pathname}${search}` === section.path;

  useEffect(() => {
    if (!section || !arrived) return undefined;

    const look = () => {
      const part = findPart(section);

      if (!part) return false;

      part.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setFound(part);
      setSection(null);

      return true;
    };

    if (look()) return undefined;

    const watcher = new MutationObserver(look);

    watcher.observe(document.body, { childList: true, subtree: true });

    const giveUp = setTimeout(() => {
      watcher.disconnect();
      setSection(null);
      toast({
        title: t('section-gone', 'That part of the page has changed'),
        description: t(
          'section-gone-hint',
          'Its page is open; the picture in chat shows it as sent.',
        ),
      });
    }, FIND_FOR_MS);

    return () => {
      watcher.disconnect();
      clearTimeout(giveUp);
    };
  }, [section, arrived, setSection, toast, t]);

  useEffect(() => {
    if (!found) return undefined;

    const hide = setTimeout(() => setFound(null), SHOW_FOR_MS);

    return () => clearTimeout(hide);
  }, [found]);

  return found && <Outline element={found} />;
};
