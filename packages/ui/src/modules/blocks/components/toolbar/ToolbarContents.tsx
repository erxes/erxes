import {
  BasicTextStyleButton,
  ComponentsContext,
  BlockTypeSelect,
  CreateLinkButton,
  FileCaptionButton,
  FileDeleteButton,
  FileDownloadButton,
  FileReplaceButton,
  FormattingToolbar,
  NestBlockButton,
  TableCellMergeButton,
  TextAlignButton,
  UnnestBlockButton,
} from '@blocknote/react';
import { ColorButton } from 'erxes-ui/modules/blocks/components/ColorButton';
import { FontFamilyButton } from 'erxes-ui/modules/blocks/components/FontFamilyButton';
import { FontSizeButton } from 'erxes-ui/modules/blocks/components/FontSizeButton';
import {
  ImagePlacementButton,
  ImageRatioButton,
  ImageSizeButton,
  ImageWatermarkButton,
} from 'erxes-ui/modules/blocks/components/ImageOptionButtons';
import { ImageAltButton } from 'erxes-ui/modules/blocks/components/ImageAltButton';
import { ImageZoomButton } from 'erxes-ui/modules/blocks/components/ImageZoomButton';

import { useToolbarComponents } from 'erxes-ui/modules/blocks/hooks/toolbar/useToolbarComponents';

export const ToolbarContents = () => {
  const toolbarComponents = useToolbarComponents();

  if (!toolbarComponents) {
    return null;
  }

  return (
    <ComponentsContext.Provider value={toolbarComponents}>
      <FormattingToolbar>
        <BlockTypeSelect key={'blockTypeSelect'} />
        <FontFamilyButton key={'fontFamilyButton'} />
        <FontSizeButton key={'fontSizeButton'} />
        <ImagePlacementButton />
        <ImageSizeButton />
        <ImageRatioButton />
        <ImageWatermarkButton />
        <ImageAltButton />
        <ImageZoomButton />
        <FileCaptionButton key={'fileCaptionButton'} />
        <FileReplaceButton key={'replaceFileButton'} />
        <FileDownloadButton />
        <FileDeleteButton />
        <BasicTextStyleButton basicTextStyle={'bold'} key={'boldStyleButton'} />
        <BasicTextStyleButton basicTextStyle={'italic'} key={'italicStyleButton'} />
        <BasicTextStyleButton basicTextStyle={'underline'} key={'underlineStyleButton'} />
        <BasicTextStyleButton basicTextStyle={'strike'} key={'strikeStyleButton'} />
        <BasicTextStyleButton key={'codeStyleButton'} basicTextStyle={'code'} />
        <TextAlignButton textAlignment={'left'} key={'textAlignLeftButton'} />
        <TextAlignButton textAlignment={'center'} key={'textAlignCenterButton'} />
        <TextAlignButton textAlignment={'right'} key={'textAlignRightButton'} />
        <ColorButton />
        <NestBlockButton key={'nestBlockButton'} />
        <UnnestBlockButton key={'unnestBlockButton'} />
        <CreateLinkButton key={'createLinkButton'} />
        <TableCellMergeButton key={'mergeTableCellButton'} />
      </FormattingToolbar>
    </ComponentsContext.Provider>
  );
};
