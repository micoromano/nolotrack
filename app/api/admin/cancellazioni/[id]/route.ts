import { NextResponse } from "next/server";
import { verificaAccessoAdmin } from "@/lib/auth-admin";
import { pianoCancellazione } from "@/lib/cancellazione";
import { eseguiCancellazione, haDatiFdse } from "@/lib/cancellazione-server";
import { adminClient } from "@/lib/fdse-server";
import { createClient } from "@/lib/supabase/server";

/** POST /api/admin/cancellazioni/[id] — esegue una richiesta di cancellazione (admin + MFA). */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const negato = await verificaAccessoAdmin(supabase);
  if (negato) return NextResponse.json({ error: negato.error }, { status: negato.status });

  const admin = adminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY non configurata" }, { status: 503 });

  const { data: { user } } = await supabase.auth.getUser();
  const { data: richiesta, error } = await admin
    .from("richieste_cancellazione")
    .select("id, autista_id, stato")
    .eq("id", id)
    .maybeSingle();
  if (error || !richiesta) return NextResponse.json({ error: "Richiesta non trovata" }, { status: 404 });
  if (richiesta.stato !== "richiesta") return NextResponse.json({ error: "Richiesta già chiusa" }, { status: 409 });

  const piano = pianoCancellazione({
    eAdminCorrente: true,
    eStessoUtente: richiesta.autista_id === user?.id,
    haDatiFdse: await haDatiFdse(admin, richiesta.autista_id),
  });
  if (piano.tipo === "rifiuta") return NextResponse.json({ error: piano.motivo }, { status: 409 });

  try {
    const { fileEliminati } = await eseguiCancellazione(admin, richiesta.autista_id, piano.esito);
    await admin
      .from("richieste_cancellazione")
      .update({ stato: "completata", esito: piano.esito, chiusa_at: new Date().toISOString(), email: null })
      .eq("id", id);
    return NextResponse.json({ ok: true, esito: piano.esito, fileEliminati });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
