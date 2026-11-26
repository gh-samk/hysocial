import { mkdtemp, readFile, symlink, mkdir, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { S3Client } from "@aws-sdk/client-s3";
import { describe, expect, it, vi } from "vitest";
import { s3Objects } from "./objects.ts";
import { createStorage, localStorage, s3Storage, storageKey } from "./index.ts";

const ID = "123e4567-e89b-42d3-a456-426614174000";
const text = async (s: Readable) => {
  let out = "";
  for await (const c of s) out += c;
  return out;
};

describe("storageKey", () => {
  it("baut Schlüssel nur aus UUID, Variante und Endung", () => {
    expect(storageKey(ID, "web", "mp4")).toBe(`media/${ID}/web.mp4`);
    expect(storageKey(ID, "feed", "jpg")).toBe(`media/${ID}/feed.jpg`);
  });
  it("lehnt Traversal, Schrägstriche, Nullbytes und fremde Varianten ab", () => {
    for (const bad of ["../x", `${ID}/..`, `${ID}\0`, "a/b", ID.toUpperCase(), ""])
      expect(() => storageKey(bad, "web", "mp4")).toThrow();
    for (const ext of ["../a", "mp4/x", "a\0", "", "toolong"])
      expect(() => storageKey(ID, "web", ext)).toThrow();
    expect(() => storageKey(ID, "../web" as never, "mp4")).toThrow();
  });
});

describe("localStorage", () => {
  const setup = async () => {
    const dir = await mkdtemp(join(tmpdir(), "hy-storage-"));
    return { dir, st: localStorage(dir) };
  };
  const key = storageKey(ID, "original", "bin");

  it("put/get/stat/delete, Range, kein Überschreiben", async () => {
    const { st } = await setup();
    await st.put(key, Readable.from(["0123456789"]), 10);
    expect(await st.stat(key)).toEqual({ size: 10 });
    expect(await text((await st.get(key))!.stream)).toBe("0123456789");
    expect(await text((await st.get(key, { start: 2, end: 4 }))!.stream)).toBe("234");
    await expect(st.get(key, { start: 5, end: 10 })).rejects.toThrow(RangeError);
    await expect(st.put(key, Readable.from(["x"]), 1)).rejects.toThrow("exists");
    await st.delete(key);
    expect(await st.get(key)).toBeNull();
    await st.delete(key); // idempotent
  });

  it("lehnt falsche Größe ab und hinterlässt keine Teildatei", async () => {
    const { st, dir } = await setup();
    await expect(st.put(key, Readable.from(["abc"]), 5)).rejects.toThrow("size_mismatch");
    expect(await st.stat(key)).toBeNull();
    expect(await readdir(join(dir, "media", ID))).toEqual([]);
  });

  it("verlässt root nie: ungültige Schlüssel und Symlinks", async () => {
    const { st, dir } = await setup();
    for (const bad of [
      "../etc/passwd",
      `media/${ID}/../../x.bin`,
      `media/${ID}/original.bin\0`,
      "/abs",
    ])
      await expect(st.stat(bad)).rejects.toThrow("invalid_key");
    const outside = await mkdtemp(join(tmpdir(), "hy-outside-"));
    await mkdir(join(dir, "media"));
    await symlink(outside, join(dir, "media", ID));
    await expect(st.put(key, Readable.from(["x"]), 1)).rejects.toThrow("invalid_key");
    expect(await readdir(outside)).toEqual([]);
    await expect(readFile(join(outside, "original.bin"))).rejects.toThrow();
  });
});

describe("s3Storage", () => {
  const client = new S3Client({
    region: "r",
    endpoint: "https://s3.example.com",
    forcePathStyle: true,
    credentials: { accessKeyId: "a", secretAccessKey: "s" },
  });
  const key = storageKey(ID, "web", "mp4");

  it("presignGet enthält Ablauf und Schlüssel", async () => {
    const url = new URL(await s3Storage(client, "bkt").presignGet!(key, 60));
    expect(url.searchParams.get("X-Amz-Expires")).toBe("60");
    expect(url.pathname).toBe(`/bkt/${key}`);
  });

  it("presignGet setzt den Content-Type der Antwort aus der Mime-Angabe", async () => {
    const url = new URL(await s3Storage(client, "bkt").presignGet!(key, 60, "video/mp4"));
    expect(url.searchParams.get("response-content-type")).toBe("video/mp4");
  });

  it("put/get/stat/delete gegen Fake-Client", async () => {
    const calls: { name: string; input: Record<string, unknown> }[] = [];
    let stored = false;
    vi.spyOn(client, "send").mockImplementation((async (cmd: {
      constructor: { name: string };
      input: Record<string, unknown>;
    }) => {
      calls.push({ name: cmd.constructor.name, input: cmd.input });
      if (cmd.constructor.name === "HeadObjectCommand") {
        if (!stored) throw Object.assign(new Error("x"), { name: "NotFound" });
        return { ContentLength: 10 };
      }
      if (cmd.constructor.name === "PutObjectCommand") stored = true;
      if (cmd.constructor.name === "GetObjectCommand") return { Body: Readable.from(["234"]) };
      return {};
    }) as never);
    const st = s3Storage(client, "bkt");
    expect(await st.stat(key)).toBeNull();
    await st.put(key, Readable.from(["0123456789"]), 10);
    await expect(st.put(key, Readable.from(["x"]), 1)).rejects.toThrow("exists");
    expect(await text((await st.get(key, { start: 2, end: 4 }))!.stream)).toBe("234");
    expect(calls.find((c) => c.name === "GetObjectCommand")?.input.Range).toBe("bytes=2-4");
    await st.delete(key);
    await expect(st.stat("../x")).rejects.toThrow("invalid_key");
  });
});

describe("createStorage", () => {
  it("wählt den Adapter nach STORAGE_DRIVER", () => {
    const base = { MEDIA_DIR: "/x", S3_REGION: "r" } as const;
    expect(createStorage({ ...base, STORAGE_DRIVER: "local" }).presignGet).toBeUndefined();
    expect(() => createStorage({ ...base, STORAGE_DRIVER: "s3" })).toThrow("s3_config_incomplete");
    expect(
      createStorage({
        ...base,
        STORAGE_DRIVER: "s3",
        S3_ENDPOINT: "https://s3.example.com",
        S3_BUCKET: "b",
        S3_ACCESS_KEY: "a",
        S3_SECRET_KEY: "s",
      }).presignGet,
    ).toBeDefined();
  });
});

describe("s3Objects.list", () => {
  it("bricht bei endlos abgeschnittenen Seiten ab statt den Speicher zu füllen", async () => {
    const send = vi.fn(async () => ({
      Contents: [{ Key: "a", Size: 1 }],
      IsTruncated: true,
      NextContinuationToken: "t",
    }));
    await expect(s3Objects({ send } as never, "b").list("p/")).rejects.toThrow("list_too_long");
    expect(send).toHaveBeenCalledTimes(100);
  });
  it("liest mehrere Seiten bis IsTruncated endet", async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({
        Contents: [{ Key: "a" }],
        IsTruncated: true,
        NextContinuationToken: "t",
      })
      .mockResolvedValueOnce({ Contents: [{ Key: "b", Size: 2 }] });
    expect(await s3Objects({ send } as never, "b").list("")).toEqual([
      { key: "a", size: 0 },
      { key: "b", size: 2 },
    ]);
  });
});
