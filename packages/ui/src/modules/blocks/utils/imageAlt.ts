/** The text read out for an image: its own, or its caption, or its file's name. */
export const imageAlt = ({
  alt,
  caption,
  name,
}: {
  alt?: string;
  caption?: string;
  name?: string;
}) => alt || caption || name || '';

/**
 * The alt text given to an image in saved HTML; none where it only repeats the caption or a file
 * name, which stand in for one (`imageAlt`).
 */
export const ownAltOf = (img: HTMLImageElement, caption?: string | null) => {
  const alt = img.alt.trim();

  return alt && alt !== caption?.trim() && !/^\S+\.[a-z0-9]{3,4}$/i.test(alt) ? alt : undefined;
};
