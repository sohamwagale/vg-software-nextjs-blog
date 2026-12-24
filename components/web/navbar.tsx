"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { Shield } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { Button, buttonVariants } from "@/components/ui/button";
import { api } from "@/convex/_generated/api";
import { authClient } from "@/lib/auth-client";

import { NotificationsBell } from "./notifications-bell";
import { SearchInput } from "./search-input";
import { ThemeToggle } from "./theme-toggle";

export function Navbar() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const router = useRouter();
  const syncMyProfile = useMutation(api.users.syncMyProfile);
  const syncedRef = useRef(false);

  const profile = useQuery(
    api.users.getMyProfile,
    isAuthenticated
      ? {}
      : "skip",
  );

  useEffect(() => {
    if (isAuthenticated && !syncedRef.current) {
      syncedRef.current = true;
      void syncMyProfile({}).catch(() => {
        syncedRef.current = false;
      });
    }
    if (!isAuthenticated) {
      syncedRef.current = false;
    }
  }, [isAuthenticated, syncMyProfile]);

  const isAdmin = Boolean(profile?.isAdmin);
  const canCreatePost = isAuthenticated && !profile?.isSuspended && (profile?.canCreatePost ?? true);

  return (
    <nav className="flex w-full flex-wrap items-center justify-between gap-4 py-5">
      <div className="flex flex-wrap items-center gap-6">
        <Link href="/">
          <h1 className="text-3xl font-bold">
            Next
            <span className="text-primary">Pro</span>
          </h1>
        </Link>

        <div className="flex flex-wrap items-center gap-1">
          <Link className={buttonVariants({ variant: "ghost" })} href="/">
            Home
          </Link>
          <Link className={buttonVariants({ variant: "ghost" })} href="/blog">
            Blog
          </Link>
          {canCreatePost && (
            <Link className={buttonVariants({ variant: "ghost" })} href="/create">
              Create
            </Link>
          )}
          {isAuthenticated && (
            <>
              <Link className={buttonVariants({ variant: "ghost" })} href="/my-posts">
                My Posts
              </Link>
              <Link className={buttonVariants({ variant: "ghost" })} href="/profile">
                Profile
              </Link>
            </>
          )}
          {isAdmin && (
            <Link
              className={buttonVariants({ variant: "ghost" })}
              href="/admin"
            >
              <Shield className="size-4" />
              Admin
            </Link>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="mr-2 hidden md:block">
          <SearchInput />
        </div>
        {isLoading
          ? null
          : isAuthenticated
            ? (
                <>
                  <NotificationsBell />
                  <Button
                    variant="outline"
                    onClick={() =>
                      authClient.signOut({
                        fetchOptions: {
                          onSuccess: () => {
                            toast.success("Logged out successfully");
                            router.push("/");
                          },
                          onError: (error) => {
                            toast.error(error.error.message);
                          },
                        },
                      })}
                  >
                    Logout
                  </Button>
                </>
              )
            : (
                <>
                  <Link className={buttonVariants()} href="/request-account">
                    Request an Account
                  </Link>
                  <Link
                    className={buttonVariants({ variant: "outline" })}
                    href="/auth/login"
                  >
                    Login
                  </Link>
                </>
              )}
        <ThemeToggle />
      </div>
    </nav>
  );
}
