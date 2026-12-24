import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) {
    return;
  }
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].trim();
    }
  }
}

function convexRun(fnName, argsObj) {
  const cliArgs = ["convex", "run", fnName];
  if (argsObj) {
    const json = JSON.stringify(argsObj);
    cliArgs.push(
      process.platform === "win32"
        ? `"${json.replace(/"/g, "\\\"")}"`
        : json,
    );
  }
  const output = execFileSync("npx", cliArgs, {
    encoding: "utf8",
    shell: process.platform === "win32",
  }).trim();
  return output
    ? JSON.parse(output)
    : null;
}

async function streamToBuffer(stream) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk)
      ? chunk
      : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function convertToAvifBelowLimit(buffer, maxBytes) {
  const initial = await sharp(buffer)
    .rotate()
    .avif({ quality: 80, effort: 4 })
    .toBuffer();

  if (initial.byteLength <= maxBytes) {
    return initial;
  }

  const meta = await sharp(buffer).metadata();
  const originalWidth = meta.width ?? 1920;
  const widths = [
    originalWidth,
    1600,
    1280,
    1024,
    800,
    640,
    480,
  ].filter(
    (w, i, arr) => w <= originalWidth && arr.indexOf(w) === i,
  );
  const qualities = [75, 60, 48, 38, 28, 20];

  let best = initial;
  for (const width of widths) {
    for (const quality of qualities) {
      const candidate = await sharp(buffer)
        .rotate()
        .resize({ width, withoutEnlargement: true })
        .avif({ quality, effort: 4 })
        .toBuffer();
      if (candidate.byteLength < best.byteLength) {
        best = candidate;
      }
      if (candidate.byteLength <= maxBytes) {
        return candidate;
      }
    }
  }

  return best;
}

async function main() {
  loadEnvLocal();

  const endpoint = process.env.RUSTFS_ENDPOINT ?? "http://127.0.0.1:9000";
  const publicUrl = (process.env.RUSTFS_PUBLIC_URL ?? endpoint).replace(/\/$/, "");
  const bucket = process.env.RUSTFS_BUCKET ?? "blog-images";
  const region = process.env.RUSTFS_REGION ?? "us-east-1";
  const accessKeyId = process.env.RUSTFS_ACCESS_KEY ?? "rustfsadmin";
  const secretAccessKey = process.env.RUSTFS_SECRET_KEY ?? "rustfsadmin";

  const client = new S3Client({
    endpoint,
    region,
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
  });

  const settings = convexRun("settings:getImageSettings") ?? {
    maxImageSizeBytes: 2 * 1024 * 1024,
  };

  const posts = convexRun("migrations:listPostsWithNonAvifImages") ?? [];
  const profiles = convexRun("migrations:listProfilesWithNonAvifAvatars") ?? [];

  console.log(
    `Found ${posts.length} post image(s) and ${profiles.length} avatar(s) to convert to AVIF.`,
  );

  for (const post of posts) {
    const obj = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: post.imageKey }),
    );
    const inputBuffer = await streamToBuffer(obj.Body);
    const avifBuffer = await convertToAvifBelowLimit(
      inputBuffer,
      settings.maxImageSizeBytes,
    );
    const newKey = post.imageKey.replace(/\.[^/.]+$/, ".avif");
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: newKey,
        Body: avifBuffer,
        ContentType: "image/avif",
      }),
    );
    const newUrl = `${publicUrl}/${bucket}/${newKey}`;
    convexRun("migrations:patchPostRustFSImage", {
      postId: post._id,
      imageUrl: newUrl,
      imageKey: newKey,
    });
    if (newKey !== post.imageKey) {
      await client.send(
        new DeleteObjectCommand({ Bucket: bucket, Key: post.imageKey }),
      );
    }
    console.log(
      `Converted post "${post.title}": ${post.imageKey} (${inputBuffer.byteLength} B) -> ${newKey} (${avifBuffer.byteLength} B)`,
    );
  }

  for (const profile of profiles) {
    const obj = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: profile.avatarKey }),
    );
    const inputBuffer = await streamToBuffer(obj.Body);
    const avifBuffer = await convertToAvifBelowLimit(
      inputBuffer,
      settings.maxImageSizeBytes,
    );
    const newKey = profile.avatarKey.replace(/\.[^/.]+$/, ".avif");
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: newKey,
        Body: avifBuffer,
        ContentType: "image/avif",
      }),
    );
    const newUrl = `${publicUrl}/${bucket}/${newKey}`;
    convexRun("migrations:patchProfileRustFSAvatar", {
      profileId: profile._id,
      avatarUrl: newUrl,
      avatarKey: newKey,
    });
    if (newKey !== profile.avatarKey) {
      await client.send(
        new DeleteObjectCommand({ Bucket: bucket, Key: profile.avatarKey }),
      );
    }
    console.log(
      `Converted avatar ${profile._id}: ${profile.avatarKey} (${inputBuffer.byteLength} B) -> ${newKey} (${avifBuffer.byteLength} B)`,
    );
  }

  // Verify what remains in the bucket
  const listed = await client.send(new ListObjectsV2Command({ Bucket: bucket }));
  console.log("Current objects in RustFS bucket:");
  for (const item of listed.Contents ?? []) {
    console.log(` - ${item.Key} (${item.Size} B)`);
  }
}

main().catch((err) => {
  console.error("Conversion failed:", err);
  process.exit(1);
});
