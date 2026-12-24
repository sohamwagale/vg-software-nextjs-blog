import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import { internalMutation, mutation, query } from "./_generated/server";
import { createAuthForInvite } from "./auth";
import {
  generateRawToken,
  isConfiguredAdminEmail,
  requireAdmin,
  sha256Hex,
} from "./lib/authHelpers";
import { accountRequestStatusValidator, permissionsValidator } from "./schema";

const ALLOWED_EXPIRY_MINUTES = new Set([5, 15, 30, 60, 1440]);

export const submitAccountRequest = mutation({
  args: {
    email: v.string(),
    name: v.optional(v.string()),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const email = args.email.trim().toLowerCase();
    if (!email || !email.includes("@")) {
      throw new ConvexError("Please enter a valid email address");
    }

    const existingProfile = await ctx.db
      .query("userProfiles")
      .withIndex("by_email", q => q.eq("email", email))
      .first();
    if (existingProfile) {
      throw new ConvexError("An account with this email already exists");
    }

    const existingForEmail = await ctx.db
      .query("accountRequests")
      .withIndex("by_email", q => q.eq("email", email))
      .collect();
    if (existingForEmail.some(req => req.status === "pending")) {
      throw new ConvexError("A pending account request already exists for this email");
    }

    const requestId = await ctx.db.insert("accountRequests", {
      email,
      name: args.name?.trim() || undefined,
      note: args.note?.trim() || undefined,
      status: "pending",
      createdAt: Date.now(),
    });

    return { requestId };
  },
});

export const listAccountRequests = query({
  args: {
    status: v.optional(accountRequestStatusValidator),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);

    const requests = args.status
      ? await ctx.db
          .query("accountRequests")
          .withIndex("by_status", q => q.eq("status", args.status!))
          .order("desc")
          .collect()
      : await ctx.db.query("accountRequests").order("desc").collect();

    return await Promise.all(
      requests.map(async (req) => {
        const invites = await ctx.db
          .query("accountInvites")
          .withIndex("by_requestId", q => q.eq("requestId", req._id))
          .order("desc")
          .take(1);
        const latestInvite = invites[0] ?? null;

        return {
          ...req,
          latestInvite: latestInvite
            ? {
                _id: latestInvite._id,
                expiresAt: latestInvite.expiresAt,
                usedAt: latestInvite.usedAt,
                createdAt: latestInvite.createdAt,
                permissions: latestInvite.permissions,
              }
            : null,
        };
      }),
    );
  },
});

export const rejectAccountRequest = mutation({
  args: {
    requestId: v.id("accountRequests"),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAdmin(ctx);
    const req = await ctx.db.get("accountRequests", args.requestId);
    if (!req) {
      throw new ConvexError("Account request not found");
    }

    await ctx.db.patch("accountRequests", args.requestId, {
      status: "rejected",
      reviewedBy: user._id,
      reviewedAt: Date.now(),
      rejectionReason: args.reason?.trim() || undefined,
    });

    return { rejected: true };
  },
});

export const createInviteForRequest = mutation({
  args: {
    requestId: v.id("accountRequests"),
    expiryMinutes: v.number(),
    permissions: permissionsValidator,
  },
  handler: async (ctx, args) => {
    const { user } = await requireAdmin(ctx);
    if (!ALLOWED_EXPIRY_MINUTES.has(args.expiryMinutes)) {
      throw new ConvexError("Invalid expiry duration");
    }

    const req = await ctx.db.get("accountRequests", args.requestId);
    if (!req) {
      throw new ConvexError("Account request not found");
    }

    const oldInvites = await ctx.db
      .query("accountInvites")
      .withIndex("by_requestId", q => q.eq("requestId", args.requestId))
      .collect();
    const now = Date.now();
    for (const old of oldInvites) {
      if (!old.usedAt && old.expiresAt > now) {
        await ctx.db.patch("accountInvites", old._id, { expiresAt: now });
      }
    }

    const rawToken = generateRawToken();
    const tokenHash = await sha256Hex(rawToken);
    const expiresAt = now + args.expiryMinutes * 60 * 1000;

    await ctx.db.insert("accountInvites", {
      requestId: req._id,
      email: req.email,
      tokenHash,
      expiresAt,
      createdBy: user._id,
      createdAt: now,
      permissions: args.permissions,
    });

    await ctx.db.patch("accountRequests", req._id, {
      status: "approved",
      reviewedBy: user._id,
      reviewedAt: now,
      rejectionReason: undefined,
    });

    await ctx.scheduler.runAfter(0, internal.inviteActions.sendInviteEmail, {
      email: req.email,
      name: req.name,
      token: rawToken,
      expiryMinutes: args.expiryMinutes,
    });

    return {
      email: req.email,
      expiresAt,
      expiryMinutes: args.expiryMinutes,
      setupPath: `/auth/setup?token=${rawToken}`,
    };
  },
});

export const createDirectInvite = mutation({
  args: {
    email: v.string(),
    name: v.optional(v.string()),
    requestId: v.optional(v.id("accountRequests")),
    expiryMinutes: v.number(),
    permissions: permissionsValidator,
  },
  handler: async (ctx, args) => {
    const { user } = await requireAdmin(ctx);
    const email = args.email.trim().toLowerCase();
    if (!email || !email.includes("@")) {
      throw new ConvexError("Please enter a valid email address");
    }
    if (!ALLOWED_EXPIRY_MINUTES.has(args.expiryMinutes)) {
      throw new ConvexError("Invalid expiry duration");
    }

    const existingProfile = await ctx.db
      .query("userProfiles")
      .withIndex("by_email", q => q.eq("email", email))
      .first();
    if (existingProfile) {
      throw new ConvexError("An account with this email already exists");
    }

    const now = Date.now();

    // Invalidate previous unused invites for this email
    const oldInvites = await ctx.db
      .query("accountInvites")
      .withIndex("by_email", q => q.eq("email", email))
      .collect();
    for (const old of oldInvites) {
      if (!old.usedAt && old.expiresAt > now) {
        await ctx.db.patch("accountInvites", old._id, { expiresAt: now });
      }
    }

    let requestId = args.requestId;
    if (requestId) {
      const req = await ctx.db.get("accountRequests", requestId);
      if (req) {
        await ctx.db.patch("accountRequests", req._id, {
          status: "approved",
          reviewedBy: user._id,
          reviewedAt: now,
          rejectionReason: undefined,
        });
      }
      else {
        requestId = undefined;
      }
    }

    const rawToken = generateRawToken();
    const tokenHash = await sha256Hex(rawToken);
    const expiresAt = now + args.expiryMinutes * 60 * 1000;

    await ctx.db.insert("accountInvites", {
      requestId,
      email,
      tokenHash,
      expiresAt,
      createdBy: user._id,
      createdAt: now,
      permissions: args.permissions,
    });

    await ctx.scheduler.runAfter(0, internal.inviteActions.sendInviteEmail, {
      email,
      name: args.name?.trim() || undefined,
      token: rawToken,
      expiryMinutes: args.expiryMinutes,
    });

    return {
      email,
      expiresAt,
      expiryMinutes: args.expiryMinutes,
      setupPath: `/auth/setup?token=${rawToken}`,
    };
  },
});

export const getInviteByToken = query({
  args: {
    token: v.string(),
    nowMs: v.number(),
  },
  handler: async (ctx, args) => {
    const trimmed = args.token.trim();
    if (!trimmed) {
      return { valid: false as const, reason: "Missing setup token" };
    }

    const tokenHash = await sha256Hex(trimmed);
    const invite = await ctx.db
      .query("accountInvites")
      .withIndex("by_tokenHash", q => q.eq("tokenHash", tokenHash))
      .first();

    if (!invite) {
      return { valid: false as const, reason: "Invalid setup link" };
    }

    if (invite.usedAt) {
      return { valid: false as const, reason: "This setup link has already been used" };
    }

    if (invite.expiresAt <= args.nowMs) {
      return { valid: false as const, reason: "This setup link has expired" };
    }

    const request = invite.requestId
      ? await ctx.db.get("accountRequests", invite.requestId)
      : null;

    return {
      valid: true as const,
      email: invite.email,
      suggestedName: request?.name ?? "",
      expiresAt: invite.expiresAt,
      permissions: invite.permissions,
    };
  },
});

export const generateInviteAvatarUploadUrl = mutation({
  args: {
    token: v.string(),
  },
  handler: async (ctx, args) => {
    const tokenHash = await sha256Hex(args.token.trim());
    const invite = await ctx.db
      .query("accountInvites")
      .withIndex("by_tokenHash", q => q.eq("tokenHash", tokenHash))
      .first();

    if (!invite || invite.usedAt || invite.expiresAt <= Date.now()) {
      throw new ConvexError("Invalid or expired setup link");
    }

    return await ctx.storage.generateUploadUrl();
  },
});

export const completeInviteSetup = mutation({
  args: {
    token: v.string(),
    name: v.string(),
    password: v.string(),
    bio: v.optional(v.string()),
    avatarStorageId: v.optional(v.id("_storage")),
    avatarUrl: v.optional(v.string()),
    avatarKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const trimmedToken = args.token.trim();
    const trimmedName = args.name.trim();
    if (!trimmedToken) {
      throw new ConvexError("Missing setup token");
    }
    if (trimmedName.length < 2) {
      throw new ConvexError("Name must be at least 2 characters");
    }
    if (args.password.length < 8) {
      throw new ConvexError("Password must be at least 8 characters");
    }

    const tokenHash = await sha256Hex(trimmedToken);
    const invite = await ctx.db
      .query("accountInvites")
      .withIndex("by_tokenHash", q => q.eq("tokenHash", tokenHash))
      .first();

    if (!invite) {
      throw new ConvexError("Invalid setup link");
    }
    if (invite.usedAt) {
      throw new ConvexError("This setup link has already been used");
    }
    const now = Date.now();
    if (invite.expiresAt <= now) {
      throw new ConvexError("This setup link has expired. Please ask an admin to resend it.");
    }

    const auth = createAuthForInvite(ctx);
    const signUpResult = await auth.api.signUpEmail({
      body: {
        email: invite.email,
        name: trimmedName,
        password: args.password,
      },
    });

    const userId = signUpResult?.user?.id;
    if (!userId) {
      throw new ConvexError("Failed to create account");
    }

    const isAdmin = isConfiguredAdminEmail(invite.email);

    await ctx.db.insert("userProfiles", {
      userId,
      email: invite.email,
      name: trimmedName,
      bio: args.bio?.trim() || undefined,
      avatarStorageId: args.avatarStorageId,
      avatarUrl: args.avatarUrl,
      avatarKey: args.avatarKey,
      role: isAdmin ? "admin" : "user",
      canCreatePost: isAdmin ? true : invite.permissions.canCreatePost,
      canComment: isAdmin ? true : invite.permissions.canComment,
      canEditOwnPost: isAdmin ? true : invite.permissions.canEditOwnPost,
      canDeleteOwnPost: isAdmin ? true : invite.permissions.canDeleteOwnPost,
      isSuspended: false,
      createdAt: now,
    });

    await ctx.db.patch("accountInvites", invite._id, {
      usedAt: now,
    });

    return {
      email: invite.email,
      name: trimmedName,
    };
  },
});

export const markInviteSentLog = internalMutation({
  args: {
    email: v.string(),
    delivered: v.boolean(),
  },
  handler: async (_ctx, _args) => {
    return null;
  },
});
