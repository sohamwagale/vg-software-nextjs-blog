"use client";

import { useMutation } from "convex/react";
import { Check, Copy, Link2, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import type { Id } from "@/convex/_generated/dataModel";

import { EXPIRY_OPTIONS } from "@/app/schemas/account";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { api } from "@/convex/_generated/api";

type PermissionsState = {
  canCreatePost: boolean;
  canComment: boolean;
  canEditOwnPost: boolean;
  canDeleteOwnPost: boolean;
};

const DEFAULT_PERMISSIONS: PermissionsState = {
  canCreatePost: true,
  canComment: true,
  canEditOwnPost: true,
  canDeleteOwnPost: true,
};

export type CreateUserPrefill = {
  email?: string;
  name?: string;
  requestId?: Id<"accountRequests">;
};

export function AdminCreateUserDialog({
  open,
  onOpenChange,
  prefill,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prefill?: CreateUserPrefill | null;
}) {
  const [inviteResult, setInviteResult] = useState<{
    email: string;
    setupUrl: string;
    expiresAt: number;
  } | null>(null);

  const formKey = `${prefill?.requestId ?? ""}:${prefill?.email ?? ""}:${prefill?.name ?? ""}`;

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setInviteResult(null);
    }
    onOpenChange(nextOpen);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title={inviteResult ? "Setup Link Ready" : "Invite New User"}
      description={
        inviteResult
          ? `Share this single-use setup link with ${inviteResult.email} so they can set their own password and profile.`
          : "Generate a single-use setup token so the user can choose their own password, bio, and avatar."
      }
    >
      {open && (
        <AdminCreateUserForm
          key={formKey}
          prefill={prefill}
          inviteResult={inviteResult}
          onInviteResult={setInviteResult}
          onClose={() => handleOpenChange(false)}
        />
      )}
    </Dialog>
  );
}

function AdminCreateUserForm({
  prefill,
  inviteResult,
  onInviteResult,
  onClose,
}: {
  prefill?: CreateUserPrefill | null;
  inviteResult: {
    email: string;
    setupUrl: string;
    expiresAt: number;
  } | null;
  onInviteResult: (
    result: {
      email: string;
      setupUrl: string;
      expiresAt: number;
    } | null,
  ) => void;
  onClose: () => void;
}) {
  const createDirectInvite = useMutation(api.accountRequests.createDirectInvite);

  const [email, setEmail] = useState(prefill?.email ?? "");
  const [name, setName] = useState(prefill?.name ?? "");
  const [expiryMinutes, setExpiryMinutes] = useState<number>(15);
  const [permissions, setPermissions]
    = useState<PermissionsState>(DEFAULT_PERMISSIONS);
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);

  async function handleCopyLink() {
    if (!inviteResult) {
      return;
    }
    await navigator.clipboard.writeText(inviteResult.setupUrl);
    setCopied(true);
    toast.success("Setup link copied to clipboard");
    setTimeout(setCopied, 2000, false);
  }

  async function handleCreate() {
    if (!email.trim() || !email.includes("@")) {
      toast.error("Please enter a valid email address");
      return;
    }

    setSubmitting(true);
    try {
      const result = await createDirectInvite({
        email: email.trim(),
        name: name.trim() || undefined,
        requestId: prefill?.requestId,
        expiryMinutes,
        permissions,
      });
      const fullUrl = `${window.location.origin}${result.setupPath}`;
      onInviteResult({
        email: result.email,
        setupUrl: fullUrl,
        expiresAt: result.expiresAt,
      });
      toast.success(`Setup token created for ${result.email}`);
    }
    catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Failed to create setup link",
      );
    }
    finally {
      setSubmitting(false);
    }
  }

  return inviteResult
    ? (
        <div className="space-y-4">
          <Field>
            <FieldLabel>Setup Link</FieldLabel>
            <div className="flex items-center gap-2">
              <Input
                readOnly
                value={inviteResult.setupUrl}
                className="text-xs"
              />
              <Button
                variant="outline"
                size="icon"
                aria-label="Copy setup link"
                onClick={() => void handleCopyLink()}
              >
                {copied
                  ? (
                      <Check className="size-4 text-emerald-600" />
                    )
                  : (
                      <Copy className="size-4" />
                    )}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Expires at
              {" "}
              {new Date(inviteResult.expiresAt).toLocaleString("en-US")}
              . An email has also been queued via Resend if configured.
            </p>
          </Field>

          <div className="flex flex-wrap justify-between gap-2 pt-2">
            <Button onClick={() => void handleCopyLink()}>
              {copied
                ? <Check className="size-4" />
                : <Copy className="size-4" />}
              Copy Setup Link
            </Button>
            <Button variant="outline" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      )
    : (
        <div className="space-y-4">
          <Field>
            <FieldLabel htmlFor="admin-invite-email">Email</FieldLabel>
            <Input
              id="admin-invite-email"
              type="email"
              placeholder="user@example.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="admin-invite-name">
              Display Name (optional)
            </FieldLabel>
            <Input
              id="admin-invite-name"
              placeholder="Jane Doe"
              value={name}
              onChange={e => setName(e.target.value)}
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="admin-invite-expiry">
              Setup Link Expiry
            </FieldLabel>
            <select
              id="admin-invite-expiry"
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
            <p className="text-sm font-medium">Permissions</p>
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
                    checked={permissions[key]}
                    aria-label={label}
                    onCheckedChange={checked =>
                      setPermissions(prev => ({ ...prev, [key]: checked }))}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={submitting} onClick={() => void handleCreate()}>
              {submitting
                ? (
                    <Loader2 className="size-4 animate-spin" />
                  )
                : (
                    <Link2 className="size-4" />
                  )}
              Generate Setup Link
            </Button>
          </div>
        </div>
      );
}
