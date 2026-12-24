import { ConvexError, v } from "convex/values";

import { mutation, query } from "./_generated/server";
import {
  ensureUserProfile,
  getEffectivePostStatus,
  requireAuthenticatedUser,
  requirePermission,
} from "./lib/authHelpers";

export const getCommentsByPostId = query({
  args: {
    postId: v.id("posts"),
  },
  handler: async (ctx, args) => {
    const data = await ctx.db
      .query("comments")
      .withIndex("by_post", q => q.eq("postId", args.postId))
      .order("desc")
      .collect();

    return data;
  },
});

export const createComment = mutation({
  args: {
    body: v.string(),
    postId: v.id("posts"),
  },
  handler: async (ctx, args) => {
    const { user } = await requirePermission(ctx, "canComment");
    const profile = await ensureUserProfile(ctx, user);

    const post = await ctx.db.get("posts", args.postId);
    if (!post) {
      throw new ConvexError("Post not found");
    }
    if (getEffectivePostStatus(post) !== "published") {
      throw new ConvexError("Cannot comment on an unpublished post");
    }

    const trimmedBody = args.body.trim();
    if (!trimmedBody) {
      throw new ConvexError("Comment cannot be empty");
    }

    return await ctx.db.insert("comments", {
      postId: args.postId,
      body: trimmedBody,
      authorId: user._id,
      authorName: profile.name || user.name,
    });
  },
});

export const deleteComment = mutation({
  args: {
    commentId: v.id("comments"),
  },
  handler: async (ctx, args) => {
    const { user, isAdmin } = await requireAuthenticatedUser(ctx);
    const comment = await ctx.db.get("comments", args.commentId);
    if (!comment) {
      throw new ConvexError("Comment not found");
    }

    if (!isAdmin && comment.authorId !== user._id) {
      throw new ConvexError("You can only delete your own comments");
    }

    await ctx.db.delete("comments", args.commentId);
    return { deleted: true };
  },
});
