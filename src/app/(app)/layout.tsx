import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/supabase/server";
import { Sidebar } from "@/components/Sidebar";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentProfile();

  if (!profile) {
    redirect("/login");
  }

  return (
    <div className="flex min-h-screen flex-col bg-ink md:flex-row">
      <Sidebar role={profile.role} fullName={profile.full_name || profile.email} />
      <main className="relative flex-1 overflow-y-auto px-4 py-6 md:px-10 md:py-8">
        <div className="absolute right-4 top-1 z-10 md:right-10 md:top-2">
          <LanguageSwitcher />
        </div>
        {children}
      </main>
    </div>
  );
}
