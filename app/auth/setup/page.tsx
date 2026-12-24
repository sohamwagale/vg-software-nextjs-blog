"use client";

import type z from "zod";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "convex/react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";

import { setupAccountSchema } from "@/app/schemas/account";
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
import { authClient } from "@/lib/auth-client";

function SetupAccountContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token") ?? "";
  const [nowMs] = useState(() => Date.now());
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [isDone, setIsDone] = useState(false);
  const [isPending, startTransition] = useTransition();

  const invite = useQuery(api.accountRequests.getInviteByToken, {
    token,
    nowMs,
  });

  const completeSetup = useMutation(api.accountRequests.completeInviteSetup);

  const form = useForm<z.infer<typeof setupAccountSchema>>({
    resolver: zodResolver(setupAccountSchema),
    defaultValues: {
      name: "",
      password: "",
      confirmPassword: "",
      bio: "",
    },
  });

  useEffect(() => {
    if (invite?.valid && invite.suggestedName && !form.getValues("name")) {
      form.setValue("name", invite.suggestedName);
    }
  }, [invite, form]);

  function onSubmit(values: z.infer<typeof setupAccountSchema>) {
    if (!invite?.valid) {
      return;
    }

    startTransition(async () => {
      try {
        let avatarUrl: string | undefined;
        let avatarKey: string | undefined;

        if (avatarFile) {
          const formData = new FormData();
          formData.append("file", avatarFile);
          formData.append("token", token);
          const uploadRes = await fetch("/api/upload-avatar", {
            method: "POST",
            body: formData,
          });
          const json = (await uploadRes.json()) as {
            url?: string;
            key?: string;
            error?: string;
          };
          if (!uploadRes.ok || !json.url || !json.key) {
            throw new Error(json.error ?? "Failed to upload avatar image");
          }
          avatarUrl = json.url;
          avatarKey = json.key;
        }

        const created = await completeSetup({
          token,
          name: values.name,
          password: values.password,
          bio: values.bio || undefined,
          avatarUrl,
          avatarKey,
        });

        // Sign the newly created user right in
        await authClient.signIn.email({
          email: created.email,
          password: values.password,
          fetchOptions: {
            onSuccess: () => {
              setIsDone(true);
              toast.success("Account setup complete! Welcome aboard.");
              router.push("/blog");
            },
            onError: () => {
              setIsDone(true);
              toast.success("Account created! Please log in with your password.");
            },
          },
        });
      }
      catch (err) {
        const message
          = err instanceof Error
            ? err.message
            : "Failed to complete account setup";
        toast.error(message);
      }
    });
  }

  if (invite === undefined) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center gap-2 py-12 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          <span>Validating setup link...</span>
        </CardContent>
      </Card>
    );
  }

  if (isDone) {
    return (
      <Card>
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="size-6" />
          </div>
          <CardTitle>Account Ready</CardTitle>
          <CardDescription>
            Your account has been created successfully.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex justify-center">
          <Link className={buttonVariants()} href="/auth/login">
            Continue to Login
          </Link>
        </CardContent>
      </Card>
    );
  }

  if (!invite.valid) {
    return (
      <Card>
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-destructive/15 text-destructive">
            <AlertCircle className="size-6" />
          </div>
          <CardTitle>Setup Link Unavailable</CardTitle>
          <CardDescription>{invite.reason}</CardDescription>
        </CardHeader>
        <CardContent className="flex justify-center gap-3">
          <Link className={buttonVariants({ variant: "outline" })} href="/blog">
            Browse Blog
          </Link>
          <Link className={buttonVariants()} href="/request-account">
            Request New Access
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Complete Account Setup</CardTitle>
        <CardDescription>
          Setting up account for
          {" "}
          <span className="font-medium text-foreground">{invite.email}</span>
          . Link expires at
          {" "}
          {new Date(invite.expiresAt).toLocaleString("en-US")}
          .
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit(onSubmit)}>
          <FieldGroup className="gap-y-4">
            <Controller
              name="name"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field>
                  <FieldLabel>Full Name</FieldLabel>
                  <Input
                    aria-invalid={fieldState.invalid}
                    placeholder="Jane Doe"
                    {...field}
                  />
                  {fieldState.invalid && (
                    <FieldError errors={[fieldState.error]} />
                  )}
                </Field>
              )}
            />

            <Controller
              name="password"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field>
                  <FieldLabel>Password</FieldLabel>
                  <Input
                    aria-invalid={fieldState.invalid}
                    placeholder="At least 8 characters"
                    type="password"
                    {...field}
                  />
                  {fieldState.invalid && (
                    <FieldError errors={[fieldState.error]} />
                  )}
                </Field>
              )}
            />

            <Controller
              name="confirmPassword"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field>
                  <FieldLabel>Confirm Password</FieldLabel>
                  <Input
                    aria-invalid={fieldState.invalid}
                    placeholder="Re-enter your password"
                    type="password"
                    {...field}
                  />
                  {fieldState.invalid && (
                    <FieldError errors={[fieldState.error]} />
                  )}
                </Field>
              )}
            />

            <Controller
              name="bio"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field>
                  <FieldLabel>Bio (optional)</FieldLabel>
                  <Textarea
                    aria-invalid={fieldState.invalid}
                    placeholder="A short line about you"
                    {...field}
                  />
                  {fieldState.invalid && (
                    <FieldError errors={[fieldState.error]} />
                  )}
                </Field>
              )}
            />

            <Field>
              <FieldLabel>Avatar Image (optional)</FieldLabel>
              <Input
                type="file"
                accept="image/*"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  setAvatarFile(file);
                }}
              />
            </Field>

            <Button type="submit" disabled={isPending}>
              {isPending
                ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      <span>Creating account...</span>
                    </>
                  )
                : (
                    <span>Finish Setup</span>
                  )}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}

export default function SetupAccountPage() {
  return (
    <Suspense
      fallback={(
        <Card>
          <CardContent className="flex items-center justify-center gap-2 py-12 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span>Loading...</span>
          </CardContent>
        </Card>
      )}
    >
      <SetupAccountContent />
    </Suspense>
  );
}
