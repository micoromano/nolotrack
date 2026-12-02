import { NextResponse } from "next/server";
import { clientDaBearer } from "@/lib/supabase/bearer";

/**
 * POST /api/mobile/push-token — salva l'Expo push token del device dell'autista.
 * DELETE — lo rimuove (logout).
 */
export async function POST(req: Request) {
  const auth = await clientDaBearer(req);
  if (!auth) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const { token, piattaforma } = ((await req.json().catch(() => ({}))) ?? {}) as { token?: string; piattaforma?: string };
  if (!token || !/^Expo(nent)?PushToken\[[^\]]+\]$/.test(token)) {
    return NextResponse.json({ error: "Token non valido" }, { status: 400 });
  }
  if (piattaforma !== "ios" && piattaforma !== "android") {
    return NextResponse.json({ error: "Piattaforma non valida" }, { status: 400 });
  }

  const { error } = await auth.supabase.from("push_tokens_nativi").upsert(
    { autista_id: auth.user.id, token, piattaforma, app: "expo", aggiornato_il: new Date().toISOString() },
    { onConflict: "token" }
  );
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const auth = await clientDaBearer(req);
  if (!auth) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });
  const { token } = ((await req.json().catch(() => ({}))) ?? {}) as { token?: string };
  if (!token) return NextResponse.json({ error: "Token mancante" }, { status: 400 });
  await auth.supabase.from("push_tokens_nativi").delete().eq("token", token).eq("autista_id", auth.user.id);
  return NextResponse.json({ ok: true });
}
