import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { destinazioneSicura, statoMfa } from "@/lib/auth-admin";
import VerificaMfa from "./verifica-mfa";

export const metadata = { title: "Verifica in due passaggi — NoloTrack" };
export const dynamic = "force-dynamic";

export default async function MfaPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const destinazione = destinazioneSicura((await searchParams).next);
  const esito = await statoMfa(supabase);
  if (esito.stato === "ok") redirect(destinazione);

  return <VerificaMfa modalita={esito.stato === "da_attivare" ? "attiva" : "verifica"} destinazione={destinazione} email={user.email ?? ""} />;
}
