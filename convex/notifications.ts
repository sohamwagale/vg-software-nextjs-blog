import { ConvexError, v } from "convex/values";

import { mutation, query } from "./_generated/server";
import { getAuthUserOrNull } from "./lib/authHelpers";

export const getMyNotifications = query({
  args: {
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await getAuthUserOrNull(ctx);
    if (!user) {
      return [];
    }

    const limit = Math.min(args.limit ?? 30, 100);
    return await ctx.db
      .query("notifications")
      .withIndex("by_userId", q => q.eq("userId", user._id))
      .order("desc")
      .take(limit);
  },
});

export const getUnreadCount = query({
  args: {},
  handler: async (ctx) => {
    const user = await getAuthUserOrNull(ctx);
    if (!user) {
      return 0;
    }

    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_userId_read", q =>
        q.eq("userId", user._id).eq("read", false))
      .take(100);

    return unread.length;
  },
});

export const markAsRead = mutation({
  args: {
    notificationId: v.id("notifications"),
  },
  handler: async (ctx, args) => {
    const user = await getAuthUserOrNull(ctx);
    if (!user) {
      throw new ConvexError("Not authenticated");
    }

    const notification = await ctx.db.get("notifications", args.notificationId);
    if (!notification || notification.userId !== user._id) {
      throw new ConvexError("Notification not found");
    }

    await ctx.db.patch("notifications", args.notificationId, { read: true });
    return { read: true };
  },
});

export const markAllAsRead = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await getAuthUserOrNull(ctx);
    if (!user) {
      throw new ConvexError("Not authenticated");
    }

    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_userId_read", q =>
        q.eq("userId", user._id).eq("read", false))
      .collect();

    for (const item of unread) {
      await ctx.db.patch("notifications", item._id, { read: true });
    }

    return { updated: unread.length };
  },
});
