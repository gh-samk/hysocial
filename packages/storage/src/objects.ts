import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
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

/** quick: kurze Fristen und kein Wiederholen (Verbindungstest, Liste), damit die Oberfläche nicht minutenlang hängt. */
export const s3Client = (c: S3Config, quick = false) =>
  new S3Client({
    endpoint: c.endpoint,
    region: c.region,
    forcePathStyle: true, // MinIO und die meisten S3-kompatiblen Anbieter
    credentials: { accessKeyId: c.accessKey, secretAccessKey: c.secret },
    ...(quick && {
      maxAttempts: 1,
      requestHandler: { requestTimeout: 20_000, connectionTimeout: 8_000 },
    }),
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
      do {
        const r = await client.send(
          new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }),
        );
        for (const o of r.Contents ?? []) if (o.Key) out.push({ key: o.Key, size: o.Size ?? 0 });
        token = r.IsTruncated ? r.NextContinuationToken : undefined;
      } while (token);
      return out;
    },
  };
}
