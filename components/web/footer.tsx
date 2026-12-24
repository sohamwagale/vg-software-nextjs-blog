"use client";

import { useConvexAuth, useQuery } from "convex/react";
import { Shield } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";

import { api } from "@/convex/_generated/api";

const emptySubscribe = () => () => {};

export function Footer() {
  const { isAuthenticated } = useConvexAuth();
  const year = useSyncExternalStore(
    emptySubscribe,
    () => new Date().getFullYear(),
    () => null,
  );

  const profile = useQuery(
    api.users.getMyProfile,
    isAuthenticated
      ? {}
      : "skip",
  );

  const isAdmin = Boolean(profile?.isAdmin);

  return (
    <footer className="mt-16 border-t py-6">
      <div className="flex flex-col items-center justify-between gap-3 text-sm text-muted-foreground sm:flex-row">
        <p>
          ©
          {year
            ? ` ${year}`
            : ""}
          {" "}
          NextPro Blog. All rights reserved.
        </p>

        <div className="flex items-center gap-4">
          <Link
            href="/blog"
            className="transition-colors hover:text-foreground"
          >
            Blog
          </Link>
          {!isAuthenticated && (
            <Link
              href="/request-account"
              className="transition-colors hover:text-foreground"
            >
              Request an Account
            </Link>
          )}
          <Link
            href={isAdmin ? "/admin" : "/auth/admin-login"}
            className="inline-flex items-center gap-1.5 font-medium transition-colors hover:text-foreground"
          >
            <Shield className="size-3.5" />
            {isAdmin ? "Admin Dashboard" : "Admin Login"}
          </Link>
        </div>
      </div>
    </footer>
  );
}
