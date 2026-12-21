import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Shell from "@/components/vault/Shell";
import { VaultProvider } from "@/components/vault/VaultContext";
import { currentMember } from "@/lib/vault/session";
import { getConfig } from "@/lib/vault/store";
import { fontVars } from "../fonts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { appleWebApp: { capable: true, title: "Vault", statusBarStyle: "black" }, title: "vault", description: "Invite-only research log for futures algo development.", robots: { index: false, follow: false } };

export default async function VaultAppLayout({ children }: { children: React.ReactNode }) {
  const member = await currentMember();
  if (!member) redirect("/vault/login");
  const config = await getConfig();
  const { prefs, ...rest } = member;
  return (
    <div className={fontVars}>
      <VaultProvider
        initialMe={{ id: rest.id, username: rest.username, display_name: rest.display_name, role: rest.role, avatar_color: rest.avatar_color, bio: rest.bio }}
        initialConfig={config}
        initialPrefs={prefs}
      >
        <Shell>{children}</Shell>
      </VaultProvider>
    </div>
  );
}
