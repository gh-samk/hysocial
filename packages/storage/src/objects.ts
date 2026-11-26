import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { Agent as HttpAgent } from "node:http";
import { Agent as HttpsAgent } from "node:https";
import type { LookupFunction } from "node:net";
import type { Readable } from "node:stream";

/** Freie Objektschlüssel (z. B. Sicherungen), anders als Storage mit seiner festen Medien-Schlüsselform. */
export interface ObjectStore {
  /** Überschreibt einen vorhandenen Schlüssel. size = Gesamtlänge (S3 braucht sie vorab). */
  put(key: string, body: Readable | Buffer, size: number): Promise<void>;
  get(key: string): Promise<{ stream: Readable; size: number } | null>;
  delete(key: string): Promise<void>;
  /** Alle Objekte unter dem Präfix (seitenweise gelesen). */
  list(prefix: string): Promise<{ key: string; size: number }[]>;
}

export type S3Config = { endpoint: string; region: string; accessKey: string; secret: string };

/** Obergrenze der list-Seiten (1000 Objekte je Seite): ein endlos "abgeschnittener" Endpunkt darf den Speicher nicht füllen. */
const MAX_LIST_PAGES = 100;

/**
 * quick: kurze Fristen und kein Wiederholen (Verbindungstest, Liste), damit die Oberfläche nicht minutenlang hängt.
 * lookup: wird beim Verbinden befragt (Pinning gegen DNS-Rebinding); das SDK folgt keinen Weiterleitungen.
 * Die Agents erhalten keepAlive: false, damit pro Client keine offenen Sockets zurückbleiben.
 */
export const s3Client = (c: S3Config, quick = false, lookup?: LookupFunction) =>
  new S3Client({
    endpoint: c.endpoint,
    region: c.region,
    forcePathStyle: true, // MinIO und die meisten S3-kompatiblen Anbieter
    credentials: { accessKeyId: c.accessKey, secretAccessKey: c.secret },
    ...(quick && { maxAttempts: 1 }),
    // requestTimeout = Leerlauf auf dem Socket, nicht die Gesamtdauer: große Uploads bleiben möglich.
    requestHandler: {
      requestTimeout: quick ? 20_000 : 60_000,
      connectionTimeout: 8_000,
      ...(lookup && {
        httpAgent: new HttpAgent({ lookup, keepAlive: false }),
        httpsAgent: new HttpsAgent({ lookup, keepAlive: false }),
      }),
    },
  });

export function s3Objects(client: S3Client, bucket: string): ObjectStore {
  return {
    async put(key, body, size) {
      await client.send(
        new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentLength: size }),
      );
    },
    async get(key) {
      try {
        const r = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        return { size: r.ContentLength ?? 0, stream: r.Body as Readable };
      } catch (e) {
        if ((e as Error).name === "NoSuchKey") return null;
        throw e;
      }
    },
    async delete(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
    async list(prefix) {
      const out: { key: string; size: number }[] = [];
      let token: string | undefined;
      for (let page = 0; ; page++) {
        if (page >= MAX_LIST_PAGES) throw new Error("list_too_long");
        const r = await client.send(
          new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }),
        );
        for (const o of r.Contents ?? []) if (o.Key) out.push({ key: o.Key, size: o.Size ?? 0 });
        token = r.IsTruncated ? r.NextContinuationToken : undefined;
        if (!token) return out;
      }
    },
  };
}
