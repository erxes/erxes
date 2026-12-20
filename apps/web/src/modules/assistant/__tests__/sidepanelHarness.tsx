import { act } from 'react';
import { expect, vi } from 'vite-plus/test';

/** A chat with the AI employee Desk on a page, its side panel and the button that opens it. */
export const chatBeside = async ({ threadId }: { threadId: string | null }) => {
  const { SidepanelProvider } = await import('../sidepanel/sidepanelContext');
  const { SidepanelToggle } = await import('../sidepanel/SidepanelToggle');
  const { CanvasLayout } = await import('../page/CanvasLayout');

  return (
    <SidepanelProvider>
      <SidepanelToggle />
      <CanvasLayout threadId={threadId} actsAs="user-9" agentName="Desk">
        <p>The chat</p>
      </CanvasLayout>
    </SidepanelProvider>
  );
};

const button = (name: string, page: ParentNode) => {
  const found = [...page.querySelectorAll('button')].find(
    (one) => one.getAttribute('aria-label') === name || one.textContent === name,
  );

  if (!found) throw new Error(`No button "${name}"`);

  return found;
};

export const press = (name: string, page: ParentNode = document) =>
  act(async () => button(name, page).click());

export const seen = (page: ParentNode, text: string) =>
  vi.waitFor(() => expect(page.textContent).toContain(text));

/** The panel's tabs by name, the one in front in brackets. */
export const tabsOf = () =>
  [...document.querySelectorAll('[aria-label="Open in the side panel"] button[aria-pressed]')].map(
    (tab) =>
      tab.getAttribute('aria-pressed') === 'true' ? `[${tab.textContent}]` : tab.textContent,
  );
