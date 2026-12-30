import { setTimeout as sleep } from "node:timers/promises";
import {
  type CORSRule,
  GetBucketCorsCommand,
  PutBucketCorsCommand,
  type S3Client,
} from "@aws-sdk/client-s3";

interface BucketCorsOptions {
  bucket: string;
  origin: string;
  quickAttempts: number;
  quickDelayMs: number;
  slowDelayMs: number;
  attemptTimeoutMs: number;
}

const UPLOAD_METHOD = "POST";
const NO_RULES_YET = "NoSuchCORSConfiguration";

function uploadRule(origin: string): CORSRule {
  return {
    AllowedOrigins: [origin],
    AllowedMethods: ["GET", "HEAD", UPLOAD_METHOD],
    AllowedHeaders: ["*"],
    ExposeHeaders: ["ETag"],
    MaxAgeSeconds: 3600,
  };
}

function allowsUploadsFrom(rule: CORSRule, origin: string): boolean {
  return (
    rule.AllowedOrigins?.includes(origin) === true &&
    rule.AllowedMethods?.includes(UPLOAD_METHOD) === true
  );
}

async function currentRules(
  client: S3Client,
  bucket: string,
  abortSignal: AbortSignal,
): Promise<CORSRule[]> {
  try {
    const answer = await client.send(new GetBucketCorsCommand({ Bucket: bucket }), { abortSignal });
    return answer.CORSRules ?? [];
  } catch (cause) {
    if (cause instanceof Error && cause.name === NO_RULES_YET) return [];
    throw cause;
  }
}

async function addUploadRule(
  client: S3Client,
  bucket: string,
  origin: string,
  abortSignal: AbortSignal,
): Promise<void> {
  const rules = await currentRules(client, bucket, abortSignal);
  if (rules.some((rule) => allowsUploadsFrom(rule, origin))) return;
  await client.send(
    new PutBucketCorsCommand({
      Bucket: bucket,
      CORSConfiguration: { CORSRules: [...rules, uploadRule(origin)] },
    }),
    { abortSignal },
  );
}

export async function allowBrowserUploads(
  client: S3Client,
  options: BucketCorsOptions,
  reportTrouble: (error: string) => void,
  signal: AbortSignal,
): Promise<void> {
  const { bucket, origin, quickAttempts, quickDelayMs, slowDelayMs, attemptTimeoutMs } = options;
  for (let attempt = 1; ; attempt += 1) {
    try {
      const timeout = AbortSignal.timeout(attemptTimeoutMs);
      await addUploadRule(client, bucket, origin, AbortSignal.any([signal, timeout]));
      return;
    } catch (cause) {
      signal.throwIfAborted();
      if (attempt === quickAttempts) reportTrouble(String(cause));
    }
    await sleep(attempt < quickAttempts ? quickDelayMs : slowDelayMs, undefined, { signal });
  }
}
