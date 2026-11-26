/** Erwarteter Fehler eines Werkzeugs: `code` geht an den Agenten und ins Protokoll, `denied` = Berechtigung, nicht Eingabe. */
export class ToolError extends Error {
  constructor(
    readonly code: string,
    readonly denied = false,
  ) {
    super(code);
    this.name = "ToolError";
  }
}
