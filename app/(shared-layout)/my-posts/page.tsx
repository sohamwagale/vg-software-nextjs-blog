"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import {
  Bell,
  CheckCheck,
  ExternalLink,
  Loader2,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";

import type { Id } from "@/convex/_generated/dataModel";

import { revalidateBlogCache } from "@/app/actions";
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
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/convex/_generated/api";

type PostStatusFilter = "all" | "pending" | "published" | "discarded";

type EditablePost = {
  _id: Id<"posts">;
  title: string;
  body: string;
  status: "pending" | "published" | "discarded";
};

function StatusBadge({ status }: { status: "pending" | "published" | "discarded" }) {
  if (status === "published") {
    return <Badge variant="success">Published</Badge>;
  }
  if (status === "discarded") {
    return <Badge variant="destructive">Discarded</Badge>;
  }
  return <Badge variant="warning">Pending Review</Badge>;
}

function MyPostsContent() {
  const searchParams = useSearchParams();
  const submitted = searchParams.get("submitted") === "1";

  const { isAuthenticated, isLoading } = useConvexAuth();
  const profile = useQuery(api.users.getMyProfile, isAuthenticated
    ? {}
    : "skip");
  const posts = useQuery(api.posts.getMyPosts, isAuthenticated
    ? {}
    : "skip");
  const notifications = useQuery(
    api.notifications.getMyNotifications,
    isAuthenticated
      ? { limit: 20 }
      : "skip",
  );

  const updateOwnPost = useMutation(api.posts.updateOwnPost);
  const deleteOwnPost = useMutation(api.posts.deleteOwnPost);
  const markAsRead = useMutation(api.notifications.markAsRead);
  const markAllAsRead = useMutation(api.notifications.markAllAsRead);

  const [filter, setFilter] = useState<PostStatusFilter>("all");
  const [editing, setEditing] = useState<EditablePost | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [saving, setSaving] = useState(false);

  if (isLoading) {
    return (
      <div className="flex justify-center py-20 text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="mx-auto max-w-lg py-16">
        <Card>
          <CardHeader className="text-center">
            <CardTitle>Sign in Required</CardTitle>
            <CardDescription>
              Log in to view your submitted blog posts and notifications.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center gap-3">
            <Link className={buttonVariants()} href="/auth/login">
              Login
            </Link>
            <Link className={buttonVariants({ variant: "outline" })} href="/request-account">
              Request an Account
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const allPosts = posts ?? [];
  const filteredPosts
    = filter === "all"
      ? allPosts
      : allPosts.filter(p => p.status === filter);
  const canEdit = Boolean(profile?.isAdmin) || (profile?.canEditOwnPost ?? true);
  const canDelete = Boolean(profile?.isAdmin) || (profile?.canDeleteOwnPost ?? true);
  const canCreate = Boolean(profile?.isAdmin) || (profile?.canCreatePost ?? true);
  const unreadCount = (notifications ?? []).filter(n => !n.read).length;

  function openEditDialog(post: EditablePost) {
    setEditing(post);
    setEditTitle(post.title);
    setEditBody(post.body);
  }

  async function handleSaveEdit() {
    if (!editing) {
      return;
    }
    setSaving(true);
    try {
      const result = await updateOwnPost({
        postId: editing._id,
        title: editTitle,
        body: editBody,
      });
      await revalidateBlogCache();
      toast.success(
        result.status === "pending"
          ? "Post updated and submitted for admin review"
          : "Post updated",
      );
      setEditing(null);
    }
    catch (err) {
      toast.error(err instanceof Error
        ? err.message
        : "Failed to update post");
    }
    finally {
      setSaving(false);
    }
  }

  async function handleDelete(postId: Id<"posts">) {
    try {
      await deleteOwnPost({ postId });
      await revalidateBlogCache();
      toast.success("Post deleted");
    }
    catch (err) {
      toast.error(err instanceof Error
        ? err.message
        : "Failed to delete post");
    }
  }

  return (
    <div className="space-y-8 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">My Posts</h1>
          <p className="mt-1 text-muted-foreground">
            Track approval status, edit and resubmit posts, and review notifications.
          </p>
        </div>

        {canCreate && !profile?.isSuspended && (
          <Link className={buttonVariants()} href="/create">
            <Plus className="size-4" />
            New Post
          </Link>
        )}
      </div>

      {submitted && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">
          Your post has been submitted! It will appear publicly once an admin approves it.
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {([
          "all",
          "pending",
          "published",
          "discarded",
        ] as const).map((status) => {
          const count
            = status === "all"
              ? allPosts.length
              : allPosts.filter(p => p.status === status).length;
          return (
            <Button
              key={status}
              variant={filter === status
                ? "default"
                : "outline"}
              size="sm"
              onClick={() => setFilter(status)}
              className="capitalize"
            >
              {status}
              {" "}
              (
              {count}
              )
            </Button>
          );
        })}
      </div>

      <div className="grid gap-8 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {posts === undefined
            ? (
                <Card>
                  <CardContent className="flex justify-center py-12 text-muted-foreground">
                    <Loader2 className="size-5 animate-spin" />
                  </CardContent>
                </Card>
              )
            : filteredPosts.length === 0
              ? (
                  <Card>
                    <CardContent className="py-12 text-center text-muted-foreground">
                      No posts found in this view.
                    </CardContent>
                  </Card>
                )
              : (
                  filteredPosts.map(post => (
                    <Card key={post._id}>
                      <CardHeader className="space-y-2">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <CardTitle className="text-xl">{post.title}</CardTitle>
                            <CardDescription>
                              Created
                              {" "}
                              {new Date(post._creationTime).toLocaleDateString("en-US")}
                            </CardDescription>
                          </div>
                          <StatusBadge status={post.status} />
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <p className="line-clamp-3 text-sm text-muted-foreground">
                          {post.body}
                        </p>

                        {post.status === "discarded" && post.rejectionNote && (
                          <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                            <strong>Admin note:</strong>
                            {" "}
                            {post.rejectionNote}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            className={buttonVariants({ variant: "outline", size: "sm" })}
                            href={`/blog/${post._id}`}
                          >
                            <ExternalLink className="size-3.5" />
                            View
                          </Link>

                          {canEdit && !profile?.isSuspended && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openEditDialog(post)}
                            >
                              <Pencil className="size-3.5" />
                              {post.status === "discarded"
                                ? "Edit & Resubmit"
                                : "Edit"}
                            </Button>
                          )}

                          {canDelete && !profile?.isSuspended && (
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={() => void handleDelete(post._id)}
                            >
                              <Trash2 className="size-3.5" />
                              Delete
                            </Button>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  ))
                )}
        </div>

        <div>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="size-4" />
                <CardTitle className="text-base">Notifications</CardTitle>
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllAsRead({})}
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  <CheckCheck className="size-3.5" />
                  Read all
                </button>
              )}
            </CardHeader>
            <CardContent className="space-y-3">
              {notifications === undefined
                ? (
                    <p className="text-sm text-muted-foreground">Loading...</p>
                  )
                : notifications.length === 0
                  ? (
                      <p className="text-sm text-muted-foreground">No notifications yet.</p>
                    )
                  : (
                      notifications.map(n => (
                        <button
                          key={n._id}
                          type="button"
                          onClick={() => {
                            if (!n.read) {
                              void markAsRead({ notificationId: n._id });
                            }
                          }}
                          className={`w-full rounded-lg border p-3 text-left text-sm transition-colors ${
                            n.read ? "bg-card" : "border-primary/40 bg-primary/5"
                          }`}
                        >
                          <p className="font-medium">{n.title}</p>
                          <p className="mt-1 text-xs text-muted-foreground">{n.message}</p>
                          <p className="mt-1 text-[11px] text-muted-foreground/80">
                            {new Date(n.createdAt).toLocaleString("en-US")}
                          </p>
                        </button>
                      ))
                    )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog
        open={Boolean(editing)}
        onOpenChange={open => !open && setEditing(null)}
        title={editing?.status === "discarded"
          ? "Edit & Resubmit Post"
          : "Edit Post"}
        description={
          profile?.isAdmin
            ? "As an admin, saving preserves the current status."
            : "Saving changes sends the post back to Pending Review until an admin approves it."
        }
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

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button disabled={saving} onClick={() => void handleSaveEdit()}>
              {saving && <Loader2 className="size-4 animate-spin" />}
              {editing?.status === "discarded"
                ? "Resubmit for Review"
                : "Save Changes"}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

export default function MyPostsPage() {
  return (
    <Suspense
      fallback={(
        <div className="flex justify-center py-20 text-muted-foreground">
          <Loader2 className="size-5 animate-spin" />
        </div>
      )}
    >
      <MyPostsContent />
    </Suspense>
  );
}
