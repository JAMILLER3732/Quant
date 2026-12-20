import { redirect } from "next/navigation";
import TerminalApp from "@/components/terminal/TerminalApp";
import { currentMember } from "@/lib/vault/session";

export const dynamic = "force-dynamic";

// The Terminal is its own part of the site: it has no vault chrome, but it is
// members-only like the rest of /vault.
export default async function TerminalPage() {
  const member = await currentMember();
  if (!member) redirect("/vault/login?next=/vault/terminal");
  return <TerminalApp user={member.display_name || member.username} />;
}
