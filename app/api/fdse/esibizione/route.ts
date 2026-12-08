import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ESIBIZIONE_DURATA_MINUTI } from "@/lib/fdse";
import { generaTokenEsibizione, hashToken, originePubblica } from "@/lib/fdse-server";

/**
 * POST — crea un link temporaneo (da mostrare come QR code) con cui gli
 * organi di controllo consultano in sola lettura i fogli dall'ultima
 * partenza dalla rimessa. Nel database finisce solo l'hash del token.
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const token = generaTokenEsibizione();
  const scadeAt = new Date(Date.now() + ESIBIZIONE_DURATA_MINUTI * 60_000).toISOString();

  const { error } = await supabase.from("fdse_esibizioni").insert({
    token_hash: hashToken(token),
    autista_id: user.id,
    scade_at: scadeAt,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const origine = originePubblica(new URL(req.url).origin);
  return NextResponse.json({ url: `${origine}/fdse/verifica/${token}`, scade_at: scadeAt });
}
