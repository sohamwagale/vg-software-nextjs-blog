import {
  CreateBucketCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
  PutBucketPolicyCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import crypto from "node:crypto";
import sharp from "sharp";

const DEFAULT_BUCKET = "blog-images";

function getRustFSConfig() {
  const endpoint = process.env.RUSTFS_ENDPOINT ?? "http://127.0.0.1:9000";
  const publicUrl = (process.env.RUSTFS_PUBLIC_URL ?? endpoint).replace(/\/$/, "");
  const accessKeyId = process.env.RUSTFS_ACCESS_KEY ?? "rustfsadmin";
  const secretAccessKey = process.env.RUSTFS_SECRET_KEY ?? "rustfsadmin";
  const bucket = process.env.RUSTFS_BUCKET ?? DEFAULT_BUCKET;
  const region = process.env.RUSTFS_REGION ?? "us-east-1";

  return {
    endpoint,
    publicUrl,
    accessKeyId,
    secretAccessKey,
    bucket,
    region,
  };
}

let s3ClientInstance: S3Client | null = null;
let bucketReady = false;

export function getS3Client(): S3Client {
  if (!s3ClientInstance) {
    const { endpoint, accessKeyId, secretAccessKey, region } = getRustFSConfig();
    s3ClientInstance = new S3Client({
      endpoint,
      region,
      forcePathStyle: true,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });
  }
  return s3ClientInstance;
}

export function getPublicObjectUrl(key: string): string {
  const { publicUrl, bucket } = getRustFSConfig();
  return `${publicUrl}/${bucket}/${key}`;
}

export async function ensureRustFSBucket(): Promise<void> {
  if (bucketReady) {
    return;
  }

  const client = getS3Client();
  const { bucket } = getRustFSConfig();

  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
  }
  catch {
    await client.send(new CreateBucketCommand({ Bucket: bucket }));
  }

  // Ensure public read access so Next.js/browser can render images directly
  const policy = {
    Version: "2012-10-17",
    Statement: [
      {
        Sid: "PublicReadGetObject",
        Effect: "Allow",
        Principal: "*",
        Action: ["s3:GetObject"],
        Resource: [`arn:aws:s3:::${bucket}/*`],
      },
    ],
  };

  try {
    await client.send(
      new PutBucketPolicyCommand({
        Bucket: bucket,
        Policy: JSON.stringify(policy),
      }),
    );
  }
  catch {
    // Ignore if the storage server restricts bucket policy mutations
  }

  bucketReady = true;
}

export type CompressedImageResult = {
  buffer: Buffer;
  contentType: string;
  extension: string;
  originalBytes: number;
  finalBytes: number;
  compressed: boolean;
};

/**
 * Ensures every stored image is in AVIF format.
 * - If already AVIF and within `maxBytes`, keeps the buffer as-is.
 * - Otherwise converts to AVIF with `sharp`, stepping down quality/width if needed to fit below `maxBytes`.
 */
export async function compressImageIfNeeded(
  inputBuffer: Buffer,
  inputContentType: string,
  maxBytes: number,
): Promise<CompressedImageResult> {
  const originalBytes = inputBuffer.byteLength;
  const isAlreadyAvif = inputContentType.toLowerCase() === "image/avif";

  if (isAlreadyAvif && originalBytes <= maxBytes) {
    return {
      buffer: inputBuffer,
      contentType: "image/avif",
      extension: "avif",
      originalBytes,
      finalBytes: originalBytes,
      compressed: false,
    };
  }

  // If not AVIF yet, try a clean high-quality AVIF conversion first.
  if (!isAlreadyAvif) {
    const converted = await sharp(inputBuffer)
      .rotate()
      .avif({ quality: 80, effort: 4 })
      .toBuffer();

    if (converted.byteLength <= maxBytes) {
      return {
        buffer: converted,
        contentType: "image/avif",
        extension: "avif",
        originalBytes,
        finalBytes: converted.byteLength,
        compressed: true,
      };
    }
  }

  const metadata = await sharp(inputBuffer).metadata();
  const originalWidth = metadata.width ?? 1920;

  const widths = [
    originalWidth,
    1920,
    1600,
    1280,
    1024,
    800,
    640,
    480,
  ].filter((w, idx, arr) => w <= originalWidth && arr.indexOf(w) === idx);

  const qualities = [75, 60, 48, 38, 28, 20];

  let bestBuffer: Buffer | null = null;

  for (const width of widths) {
    for (const quality of qualities) {
      const candidate = await sharp(inputBuffer)
        .rotate()
        .resize({ width, withoutEnlargement: true })
        .avif({ quality, effort: 4 })
        .toBuffer();

      if (!bestBuffer || candidate.byteLength < bestBuffer.byteLength) {
        bestBuffer = candidate;
      }

      if (candidate.byteLength <= maxBytes) {
        return {
          buffer: candidate,
          contentType: "image/avif",
          extension: "avif",
          originalBytes,
          finalBytes: candidate.byteLength,
          compressed: true,
        };
      }
    }
  }

  // Fallback: smallest achieved AVIF output
  const finalBuffer = bestBuffer ?? inputBuffer;
  return {
    buffer: finalBuffer,
    contentType: "image/avif",
    extension: "avif",
    originalBytes,
    finalBytes: finalBuffer.byteLength,
    compressed: true,
  };
}

export async function uploadImageToRustFS(params: {
  buffer: Buffer;
  contentType: string;
  prefix: "posts" | "avatars";
  maxBytes: number;
  customKey?: string;
}) {
  await ensureRustFSBucket();

  const processed = await compressImageIfNeeded(
    params.buffer,
    params.contentType,
    params.maxBytes,
  );

  const key
    = params.customKey
      ?? `${params.prefix}/${Date.now()}-${crypto.randomUUID()}.${processed.extension}`;

  const client = getS3Client();
  const { bucket } = getRustFSConfig();

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: processed.buffer,
      ContentType: processed.contentType,
    }),
  );

  return {
    key,
    url: getPublicObjectUrl(key),
    contentType: processed.contentType,
    size: processed.finalBytes,
    originalSize: processed.originalBytes,
    compressed: processed.compressed,
  };
}

export async function deleteImageFromRustFS(key: string): Promise<void> {
  try {
    const client = getS3Client();
    const { bucket } = getRustFSConfig();
    await client.send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: key,
      }),
    );
  }
  catch (err) {
    console.warn(`Failed to delete object "${key}" from RustFS:`, err);
  }
}
