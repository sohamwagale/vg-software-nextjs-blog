import type { ReactNode } from "react";

import { Footer } from "@/components/web/footer";
import { Navbar } from "@/components/web/navbar";

export default function SharedLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <div className="flex-1">{children}</div>
      <Footer />
    </div>
  );
}
