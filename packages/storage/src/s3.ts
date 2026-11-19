import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Readable } from "node:stream";
import { KEY } from "./keys.ts";
import { checkRange, type Storage } from "./types.ts";

const notFound = (e: unknown) =>
  ["NotFound", "NoSuchKey"].includes((e as Error).name) ||
  (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404;

export function s3Storage(client: S3Client, bucket: string): Storage {
  const k = (key: string) => {
    if (!KEY.test(key)) throw new Error("invalid_key");
    return { Bucket: bucket, Key: key };
  };
  const stat = async (key: string) => {
    try {
      const r = await client.send(new HeadObjectCommand(k(key)));
      return { size: r.ContentLength ?? 0 };
    } catch (e) {
      if (notFound(e)) return null;
      throw e;
    }
  };
  return {
    stat,
    async put(key, body, size) {
      if (await stat(key)) throw new Error("exists");
      // shortcut: Einzel-PutObject (max. 5 GB, passt zu MAX_UPLOAD_MB); darüber Multipart nötig.
      await client.send(new PutObjectCommand({ ...k(key), Body: body, ContentLength: size }));
    },
    async get(key, range) {
      const s = await stat(key);
      if (!s) return null;
      if (range) checkRange(range, s.size);
      const r = await client.send(
        new GetObjectCommand({
          ...k(key),
          Range: range ? `bytes=${range.start}-${range.end}` : undefined,
        }),
      );
      return { size: s.size, stream: r.Body as Readable };
    },
    async delete(key) {
      await client.send(new DeleteObjectCommand(k(key)));
    },
    presignGet: (key, expiresSec, contentType) =>
      getSignedUrl(client, new GetObjectCommand({ ...k(key), ResponseContentType: contentType }), {
        expiresIn: expiresSec,
      }),
  };
}
