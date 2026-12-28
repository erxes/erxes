export const hostOf = (url: string) => URL.parse(url)?.host ?? url;
