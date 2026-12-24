"use client";

import FacePile from "@convex-dev/presence/facepile";
import usePresence from "@convex-dev/presence/react";
import { useConvexAuth } from "convex/react";

import type { Id } from "@/convex/_generated/dataModel";

import { api } from "@/convex/_generated/api";

type iAppProps = {
  roomId: Id<"posts">;
  userId: string;
};

export function PostPresence({ roomId, userId }: iAppProps) {
  const { isAuthenticated } = useConvexAuth();

  if (!isAuthenticated) {
    return null;
  }

  return <PostPresenceContent roomId={roomId} userId={userId} />;
}

function PostPresenceContent({ roomId, userId }: iAppProps) {
  const presenceState = usePresence(api.presence, roomId, userId);

  if (!presenceState || presenceState.length === 0) {
    return null;
  }

  return (
    <div className="flex items-center gap-2">
      <p className="text-xs tracking-wide text-muted-foreground uppercase">
        Viewing now
      </p>
      <div className="text-black">
        <FacePile presenceState={presenceState} />
      </div>
    </div>
  );
}
