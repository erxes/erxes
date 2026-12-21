const USER = /<@([UW][A-Z0-9]+)(?:\|([^>]*))?>/g;
const CHANNEL = /<#([CG][A-Z0-9]+)(?:\|([^>]*))?>/g;
const SPECIAL = /<!(here|channel|everyone)(?:\|[^>]*)?>/g;
const LABELLED = /<![^|>]*\|([^>]*)>/g;
const COMMAND = /<![^>]*>/g;
const MAILTO = /<mailto:([^|>]+)(?:\|([^>]*))?>/g;
const LINK = /<((?:https?|ftp):\/\/[^|>]+)(?:\|([^>]*))?>/g;

export const slackUserIds = (text: string) => [
  ...new Set([...text.matchAll(USER)].flatMap((match) => (match[1] ? [match[1]] : []))),
];

const decoded = (text: string) =>
  text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');

export const slackPlainText = (text: string, names: ReadonlyMap<string, string>) =>
  decoded(
    text
      .replace(USER, (_, id: string, label?: string) => `@${names.get(id) ?? (label || id)}`)
      .replace(CHANNEL, (_, _id: string, name?: string) => `#${name || 'channel'}`)
      .replace(SPECIAL, '@$1')
      .replace(LABELLED, '$1')
      .replace(COMMAND, '')
      .replace(MAILTO, (_, address: string, label?: string) => label || address)
      .replace(LINK, (_, url: string, label?: string) =>
        label && label !== url ? `[${label}](${url})` : url,
      ),
  );
