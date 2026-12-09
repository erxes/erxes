/**
 * The end of the current minute: a whole minute, so the tiles share one report, but at its end,
 * so what happened earlier this minute (a lead just converted) is in it.
 */
export const reportEnd = (now = Date.now()) => Math.floor(now / 60_000) * 60_000 + 60_000;
