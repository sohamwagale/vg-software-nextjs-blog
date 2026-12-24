"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { ArrowLeft, KeyRound, Loader2, Save, User } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/convex/_generated/api";
import { authClient } from "@/lib/auth-client";

export default function ProfilePage() {
  const router = useRouter();
  const { isAuthenticated, isLoading } = useConvexAuth();
  const profile = useQuery(
    api.users.getMyProfile,
    isAuthenticated
      ? {}
      : "skip",
  );
  const imageSettings = useQuery(api.settings.getImageSettings, {});
  const updateMyProfile = useMutation(api.users.updateMyProfile);

  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [bioDraft, setBioDraft] = useState<string | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const name = nameDraft ?? profile?.name ?? "";
  const bio = bioDraft ?? profile?.bio ?? "";

  // Password change state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  useEffect(() => {
    if (!previewUrl) {
      return;
    }
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  if (isLoading || (isAuthenticated && profile === undefined)) {
    return (
      <div className="flex justify-center py-20 text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated || !profile) {
    return (
      <div className="mx-auto max-w-lg py-16">
        <Card>
          <CardHeader className="text-center">
            <CardTitle>Sign in Required</CardTitle>
            <CardDescription>
              Log in to edit your profile name, bio, avatar, and password.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center gap-3">
            <Link className={buttonVariants()} href="/auth/login">
              Login
            </Link>
            <Link
              className={buttonVariants({ variant: "outline" })}
              href="/request-account"
            >
              Request an Account
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2) {
      toast.error("Name must be at least 2 characters");
      return;
    }

    setSaving(true);
    try {
      let avatarUrl: string | undefined;
      let avatarKey: string | undefined;

      if (avatarFile) {
        const formData = new FormData();
        formData.append("file", avatarFile);
        const res = await fetch("/api/upload-profile-avatar", {
          method: "POST",
          body: formData,
        });
        const json = (await res.json()) as {
          url?: string;
          key?: string;
          error?: string;
        };
        if (!res.ok || !json.url || !json.key) {
          throw new Error(json.error ?? "Failed to upload avatar");
        }
        avatarUrl = json.url;
        avatarKey = json.key;
      }

      await updateMyProfile({
        name: name.trim(),
        bio: bio.trim() || undefined,
        avatarUrl,
        avatarKey,
      });

      setAvatarFile(null);
      setPreviewUrl(null);
      setNameDraft(null);
      setBioDraft(null);
      toast.success("Profile updated");
    }
    catch (err) {
      toast.error(err instanceof Error
        ? err.message
        : "Failed to save profile");
    }
    finally {
      setSaving(false);
    }
  }

  async function handleChangePassword(event: React.FormEvent) {
    event.preventDefault();
    if (!currentPassword) {
      toast.error("Please enter your current password");
      return;
    }
    if (newPassword.length < 8) {
      toast.error("New password must be at least 8 characters");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      toast.error("New passwords do not match");
      return;
    }

    setChangingPassword(true);
    try {
      const { error } = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions,
      });

      if (error) {
        toast.error(error.message ?? "Failed to change password");
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setRevokeOtherSessions(false);
      toast.success("Password updated successfully");
    }
    catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Failed to change password",
      );
    }
    finally {
      setChangingPassword(false);
    }
  }

  const displayAvatar = previewUrl ?? profile.avatarUrl ?? undefined;

  return (
    <div className="mx-auto max-w-xl space-y-8 py-12">
      <div>
        <Button
          variant="outline"
          className="mb-6"
          onClick={() => router.back()}
        >
          <ArrowLeft className="size-4" />
          Back
        </Button>

        <h1 className="text-3xl font-extrabold tracking-tight">Profile Settings</h1>
        <p className="mt-1 text-muted-foreground">
          Update your display name, bio, avatar, and account password.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-4">
            <Avatar className="size-16">
              <AvatarImage src={displayAvatar} alt={name || profile.email} />
              <AvatarFallback>
                <User className="size-6" />
              </AvatarFallback>
            </Avatar>
            <div>
              <CardTitle>{profile.name || "Set your name"}</CardTitle>
              <CardDescription>{profile.email}</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={e => void handleSave(e)}>
            <Field>
              <FieldLabel htmlFor="profile-name">Display Name</FieldLabel>
              <Input
                id="profile-name"
                value={name}
                onChange={e => setNameDraft(e.target.value)}
                placeholder="Your name"
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="profile-bio">Bio</FieldLabel>
              <Textarea
                id="profile-bio"
                rows={4}
                value={bio}
                onChange={e => setBioDraft(e.target.value)}
                placeholder="Tell readers a bit about yourself"
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="profile-avatar">Avatar Image</FieldLabel>
              <Input
                id="profile-avatar"
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  setAvatarFile(file);
                  setPreviewUrl(file
                    ? URL.createObjectURL(file)
                    : null);
                }}
              />
              <p className="text-xs text-muted-foreground">
                Max size:
                {" "}
                {imageSettings?.maxImageSizeMB ?? 2}
                {" "}
                MB (automatically converted to AVIF and stored in RustFS).
              </p>
            </Field>

            <Button disabled={saving} type="submit">
              {saving
                ? (
                    <Loader2 className="size-4 animate-spin" />
                  )
                : (
                    <Save className="size-4" />
                  )}
              Save Profile
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <KeyRound className="size-5 text-primary" />
            <CardTitle>Change Password</CardTitle>
          </div>
          <CardDescription>
            Update your account password. Applies to both admin and regular accounts.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={e => void handleChangePassword(e)}>
            <Field>
              <FieldLabel htmlFor="current-password">Current Password</FieldLabel>
              <Input
                id="current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={e => setCurrentPassword(e.target.value)}
                placeholder="Enter your current password"
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="new-password">New Password</FieldLabel>
              <Input
                id="new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="confirm-new-password">
                Confirm New Password
              </FieldLabel>
              <Input
                id="confirm-new-password"
                type="password"
                autoComplete="new-password"
                value={confirmNewPassword}
                onChange={e => setConfirmNewPassword(e.target.value)}
                placeholder="Re-enter your new password"
              />
            </Field>

            <div className="flex items-center justify-between rounded-lg border px-3 py-2">
              <span className="text-sm">Sign out from other devices</span>
              <Switch
                checked={revokeOtherSessions}
                aria-label="Sign out from other devices"
                onCheckedChange={setRevokeOtherSessions}
              />
            </div>

            <Button disabled={changingPassword} type="submit">
              {changingPassword
                ? (
                    <Loader2 className="size-4 animate-spin" />
                  )
                : (
                    <KeyRound className="size-4" />
                  )}
              Update Password
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
