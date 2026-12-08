import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { foglioSchema } from "@/lib/fdse";

/**
 * PATCH — modifica di un foglio in bozza. Il database rifiuta qualsiasi
 * modifica dopo la partenza e registra ogni variazione nel registro eventi.
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const parsed = foglioSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Dati non validi", dettagli: parsed.error.flatten().fieldErrors }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("fdse_fogli")
    .update(parsed.data)
    .eq("id", id)
    .eq("autista_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 409 });
  if (!data) return NextResponse.json({ error: "Foglio non trovato" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
