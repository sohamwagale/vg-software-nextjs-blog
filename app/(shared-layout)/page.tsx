import { ArrowRight, MessageSquare, ShieldCheck, UserPlus } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const STEPS = [
  {
    number: "01",
    icon: UserPlus,
    title: "Request access",
    description:
      "Anyone can read published articles. To write or comment, submit an account request and get onboarded with a private invite link.",
  },
  {
    number: "02",
    icon: ShieldCheck,
    title: "Write & get reviewed",
    description:
      "Contributors draft articles with cover images and submit them to the moderation queue so every post on the feed is intentional.",
  },
  {
    number: "03",
    icon: MessageSquare,
    title: "Discuss in real time",
    description:
      "Published posts support live comments, full-text search, active presence, and instant notifications when your work is reviewed.",
  },
];

const SITE_DETAILS = [
  { label: "Access", value: "Public reading · Invite-only writing" },
  { label: "Workflow", value: "Draft → Pending review → Published" },
  { label: "Controls", value: "Role-based permissions & moderation" },
  { label: "Built with", value: "Next.js, Convex & Better Auth" },
];

export default function Home() {
  return (
    <div className="flex flex-col">
      {/* Hero */}
      <section className="border-b py-16 md:py-24">
        <div className="max-w-3xl space-y-6">
          <p className="text-sm font-medium text-muted-foreground">
            NextPro &middot; Curated Publishing Platform
          </p>
          <h2 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl md:text-6xl">
            Thoughtful writing, reviewed before it goes live.
          </h2>
          <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            NextPro is an invite-only blog where contributors publish articles
            with cover images, admins review every submission, and readers
            follow real-time discussions without the noise of an open feed.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href="/blog"
              className={cn(buttonVariants({ size: "lg" }), "gap-2")}
            >
              Read the blog
              <ArrowRight className="size-4" />
            </Link>
            <Link
              href="/request-account"
              className={buttonVariants({ variant: "outline", size: "lg" })}
            >
              Request an account
            </Link>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="border-b py-14 md:py-20">
        <div className="mb-10 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div className="space-y-1">
            <p className="text-sm font-medium text-muted-foreground">
              How it works
            </p>
            <h3 className="text-2xl font-semibold tracking-tight">
              Built around quality, not volume
            </h3>
          </div>
          <Link
            href="/auth/login"
            className="text-sm font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
          >
            Already have an account? Sign in
          </Link>
        </div>

        <div className="grid gap-10 md:grid-cols-3 md:gap-8">
          {STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <div key={step.number} className="flex flex-col gap-3">
                <div className="flex items-center gap-3 text-muted-foreground">
                  <span className="font-mono text-xs tabular-nums">
                    {step.number}
                  </span>
                  <span className="h-px flex-1 bg-border" />
                  <Icon className="size-4" />
                </div>
                <h4 className="text-lg font-medium">{step.title}</h4>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {step.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Site info */}
      <section className="border-b py-14 md:py-20">
        <div className="grid gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="space-y-4 lg:col-span-5">
            <p className="text-sm font-medium text-muted-foreground">
              About this site
            </p>
            <h3 className="text-2xl font-semibold tracking-tight">
              Simple, transparent publishing
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Every contributor gets a personal workspace to track pending,
              published, and discarded posts. Moderators can approve account
              requests, manage per-user permissions, and keep discussions
              constructive from one place.
            </p>
          </div>

          <dl className="divide-y border-y lg:col-span-7">
            {SITE_DETAILS.map(item => (
              <div
                key={item.label}
                className="flex flex-col justify-between gap-1 py-4 sm:flex-row sm:items-center sm:gap-4"
              >
                <dt className="text-sm font-medium text-muted-foreground">
                  {item.label}
                </dt>
                <dd className="text-sm font-medium text-foreground">
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Footer */}
      <footer className="flex flex-col justify-between gap-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center">
        <p>
          <span className="font-semibold text-foreground">NextPro</span>
          {" "}
          &middot; Curated blog &amp; community publishing.
        </p>
        <nav className="flex flex-wrap items-center gap-5">
          <Link
            href="/blog"
            className="transition-colors hover:text-foreground"
          >
            Blog
          </Link>
          <Link
            href="/request-account"
            className="transition-colors hover:text-foreground"
          >
            Request Account
          </Link>
          <Link
            href="/auth/login"
            className="transition-colors hover:text-foreground"
          >
            Login
          </Link>
        </nav>
      </footer>
    </div>
  );
}
