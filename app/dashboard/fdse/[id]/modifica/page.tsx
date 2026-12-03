import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import FoglioForm from "@/components/fdse/foglio-form";
import { ArrowLeft } from "@phosphor-icons/react/dist/ssr";
import type { FoglioServizio } from "@/types";

export const metadata = { title: "Modifica foglio di servizio — NoloTrack" };

export default async function ModificaFoglioPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const { data } = await supabase.from("fdse_fogli").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const f = data as FoglioServizio;
  // Dopo la partenza il foglio non è più modificabile
  if (f.stato !== "bozza") redirect(`/dashboard/fdse/${id}`);

  const [targheRes] = await Promise.allSettled([
    supabase.from("targhe").select("targa").eq("autista_id", user!.id).order("targa"),
  ]);
  const targhe = targheRes.status === "fulfilled" ? (targheRes.value.data ?? []).map(t => t.targa as string) : [];

  return (
    <div>
      <header className="sticky top-0 z-30 bg-surface/80 backdrop-blur-xl border-b border-border-subtle h-16 flex items-center gap-3 px-4 md:px-10">
        <Link href={`/dashboard/fdse/${id}`} className="flex items-center gap-1.5 text-xs text-on-surface-variant hover:text-foreground transition-colors">
          <ArrowLeft size={16} weight="bold" />
        </Link>
        <span className="text-on-surface-variant text-xs">/</span>
        <h1 className="font-heading text-lg font-bold text-primary truncate">Modifica {f.codice}</h1>
      </header>
      <div className="px-4 md:px-10 py-8 max-w-[1440px] mx-auto">
        <p className="text-xs text-on-surface-variant mb-4">Ogni modifica viene registrata nel registro eventi con il valore originale.</p>
        <FoglioForm
          foglioId={id}
          targhe={targhe}
          indirizzoRimessa={f.vettore_snapshot?.indirizzo_rimessa ?? null}
          iniziali={{
            corsa_id: f.corsa_id,
            targa: f.targa,
            conducente_nome: f.conducente_nome,
            partenza_prevista_luogo: f.partenza_prevista_luogo,
            partenza_prevista_at: f.partenza_prevista_at,
            destinazione: f.destinazione,
            tipo_servizio: f.tipo_servizio,
            partenza_tipo: f.partenza_tipo,
            committente: f.committente ?? "",
            utente_nominativo: f.utente_nominativo ?? "",
            n_pax: f.n_pax,
            note: f.note ?? "",
          }}
        />
      </div>
    </div>
  );
}
