// Backblaze B2 private document storage.
// When B2 env vars are unset, uploads no-op gracefully and presigning throws.
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

function b2Env() {
  return {
    endpoint: process.env.B2_ENDPOINT ?? "",
    region: process.env.B2_REGION ?? "us-west-004",
    keyId: process.env.B2_KEY_ID ?? "",
    applicationKey: process.env.B2_APPLICATION_KEY ?? "",
    bucket: process.env.B2_BUCKET_NAME ?? "",
  };
}

export function isB2Configured(): boolean {
  const e = b2Env();
  return Boolean(e.endpoint && e.keyId && e.applicationKey && e.bucket);
}

function newClient(env: ReturnType<typeof b2Env>): S3Client {
  return new S3Client({
    endpoint: env.endpoint,
    region: env.region,
    credentials: {
      accessKeyId: env.keyId,
      secretAccessKey: env.applicationKey,
    },
  });
}

export interface B2UploadInput {
  userId: string;
  recordId: string;
  buffer: Buffer;
  mimeType: string;
  ext: string;
}

/**
 * Uploads a file under `users/${userId}/${recordId}.${ext}`.
 * Returns the object key, or `null` when B2 is not configured.
 */
export async function uploadToB2(input: B2UploadInput): Promise<string | null> {
  if (!isB2Configured()) {
    console.warn("[MediLog] B2 not configured; skipping document upload.");
    return null;
  }

  const env = b2Env();
  const client = newClient(env);
  const objectKey = `users/${input.userId}/${input.recordId}.${input.ext}`;
  await client.send(
    new PutObjectCommand({
      Bucket: env.bucket,
      Key: objectKey,
      Body: input.buffer,
      ContentType: input.mimeType,
    }),
  );
  return objectKey;
}

/**
 * Downloads a private object from B2 into a Buffer.
 * Returns null (with a logged error) if unconfigured, missing, or on failure.
 */
export async function downloadFromB2(objectKey: string): Promise<Buffer | null> {
  if (!isB2Configured()) {
    console.warn("[MediLog] B2 not configured; cannot download", objectKey);
    return null;
  }
  if (!objectKey) return null;

  try {
    const env = b2Env();
    const client = newClient(env);
    const res = await client.send(
      new GetObjectCommand({ Bucket: env.bucket, Key: objectKey }),
    );
    if (!res.Body) {
      console.error("[MediLog] B2 object has no body:", objectKey);
      return null;
    }
    // SDK v3 Body supports transformToByteArray(); fallback to async iterate.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const body = res.Body as any;
    if (typeof body.transformToByteArray === "function") {
      const bytes = await body.transformToByteArray();
      return Buffer.from(bytes);
    }
    const chunks: Buffer[] = [];
    for await (const chunk of body) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  } catch (err) {
    console.error("[MediLog] B2 download failed:", objectKey, err);
    return null;
  }
}

/**
 * Returns a short-lived signed URL (default 15 minutes) for a private object.
 */
export async function getB2PresignedUrl(
  objectKey: string,
  expiresInSeconds = 900,
): Promise<string> {
  if (!isB2Configured()) {
    throw new Error("Backblaze B2 is not configured.");
  }
  const env = b2Env();
  const client = newClient(env);
  const command = new GetObjectCommand({ Bucket: env.bucket, Key: objectKey });
  return await getSignedUrl(client, command, { expiresIn: expiresInSeconds });
}
