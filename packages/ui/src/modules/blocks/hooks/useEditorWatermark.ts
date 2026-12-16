import { createContext, useContext } from 'react';

/** Whether the editor's images get a website's watermark, so each image and gallery offers a switch. */
export const EditorWatermarkContext = createContext(false);

export const useEditorWatermark = () => useContext(EditorWatermarkContext);
