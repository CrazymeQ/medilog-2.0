import fs from "node:fs";
import path from "node:path";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";

const root = path.resolve(process.cwd());
const envPath = path.join(root, ".env.local");
if (!fs.existsSync(envPath)) {
  console.error("NO .env.local");
  process.exit(1);
}
for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const endpoint = process.env.B2_ENDPOINT ?? "";
const region = process.env.B2_REGION ?? "us-west-004";
const keyId = process.env.B2_KEY_ID ?? "";
const secret = process.env.B2_APPLICATION_KEY ?? "";
const bucket = process.env.B2_BUCKET_NAME ?? "";

console.log("env check:", {
  hasEndpoint: Boolean(endpoint),
  hasKeyId: Boolean(keyId),
  hasAppKey: Boolean(secret),
  hasBucket: Boolean(bucket),
  region,
  bucket,
  endpointIsHttps: endpoint.startsWith("https://"),
  endpointMatchesRegion: endpoint.includes(region),
  endpointLooksLikeB2: endpoint.includes("backblazeb2.com"),
});

if (!endpoint || !keyId || !secret || !bucket) {
  console.error("B2 env incomplete");
  process.exit(2);
}

const client = new S3Client({
  endpoint,
  region,
  credentials: { accessKeyId: keyId, secretAccessKey: secret },
});

const key = `users/_selftest/${Date.now()}-probe.txt`;
const body = Buffer.from("medilog-b2-selftest");

try {
  await client.send(
    new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: "text/plain" }),
  );
  console.log("PUT ok");
  const got = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const bytes = await got.Body?.transformToByteArray();
  const text = bytes ? Buffer.from(bytes).toString("utf8") : "";
  console.log("GET ok, match:", text === body.toString("utf8"));
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  console.log("DELETE ok");
  console.log("B2 RESULT: PASS");
} catch (err) {
  console.error("B2 RESULT: FAIL");
  console.error(err.name, err.message);
  process.exit(3);
}
