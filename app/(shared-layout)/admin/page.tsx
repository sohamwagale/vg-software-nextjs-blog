"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import {
  Check,
  Copy,
  ExternalLink,
  FileText,
  Loader2,
  Mail,
  Pencil,
  Settings,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import type { CreateUserPrefill } from "@/components/web/admin-create-user-dialog";
import type { Id } from "@/convex/_generated/dataModel";

import { revalidateBlogCache } from "@/app/actions";
import { EXPIRY_OPTIONS } from "@/app/schemas/account";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { AdminCreateUserDialog } from "@/components/web/admin-create-user-dialog";
import { AdminImageSettings } from "@/components/web/admin-image-settings";
import { api } from "@/convex/_generated/api";

type AdminTab = "requests" | "pending" | "posts" | "users" | "settings";

type PermissionsState = {
  canCreatePost: boolean;
  canComment: boolean;
  canEditOwnPost: boolean;
  canDeleteOwnPost: boolean;
};

type SelectedRequest = {
  _id: Id<"accountRequests">;
  email: string;
  name?: string;
};

type SelectedPost = {
  _id: Id<"posts">;
  title: string;
  body: string;
  status: "pending" | "published" | "discarded";
};

type SelectedUserForDelete = {
  userId: string;
  name: string;
  email: string;
  postCount: number;
  publishedPostCount: number;
  commentCount: number;
};

const DEFAULT_PERMISSIONS: PermissionsState = {
  canCreatePost: true,
  canComment: true,
  canEditOwnPost: true,
  canDeleteOwnPost: true,
};

function PostStatusBadge({ status }: { status: "pending" | "published" | "discarded" }) {
  if (status === "published") {
    return <Badge variant="success">Published</Badge>;
  }
  if (status === "discarded") {
    return <Badge variant="destructive">Discarded</Badge>;
  }
  return <Badge variant="warning">Pending</Badge>;
}

export default function AdminDashboardPage() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const profile = useQuery(api.users.getMyProfile, isAuthenticated
    ? {}
    : "skip");
  const isAdmin = Boolean(profile?.isAdmin);

  const [tab, setTab] = useState<AdminTab>("requests");

  // Queries (skipped unless admin)
  const requests = useQuery(
    api.accountRequests.listAccountRequests,
    isAdmin
      ? {}
      : "skip",
  );
  const allPosts = useQuery(
    api.posts.getAllPostsForAdmin,
    isAdmin
      ? {}
      : "skip",
  );
  const users = useQuery(
    api.users.listUsersForAdmin,
    isAdmin
      ? {}
      : "skip",
  );

  // Mutations
  const createInvite = useMutation(api.accountRequests.createInviteForRequest);
  const rejectRequest = useMutation(api.accountRequests.rejectAccountRequest);
  const approvePost = useMutation(api.posts.approvePost);
  const discardPost = useMutation(api.posts.discardPost);
  const adminUpdatePost = useMutation(api.posts.adminUpdatePost);
  const adminDeletePost = useMutation(api.posts.adminDeletePost);
  const updatePermissions = useMutation(api.users.updateUserPermissions);
  const toggleSuspension = useMutation(api.users.toggleUserSuspension);
  const deleteUserAccount = useMutation(api.users.deleteUserAccount);

  // Approve request popup state
  const [approveTarget, setApproveTarget] = useState<SelectedRequest | null>(null);
  const [expiryMinutes, setExpiryMinutes] = useState<number>(15);
  const [invitePermissions, setInvitePermissions] = useState<PermissionsState>(DEFAULT_PERMISSIONS);
  const [generatedSetupUrl, setGeneratedSetupUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Discard post popup state
  const [discardTarget, setDiscardTarget] = useState<SelectedPost | null>(null);
  const [discardNote, setDiscardNote] = useState("");

  // Edit post popup state
  const [editTarget, setEditTarget] = useState<SelectedPost | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editStatus, setEditStatus] = useState<"pending" | "published" | "discarded">("published");

  // Delete user popup state
  const [deleteTarget, setDeleteTarget] = useState<SelectedUserForDelete | null>(null);

  // Direct create user popup state
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [createUserPrefill, setCreateUserPrefill] = useState<CreateUserPrefill | null>(null);

  if (isLoading || (isAuthenticated && profile === undefined)) {
    return (
      <div className="flex justify-center py-20 text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated || !isAdmin) {
    return (
      <div className="mx-auto max-w-lg py-16">
        <Card>
          <CardHeader className="text-center">
            <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-destructive/15 text-destructive">
              <ShieldAlert className="size-6" />
            </div>
            <CardTitle>Admin Access Required</CardTitle>
            <CardDescription>
              You do not have permission to view this dashboard.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center">
            <Link className={buttonVariants({ variant: "outline" })} href="/blog">
              Back to Blog
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const pendingRequestsCount = (requests ?? []).filter(r => r.status === "pending").length;
  const pendingPosts = (allPosts ?? []).filter(p => p.status === "pending");

  function openApproveDialog(req: SelectedRequest) {
    setApproveTarget(req);
    setExpiryMinutes(15);
    setInvitePermissions(DEFAULT_PERMISSIONS);
    setGeneratedSetupUrl(null);
  }

  async function handleConfirmApprove() {
    if (!approveTarget) {
      return;
    }
    setSubmitting(true);
    try {
      const result = await createInvite({
        requestId: approveTarget._id,
        expiryMinutes,
        permissions: invitePermissions,
      });
      const fullUrl = `${window.location.origin}${result.setupPath}`;
      setGeneratedSetupUrl(fullUrl);
      toast.success(`Invite created & emailed to ${result.email}`);
    }
    catch (err) {
      toast.error(err instanceof Error
        ? err.message
        : "Failed to approve request");
    }
    finally {
      setSubmitting(false);
    }
  }

  async function handleRejectRequest(requestId: Id<"accountRequests">) {
    try {
      await rejectRequest({ requestId });
      toast.success("Account request rejected");
    }
    catch (err) {
      toast.error(err instanceof Error
        ? err.message
        : "Failed to reject request");
    }
  }

  async function handleApprovePost(postId: Id<"posts">) {
    try {
      await approvePost({ postId });
      await revalidateBlogCache();
      toast.success("Post approved and published");
    }
    catch (err) {
      toast.error(err instanceof Error
        ? err.message
        : "Failed to approve post");
    }
  }

  async function handleConfirmDiscard() {
    if (!discardTarget) {
      return;
    }
    setSubmitting(true);
    try {
      await discardPost({
        postId: discardTarget._id,
        note: discardNote.trim() || undefined,
      });
      await revalidateBlogCache();
      toast.success("Post discarded and creator notified");
      setDiscardTarget(null);
      setDiscardNote("");
    }
    catch (err) {
      toast.error(err instanceof Error
        ? err.message
        : "Failed to discard post");
    }
    finally {
      setSubmitting(false);
    }
  }

  function openEditPost(post: SelectedPost) {
    setEditTarget(post);
    setEditTitle(post.title);
    setEditBody(post.body);
    setEditStatus(post.status);
  }

  async function handleConfirmEditPost() {
    if (!editTarget) {
      return;
    }
    setSubmitting(true);
    try {
      await adminUpdatePost({
        postId: editTarget._id,
        title: editTitle,
        body: editBody,
        status: editStatus,
      });
      await revalidateBlogCache();
      toast.success("Post updated");
      setEditTarget(null);
    }
    catch (err) {
      toast.error(err instanceof Error
        ? err.message
        : "Failed to update post");
    }
    finally {
      setSubmitting(false);
    }
  }

  async function handleDeletePost(postId: Id<"posts">) {
    try {
      await adminDeletePost({ postId });
      await revalidateBlogCache();
      toast.success("Post deleted");
    }
    catch (err) {
      toast.error(err instanceof Error
        ? err.message
        : "Failed to delete post");
    }
  }

  async function handleTogglePermission(
    user: {
      userId: string;
      canCreatePost: boolean;
      canComment: boolean;
      canEditOwnPost: boolean;
      canDeleteOwnPost: boolean;
    },
    key: keyof PermissionsState,
    value: boolean,
  ) {
    try {
      await updatePermissions({
        userId: user.userId,
        canCreatePost: key === "canCreatePost"
          ? value
          : user.canCreatePost,
        canComment: key === "canComment"
          ? value
          : user.canComment,
        canEditOwnPost: key === "canEditOwnPost"
          ? value
          : user.canEditOwnPost,
        canDeleteOwnPost: key === "canDeleteOwnPost"
          ? value
          : user.canDeleteOwnPost,
      });
      toast.success("Permission updated");
    }
    catch (err) {
      toast.error(err instanceof Error
        ? err.message
        : "Failed to update permission");
    }
  }

  async function handleToggleSuspension(userId: string, nextSuspended: boolean) {
    try {
      await toggleSuspension({ userId, isSuspended: nextSuspended });
      toast.success(nextSuspended ? "User suspended" : "User reactivated");
    }
    catch (err) {
      toast.error(err instanceof Error
        ? err.message
        : "Failed to update user status");
    }
  }

  async function handleDeleteUser(mode: "cascade" | "keep_published") {
    if (!deleteTarget) {
      return;
    }
    setSubmitting(true);
    try {
      await deleteUserAccount({
        userId: deleteTarget.userId,
        mode,
      });
      await revalidateBlogCache();
      toast.success(
        mode === "cascade"
          ? "User account and all content deleted"
          : "User deleted; published posts kept as Deleted User",
      );
      setDeleteTarget(null);
    }
    catch (err) {
      toast.error(err instanceof Error
        ? err.message
        : "Failed to delete user");
    }
    finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-8 py-10">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">Admin Dashboard</h1>
        <p className="mt-1 text-muted-foreground">
          Manage account requests, review blog posts, and control user permissions.
        </p>
      </div>

      {/* Overview Stats */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Pending Requests</CardDescription>
            <CardTitle className="text-2xl">{pendingRequestsCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Pending Post Reviews</CardDescription>
            <CardTitle className="text-2xl">{pendingPosts.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Posts</CardDescription>
            <CardTitle className="text-2xl">{allPosts?.length ?? 0}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Registered Users</CardDescription>
            <CardTitle className="text-2xl">{users?.length ?? 0}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b pb-3">
        <Button
          variant={tab === "requests"
            ? "default"
            : "ghost"}
          size="sm"
          onClick={() => setTab("requests")}
        >
          <Mail className="size-4" />
          Account Requests (
          {pendingRequestsCount}
          )
        </Button>
        <Button
          variant={tab === "pending"
            ? "default"
            : "ghost"}
          size="sm"
          onClick={() => setTab("pending")}
        >
          <FileText className="size-4" />
          Pending Posts (
          {pendingPosts.length}
          )
        </Button>
        <Button
          variant={tab === "posts"
            ? "default"
            : "ghost"}
          size="sm"
          onClick={() => setTab("posts")}
        >
          <FileText className="size-4" />
          All Posts (
          {allPosts?.length ?? 0}
          )
        </Button>
        <Button
          variant={tab === "users"
            ? "default"
            : "ghost"}
          size="sm"
          onClick={() => setTab("users")}
        >
          <Users className="size-4" />
          Users (
          {users?.length ?? 0}
          )
        </Button>
        <Button
          variant={tab === "settings"
            ? "default"
            : "ghost"}
          size="sm"
          onClick={() => setTab("settings")}
        >
          <Settings className="size-4" />
          Image Settings
        </Button>
      </div>

      {/* Tab: Image Settings */}
      {tab === "settings" && <AdminImageSettings />}

      {/* Tab: Account Requests */}
      {tab === "requests" && (
        <div className="space-y-4">
          {requests === undefined
            ? (
                <div className="flex justify-center py-12 text-muted-foreground">
                  <Loader2 className="size-5 animate-spin" />
                </div>
              )
            : requests.length === 0
              ? (
                  <Card>
                    <CardContent className="py-12 text-center text-muted-foreground">
                      No account requests yet.
                    </CardContent>
                  </Card>
                )
              : (
                  requests.map((req) => {
                    const invite = req.latestInvite;
                    const isInviteUsed = Boolean(invite?.usedAt);
                    return (
                      <Card key={req._id}>
                        <CardHeader>
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1">
                              <CardTitle className="text-lg">
                                {req.name
                                  ? `${req.name} (${req.email})`
                                  : req.email}
                              </CardTitle>
                              <CardDescription>
                                Requested on
                                {" "}
                                {new Date(req.createdAt).toLocaleString("en-US")}
                              </CardDescription>
                            </div>
                            <Badge
                              variant={
                                req.status === "approved"
                                  ? "success"
                                  : req.status === "rejected"
                                    ? "destructive"
                                    : "warning"
                              }
                            >
                              {req.status}
                            </Badge>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-3">
                          {req.note && (
                            <p className="rounded-md bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
                              {req.note}
                            </p>
                          )}

                          {invite && (
                            <p className="text-xs text-muted-foreground">
                              {isInviteUsed
                                ? `Setup completed on ${new Date(invite.usedAt!).toLocaleString("en-US")}`
                                : `Latest invite expires: ${new Date(invite.expiresAt).toLocaleString("en-US")}`}
                            </p>
                          )}

                          <div className="flex flex-wrap gap-2">
                            {req.status === "pending" && (
                              <Button
                                size="sm"
                                onClick={() => {
                                  setCreateUserPrefill({
                                    email: req.email,
                                    name: req.name,
                                    requestId: req._id,
                                  });
                                  setCreateUserOpen(true);
                                }}
                              >
                                <UserPlus className="size-3.5" />
                                Create Setup Link
                              </Button>
                            )}
                            {!isInviteUsed && (
                              <Button
                                variant={req.status === "pending"
                                  ? "outline"
                                  : "default"}
                                size="sm"
                                onClick={() => openApproveDialog(req)}
                              >
                                <Check className="size-3.5" />
                                {req.status === "approved"
                                  ? "Resend Setup Link"
                                  : "Approve & Send Invite"}
                              </Button>
                            )}
                            {req.status === "pending" && (
                              <Button
                                variant="destructive"
                                size="sm"
                                onClick={() => void handleRejectRequest(req._id)}
                              >
                                <X className="size-3.5" />
                                Reject
                              </Button>
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })
                )}
        </div>
      )}

      {/* Tab: Pending Posts */}
      {tab === "pending" && (
        <div className="space-y-4">
          {allPosts === undefined
            ? (
                <div className="flex justify-center py-12 text-muted-foreground">
                  <Loader2 className="size-5 animate-spin" />
                </div>
              )
            : pendingPosts.length === 0
              ? (
                  <Card>
                    <CardContent className="py-12 text-center text-muted-foreground">
                      No blog posts are waiting for review.
                    </CardContent>
                  </Card>
                )
              : (
                  pendingPosts.map(post => (
                    <Card key={post._id}>
                      <CardHeader>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <CardTitle className="text-xl">{post.title}</CardTitle>
                            <CardDescription>
                              By
                              {" "}
                              {post.authorName ?? "Unknown"}
                              {" "}
                              ·
                              {" "}
                              {new Date(post._creationTime).toLocaleDateString("en-US")}
                            </CardDescription>
                          </div>
                          <PostStatusBadge status={post.status} />
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <p className="line-clamp-4 text-sm whitespace-pre-wrap text-muted-foreground">
                          {post.body}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Button size="sm" onClick={() => void handleApprovePost(post._id)}>
                            <Check className="size-3.5" />
                            Approve & Publish
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => {
                              setDiscardTarget(post);
                              setDiscardNote("");
                            }}
                          >
                            <X className="size-3.5" />
                            Discard
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openEditPost(post)}
                          >
                            <Pencil className="size-3.5" />
                            Edit
                          </Button>
                          <Link
                            className={buttonVariants({ variant: "outline", size: "sm" })}
                            href={`/blog/${post._id}`}
                          >
                            <ExternalLink className="size-3.5" />
                            Preview
                          </Link>
                        </div>
                      </CardContent>
                    </Card>
                  ))
                )}
        </div>
      )}

      {/* Tab: All Posts */}
      {tab === "posts" && (
        <div className="space-y-4">
          {allPosts === undefined
            ? (
                <div className="flex justify-center py-12 text-muted-foreground">
                  <Loader2 className="size-5 animate-spin" />
                </div>
              )
            : allPosts.length === 0
              ? (
                  <Card>
                    <CardContent className="py-12 text-center text-muted-foreground">
                      No posts found.
                    </CardContent>
                  </Card>
                )
              : (
                  allPosts.map(post => (
                    <Card key={post._id}>
                      <CardHeader>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <CardTitle className="text-lg">{post.title}</CardTitle>
                            <CardDescription>
                              By
                              {" "}
                              {post.authorName ?? "Unknown"}
                              {" "}
                              ·
                              {" "}
                              {new Date(post._creationTime).toLocaleDateString("en-US")}
                            </CardDescription>
                          </div>
                          <PostStatusBadge status={post.status} />
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <p className="line-clamp-2 text-sm text-muted-foreground">
                          {post.body}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Link
                            className={buttonVariants({ variant: "outline", size: "sm" })}
                            href={`/blog/${post._id}`}
                          >
                            <ExternalLink className="size-3.5" />
                            View
                          </Link>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openEditPost(post)}
                          >
                            <Pencil className="size-3.5" />
                            Edit
                          </Button>
                          {post.status !== "published" && (
                            <Button
                              size="sm"
                              onClick={() => void handleApprovePost(post._id)}
                            >
                              <Check className="size-3.5" />
                              Publish
                            </Button>
                          )}
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => void handleDeletePost(post._id)}
                          >
                            <Trash2 className="size-3.5" />
                            Delete
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))
                )}
        </div>
      )}

      {/* Tab: Users */}
      {tab === "users" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              Manage permissions, suspend users, or generate a setup link for a new user to set their own password.
            </p>
            <Button
              size="sm"
              onClick={() => {
                setCreateUserPrefill(null);
                setCreateUserOpen(true);
              }}
            >
              <UserPlus className="size-4" />
              Invite User
            </Button>
          </div>
          {users === undefined
            ? (
                <div className="flex justify-center py-12 text-muted-foreground">
                  <Loader2 className="size-5 animate-spin" />
                </div>
              )
            : users.length === 0
              ? (
                  <Card>
                    <CardContent className="py-12 text-center text-muted-foreground">
                      No user profiles synced yet.
                    </CardContent>
                  </Card>
                )
              : (
                  users.map((user) => {
                    const isSelf = user.userId === profile?.userId;
                    return (
                      <Card key={user._id}>
                        <CardHeader>
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <CardTitle className="text-lg">{user.name}</CardTitle>
                                <Badge variant={user.role === "admin"
                                  ? "default"
                                  : "secondary"}
                                >
                                  {user.role}
                                </Badge>
                                {user.isSuspended && (
                                  <Badge variant="destructive">Suspended</Badge>
                                )}
                                {isSelf && <Badge variant="outline">You</Badge>}
                              </div>
                              <CardDescription>
                                {user.email}
                                {" "}
                                ·
                                {" "}
                                {user.postCount}
                                {" "}
                                posts (
                                {user.publishedPostCount}
                                {" "}
                                published) ·
                                {" "}
                                {user.commentCount}
                                {" "}
                                comments
                              </CardDescription>
                            </div>

                            {!isSelf && (
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    void handleToggleSuspension(user.userId, !user.isSuspended)}
                                >
                                  {user.isSuspended ? "Unsuspend" : "Suspend"}
                                </Button>
                                <Button
                                  variant="destructive"
                                  size="sm"
                                  onClick={() => setDeleteTarget(user)}
                                >
                                  <Trash2 className="size-3.5" />
                                  Delete User
                                </Button>
                              </div>
                            )}
                          </div>
                        </CardHeader>
                        <CardContent>
                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            {([
                              ["canCreatePost", "Write Blogs"],
                              ["canComment", "Comment"],
                              ["canEditOwnPost", "Edit Own Posts"],
                              ["canDeleteOwnPost", "Delete Own Posts"],
                            ] as const).map(([key, label]) => (
                              <div
                                key={key}
                                className="flex items-center justify-between rounded-lg border px-3 py-2"
                              >
                                <span className="text-sm font-medium">{label}</span>
                                <Switch
                                  checked={user[key]}
                                  disabled={isSelf}
                                  aria-label={`${label} for ${user.name}`}
                                  onCheckedChange={checked =>
                                    void handleTogglePermission(user, key, checked)}
                                />
                              </div>
                            ))}
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })
                )}
        </div>
      )}

      {/* Dialog: Approve Account Request */}
      <Dialog
        open={Boolean(approveTarget)}
        onOpenChange={open => !open && setApproveTarget(null)}
        title={generatedSetupUrl ? "Invite Link Created" : "Approve Account Request"}
        description={
          approveTarget
            ? `Sending setup link to ${approveTarget.email}`
            : undefined
        }
      >
        {generatedSetupUrl
          ? (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  The invite email has been queued via Resend (or logged to Convex console in dev mode). You can also copy the setup link directly:
                </p>
                <div className="flex items-center gap-2">
                  <Input readOnly value={generatedSetupUrl} className="text-xs" />
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => {
                      void navigator.clipboard.writeText(generatedSetupUrl);
                      toast.success("Setup link copied");
                    }}
                  >
                    <Copy className="size-4" />
                  </Button>
                </div>
                <div className="flex justify-end">
                  <Button onClick={() => setApproveTarget(null)}>Done</Button>
                </div>
              </div>
            )
          : (
              <div className="space-y-5">
                <Field>
                  <FieldLabel htmlFor="expiry-select">Setup Link Expiry</FieldLabel>
                  <select
                    id="expiry-select"
                    value={expiryMinutes}
                    onChange={e => setExpiryMinutes(Number(e.target.value))}
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    {EXPIRY_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </Field>

                <div className="space-y-2">
                  <p className="text-sm font-medium">Initial Permissions</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {([
                      ["canCreatePost", "Write Blogs"],
                      ["canComment", "Comment"],
                      ["canEditOwnPost", "Edit Own Posts"],
                      ["canDeleteOwnPost", "Delete Own Posts"],
                    ] as const).map(([key, label]) => (
                      <div
                        key={key}
                        className="flex items-center justify-between rounded-lg border px-3 py-2"
                      >
                        <span className="text-sm">{label}</span>
                        <Switch
                          checked={invitePermissions[key]}
                          aria-label={label}
                          onCheckedChange={checked =>
                            setInvitePermissions(prev => ({ ...prev, [key]: checked }))}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setApproveTarget(null)}>
                    Cancel
                  </Button>
                  <Button disabled={submitting} onClick={() => void handleConfirmApprove()}>
                    {submitting && <Loader2 className="size-4 animate-spin" />}
                    Send Invite Link
                  </Button>
                </div>
              </div>
            )}
      </Dialog>

      {/* Dialog: Discard Post */}
      <Dialog
        open={Boolean(discardTarget)}
        onOpenChange={open => !open && setDiscardTarget(null)}
        title="Discard Blog Post"
        description={
          discardTarget
            ? `Optional feedback will be sent to the author of "${discardTarget.title}".`
            : undefined
        }
      >
        <div className="space-y-4">
          <Field>
            <FieldLabel>Note for Author (optional)</FieldLabel>
            <Textarea
              rows={4}
              placeholder="Explain what should be revised before resubmitting"
              value={discardNote}
              onChange={e => setDiscardNote(e.target.value)}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDiscardTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={submitting}
              onClick={() => void handleConfirmDiscard()}
            >
              {submitting && <Loader2 className="size-4 animate-spin" />}
              Discard Post
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Dialog: Admin Edit Post */}
      <Dialog
        open={Boolean(editTarget)}
        onOpenChange={open => !open && setEditTarget(null)}
        title="Edit Post (Admin)"
      >
        <div className="space-y-4">
          <Field>
            <FieldLabel>Title</FieldLabel>
            <Input
              value={editTitle}
              onChange={e => setEditTitle(e.target.value)}
            />
          </Field>

          <Field>
            <FieldLabel>Content</FieldLabel>
            <Textarea
              rows={8}
              value={editBody}
              onChange={e => setEditBody(e.target.value)}
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="admin-post-status">Status</FieldLabel>
            <select
              id="admin-post-status"
              value={editStatus}
              onChange={e =>
                setEditStatus(
                  e.target.value as "pending" | "published" | "discarded",
                )}
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <option value="pending">Pending</option>
              <option value="published">Published</option>
              <option value="discarded">Discarded</option>
            </select>
          </Field>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button disabled={submitting} onClick={() => void handleConfirmEditPost()}>
              {submitting && <Loader2 className="size-4 animate-spin" />}
              Save Changes
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Dialog: Delete User Account */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={open => !open && setDeleteTarget(null)}
        title="Delete User Account"
        description={
          deleteTarget
            ? `Choose what to do with ${deleteTarget.name}'s (${deleteTarget.email}) content before deleting their account.`
            : undefined
        }
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
              This user has
              {" "}
              <strong>{deleteTarget.postCount}</strong>
              {" "}
              posts (
              {deleteTarget.publishedPostCount}
              {" "}
              published) and
              {" "}
              <strong>{deleteTarget.commentCount}</strong>
              {" "}
              comments. Their account, sessions, profile, comments, and unpublished posts will always be deleted.
            </div>

            <div className="flex flex-col gap-2">
              <Button
                variant="outline"
                disabled={submitting}
                onClick={() => void handleDeleteUser("keep_published")}
                className="justify-start"
              >
                Keep published posts (attributed to &quot;Deleted User&quot;)
              </Button>
              <Button
                variant="destructive"
                disabled={submitting}
                onClick={() => void handleDeleteUser("cascade")}
                className="justify-start"
              >
                Delete everything (including all published posts)
              </Button>
            </div>

            <div className="flex justify-end">
              <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </Dialog>
      <AdminCreateUserDialog
        open={createUserOpen}
        onOpenChange={setCreateUserOpen}
        prefill={createUserPrefill}
      />
    </div>
  );
}
