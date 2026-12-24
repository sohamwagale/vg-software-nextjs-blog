import { v } from "convex/values";

import { internalMutation, internalQuery } from "./_generated/server";

export const listPostsWithLegacyImages = internalQuery({
  args: {},
  handler: async (ctx) => {
    const posts = await ctx.db.query("posts").collect();
    const results: Array<{
      _id: string;
      title: string;
      imageStorageId: string;
      sourceUrl: string;
    }> = [];

    for (const post of posts) {
      if (post.imageStorageId && !post.imageUrl) {
        const sourceUrl = await ctx.storage.getUrl(post.imageStorageId);
        if (sourceUrl) {
          results.push({
            _id: post._id,
            title: post.title,
            imageStorageId: post.imageStorageId,
            sourceUrl,
          });
        }
      }
    }

    return results;
  },
});

export const listProfilesWithLegacyAvatars = internalQuery({
  args: {},
  handler: async (ctx) => {
    const profiles = await ctx.db.query("userProfiles").collect();
    const results: Array<{
      _id: string;
      userId: string;
      avatarStorageId: string;
      sourceUrl: string;
    }> = [];

    for (const profile of profiles) {
      if (profile.avatarStorageId && !profile.avatarUrl) {
        const sourceUrl = await ctx.storage.getUrl(profile.avatarStorageId);
        if (sourceUrl) {
          results.push({
            _id: profile._id,
            userId: profile.userId,
            avatarStorageId: profile.avatarStorageId,
            sourceUrl,
          });
        }
      }
    }

    return results;
  },
});

export const patchPostRustFSImage = internalMutation({
  args: {
    postId: v.id("posts"),
    imageUrl: v.string(),
    imageKey: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch("posts", args.postId, {
      imageUrl: args.imageUrl,
      imageKey: args.imageKey,
    });
    return { updated: true };
  },
});

export const patchProfileRustFSAvatar = internalMutation({
  args: {
    profileId: v.id("userProfiles"),
    avatarUrl: v.string(),
    avatarKey: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch("userProfiles", args.profileId, {
      avatarUrl: args.avatarUrl,
      avatarKey: args.avatarKey,
    });
    return { updated: true };
  },
});

export const listPostsWithNonAvifImages = internalQuery({
  args: {},
  handler: async (ctx) => {
    const posts = await ctx.db.query("posts").collect();
    return posts
      .filter(p => p.imageKey && !p.imageKey.toLowerCase().endsWith(".avif"))
      .map(p => ({
        _id: p._id,
        title: p.title,
        imageKey: p.imageKey!,
        imageUrl: p.imageUrl ?? "",
      }));
  },
});

export const listProfilesWithNonAvifAvatars = internalQuery({
  args: {},
  handler: async (ctx) => {
    const profiles = await ctx.db.query("userProfiles").collect();
    return profiles
      .filter(p => p.avatarKey && !p.avatarKey.toLowerCase().endsWith(".avif"))
      .map(p => ({
        _id: p._id,
        avatarKey: p.avatarKey!,
        avatarUrl: p.avatarUrl ?? "",
      }));
  },
});
