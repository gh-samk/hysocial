/** Tooltip der Filter-Chips (Spezifikation 5.1): Zeiten und Regeln als reine Funktionen. */
export const TIP_DELAY_MS = 350;
export const TIP_HIDE_MS = 120;
/** Ein zweiter Tooltip innerhalb dieser Zeit erscheint ohne Verzögerung und Animation. */
export const TIP_WARM_MS = 600;

export const tipDelay = (warm: boolean) => (warm ? 0 : TIP_DELAY_MS);

/** Nie auf dem aktiven Chip (zeigt das Wort selbst) und nicht, nachdem Escape ihn geschlossen hat. */
export const tipAllowed = (chip: { pressed: boolean; dismissed: boolean }) =>
  !chip.pressed && !chip.dismissed;

/** Linke Kante: mittig unter dem Chip, im Fenster gehalten. */
export const tipLeft = (chipLeft: number, chipWidth: number, tipWidth: number, viewport: number) =>
  Math.max(8, Math.min(viewport - tipWidth - 8, chipLeft + chipWidth / 2 - tipWidth / 2));
