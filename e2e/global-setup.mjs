// Vor den Szenarien: Browser des Kanals einmal starten, damit ein fehlendes Chrome eine klare Meldung liefert.
import { launchBrowser } from "./lib.mjs";

export default async function globalSetup() {
  await (await launchBrowser()).close();
}
