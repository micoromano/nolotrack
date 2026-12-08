import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { certificazioneRif, foglioSchema } from "@/lib/fdse";

/** POST — genera un nuovo foglio di servizio (stato bozza, prima della partenza). */
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const parsed = foglioSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Dati non validi", dettagli: parsed.error.flatten().fieldErrors }, { status: 400 });
  }

  const { data: vettore } = await supabase
    .from("fdse_vettori")
    .select("id")
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!vettore) {
    return NextResponse.json({ error: "Configura prima i dati del vettore NCC" }, { status: 409 });
  }

  const { data, error } = await supabase
    .from("fdse_fogli")
    .insert({
      ...parsed.data,
      autista_id: user.id,
      vettore_id: vettore.id,
      certificazione_rif: certificazioneRif(),
    })
    .select("id, codice")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ foglio: data }, { status: 201 });
}
