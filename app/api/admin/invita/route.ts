import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { verificaAccessoAdmin } from "@/lib/auth-admin";

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const negato = await verificaAccessoAdmin(supabase);
  if (negato) return NextResponse.json({ error: negato.error }, { status: negato.status });

  const body = await req.json();
  const { email, nome } = body as { email?: string; nome?: string };
  if (!email || !nome) {
    return NextResponse.json({ error: "Email e nome richiesti" }, { status: 400 });
  }

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: "Service role key non configurata" }, { status: 503 });
  }

  const adminClient = createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  );

  const { data: invData, error: invError } = await adminClient.auth.admin.inviteUserByEmail(email, {
    data: { nome },
    redirectTo: `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/auth/callback`,
  });

  if (invError) return NextResponse.json({ error: invError.message }, { status: 500 });

  if (invData.user) {
    const [ruoloRes] = await Promise.allSettled([
      adminClient.from("ruoli").select("id").eq("nome", "autista").single(),
    ]);
    const ruoloAutistaId = ruoloRes.status === "fulfilled" ? ruoloRes.value.data?.id : null;

    await adminClient.from("autisti").upsert({
      id: invData.user.id,
      nome,
      email,
      ruolo: "autista",
      ruolo_id: ruoloAutistaId ?? null,
    }, { onConflict: "id", ignoreDuplicates: true });
  }

  return NextResponse.json({ ok: true });
}
