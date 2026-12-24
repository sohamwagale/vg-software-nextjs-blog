import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const postStatusValidator = v.union(
  v.literal("pending"),
  v.literal("published"),
  v.literal("discarded"),
);

export const userRoleValidator = v.union(v.literal("admin"), v.literal("user"));

export const accountRequestStatusValidator = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("rejected"),
);

export const notificationTypeValidator = v.union(
  v.literal("post_published"),
  v.literal("post_discarded"),
  v.literal("permission_updated"),
);

export const permissionsValidator = v.object({
  canCreatePost: v.boolean(),
  canComment: v.boolean(),
  canEditOwnPost: v.boolean(),
  canDeleteOwnPost: v.boolean(),
});

export default defineSchema({
  posts: defineTable({
    title: v.string(),
    body: v.string(),
    authorId: v.string(),
    authorName: v.optional(v.string()),
    imageStorageId: v.optional(v.id("_storage")),
    imageUrl: v.optional(v.string()),
    imageKey: v.optional(v.string()),
    status: v.optional(postStatusValidator),
    rejectionNote: v.optional(v.string()),
    reviewedBy: v.optional(v.string()),
    reviewedAt: v.optional(v.number()),
    updatedAt: v.optional(v.number()),
  })
    .index("by_author", ["authorId"])
    .index("by_status", ["status"])
    .searchIndex("search_title", {
      searchField: "title",
    })
    .searchIndex("search_body", {
      searchField: "body",
    }),

  comments: defineTable({
    postId: v.id("posts"),
    authorId: v.string(),
    authorName: v.string(),
    body: v.string(),
  })
    .index("by_post", ["postId"])
    .index("by_author", ["authorId"]),

  userProfiles: defineTable({
    userId: v.string(),
    email: v.string(),
    name: v.string(),
    bio: v.optional(v.string()),
    avatarStorageId: v.optional(v.id("_storage")),
    avatarUrl: v.optional(v.string()),
    avatarKey: v.optional(v.string()),
    role: userRoleValidator,
    canCreatePost: v.boolean(),
    canComment: v.boolean(),
    canEditOwnPost: v.boolean(),
    canDeleteOwnPost: v.boolean(),
    isSuspended: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_email", ["email"])
    .index("by_role", ["role"]),

  accountRequests: defineTable({
    email: v.string(),
    name: v.optional(v.string()),
    note: v.optional(v.string()),
    status: accountRequestStatusValidator,
    reviewedBy: v.optional(v.string()),
    reviewedAt: v.optional(v.number()),
    rejectionReason: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_email", ["email"])
    .index("by_status", ["status"]),

  accountInvites: defineTable({
    requestId: v.optional(v.id("accountRequests")),
    email: v.string(),
    tokenHash: v.string(),
    expiresAt: v.number(),
    usedAt: v.optional(v.number()),
    createdBy: v.string(),
    createdAt: v.number(),
    permissions: permissionsValidator,
  })
    .index("by_tokenHash", ["tokenHash"])
    .index("by_email", ["email"])
    .index("by_requestId", ["requestId"]),

  notifications: defineTable({
    userId: v.string(),
    type: notificationTypeValidator,
    title: v.string(),
    message: v.string(),
    postId: v.optional(v.id("posts")),
    read: v.boolean(),
    createdAt: v.number(),
  })
  // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_userId", ["userId"])
    .index("by_userId_read", ["userId", "read"]),

  appSettings: defineTable({
    key: v.string(),
    maxImageSizeMB: v.number(),
    updatedBy: v.optional(v.string()),
    updatedAt: v.number(),
  }).index("by_key", ["key"]),
});
