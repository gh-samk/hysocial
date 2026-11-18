import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, realpath, rename, rm, stat } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import { randomUUID } from "node:crypto";
import { KEY } from "./keys.ts";
import { checkRange, type Storage } from "./types.ts";

const missing = (e: unknown) => (e as NodeJS.ErrnoException).code === "ENOENT";

export function localStorage(rootDir: string): Storage {
  const root = resolve(rootDir);

  /** Schlüsselform prüfen, dann sicherstellen, dass auch per Symlink nichts außerhalb von root landet. */
  async function path(key: string, create = false) {
    if (!KEY.test(key)) throw new Error("invalid_key");
    const file = join(root, key);
    if (!file.startsWith(root + sep)) throw new Error("invalid_key");
    if (create) await mkdir(dirname(file), { recursive: true });
    try {
      const real = await realpath(dirname(file));
      const realRoot = await realpath(root);
      if (!real.startsWith(realRoot + sep)) throw new Error("invalid_key");
    } catch (e) {
      if (!missing(e)) throw e;
    }
    return file;
  }

  const stat_ = async (key: string) => {
    try {
      const s = await stat(await path(key));
      return s.isFile() ? { size: s.size } : null;
    } catch (e) {
      if (missing(e)) return null;
      throw e;
    }
  };

  return {
    stat: stat_,
    async put(key, body, size) {
      const file = await path(key, true);
      // shortcut: Existenzprüfung + rename ist nicht atomar, reicht bei einem Worker und UUID-Schlüsseln; bei mehreren Writern link() nutzen.
      if (await stat_(key)) throw new Error("exists");
      const tmp = `${file}.${randomUUID()}.part`;
      try {
        await pipeline(body, createWriteStream(tmp, { flags: "wx" }));
        if ((await stat(tmp)).size !== size) throw new Error("size_mismatch");
        await rename(tmp, file);
      } catch (e) {
        await rm(tmp, { force: true });
        throw e;
      }
    },
    async get(key, range) {
      const s = await stat_(key);
      if (!s) return null;
      if (range) checkRange(range, s.size);
      return { size: s.size, stream: createReadStream(await path(key), range) };
    },
    async delete(key) {
      await rm(await path(key), { force: true });
    },
  };
}
