import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { eAdmin } from "@/lib/auth-admin";

/**
 * Sezione amministrazione: accesso solo agli admin, verificato lato server
 * (prima la voce era solo nascosta dalla navbar). La verifica in due
 * passaggi è già imposta da proxy.ts per tutti gli admin.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  if (!(await eAdmin(supabase))) redirect("/dashboard");
  return <>{children}</>;
}
