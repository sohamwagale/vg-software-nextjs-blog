import type { Metadata } from "next";

import { fetchQuery, preloadQuery } from "convex/nextjs";
import { ArrowLeft } from "lucide-react";
import { cacheLife, cacheTag } from "next/cache";
import Image from "next/image";
import Link from "next/link";

import type { Id } from "@/convex/_generated/dataModel";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { CommentSection } from "@/components/web/comments-section";
import { PostPresence } from "@/components/web/post-presence";
import { api } from "@/convex/_generated/api";
import { getToken } from "@/lib/auth-server";

type PostIdRouteProps = {
  params: Promise<{
    postId: Id<"posts">;
  }>;
};

async function getPostForMetadata(postId: Id<"posts">) {
  "use cache";
  cacheLife("hours");
  cacheTag("blog");
  return await fetchQuery(api.posts.getPostById, { postId });
}

export async function generateMetadata({
  params,
}: PostIdRouteProps): Promise<Metadata> {
  const { postId } = await params;

  const post = await getPostForMetadata(postId);

  if (!post) {
    return {
      title: "Post not found",
    };
  }

  return {
    title: post.title,
    description: post.body,
    authors: [
      { name: post.authorName ?? "NextPro Author" },
    ],
  };
}

export default async function PostIdRoute({ params }: PostIdRouteProps) {
  const { postId } = await params;

  const token = await getToken();

  const [post, preloadedComments, userId] = await Promise.all([
    fetchQuery(api.posts.getPostById, { postId }, token
      ? { token }
      : undefined),
    preloadQuery(api.comments.getCommentsByPostId, {
      postId,
    }),
    token
      ? fetchQuery(api.presence.getUserId, {}, { token })
      : Promise.resolve(null),
  ]);

  if (!post) {
    return (
      <div className="py-20 text-center">
        <h1 className="text-4xl font-extrabold text-foreground">
          Post not found
        </h1>
        <p className="mt-3 text-muted-foreground">
          This blog post may not exist or has not been approved for public viewing yet.
        </p>
        <Link
          className={buttonVariants({ variant: "outline", className: "mt-6" })}
          href="/blog"
        >
          <ArrowLeft className="size-4" />
          Back to blog
        </Link>
      </div>
    );
  }

  return (
    <div className="relative mx-auto max-w-3xl animate-in px-4 py-8 duration-500 fade-in">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link
          className={buttonVariants({ variant: "outline" })}
          href="/blog"
        >
          <ArrowLeft className="size-4" />
          Back to blog
        </Link>

        {!userId && (
          <Link className={buttonVariants({ size: "sm" })} href="/request-account">
            Request an Account
          </Link>
        )}
      </div>

      {post.status !== "published" && (
        <div className="mb-6 flex items-center justify-between rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm">
          <span>
            This post is currently
            {" "}
            <strong className="capitalize">{post.status}</strong>
            {" "}
            and is not visible to the public.
          </span>
          <Badge variant={post.status === "pending"
            ? "warning"
            : "destructive"}
          >
            {post.status}
          </Badge>
        </div>
      )}

      <div className="relative mb-8 h-100 w-full overflow-hidden rounded-xl shadow-sm">
        <Image
          src={
            post.imageUrl
            ?? "https://images.unsplash.com/photo-1761019646782-4bc46ba43fe9?q=80&w=1631&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D"
          }
          alt={post.title}
          fill
          className="object-cover transition-transform duration-500 hover:scale-105"
        />
      </div>

      <div className="flex flex-col space-y-4">
        <h1 className="text-4xl font-bold tracking-tight text-foreground">
          {post.title}
        </h1>

        <div className="flex flex-wrap items-center gap-3">
          {post.authorName && (
            <p className="text-sm font-medium text-foreground">
              By
              {" "}
              {post.authorName}
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            Posted on:
            {" "}
            {new Date(post._creationTime).toLocaleDateString("en-US")}
          </p>
          {userId && <PostPresence roomId={post._id} userId={userId} />}
        </div>
      </div>

      <Separator className="my-8" />

      <p className="text-lg leading-relaxed whitespace-pre-wrap text-foreground/90">
        {post.body}
      </p>

      <Separator className="my-8" />

      <CommentSection preloadedComments={preloadedComments} />
    </div>
  );
}
