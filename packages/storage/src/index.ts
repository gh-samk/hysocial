import { S3Client } from "@aws-sdk/client-s3";
import type { Env } from "@hysocial/config";
import { localStorage } from "./local.ts";
import { s3Storage } from "./s3.ts";
import type { Storage } from "./types.ts";

export * from "./keys.ts";
export { localStorage, s3Storage };
export type { Storage, ByteRange } from "./types.ts";

export type StorageEnv = Pick<
  Env,
  | "STORAGE_DRIVER"
  | "MEDIA_DIR"
  | "S3_ENDPOINT"
  | "S3_REGION"
  | "S3_BUCKET"
  | "S3_ACCESS_KEY"
  | "S3_SECRET_KEY"
>;

export function createStorage(env: StorageEnv): Storage {
  if (env.STORAGE_DRIVER === "local") return localStorage(env.MEDIA_DIR);
  if (!(env.S3_ENDPOINT && env.S3_BUCKET && env.S3_ACCESS_KEY && env.S3_SECRET_KEY))
    throw new Error("s3_config_incomplete");
  const client = new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    forcePathStyle: true, // MinIO und die meisten S3-kompatiblen Anbieter
    credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
  });
  return s3Storage(client, env.S3_BUCKET);
}
