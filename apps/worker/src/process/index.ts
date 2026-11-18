import { typeMatchesProbe } from "../../../api/src/media/domain.ts";
import { FfmpegError } from "../ffmpeg.ts";
import { JobError } from "../errors.ts";
import { processAudio } from "./audio.ts";
import { processImage } from "./image.ts";
import { probeFile } from "./probe.ts";
import type { Processor } from "./types.ts";
import { processVideo } from "./video.ts";

/** Der Typ kommt aus dem Probe-Ergebnis, nie aus MIME oder Dateiname; Nichtpassendes wird abgelehnt. */
export const processMedia: Processor = async (m, input, work, signal) => {
  if (m.type === "image") return processImage(input, work);
  let probe;
  try {
    probe = await probeFile(input, signal);
  } catch (e) {
    // ffprobe selbst ist an der Datei gescheitert (Exit-Code), nicht am System.
    if (e instanceof FfmpegError && e.kind === "exit") throw new JobError("corrupt", true);
    throw e;
  }
  if (!typeMatchesProbe(m.type, probe.kind)) throw new JobError("type_mismatch", true);
  return probe.kind === "video"
    ? processVideo(probe, input, work, signal)
    : processAudio(probe, input, work, signal);
};
