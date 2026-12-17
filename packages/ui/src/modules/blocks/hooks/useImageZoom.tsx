import type { ReactNode } from 'react';
import { createContext, useContext, useMemo, useState } from 'react';

type ImageZoom = {
  /** The image block whose lightbox is open. */
  zoomed?: string;
  zoom: (blockId?: string) => void;
};

const ImageZoomContext = createContext<ImageZoom>({ zoom: () => undefined });

/**
 * Which image block is shown full size. The block draws its own lightbox, so it stays open
 * when the toolbar's Zoom button that opened it goes away with the selection.
 */
export const ImageZoomProvider = ({ children }: { children: ReactNode }) => {
  const [zoomed, zoom] = useState<string>();
  const value = useMemo(() => ({ zoomed, zoom }), [zoomed]);

  return <ImageZoomContext.Provider value={value}>{children}</ImageZoomContext.Provider>;
};

export const useImageZoom = () => useContext(ImageZoomContext);
