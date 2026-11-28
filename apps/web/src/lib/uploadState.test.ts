import { describe, expect, it } from "vitest";
import {
  canRetryUpload,
  classifyError,
  isActive,
  mediaTypeFor,
  nextToStart,
  percent,
  shouldEmit,
  shouldRetry,
  transition,
  validateFile,
  type UploadEvent,
  type UploadStatus,
} from "./uploadState.ts";

describe("transition", () => {
  it("läuft den normalen Weg: warten, hochladen, pausieren, fortsetzen, fertig", () => {
    let s: UploadStatus = "waiting";
    for (const [e, expected] of [
      ["start", "uploading"],
      ["pause", "paused"],
      ["resume", "uploading"],
      ["success", "done"],
    ] as [UploadEvent, UploadStatus][]) {
      s = transition(s, e);
      expect(s).toBe(expected);
    }
  });

  it("Wiederholung und Offline kehren mit Fortschritt bzw. Verbindung zurück", () => {
    expect(transition("uploading", "retrying")).toBe("retrying");
    expect(transition("retrying", "progress")).toBe("uploading");
    expect(transition("uploading", "offline")).toBe("offline");
    expect(transition("offline", "online")).toBe("uploading");
  });

  it("Fehler: von aktiven Zuständen, danach nur noch erneut einreihen", () => {
    for (const s of ["waiting", "uploading", "retrying", "offline"] as const)
      expect(transition(s, "fail")).toBe("error");
    expect(transition("error", "again")).toBe("waiting");
    expect(transition("error", "start")).toBe("error");
  });

  it("nicht vorgesehene Ereignisse ändern nichts (Pause im Fehler, Fortschritt nach Pause, nach Ende)", () => {
    expect(transition("error", "pause")).toBe("error");
    expect(transition("paused", "progress")).toBe("paused"); // verspätetes Ereignis nach abort()
    expect(transition("paused", "offline")).toBe("paused");
    expect(transition("done", "fail")).toBe("done");
    expect(transition("waiting", "success")).toBe("waiting");
  });
});

describe("nextToStart", () => {
  it("nimmt den ersten wartenden, aber nur wenn nichts aktiv ist", () => {
    const w = (id: string, status: UploadStatus) => ({ id, status });
    expect(nextToStart([w("a", "done"), w("b", "waiting"), w("c", "waiting")])).toBe("b");
    expect(nextToStart([w("a", "uploading"), w("b", "waiting")])).toBeNull();
    expect(nextToStart([w("a", "offline"), w("b", "waiting")])).toBeNull();
    expect(nextToStart([w("a", "paused"), w("b", "waiting")])).toBe("b");
    expect(nextToStart([])).toBeNull();
    expect(isActive("paused")).toBe(false);
  });
});

describe("percent", () => {
  it("rundet ab, begrenzt auf 0 bis 100 und teilt nicht durch 0", () => {
    expect(percent(1, 3)).toBe(33);
    expect(percent(3, 3)).toBe(100);
    expect(percent(5, 3)).toBe(100);
    expect(percent(-1, 3)).toBe(0);
    expect(percent(1, 0)).toBe(0);
  });
});

describe("shouldEmit", () => {
  it("drosselt auf 4 pro Sekunde, Anfang und Ende immer", () => {
    expect(shouldEmit(1000, 1100, 50, 100)).toBe(false);
    expect(shouldEmit(1000, 1250, 50, 100)).toBe(true);
    expect(shouldEmit(1000, 1010, 100, 100)).toBe(true);
    expect(shouldEmit(1000, 1010, 0, 100)).toBe(true);
  });
});

describe("validateFile", () => {
  const max = 1000;
  it("prüft Leerdatei, Größe und grobe Typpassung", () => {
    expect(validateFile({ size: 0, type: "image/png" }, "image", max)).toBe("empty");
    expect(validateFile({ size: 1001, type: "image/png" }, "image", max)).toBe("tooLarge");
    expect(validateFile({ size: 10, type: "video/mp4" }, "image", max)).toBe("type");
    expect(validateFile({ size: 10, type: "audio/mp4" }, "podcast", max)).toBeNull();
    expect(validateFile({ size: 10, type: "video/mp4" }, "reel", max)).toBeNull();
    expect(validateFile({ size: 1000, type: "image/jpeg" }, "image", max)).toBeNull();
  });
  it("unbekannter MIME-Typ geht durch, der Server entscheidet", () => {
    expect(validateFile({ size: 10, type: "" }, "video", max)).toBeNull();
  });
});

describe("Fehler", () => {
  it("wiederholt bei Netz- und Serverfehlern, nicht bei Ablehnung", () => {
    expect(shouldRetry(undefined)).toBe(true);
    expect(shouldRetry(503)).toBe(true);
    expect(shouldRetry(423)).toBe(true);
    expect(shouldRetry(401)).toBe(false);
    expect(shouldRetry(400)).toBe(false);
    expect(shouldRetry(413)).toBe(false);
  });
  it("ordnet Statuscodes einer Meldung zu", () => {
    expect(classifyError(401)).toBe("session");
    expect(classifyError(403)).toBe("session");
    expect(classifyError(413)).toBe("tooLarge");
    expect(classifyError(400)).toBe("type");
    expect(classifyError(undefined)).toBe("failed");
    expect(canRetryUpload("failed")).toBe(true);
    expect(canRetryUpload("tooLarge")).toBe(false);
    expect(canRetryUpload("type")).toBe(false);
  });
});

describe("mediaTypeFor", () => {
  const photo = { name: "a.jpg", type: "image/jpeg" };
  const clip = { name: "a.mp4", type: "video/mp4" };
  it("Foto = Bild, Video hochkant = Reel, quer oder quadratisch = Video", () => {
    expect(mediaTypeFor(photo, null)).toBe("image");
    expect(mediaTypeFor(clip, { width: 1080, height: 1920 })).toBe("reel");
    expect(mediaTypeFor(clip, { width: 1920, height: 1080 })).toBe("video");
    expect(mediaTypeFor(clip, { width: 1080, height: 1080 })).toBe("video");
  });
  it("ohne Metadaten: Video; ohne MIME entscheidet die Endung", () => {
    expect(mediaTypeFor(clip, null)).toBe("video");
    expect(mediaTypeFor({ name: "x.MOV", type: "" }, null)).toBe("video");
    expect(mediaTypeFor({ name: "x.bin", type: "" }, null)).toBe("image");
  });
});
