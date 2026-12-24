import { ConvexError, v } from "convex/values";

import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./lib/authHelpers";

const DEFAULT_MAX_IMAGE_SIZE_MB = 2;

export const getImageSettings = query({
  args: {},
  handler: async (ctx) => {
    const setting = await ctx.db
      .query("appSettings")
      .withIndex("by_key", q => q.eq("key", "image"))
      .unique();

    const maxImageSizeMB = setting?.maxImageSizeMB ?? DEFAULT_MAX_IMAGE_SIZE_MB;

    return {
      maxImageSizeMB,
      maxImageSizeBytes: Math.round(maxImageSizeMB * 1024 * 1024),
      updatedAt: setting?.updatedAt ?? null,
    };
  },
});

export const updateImageSettings = mutation({
  args: {
    maxImageSizeMB: v.number(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAdmin(ctx);

    if (
      !Number.isFinite(args.maxImageSizeMB)
      || args.maxImageSizeMB < 0.1
      || args.maxImageSizeMB > 20
    ) {
      throw new ConvexError(
        "Image upload size limit must be between 0.1 MB and 20 MB.",
      );
    }

    const rounded = Math.round(args.maxImageSizeMB * 100) / 100;
    const now = Date.now();

    const existing = await ctx.db
      .query("appSettings")
      .withIndex("by_key", q => q.eq("key", "image"))
      .unique();

    if (existing) {
      await ctx.db.patch("appSettings", existing._id, {
        maxImageSizeMB: rounded,
        updatedBy: user._id,
        updatedAt: now,
      });
    }
    else {
      await ctx.db.insert("appSettings", {
        key: "image",
        maxImageSizeMB: rounded,
        updatedBy: user._id,
        updatedAt: now,
      });
    }

    return {
      maxImageSizeMB: rounded,
      maxImageSizeBytes: Math.round(rounded * 1024 * 1024),
      updatedAt: now,
    };
  },
});
