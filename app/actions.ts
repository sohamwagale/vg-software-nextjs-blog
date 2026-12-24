"use server";

import type z from "zod";

import { fetchMutation, fetchQuery } from "convex/nextjs";
import { updateTag } from "next/cache";
import { redirect } from "next/navigation";

import { api } from "@/convex/_generated/api";
import { getToken } from "@/lib/auth-server";
import { deleteImageFromRustFS, uploadImageToRustFS } from "@/lib/rustfs";

import { postSchema } from "./schemas/blog";

export async function createBlogAction(values: z.infer<typeof postSchema>) {
  let status: "pending" | "published" = "pending";

  try {
    const parsed = postSchema.safeParse(values);

    if (!parsed.success) {
      return {
        error: "Invalid post data. Please check all fields.",
      };
    }

    const token = await getToken();
    const settings = await fetchQuery(api.settings.getImageSettings, {});

    const arrayBuffer = await parsed.data.image.arrayBuffer();
    const uploaded = await uploadImageToRustFS({
      buffer: Buffer.from(arrayBuffer),
      contentType: parsed.data.image.type,
      prefix: "posts",
      maxBytes: settings.maxImageSizeBytes,
    });

    const result = await fetchMutation(
      api.posts.createPost,
      {
        body: parsed.data.content,
        title: parsed.data.title,
        imageUrl: uploaded.url,
        imageKey: uploaded.key,
      },
      { token },
    );
    status = result.status;
  }
  catch (err) {
    return {
      error: err instanceof Error
        ? err.message
        : "Failed to create post",
    };
  }

  updateTag("blog");
  if (status === "published") {
    return redirect("/blog");
  }
  return redirect("/my-posts?submitted=1");
}

export async function deleteRustFSObjectAction(key: string) {
  if (!key) {
    return;
  }
  await deleteImageFromRustFS(key);
}

export async function revalidateBlogCache() {
  updateTag("blog");
}
