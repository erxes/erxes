import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vite-plus/test';
import { CoreTabSideContext, useCoreTabVertical, type CoreTabSide } from '../coreTabSide';

function Orientation() {
  return useCoreTabVertical() ? 'vertical' : 'horizontal';
}

it.each<[CoreTabSide, string]>([
  ['left', 'vertical'],
  ['right', 'vertical'],
  ['top', 'horizontal'],
  ['bottom', 'horizontal'],
])('lays out tabs on the %s edge', (side, orientation) => {
  const tree = createElement(
    CoreTabSideContext.Provider,
    { value: side },
    createElement(Orientation),
  );

  expect(renderToStaticMarkup(tree)).toBe(orientation);
});
