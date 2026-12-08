import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { UNLOCK_COOKIE } from "@/lib/access";
import { getCurrentProfile } from "@/lib/supabase/server";
import { Sidebar } from "@/components/Sidebar";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentProfile();

  if (!profile) {
    redirect("/login");
  }

  return (
    <div className="flex min-h-screen flex-col bg-ink md:flex-row">
      <Sidebar role={profile.role} fullName={profile.full_name || profile.email} unlocked={cookies().has(UNLOCK_COOKIE)} />
      <main className="relative flex-1 overflow-y-auto px-4 py-6 md:px-10 md:py-8">
        {children}
      </main>
    </div>
  );
}
