import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import FoglioForm, { type ValoriFoglio } from "@/components/fdse/foglio-form";
import { isoDaOraRoma, partenzaPredefinita } from "@/lib/fdse";
import { ArrowLeft } from "@phosphor-icons/react/dist/ssr";

export const metadata = { title: "Nuovo foglio di servizio — NoloTrack" };

export default async function NuovoFoglioPage({
  searchParams,
}: {
  searchParams: Promise<{ corsa?: string }>;
}) {
  const { corsa: corsaId } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const { data: vettore } = await supabase
    .from("fdse_vettori")
    .select("indirizzo_rimessa")
    .eq("owner_id", user!.id)
    .maybeSingle();
  if (!vettore) redirect("/dashboard/fdse/vettore");

  const [autistaRes, targheRes, corsaRes] = await Promise.allSettled([
    supabase.from("autisti").select("nome").eq("id", user!.id).maybeSingle(),
    supabase.from("targhe").select("targa").eq("autista_id", user!.id).order("targa"),
    corsaId
      ? supabase.from("corse").select("id, data, ora_partenza, origine, destinazione, cliente_nome, agenzia, n_pax").eq("id", corsaId).eq("autista_id", user!.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const autista = autistaRes.status === "fulfilled" ? autistaRes.value.data : null;
  const targhe = targheRes.status === "fulfilled" ? (targheRes.value.data ?? []).map(t => t.targa as string) : [];
  const corsa = corsaRes.status === "fulfilled" ? (corsaRes.value.data as {
    id: string; data: string; ora_partenza: string; origine: string; destinazione: string;
    cliente_nome: string | null; agenzia: string | null; n_pax: number | null;
  } | null) : null;

  // Data/ora della corsa sono in ora di Roma
  const partenzaCorsa = corsa ? isoDaOraRoma(corsa.data, corsa.ora_partenza.slice(0, 5)) : null;

  const iniziali: ValoriFoglio = {
    corsa_id: corsa?.id ?? null,
    targa: targhe[0] ?? "",
    conducente_nome: autista?.nome ?? user!.email ?? "",
    partenza_prevista_luogo: corsa?.origine ?? "",
    partenza_prevista_at: partenzaCorsa ?? partenzaPredefinita(),
    destinazione: corsa?.destinazione ?? "",
    tipo_servizio: "viaggio",
    partenza_tipo: "rimessa",
    committente: corsa?.agenzia ?? "",
    utente_nominativo: corsa?.cliente_nome ?? "",
    n_pax: corsa?.n_pax ?? 1,
    note: "",
  };

  return (
    <div>
      <header className="sticky top-0 z-30 bg-surface/80 backdrop-blur-xl border-b border-border-subtle h-16 flex items-center gap-3 px-4 md:px-10">
        <Link href="/dashboard/fdse" className="flex items-center gap-1.5 text-xs text-on-surface-variant hover:text-foreground transition-colors">
          <ArrowLeft size={16} weight="bold" />
        </Link>
        <span className="text-on-surface-variant text-xs">/</span>
        <h1 className="font-heading text-lg font-bold text-primary">Nuovo foglio di servizio</h1>
      </header>
      <div className="px-4 md:px-10 py-8 max-w-[1440px] mx-auto">
        {corsa && (
          <p className="text-xs text-on-surface-variant mb-4">Dati precompilati dalla corsa del {corsa.data} alle {corsa.ora_partenza.slice(0, 5)}.</p>
        )}
        <FoglioForm iniziali={iniziali} targhe={targhe} indirizzoRimessa={vettore.indirizzo_rimessa} />
      </div>
    </div>
  );
}
