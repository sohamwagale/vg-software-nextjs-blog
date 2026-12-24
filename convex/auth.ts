import type { GenericCtx } from "@convex-dev/better-auth";

import { createClient } from "@convex-dev/better-auth";
import { convex } from "@convex-dev/better-auth/plugins";
import { betterAuth } from "better-auth/minimal";

import type { DataModel } from "./_generated/dataModel";

import { components } from "./_generated/api";
import { env, query } from "./_generated/server";
import authConfig from "./auth.config";

const siteUrl = env.SITE_URL;

export const authComponent = createClient<DataModel>(components.betterAuth);

function buildAuthOptions(ctx: GenericCtx<DataModel>, allowSignUp: boolean) {
  return betterAuth({
    baseURL: siteUrl,
    trustedOrigins: [
      ...(siteUrl
        ? [siteUrl]
        : []),
      "https://vg-software-nextjs-blog.vercel.app",
      "https://vg-software-nextjs-blog-*.vercel.app",
    ],
    database: authComponent.adapter(ctx),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      disableSignUp: !allowSignUp,
    },
    plugins: [
      convex({ authConfig }),
    ],
  });
}

// Public auth instance — public sign-up is disabled; accounts require admin invite.
export function createAuth(ctx: GenericCtx<DataModel>) {
  return buildAuthOptions(ctx, false);
}

// Internal-only auth instance used exclusively by verified invite setup flow.
export function createAuthForInvite(ctx: GenericCtx<DataModel>) {
  return buildAuthOptions(ctx, true);
}

export const getCurrentUser = query({
  args: {},
  handler: async (ctx) => {
    return authComponent.safeGetAuthUser(ctx);
  },
});
