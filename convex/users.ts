import { ConvexError, v } from "convex/values";

import { components } from "./_generated/api";
import { env, internalMutation, mutation, query } from "./_generated/server";
import { createAuthForInvite } from "./auth";
import {
  ensureUserProfile,
  getAuthUserOrNull,
  getEffectivePostStatus,
  getProfileByUserId,
  isEffectiveAdmin,
  requireAdmin,
  requireAuthenticatedUser,
} from "./lib/authHelpers";

export const syncMyProfile = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await getAuthUserOrNull(ctx);
    if (!user) {
      return null;
    }

    const profile = await ensureUserProfile(ctx, user);
    const avatarUrl
      = profile.avatarUrl
        ?? (profile.avatarStorageId
          ? await ctx.storage.getUrl(profile.avatarStorageId)
          : null);

    return {
      ...profile,
      avatarUrl,
      isAdmin: isEffectiveAdmin(user, profile),
    };
  },
});

export const getMyProfile = query({
  args: {},
  handler: async (ctx) => {
    const user = await getAuthUserOrNull(ctx);
    if (!user) {
      return null;
    }

    const profile = await getProfileByUserId(ctx, user._id);
    const avatarUrl
      = profile?.avatarUrl
        ?? (profile?.avatarStorageId
          ? await ctx.storage.getUrl(profile.avatarStorageId)
          : null);

    const isAdmin = isEffectiveAdmin(user, profile);

    return {
      userId: user._id,
      email: user.email,
      name: profile?.name ?? user.name,
      bio: profile?.bio ?? "",
      avatarUrl,
      role: isAdmin ? ("admin" as const) : ("user" as const),
      canCreatePost: isAdmin
        ? true
        : (profile?.canCreatePost ?? true),
      canComment: isAdmin
        ? true
        : (profile?.canComment ?? true),
      canEditOwnPost: isAdmin
        ? true
        : (profile?.canEditOwnPost ?? true),
      canDeleteOwnPost: isAdmin
        ? true
        : (profile?.canDeleteOwnPost ?? true),
      isSuspended: profile?.isSuspended ?? false,
      isAdmin,
    };
  },
});

export const updateMyProfile = mutation({
  args: {
    name: v.string(),
    bio: v.optional(v.string()),
    avatarStorageId: v.optional(v.id("_storage")),
    avatarUrl: v.optional(v.string()),
    avatarKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuthenticatedUser(ctx);
    const profile = await ensureUserProfile(ctx, user);

    await ctx.db.patch("userProfiles", profile._id, {
      name: args.name.trim(),
      bio: args.bio?.trim() || undefined,
      ...(args.avatarStorageId !== undefined
        ? { avatarStorageId: args.avatarStorageId }
        : {}),
      ...(args.avatarUrl !== undefined
        ? { avatarUrl: args.avatarUrl }
        : {}),
      ...(args.avatarKey !== undefined
        ? { avatarKey: args.avatarKey }
        : {}),
    });

    return { updated: true };
  },
});

export const listUsersForAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);

    const profiles = await ctx.db.query("userProfiles").order("desc").collect();

    return await Promise.all(
      profiles.map(async (profile) => {
        const avatarUrl = profile.avatarStorageId
          ? await ctx.storage.getUrl(profile.avatarStorageId)
          : null;

        const posts = await ctx.db
          .query("posts")
          .withIndex("by_author", q => q.eq("authorId", profile.userId))
          .collect();

        const comments = await ctx.db
          .query("comments")
          .withIndex("by_author", q => q.eq("authorId", profile.userId))
          .collect();

        return {
          ...profile,
          avatarUrl,
          postCount: posts.length,
          publishedPostCount: posts.filter(
            p => getEffectivePostStatus(p) === "published",
          ).length,
          commentCount: comments.length,
        };
      }),
    );
  },
});

export const updateUserPermissions = mutation({
  args: {
    userId: v.string(),
    canCreatePost: v.boolean(),
    canComment: v.boolean(),
    canEditOwnPost: v.boolean(),
    canDeleteOwnPost: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { user: admin } = await requireAdmin(ctx);
    const profile = await getProfileByUserId(ctx, args.userId);
    if (!profile) {
      throw new ConvexError("User profile not found");
    }

    if (profile.userId === admin._id) {
      throw new ConvexError("You cannot revoke your own admin permissions");
    }

    await ctx.db.patch("userProfiles", profile._id, {
      canCreatePost: args.canCreatePost,
      canComment: args.canComment,
      canEditOwnPost: args.canEditOwnPost,
      canDeleteOwnPost: args.canDeleteOwnPost,
    });

    await ctx.db.insert("notifications", {
      userId: profile.userId,
      type: "permission_updated",
      title: "Permissions updated",
      message: "An admin updated your account permissions.",
      read: false,
      createdAt: Date.now(),
    });

    return { updated: true };
  },
});

export const toggleUserSuspension = mutation({
  args: {
    userId: v.string(),
    isSuspended: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { user: admin } = await requireAdmin(ctx);
    const profile = await getProfileByUserId(ctx, args.userId);
    if (!profile) {
      throw new ConvexError("User profile not found");
    }

    if (profile.userId === admin._id) {
      throw new ConvexError("You cannot suspend your own account");
    }

    await ctx.db.patch("userProfiles", profile._id, {
      isSuspended: args.isSuspended,
    });

    // If suspending, revoke active sessions via Better Auth adapter
    if (args.isSuspended) {
      await ctx.runMutation(components.betterAuth.adapter.deleteMany, {
        input: {
          model: "session",
          where: [
            { field: "userId", value: args.userId },
          ],
        },
        paginationOpts: { numItems: 100, cursor: null },
      });
    }

    return { isSuspended: args.isSuspended };
  },
});

export const deleteUserAccount = mutation({
  args: {
    userId: v.string(),
    mode: v.union(v.literal("cascade"), v.literal("keep_published")),
  },
  handler: async (ctx, args) => {
    const { user: admin } = await requireAdmin(ctx);
    if (args.userId === admin._id) {
      throw new ConvexError("You cannot delete your own admin account");
    }

    const profile = await getProfileByUserId(ctx, args.userId);

    // 1. Delete user's comments
    const comments = await ctx.db
      .query("comments")
      .withIndex("by_author", q => q.eq("authorId", args.userId))
      .collect();
    for (const comment of comments) {
      await ctx.db.delete("comments", comment._id);
    }

    // 2. Handle user's posts according to chosen mode
    const posts = await ctx.db
      .query("posts")
      .withIndex("by_author", q => q.eq("authorId", args.userId))
      .collect();

    for (const post of posts) {
      const status = getEffectivePostStatus(post);
      if (args.mode === "keep_published" && status === "published") {
        await ctx.db.patch("posts", post._id, {
          authorId: "deleted",
          authorName: "Deleted User",
        });
      }
      else {
        const postComments = await ctx.db
          .query("comments")
          .withIndex("by_post", q => q.eq("postId", post._id))
          .collect();
        for (const pc of postComments) {
          await ctx.db.delete("comments", pc._id);
        }
        if (post.imageStorageId) {
          await ctx.storage.delete(post.imageStorageId);
        }
        await ctx.db.delete("posts", post._id);
      }
    }

    // 3. Delete user's notifications
    const notifications = await ctx.db
      .query("notifications")
      .withIndex("by_userId", q => q.eq("userId", args.userId))
      .collect();
    for (const n of notifications) {
      await ctx.db.delete("notifications", n._id);
    }

    // 4. Delete avatar storage and profile
    if (profile) {
      if (profile.avatarStorageId) {
        await ctx.storage.delete(profile.avatarStorageId);
      }
      await ctx.db.delete("userProfiles", profile._id);
    }

    // 5. Delete Better Auth sessions, accounts, and user record
    await ctx.runMutation(components.betterAuth.adapter.deleteMany, {
      input: {
        model: "session",
        where: [
          { field: "userId", value: args.userId },
        ],
      },
      paginationOpts: { numItems: 100, cursor: null },
    });

    await ctx.runMutation(components.betterAuth.adapter.deleteMany, {
      input: {
        model: "account",
        where: [
          { field: "userId", value: args.userId },
        ],
      },
      paginationOpts: { numItems: 100, cursor: null },
    });

    await ctx.runMutation(components.betterAuth.adapter.deleteOne, {
      input: {
        model: "user",
        where: [
          { field: "_id", value: args.userId },
        ],
      },
    });

    return { deleted: true, mode: args.mode };
  },
});

export const seedAdminAccount = internalMutation({
  args: {
    email: v.optional(v.string()),
    password: v.optional(v.string()),
    name: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const email = (args.email ?? env.ADMIN_EMAIL)?.trim().toLowerCase();
    const password = args.password ?? env.ADMIN_PASSWORD;
    const name = (args.name ?? "Admin").trim();

    if (!email || !password) {
      throw new ConvexError(
        "ADMIN_EMAIL and ADMIN_PASSWORD must be set in Convex env vars or passed as arguments.",
      );
    }

    // If profile already exists, ensure it is promoted to admin.
    const existingProfile = await ctx.db
      .query("userProfiles")
      .withIndex("by_email", q => q.eq("email", email))
      .first();

    if (existingProfile) {
      await ctx.db.patch("userProfiles", existingProfile._id, {
        role: "admin",
        canCreatePost: true,
        canComment: true,
        canEditOwnPost: true,
        canDeleteOwnPost: true,
        isSuspended: false,
      });
      return { status: "already_exists_promoted" as const, email };
    }

    const auth = createAuthForInvite(ctx);
    let userId: string | undefined;

    try {
      const created = await auth.api.signUpEmail({
        body: {
          email,
          name,
          password,
        },
      });
      userId = created?.user?.id;
    }
    catch {
      // User may already exist in Better Auth without a userProfiles row
      const existingUser = (await ctx.runQuery(
        components.betterAuth.adapter.findOne,
        {
          model: "user",
          where: [
            { field: "email", value: email },
          ],
        },
      )) as { _id?: string; id?: string; name?: string } | null;

      userId = existingUser?._id ?? existingUser?.id;
      if (!userId) {
        throw new ConvexError("Failed to create or locate admin user");
      }
    }

    if (!userId) {
      throw new ConvexError("Failed to create admin account");
    }

    await ctx.db.insert("userProfiles", {
      userId,
      email,
      name,
      role: "admin",
      canCreatePost: true,
      canComment: true,
      canEditOwnPost: true,
      canDeleteOwnPost: true,
      isSuspended: false,
      createdAt: Date.now(),
    });

    return { status: "created" as const, email };
  },
});

export const updateAdminEmail = internalMutation({
  args: {
    oldEmail: v.string(),
    newEmail: v.string(),
  },
  handler: async (ctx, args) => {
    const oldEmail = args.oldEmail.trim().toLowerCase();
    const newEmail = args.newEmail.trim().toLowerCase();

    if (!newEmail || !newEmail.includes("@")) {
      throw new ConvexError("Invalid new email address");
    }

    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_email", q => q.eq("email", oldEmail))
      .first();

    if (!profile) {
      throw new ConvexError(`No user profile found for ${oldEmail}`);
    }

    const conflict = await ctx.db
      .query("userProfiles")
      .withIndex("by_email", q => q.eq("email", newEmail))
      .first();
    if (conflict) {
      throw new ConvexError(`Another account already uses ${newEmail}`);
    }

    await ctx.runMutation(components.betterAuth.adapter.updateOne, {
      input: {
        model: "user",
        where: [
          { field: "_id", value: profile.userId },
        ],
        update: { email: newEmail },
      },
    });

    await ctx.db.patch("userProfiles", profile._id, {
      email: newEmail,
    });

    return {
      updated: true,
      userId: profile.userId,
      oldEmail,
      newEmail,
    };
  },
});

export const adminCreateUser = mutation({
  args: {
    email: v.string(),
    password: v.string(),
    name: v.optional(v.string()),
    requestId: v.optional(v.id("accountRequests")),
    permissions: v.object({
      canCreatePost: v.boolean(),
      canComment: v.boolean(),
      canEditOwnPost: v.boolean(),
      canDeleteOwnPost: v.boolean(),
    }),
  },
  handler: async (ctx, args) => {
    const { user: admin } = await requireAdmin(ctx);

    const email = args.email.trim().toLowerCase();
    if (!email || !email.includes("@")) {
      throw new ConvexError("Please enter a valid email address");
    }
    if (args.password.length < 8) {
      throw new ConvexError("Password must be at least 8 characters");
    }

    const existingProfile = await ctx.db
      .query("userProfiles")
      .withIndex("by_email", q => q.eq("email", email))
      .first();
    if (existingProfile) {
      throw new ConvexError("An account with this email already exists");
    }

    const displayName = (args.name?.trim() || email.split("@")[0] || "User").trim();

    const auth = createAuthForInvite(ctx);
    const created = await auth.api.signUpEmail({
      body: {
        email,
        name: displayName,
        password: args.password,
      },
    });

    const userId = created?.user?.id;
    if (!userId) {
      throw new ConvexError("Failed to create account");
    }

    const now = Date.now();
    await ctx.db.insert("userProfiles", {
      userId,
      email,
      name: displayName,
      role: "user",
      canCreatePost: args.permissions.canCreatePost,
      canComment: args.permissions.canComment,
      canEditOwnPost: args.permissions.canEditOwnPost,
      canDeleteOwnPost: args.permissions.canDeleteOwnPost,
      isSuspended: false,
      createdAt: now,
    });

    if (args.requestId) {
      const req = await ctx.db.get("accountRequests", args.requestId);
      if (req) {
        await ctx.db.patch("accountRequests", req._id, {
          status: "approved",
          reviewedBy: admin._id,
          reviewedAt: now,
          rejectionReason: undefined,
        });
      }
    }

    return {
      userId,
      email,
      name: displayName,
    };
  },
});
