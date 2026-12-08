import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { malfunzionamentoSchema } from "@/lib/fdse";

/**
 * POST — registra un malfunzionamento documentato dal client (art. 5 c.1
 * lett. o). L'orario di ricezione è quello del server (ricevuto_at).
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const parsed = malfunzionamentoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dati non validi" }, { status: 400 });

  const { error } = await supabase.from("fdse_malfunzionamenti").insert({
    autista_id: user.id,
    inizio_at: parsed.data.inizio_at,
    fine_at: parsed.data.fine_at,
    origine: "client",
    errore: parsed.data.errore ?? null,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true }, { status: 201 });
}
