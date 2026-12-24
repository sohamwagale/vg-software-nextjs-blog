"use client";

import { useMutation, useQuery } from "convex/react";
import { ImageIcon, Loader2, Save } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { api } from "@/convex/_generated/api";

export function AdminImageSettings() {
  const settings = useQuery(api.settings.getImageSettings, {});
  const updateSettings = useMutation(api.settings.updateImageSettings);

  const [limitDraft, setLimitDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const limitMB = limitDraft ?? (settings
    ? String(settings.maxImageSizeMB)
    : "2");

  async function handleSave() {
    const parsed = Number(limitMB);
    if (!Number.isFinite(parsed) || parsed < 0.1 || parsed > 20) {
      toast.error("Please enter a size limit between 0.1 MB and 20 MB.");
      return;
    }

    setSaving(true);
    try {
      const updated = await updateSettings({ maxImageSizeMB: parsed });
      setLimitDraft(null);
      toast.success(
        `Image upload limit updated to ${updated.maxImageSizeMB} MB`,
      );
    }
    catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Failed to update settings",
      );
    }
    finally {
      setSaving(false);
    }
  }

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <div className="flex items-center gap-2">
          <ImageIcon className="size-5 text-primary" />
          <CardTitle>Image Storage & Compression Settings</CardTitle>
        </div>
        <CardDescription>
          All uploaded images are converted to AVIF and stored in RustFS
          (S3-compatible storage). Images larger than the limit below are
          automatically compressed using sharp until they fit.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <Field>
          <FieldLabel htmlFor="max-image-size-mb">
            Maximum Image Size (MB)
          </FieldLabel>
          <div className="flex items-center gap-3">
            <Input
              id="max-image-size-mb"
              type="number"
              step="0.1"
              min="0.1"
              max="20"
              value={limitMB}
              onChange={e => setLimitDraft(e.target.value)}
              className="max-w-40"
            />
            <span className="text-sm text-muted-foreground">
              Range: 0.1 MB – 20 MB
            </span>
          </div>
        </Field>

        {settings?.updatedAt && (
          <p className="text-xs text-muted-foreground">
            Last updated:
            {" "}
            {new Date(settings.updatedAt).toLocaleString("en-US")}
          </p>
        )}

        <div className="flex items-center gap-2">
          <Button disabled={saving} onClick={() => void handleSave()}>
            {saving
              ? (
                  <Loader2 className="size-4 animate-spin" />
                )
              : (
                  <Save className="size-4" />
                )}
            Save Limit
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
