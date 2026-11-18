/** Fehler mit kurzem Code für `media.error`; permanent = Wiederholen ändert nichts (kaputte/fremde Datei). */
export class JobError extends Error {
  constructor(
    readonly code: string,
    readonly permanent = false,
  ) {
    super(code);
  }
}
