import { fetchQuery } from "convex/nextjs";
import { NextResponse } from "next/server";

import { api } from "@/convex/_generated/api";
import { getToken } from "@/lib/auth-server";
import { uploadImageToRustFS } from "@/lib/rustfs";

export async function POST(request: Request) {
  try {
    const token = await getToken();
    if (!token) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Missing image file" }, { status: 400 });
    }

    if (!file.type.startsWith("image/")) {
      return NextResponse.json(
        { error: "Only image files are allowed" },
        { status: 400 },
      );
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
    console.error("Profile avatar upload failed:", err);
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
