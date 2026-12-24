"use client";

import type z from "zod";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "convex/react";
import { CheckCircle2, Loader2 } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";

import { accountRequestSchema } from "@/app/schemas/account";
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

export default function RequestAccountPage() {
  const submitRequest = useMutation(api.accountRequests.submitAccountRequest);
  const [isPending, startTransition] = useTransition();
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);

  const form = useForm<z.infer<typeof accountRequestSchema>>({
    resolver: zodResolver(accountRequestSchema),
    defaultValues: {
      email: "",
      name: "",
      note: "",
    },
  });

  function onSubmit(values: z.infer<typeof accountRequestSchema>) {
    startTransition(async () => {
      try {
        await submitRequest({
          email: values.email,
          name: values.name || undefined,
          note: values.note || undefined,
        });
        setSubmittedEmail(values.email);
        toast.success("Account request submitted");
      }
      catch (err) {
        const message
          = err instanceof Error
            ? err.message
            : "Failed to submit account request";
        toast.error(message);
      }
    });
  }

  if (submittedEmail) {
    return (
      <div className="mx-auto max-w-lg py-16">
        <Card>
          <CardHeader className="text-center">
            <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="size-6" />
            </div>
            <CardTitle>Request Received</CardTitle>
            <CardDescription>
              We received your account request for
              {" "}
              <span className="font-medium text-foreground">{submittedEmail}</span>
              . Once an admin approves it, you will receive a setup link by email to finish creating your account.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center gap-3">
            <Link className={buttonVariants({ variant: "outline" })} href="/blog">
              Browse Blog
            </Link>
            <Link className={buttonVariants()} href="/auth/login">
              Go to Login
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg py-12">
      <div className="mb-8 text-center">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
          Request an Account
        </h1>
        <p className="mt-3 text-muted-foreground">
          Accounts are approved by an admin. Submit your email to request access to write blogs and post comments.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Account Access Request</CardTitle>
          <CardDescription>
            We&apos;ll send a time-limited setup link once approved.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <FieldGroup className="gap-y-4">
              <Controller
                name="email"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field>
                    <FieldLabel>Email Address</FieldLabel>
                    <Input
                      aria-invalid={fieldState.invalid}
                      placeholder="you@example.com"
                      type="email"
                      {...field}
                    />
                    {fieldState.invalid && (
                      <FieldError errors={[fieldState.error]} />
                    )}
                  </Field>
                )}
              />

              <Controller
                name="name"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field>
                    <FieldLabel>Full Name (optional)</FieldLabel>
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
                name="note"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field>
                    <FieldLabel>Note for Admin (optional)</FieldLabel>
                    <Textarea
                      aria-invalid={fieldState.invalid}
                      placeholder="Tell us briefly why you'd like an account"
                      {...field}
                    />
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
                      <span>Submit Request</span>
                    )}
              </Button>
            </FieldGroup>
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            Already have an account?
            {" "}
            <Link href="/auth/login" className="font-medium text-primary hover:underline">
              Log in
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
