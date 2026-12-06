export const ROW_PX = 100;

const scrolled = new WeakMap<Element, number>();

const rowsOf = (element: Element) => [...element.querySelectorAll('[data-row]')];

const rowTop = (row: Element) => {
  const list = row.closest('ol');
  const scroller = list?.parentElement;

  return list && scroller ? rowsOf(list).indexOf(row) * ROW_PX - (scrolled.get(scroller) ?? 0) : 0;
};

export const stackRows = () =>
  Object.defineProperties(HTMLElement.prototype, {
    scrollHeight: {
      configurable: true,
      get(this: HTMLElement) {
        return rowsOf(this).length * ROW_PX;
      },
    },
    clientHeight: { configurable: true, get: () => 600 },
    scrollTop: {
      configurable: true,
      get(this: HTMLElement) {
        return scrolled.get(this) ?? 0;
      },
      set(this: HTMLElement, value: number) {
        scrolled.set(this, value);
      },
    },
    getBoundingClientRect: {
      configurable: true,
      value(this: HTMLElement) {
        const top = this.hasAttribute('data-row') ? rowTop(this) : 0;

        return new DOMRect(0, top, 600, this.hasAttribute('data-row') ? ROW_PX : 600);
      },
    },
  });
