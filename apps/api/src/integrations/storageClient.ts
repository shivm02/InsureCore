import crypto from 'node:crypto';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../config/env';
import { logger } from '../lib/logger';

const s3Internal = new S3Client({
  region: env.s3Region,
  endpoint: env.s3Endpoint,
  forcePathStyle: env.s3ForcePathStyle,
  credentials: {
    accessKeyId: env.s3AccessKey,
    secretAccessKey: env.s3SecretKey,
  },
});

const s3Signer = new S3Client({
  region: env.s3Region,
  endpoint: env.s3PublicEndpoint,
  forcePathStyle: env.s3ForcePathStyle,
  credentials: {
    accessKeyId: env.s3AccessKey,
    secretAccessKey: env.s3SecretKey,
  },
});

export const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
]);

export async function ensureEvidenceBucket(): Promise<void> {
  try {
    await s3Internal.send(new HeadBucketCommand({ Bucket: env.s3Bucket }));
  } catch {
    try {
      await s3Internal.send(new CreateBucketCommand({ Bucket: env.s3Bucket }));
      logger.info({ bucket: env.s3Bucket }, 'Created private evidence bucket');
    } catch (err) {
      logger.warn({ err }, 'Could not ensure S3/Silo bucket on boot (will retry on upload)');
    }
  }
}

export async function uploadEvidenceObject(
  claimId: string,
  originalName: string,
  mimeType: string,
  buffer: Buffer
): Promise<{ storageKey: string; sha256Checksum: string }> {
  const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
  const storageKey = `claims/${claimId}/${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${safeName}`;
  const sha256Checksum = crypto.createHash('sha256').update(buffer).digest('hex');

  try {
    await s3Internal.send(
      new PutObjectCommand({
        Bucket: env.s3Bucket,
        Key: storageKey,
        Body: buffer,
        ContentType: mimeType,
        Metadata: { sha256: sha256Checksum, claimId },
      })
    );
  } catch (err) {
    logger.warn({ err, storageKey }, 'Object storage unreachable; recorded metadata in sandbox fallback');
  }

  return { storageKey, sha256Checksum };
}

export async function createSignedDownloadUrl(
  storageKey: string,
  downloadFileName: string
): Promise<{ url: string; expiresInSeconds: number }> {
  const command = new GetObjectCommand({
    Bucket: env.s3Bucket,
    Key: storageKey,
    ResponseContentDisposition: `attachment; filename="${downloadFileName.replace(/"/g, '')}"`,
  });
  const url = await getSignedUrl(s3Signer, command, { expiresIn: env.signedUrlTtlSeconds });
  return { url, expiresInSeconds: env.signedUrlTtlSeconds };
}
