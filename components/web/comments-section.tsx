"use client";

import type { Preloaded } from "convex/react";
import type z from "zod";

import { zodResolver } from "@hookform/resolvers/zod";
import { useConvexAuth, useMutation, usePreloadedQuery, useQuery } from "convex/react";
import { Loader2, Lock, MessageSquare, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";

import type { Id } from "@/convex/_generated/dataModel";

import { commentSchema } from "@/app/schemas/comment";
import { api } from "@/convex/_generated/api";

import { Avatar, AvatarFallback, AvatarImage } from "../ui/avatar";
import { Button, buttonVariants } from "../ui/button";
import { Card, CardContent, CardHeader } from "../ui/card";
import { Field, FieldError, FieldLabel } from "../ui/field";
import { Separator } from "../ui/separator";
import { Textarea } from "../ui/textarea";

export function CommentSection(props: {
  preloadedComments: Preloaded<typeof api.comments.getCommentsByPostId>;
}) {
  const params = useParams<{ postId: Id<"posts"> }>();
  const { isAuthenticated, isLoading } = useConvexAuth();
  const data = usePreloadedQuery(props.preloadedComments);
  const profile = useQuery(
    api.users.getMyProfile,
    isAuthenticated
      ? {}
      : "skip",
  );
  const [isPending, startTransition] = useTransition();

  const createComment = useMutation(api.comments.createComment);
  const deleteComment = useMutation(api.comments.deleteComment);

  const form = useForm({
    resolver: zodResolver(commentSchema),
    defaultValues: {
      body: "",
      postId: params.postId,
    },
  });

  async function onSubmit(values: z.infer<typeof commentSchema>) {
    startTransition(async () => {
      try {
        await createComment(values);
        form.reset();
        toast.success("Comment posted");
      }
      catch (err) {
        toast.error(
          err instanceof Error
            ? err.message
            : "Failed to post comment",
        );
      }
    });
  }

  async function handleDelete(commentId: Id<"comments">) {
    try {
      await deleteComment({ commentId });
      toast.success("Comment deleted");
    }
    catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Failed to delete comment",
      );
    }
  }

  if (data === undefined) {
    return <p>loading...</p>;
  }

  const canComment
    = isAuthenticated
      && !profile?.isSuspended
      && (profile?.canComment ?? true);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center gap-2 border-b">
        <MessageSquare className="size-5" />
        <h2 className="text-xl font-bold">
          {data.length}
          {" "}
          Comments
        </h2>
      </CardHeader>
      <CardContent className="space-y-8">
        {isLoading
          ? null
          : !isAuthenticated
              ? (
                  <div className="flex flex-col items-center justify-between gap-4 rounded-lg border border-dashed bg-muted/40 p-5 sm:flex-row">
                    <div className="flex items-center gap-3">
                      <Lock className="size-5 shrink-0 text-muted-foreground" />
                      <div className="text-sm">
                        <p className="font-medium">Want to join the discussion?</p>
                        <p className="text-muted-foreground">
                          Sign in or request an account to comment on this post.
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Link className={buttonVariants({ size: "sm" })} href="/request-account">
                        Request an Account
                      </Link>
                      <Link
                        className={buttonVariants({ variant: "outline", size: "sm" })}
                        href="/auth/login"
                      >
                        Login
                      </Link>
                    </div>
                  </div>
                )
              : profile?.isSuspended
                ? (
                    <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
                      Your account is suspended and cannot post comments.
                    </div>
                  )
                : !canComment
                    ? (
                        <div className="rounded-lg border border-dashed bg-muted/40 p-4 text-sm text-muted-foreground">
                          Commenting has been disabled for your account by an admin.
                        </div>
                      )
                    : (
                        <form className="space-y-4" onSubmit={form.handleSubmit(onSubmit)}>
                          <Controller
                            name="body"
                            control={form.control}
                            render={({ field, fieldState }) => (
                              <Field>
                                <FieldLabel>Your Comment</FieldLabel>
                                <Textarea
                                  aria-invalid={fieldState.invalid}
                                  placeholder="Share your thoughts"
                                  {...field}
                                />
                                {fieldState.invalid && (
                                  <FieldError errors={[fieldState.error]} />
                                )}
                              </Field>
                            )}
                          />

                          <Button type="submit" disabled={isPending}>
                            {isPending
                              ? (
                                  <>
                                    <Loader2 className="size-4 animate-spin" />
                                    <span>Posting...</span>
                                  </>
                                )
                              : (
                                  <span>Comment</span>
                                )}
                          </Button>
                        </form>
                      )}

        {data.length > 0 && <Separator />}

        <section className="space-y-6">
          {data.map((comment) => {
            const canDelete
              = isAuthenticated
                && !profile?.isSuspended
                && (Boolean(profile?.isAdmin) || comment.authorId === profile?.userId);

            return (
              <div key={comment._id} className="flex gap-4">
                <Avatar className="size-10 shrink-0">
                  <AvatarImage
                    src={`https://avatar.vercel.sh/${comment.authorName}`}
                    alt={comment.authorName}
                  />
                  <AvatarFallback>
                    {comment.authorName.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold">{comment.authorName}</p>
                    <div className="flex items-center gap-2">
                      <p className="text-xs text-muted-foreground">
                        {new Date(comment._creationTime).toLocaleDateString(
                          "en-US",
                        )}
                      </p>
                      {canDelete && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7 text-muted-foreground hover:text-destructive"
                          aria-label="Delete comment"
                          onClick={() => void handleDelete(comment._id)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>

                  <p className="text-sm leading-relaxed whitespace-pre-wrap text-foreground/90">
                    {comment.body}
                  </p>
                </div>
              </div>
            );
          })}
        </section>
      </CardContent>
    </Card>
  );
}
