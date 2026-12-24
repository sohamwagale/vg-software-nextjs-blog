import { v } from "convex/values";

import { env, internalAction } from "./_generated/server";

function formatExpiry(minutes: number): string {
  if (minutes >= 1440) {
    const hours = Math.round(minutes / 60);
    return `${hours} hours`;
  }
  return `${minutes} minutes`;
}

export const sendInviteEmail = internalAction({
  args: {
    email: v.string(),
    name: v.optional(v.string()),
    token: v.string(),
    expiryMinutes: v.number(),
  },
  handler: async (_ctx, args) => {
    const siteUrl = (env.SITE_URL || "http://localhost:3000").replace(
      /\/$/,
      "",
    );
    const setupUrl = `${siteUrl}/auth/setup?token=${encodeURIComponent(args.token)}`;
    const expiryLabel = formatExpiry(args.expiryMinutes);
    const greeting = args.name
      ? `Hi ${args.name},`
      : "Hi,";

    const apiKey = env.RESEND_API_KEY;
    const fromEmail = env.RESEND_FROM_EMAIL || "onboarding@resend.dev";

    if (!apiKey) {
      console.warn(
        `[DEV EMAIL FALLBACK] Invite email for ${args.email}\n`
        + `Setup link (expires in ${expiryLabel}): ${setupUrl}`,
      );
      return { delivered: false, mode: "console" as const, setupUrl };
    }

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [args.email],
        subject: "Set up your NextPro Blog account",
        html: `
          <div style="font-family: system-ui, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px;">
            <h2 style="margin-bottom: 16px;">Welcome to NextPro Blog</h2>
            <p>${greeting}</p>
            <p>Your account request has been approved! Click the link below to set your password and complete your profile.</p>
            <p style="margin: 24px 0;">
              <a href="${setupUrl}" style="display: inline-block; padding: 12px 20px; background: #111827; color: #ffffff; text-decoration: none; border-radius: 6px; font-weight: 600;">
                Set up your account
              </a>
            </p>
            <p style="color: #6b7280; font-size: 14px;">This link will expire in <strong>${expiryLabel}</strong> and can only be used once.</p>
            <p style="color: #6b7280; font-size: 12px; word-break: break-all;">If the button doesn't work, copy and paste this URL: ${setupUrl}</p>
          </div>
        `,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(
        `[RESEND ERROR] Failed to send invite to ${args.email}:`,
        errorText,
      );
      return { delivered: false, mode: "resend_error" as const };
    }

    return { delivered: true, mode: "resend" as const };
  },
});
