"use client";

import { useMutation, useQuery } from "convex/react";
import { Bell, CheckCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { api } from "@/convex/_generated/api";

export function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const unreadCount = useQuery(api.notifications.getUnreadCount) ?? 0;
  const notifications = useQuery(
    api.notifications.getMyNotifications,
    open
      ? { limit: 20 }
      : "skip",
  );

  const markAsRead = useMutation(api.notifications.markAsRead);
  const markAllAsRead = useMutation(api.notifications.markAllAsRead);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current
        && !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <Button
        variant="ghost"
        size="icon"
        aria-label="Notifications"
        onClick={() => setOpen(prev => !prev)}
        className="relative"
      >
        <Bell className="size-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white">
            {unreadCount > 9
              ? "9+"
              : unreadCount}
          </span>
        )}
      </Button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border bg-card text-card-foreground shadow-lg">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <p className="text-sm font-semibold">Notifications</p>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllAsRead({})}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                <CheckCheck className="size-3.5" />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto">
            {notifications === undefined
              ? (
                  <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                    Loading...
                  </p>
                )
              : notifications.length === 0
                ? (
                    <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                      No notifications yet.
                    </p>
                  )
                : (
                    <ul className="divide-y">
                      {notifications.map(item => (
                        <li
                          key={item._id}
                          className={`px-4 py-3 text-sm transition-colors ${
                            item.read ? "bg-card" : "bg-primary/5"
                          }`}
                        >
                          <button
                            type="button"
                            className="w-full text-left"
                            onClick={() => {
                              if (!item.read) {
                                void markAsRead({ notificationId: item._id });
                              }
                            }}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-medium">{item.title}</p>
                              {!item.read && (
                                <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
                              )}
                            </div>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {item.message}
                            </p>
                            <p className="mt-1 text-[11px] text-muted-foreground/80">
                              {new Date(item.createdAt).toLocaleString("en-US")}
                            </p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
          </div>

          <div className="border-t px-4 py-2 text-center">
            <Link
              href="/my-posts"
              onClick={() => setOpen(false)}
              className="text-xs font-medium text-primary hover:underline"
            >
              View my posts
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
