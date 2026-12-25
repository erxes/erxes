import { hostComponent } from '../../utils/host-component';

/** What `PrintProductLabels` takes. */
export interface PrintProductLabelsProps {
  /** Core product ids. An item with variants prints its variants. */
  productIds: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const labels = hostComponent<PrintProductLabelsProps>();

/** Registers core's barcode label window. Web calls it at startup; plugins don't. */
export const setPrintProductLabels = labels.set;

/**
 * Core's window that prints barcode labels for products.
 * `<PrintProductLabels productIds={ids} open={open} onOpenChange={setOpen} />`: the barcode alone
 * or with the main image, on a label roll or A4 stickers, as Products › Settings › Barcode labels
 * sets. The host app (web) registers it, loaded when first opened; outside erxes it renders
 * nothing.
 */
export const PrintProductLabels = (props: PrintProductLabelsProps) =>
  props.open ? <labels.Host {...props} /> : null;
