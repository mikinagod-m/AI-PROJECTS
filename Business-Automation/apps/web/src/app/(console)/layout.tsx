import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";

export default async function ConsoleLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }
  return (
    <div>
      <nav>
        <a href="/live">Live</a>
        {" | "}
        <a href="/ask">Ask</a>
        {" | "}
        <a href="/watch">Watch</a>
      </nav>
      {children}
    </div>
  );
}
