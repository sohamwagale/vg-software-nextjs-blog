import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketPolicyCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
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

async function ensureBucket(client, bucket) {
  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
  }
  catch {
    await client.send(new CreateBucketCommand({ Bucket: bucket }));
    console.log(`Created bucket "${bucket}" in RustFS.`);
  }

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
    // Ignore if server doesn't support bucket policies
  }
}

async function compressIfNeeded(buffer, contentType, maxBytes) {
  const isAlreadyAvif = contentType.toLowerCase() === "image/avif";
  if (isAlreadyAvif && buffer.byteLength <= maxBytes) {
    return {
      buffer,
      contentType: "image/avif",
      ext: "avif",
      compressed: false,
    };
  }

  if (!isAlreadyAvif) {
    const converted = await sharp(buffer)
      .rotate()
      .avif({ quality: 80, effort: 4 })
      .toBuffer();
    if (converted.byteLength <= maxBytes) {
      return {
        buffer: converted,
        contentType: "image/avif",
        ext: "avif",
        compressed: true,
      };
    }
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
  ].filter(
    (w, i, arr) => w <= originalWidth && arr.indexOf(w) === i,
  );
  const qualities = [75, 60, 45, 32, 20];

  let best = null;
  for (const width of widths) {
    for (const quality of qualities) {
      const candidate = await sharp(buffer)
        .rotate()
        .resize({ width, withoutEnlargement: true })
        .avif({ quality, effort: 4 })
        .toBuffer();
      if (!best || candidate.byteLength < best.byteLength) {
        best = candidate;
      }
      if (candidate.byteLength <= maxBytes) {
        return {
          buffer: candidate,
          contentType: "image/avif",
          ext: "avif",
          compressed: true,
        };
      }
    }
  }

  return {
    buffer: best ?? buffer,
    contentType: "image/avif",
    ext: "avif",
    compressed: true,
  };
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

  await ensureBucket(client, bucket);

  const settings = convexRun("settings:getImageSettings") ?? {
    maxImageSizeBytes: 2 * 1024 * 1024,
  };

  const posts = convexRun("migrations:listPostsWithLegacyImages") ?? [];
  const profiles = convexRun("migrations:listProfilesWithLegacyAvatars") ?? [];

  console.log(
    `Found ${posts.length} post image(s) and ${profiles.length} avatar(s) in Convex storage to migrate.`,
  );

  for (const post of posts) {
    const res = await fetch(post.sourceUrl);
    if (!res.ok) {
      console.warn(`Skipping post "${post.title}" — download failed (${res.status})`);
      continue;
    }
    const contentType = res.headers.get("content-type") ?? "image/jpeg";
    const inputBuffer = Buffer.from(await res.arrayBuffer());
    const processed = await compressIfNeeded(
      inputBuffer,
      contentType,
      settings.maxImageSizeBytes,
    );
    const key = `posts/migrated-${post._id}-${crypto.randomUUID().slice(0, 8)}.${processed.ext}`;
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: processed.buffer,
        ContentType: processed.contentType,
      }),
    );
    const url = `${publicUrl}/${bucket}/${key}`;
    convexRun("migrations:patchPostRustFSImage", {
      postId: post._id,
      imageUrl: url,
      imageKey: key,
    });
    console.log(
      `Migrated post "${post.title}" -> ${key} (${processed.compressed ? "compressed to AVIF" : "original"})`,
    );
  }

  for (const profile of profiles) {
    const res = await fetch(profile.sourceUrl);
    if (!res.ok) {
      console.warn(`Skipping profile ${profile._id} — download failed (${res.status})`);
      continue;
    }
    const contentType = res.headers.get("content-type") ?? "image/jpeg";
    const inputBuffer = Buffer.from(await res.arrayBuffer());
    const processed = await compressIfNeeded(
      inputBuffer,
      contentType,
      settings.maxImageSizeBytes,
    );
    const key = `avatars/migrated-${profile._id}-${crypto.randomUUID().slice(0, 8)}.${processed.ext}`;
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: processed.buffer,
        ContentType: processed.contentType,
      }),
    );
    const url = `${publicUrl}/${bucket}/${key}`;
    convexRun("migrations:patchProfileRustFSAvatar", {
      profileId: profile._id,
      avatarUrl: url,
      avatarKey: key,
    });
    console.log(
      `Migrated avatar ${profile._id} -> ${key} (${processed.compressed ? "compressed to AVIF" : "original"})`,
    );
  }

  console.log("Migration complete!");
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
