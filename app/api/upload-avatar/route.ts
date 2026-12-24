import { fetchQuery } from "convex/nextjs";
import { NextResponse } from "next/server";

import { api } from "@/convex/_generated/api";
import { uploadImageToRustFS } from "@/lib/rustfs";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const token = formData.get("token");

    if (!(file instanceof File) || typeof token !== "string" || !token.trim()) {
      return NextResponse.json(
        { error: "Missing file or invite token" },
        { status: 400 },
      );
    }

    if (!file.type.startsWith("image/")) {
      return NextResponse.json(
        { error: "Only image files are allowed" },
        { status: 400 },
      );
    }

    const invite = await fetchQuery(api.accountRequests.getInviteByToken, {
      token,
      nowMs: Date.now(),
    });

    if (!invite.valid) {
      return NextResponse.json({ error: invite.reason }, { status: 403 });
    }

    const settings = await fetchQuery(api.settings.getImageSettings, {});
    const arrayBuffer = await file.arrayBuffer();
    const uploaded = await uploadImageToRustFS({
      buffer: Buffer.from(arrayBuffer),
      contentType: file.type,
      prefix: "avatars",
      maxBytes: settings.maxImageSizeBytes,
    });

    return NextResponse.json(uploaded);
  }
  catch (err) {
    console.error("Avatar upload failed:", err);
    return NextResponse.json(
      {
        error: err instanceof Error
          ? err.message
          : "Upload failed",
      },
      { status: 500 },
    );
  }
}
