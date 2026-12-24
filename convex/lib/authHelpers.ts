import { ConvexError } from "convex/values";

import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

import { env } from "../_generated/server";
import { authComponent } from "../auth";

export type UserPermissions = {
  canCreatePost: boolean;
  canComment: boolean;
  canEditOwnPost: boolean;
  canDeleteOwnPost: boolean;
};

export type UserProfileDoc = Doc<"userProfiles">;

export type AuthUserLike = {
  _id: string;
  email: string;
  name: string;
};

export function isConfiguredAdminEmail(
  email: string | undefined | null,
): boolean {
  const configured = env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!configured || !email) {
    return false;
  }
  return email.trim().toLowerCase() === configured;
}

export async function getAuthUserOrNull(
  ctx: QueryCtx | MutationCtx,
): Promise<AuthUserLike | null> {
  const user = await authComponent.safeGetAuthUser(ctx);
  if (!user) {
    return null;
  }
  return {
    _id: user._id,
    email: user.email,
    name: user.name,
  };
}

export async function getProfileByUserId(
  ctx: QueryCtx | MutationCtx,
  userId: string,
): Promise<UserProfileDoc | null> {
  return await ctx.db
    .query("userProfiles")
    .withIndex("by_userId", q => q.eq("userId", userId))
    .unique();
}

export async function getEffectiveProfile(
  ctx: QueryCtx | MutationCtx,
  user: AuthUserLike,
): Promise<UserProfileDoc | null> {
  return await getProfileByUserId(ctx, user._id);
}

/**
 * Ensures the signed-in user has a profile document in `userProfiles`.
 * Bootstraps `role: "admin"` if their email matches `ADMIN_EMAIL`.
 */
export async function ensureUserProfile(
  ctx: MutationCtx,
  user: AuthUserLike,
): Promise<UserProfileDoc> {
  const existing = await getProfileByUserId(ctx, user._id);
  const shouldBeAdmin = isConfiguredAdminEmail(user.email);

  if (existing) {
    if (shouldBeAdmin && existing.role !== "admin") {
      await ctx.db.patch("userProfiles", existing._id, {
        role: "admin",
        canCreatePost: true,
        canComment: true,
        canEditOwnPost: true,
        canDeleteOwnPost: true,
        isSuspended: false,
      });
      const updated = await ctx.db.get("userProfiles", existing._id);
      if (updated) {
        return updated;
      }
    }
    return existing;
  }

  const profileId = await ctx.db.insert("userProfiles", {
    userId: user._id,
    email: user.email.toLowerCase(),
    name: user.name,
    role: shouldBeAdmin ? "admin" : "user",
    canCreatePost: true,
    canComment: true,
    canEditOwnPost: true,
    canDeleteOwnPost: true,
    isSuspended: false,
    createdAt: Date.now(),
  });

  const created = await ctx.db.get("userProfiles", profileId);
  if (!created) {
    throw new ConvexError("Failed to create user profile");
  }
  return created;
}

export function isEffectiveAdmin(
  user: AuthUserLike,
  profile: UserProfileDoc | null,
): boolean {
  if (profile?.isSuspended) {
    return false;
  }
  return profile?.role === "admin" || isConfiguredAdminEmail(user.email);
}

export async function requireAuthenticatedUser(
  ctx: QueryCtx | MutationCtx,
): Promise<{
  user: AuthUserLike;
  profile: UserProfileDoc | null;
  isAdmin: boolean;
}> {
  const user = await getAuthUserOrNull(ctx);
  if (!user) {
    throw new ConvexError("Not authenticated");
  }
  const profile = await getProfileByUserId(ctx, user._id);
  if (profile?.isSuspended) {
    throw new ConvexError("Your account has been suspended");
  }
  return {
    user,
    profile,
    isAdmin: isEffectiveAdmin(user, profile),
  };
}

export async function requireAdmin(
  ctx: QueryCtx | MutationCtx,
): Promise<{ user: AuthUserLike; profile: UserProfileDoc | null }> {
  const result = await requireAuthenticatedUser(ctx);
  if (!result.isAdmin) {
    throw new ConvexError("Admin access required");
  }
  return { user: result.user, profile: result.profile };
}

export async function requirePermission(
  ctx: QueryCtx | MutationCtx,
  permission: keyof UserPermissions,
): Promise<{
  user: AuthUserLike;
  profile: UserProfileDoc | null;
  isAdmin: boolean;
}> {
  const result = await requireAuthenticatedUser(ctx);
  if (result.isAdmin) {
    return result;
  }
  // If a legacy user has no profile doc yet, default to allowed until synced/managed.
  const allowed = result.profile ? result.profile[permission] : true;
  if (!allowed) {
    throw new ConvexError("You do not have permission to perform this action");
  }
  return result;
}

export function getEffectivePostStatus(
  post: Pick<Doc<"posts">, "status">,
): "pending" | "published" | "discarded" {
  return post.status ?? "published";
}

export async function sha256Hex(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, "0")).join("");
}

export function generateRawToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
}
