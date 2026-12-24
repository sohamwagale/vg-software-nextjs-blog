import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";

import { mutation, query } from "./_generated/server";
import {
  ensureUserProfile,
  getAuthUserOrNull,
  getEffectivePostStatus,
  getProfileByUserId,
  isEffectiveAdmin,
  requireAdmin,
  requireAuthenticatedUser,
  requirePermission,
} from "./lib/authHelpers";
import { postStatusValidator } from "./schema";

async function resolvePostWithImage(ctx: QueryCtx, post: Doc<"posts">) {
  const imageUrl
    = post.imageUrl
      ?? (post.imageStorageId !== undefined
        ? await ctx.storage.getUrl(post.imageStorageId)
        : null);

  return {
    ...post,
    status: getEffectivePostStatus(post),
    imageUrl,
  };
}

async function deletePostAndChildren(ctx: MutationCtx, postId: Id<"posts">) {
  const post = await ctx.db.get("posts", postId);
  if (!post) {
    return;
  }

  const comments = await ctx.db
    .query("comments")
    .withIndex("by_post", q => q.eq("postId", postId))
    .collect();

  for (const comment of comments) {
    await ctx.db.delete("comments", comment._id);
  }

  if (post.imageStorageId) {
    await ctx.storage.delete(post.imageStorageId);
  }

  await ctx.db.delete("posts", postId);
}

export const createPost = mutation({
  args: {
    title: v.string(),
    body: v.string(),
    imageStorageId: v.optional(v.id("_storage")),
    imageUrl: v.optional(v.string()),
    imageKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user, isAdmin } = await requirePermission(ctx, "canCreatePost");
    const profile = await ensureUserProfile(ctx, user);

    const now = Date.now();
    const initialStatus: "pending" | "published" = isAdmin
      ? "published"
      : "pending";

    const blogArticle = await ctx.db.insert("posts", {
      title: args.title.trim(),
      body: args.body.trim(),
      authorId: user._id,
      authorName: profile.name || user.name,
      imageStorageId: args.imageStorageId,
      imageUrl: args.imageUrl,
      imageKey: args.imageKey,
      status: initialStatus,
      updatedAt: now,
      ...(isAdmin
        ? { reviewedBy: user._id, reviewedAt: now }
        : {}),
    });

    return {
      postId: blogArticle,
      status: initialStatus,
    };
  },
});

export const getPosts = query({
  args: {},
  handler: async (ctx) => {
    const posts = await ctx.db.query("posts").order("desc").collect();
    const publishedPosts = posts.filter(
      post => getEffectivePostStatus(post) === "published",
    );

    return await Promise.all(
      publishedPosts.map(post => resolvePostWithImage(ctx, post)),
    );
  },
});

export const getMyPosts = query({
  args: {},
  handler: async (ctx) => {
    const user = await getAuthUserOrNull(ctx);
    if (!user) {
      return [];
    }
    const posts = await ctx.db
      .query("posts")
      .withIndex("by_author", q => q.eq("authorId", user._id))
      .order("desc")
      .collect();

    return await Promise.all(
      posts.map(post => resolvePostWithImage(ctx, post)),
    );
  },
});

export const getAllPostsForAdmin = query({
  args: {
    status: v.optional(postStatusValidator),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);

    const posts = await ctx.db.query("posts").order("desc").collect();
    const filtered = args.status
      ? posts.filter(post => getEffectivePostStatus(post) === args.status)
      : posts;

    return await Promise.all(
      filtered.map(post => resolvePostWithImage(ctx, post)),
    );
  },
});

export const generateImageUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireAuthenticatedUser(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

export const getPostById = query({
  args: {
    postId: v.id("posts"),
  },
  handler: async (ctx, args) => {
    const post = await ctx.db.get("posts", args.postId);

    if (!post) {
      return null;
    }

    const effectiveStatus = getEffectivePostStatus(post);
    if (effectiveStatus !== "published") {
      const user = await getAuthUserOrNull(ctx);
      if (!user) {
        return null;
      }
      const profile = await getProfileByUserId(ctx, user._id);
      const isAdmin = isEffectiveAdmin(user, profile);
      const isAuthor = post.authorId === user._id;
      if (!isAdmin && !isAuthor) {
        return null;
      }
    }

    return await resolvePostWithImage(ctx, post);
  },
});

export const updateOwnPost = mutation({
  args: {
    postId: v.id("posts"),
    title: v.string(),
    body: v.string(),
    imageStorageId: v.optional(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    const { user, isAdmin } = await requireAuthenticatedUser(ctx);
    const post = await ctx.db.get("posts", args.postId);
    if (!post) {
      throw new ConvexError("Post not found");
    }

    if (!isAdmin && post.authorId !== user._id) {
      throw new ConvexError("You can only edit your own posts");
    }

    if (!isAdmin) {
      await requirePermission(ctx, "canEditOwnPost");
    }

    const now = Date.now();
    const nextStatus = isAdmin
      ? getEffectivePostStatus(post)
      : "pending";

    await ctx.db.patch("posts", args.postId, {
      title: args.title.trim(),
      body: args.body.trim(),
      ...(args.imageStorageId !== undefined
        ? { imageStorageId: args.imageStorageId }
        : {}),
      status: nextStatus,
      updatedAt: now,
      ...(isAdmin
        ? {}
        : { rejectionNote: undefined }),
    });

    return { postId: args.postId, status: nextStatus };
  },
});

export const deleteOwnPost = mutation({
  args: {
    postId: v.id("posts"),
  },
  handler: async (ctx, args) => {
    const { user, isAdmin } = await requireAuthenticatedUser(ctx);
    const post = await ctx.db.get("posts", args.postId);
    if (!post) {
      throw new ConvexError("Post not found");
    }

    if (!isAdmin && post.authorId !== user._id) {
      throw new ConvexError("You can only delete your own posts");
    }

    if (!isAdmin) {
      await requirePermission(ctx, "canDeleteOwnPost");
    }

    await deletePostAndChildren(ctx, args.postId);
    return { deleted: true };
  },
});

export const approvePost = mutation({
  args: {
    postId: v.id("posts"),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAdmin(ctx);
    const post = await ctx.db.get("posts", args.postId);
    if (!post) {
      throw new ConvexError("Post not found");
    }

    const now = Date.now();
    await ctx.db.patch("posts", args.postId, {
      status: "published",
      rejectionNote: undefined,
      reviewedBy: user._id,
      reviewedAt: now,
      updatedAt: now,
    });

    if (post.authorId !== "deleted") {
      await ctx.db.insert("notifications", {
        userId: post.authorId,
        type: "post_published",
        title: "Blog post published",
        message: `Your post "${post.title}" has been approved and is now live.`,
        postId: post._id,
        read: false,
        createdAt: now,
      });
    }

    return { status: "published" as const };
  },
});

export const discardPost = mutation({
  args: {
    postId: v.id("posts"),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAdmin(ctx);
    const post = await ctx.db.get("posts", args.postId);
    if (!post) {
      throw new ConvexError("Post not found");
    }

    const now = Date.now();
    const trimmedNote = args.note?.trim() || undefined;

    await ctx.db.patch("posts", args.postId, {
      status: "discarded",
      rejectionNote: trimmedNote,
      reviewedBy: user._id,
      reviewedAt: now,
      updatedAt: now,
    });

    if (post.authorId !== "deleted") {
      await ctx.db.insert("notifications", {
        userId: post.authorId,
        type: "post_discarded",
        title: "Blog post discarded",
        message: trimmedNote
          ? `Your post "${post.title}" was discarded: ${trimmedNote}`
          : `Your post "${post.title}" was discarded by an admin.`,
        postId: post._id,
        read: false,
        createdAt: now,
      });
    }

    return { status: "discarded" as const };
  },
});

export const adminUpdatePost = mutation({
  args: {
    postId: v.id("posts"),
    title: v.string(),
    body: v.string(),
    status: v.optional(postStatusValidator),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAdmin(ctx);
    const post = await ctx.db.get("posts", args.postId);
    if (!post) {
      throw new ConvexError("Post not found");
    }

    const now = Date.now();
    await ctx.db.patch("posts", args.postId, {
      title: args.title.trim(),
      body: args.body.trim(),
      ...(args.status
        ? { status: args.status, reviewedBy: user._id, reviewedAt: now }
        : {}),
      updatedAt: now,
    });

    return { postId: args.postId };
  },
});

export const adminDeletePost = mutation({
  args: {
    postId: v.id("posts"),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const post = await ctx.db.get("posts", args.postId);
    await deletePostAndChildren(ctx, args.postId);
    return { deleted: true, imageKey: post?.imageKey ?? null };
  },
});

type searchResultTypes = {
  _id: string;
  title: string;
  body: string;
};

export const searchPosts = query({
  args: {
    term: v.string(),
    limit: v.number(),
  },
  handler: async (ctx, args) => {
    const limit = args.limit;
    const results: Array<searchResultTypes> = [];
    const seen = new Set<string>();

    const pushDocs = (docs: Array<Doc<"posts">>) => {
      for (const doc of docs) {
        if (seen.has(doc._id))
          continue;
        if (getEffectivePostStatus(doc) !== "published")
          continue;

        seen.add(doc._id);
        results.push({
          _id: doc._id,
          title: doc.title,
          body: doc.body,
        });
        if (results.length >= limit)
          break;
      }
    };

    const titleMatches = await ctx.db
      .query("posts")
      .withSearchIndex("search_title", q => q.search("title", args.term))
      .take(limit * 3);

    pushDocs(titleMatches);

    if (results.length < limit) {
      const bodyMatches = await ctx.db
        .query("posts")
        .withSearchIndex("search_body", q => q.search("body", args.term))
        .take(limit * 3);

      pushDocs(bodyMatches);
    }

    return results;
  },
});
