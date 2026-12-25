/** `0:07`, `12:40`. */
export const clock = (seconds: number) => {
  const whole = Math.max(0, Math.round(seconds));

  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};
