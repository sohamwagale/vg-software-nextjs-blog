"use client";

import type z from "zod";

import { zodResolver } from "@hookform/resolvers/zod";
import { useConvexAuth, useQuery } from "convex/react";
import { Loader2, Lock } from "lucide-react";
import Link from "next/link";
import { useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";

import { createBlogAction } from "@/app/actions";
import { postSchema } from "@/app/schemas/blog";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/convex/_generated/api";

export default function CreateRoute() {
  const [isPending, startTransition] = useTransition();
  const { isAuthenticated, isLoading } = useConvexAuth();
  const profile = useQuery(
    api.users.getMyProfile,
    isAuthenticated
      ? {}
      : "skip",
  );
  const imageSettings = useQuery(api.settings.getImageSettings, {});

  const form = useForm({
    resolver: zodResolver(postSchema),
    defaultValues: {
      content: "",
      title: "",
      image: undefined,
    },
  });

  function onSubmit(values: z.infer<typeof postSchema>) {
    startTransition(async () => {
      const result = await createBlogAction(values);
      if (result?.error) {
        toast.error(result.error);
      }
    });
  }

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
            <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Lock className="size-6" />
            </div>
            <CardTitle>Account Required</CardTitle>
            <CardDescription>
              You need an approved account to write and submit blog posts.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center gap-3">
            <Link className={buttonVariants()} href="/request-account">
              Request an Account
            </Link>
            <Link className={buttonVariants({ variant: "outline" })} href="/auth/login">
              Login
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (profile && (profile.isSuspended || !profile.canCreatePost)) {
    return (
      <div className="mx-auto max-w-lg py-16">
        <Card>
          <CardHeader className="text-center">
            <CardTitle>Permission Restricted</CardTitle>
            <CardDescription>
              {profile.isSuspended
                ? "Your account is currently suspended."
                : "Your account does not have permission to create blog posts."}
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

  const isAdmin = Boolean(profile?.isAdmin);

  return (
    <div className="py-12">
      <div className="mb-12 text-center">
        <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">
          Create Post
        </h1>
        <p className="pt-4 text-xl text-muted-foreground">
          {isAdmin
            ? "As an admin, your post will be published immediately."
            : "Your post will be sent to an admin for review before appearing publicly."}
        </p>
      </div>

      <Card className="mx-auto w-full max-w-xl">
        <CardHeader>
          <CardTitle>Create Blog Article</CardTitle>
          <CardDescription>
            {isAdmin
              ? "Publish a new article directly to the blog."
              : "Submit a new article for admin approval."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <FieldGroup className="gap-y-4">
              <Controller
                name="title"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field>
                    <FieldLabel>Title</FieldLabel>
                    <Input
                      aria-invalid={fieldState.invalid}
                      placeholder="super cool title"
                      {...field}
                    />
                    {fieldState.invalid && (
                      <FieldError errors={[fieldState.error]} />
                    )}
                  </Field>
                )}
              />

              <Controller
                name="content"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field>
                    <FieldLabel>Content</FieldLabel>
                    <Textarea
                      aria-invalid={fieldState.invalid}
                      placeholder="Super cool blog content"
                      {...field}
                    />
                    {fieldState.invalid && (
                      <FieldError errors={[fieldState.error]} />
                    )}
                  </Field>
                )}
              />

              <Controller
                name="image"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field>
                    <FieldLabel>Image</FieldLabel>
                    <Input
                      aria-invalid={fieldState.invalid}
                      type="file"
                      accept="image/*"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        field.onChange(file);
                      }}
                    />
                    <p className="text-xs text-muted-foreground">
                      Max size:
                      {" "}
                      {imageSettings?.maxImageSizeMB ?? 2}
                      {" "}
                      MB (all images are converted to AVIF and compressed if needed).
                    </p>
                    {fieldState.invalid && (
                      <FieldError errors={[fieldState.error]} />
                    )}
                  </Field>
                )}
              />

              <Button disabled={isPending} type="submit">
                {isPending
                  ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        <span>Submitting...</span>
                      </>
                    )
                  : (
                      <span>{isAdmin ? "Publish Post" : "Submit for Review"}</span>
                    )}
              </Button>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
