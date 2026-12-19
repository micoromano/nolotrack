import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";
import { siteConfig } from "@/lib/site-config";

export const metadata: Metadata = {
  title: `Termini di servizio — ${siteConfig.nome}`,
  description: "Condizioni generali del servizio di Noleggio Con Conducente.",
  alternates: { canonical: "/termini" },
};

const indice = [
  { id: "sito", titolo: "Natura del sito" },
  { id: "prenotazione", titolo: "Prenotazione del servizio" },
  { id: "whatsapp", titolo: "Comunicazioni WhatsApp" },
  { id: "responsabilita", titolo: "Responsabilità" },
  { id: "contatti", titolo: "Contatti" },
];

export default function TerminiPage() {
  return (
    <LegalPage
      titolo="Termini di servizio"
      indice={indice}
      aggiornato={new Date().toLocaleDateString("it-IT")}
    >
      <section id="sito">
        <h2 className="text-base font-medium mb-2">1. Natura del sito</h2>
        <p>
          Questo sito ha finalità puramente informativa e presenta il servizio di
          Noleggio Con Conducente (NCC) erogato da {siteConfig.titolare}. Il sito non
          consente prenotazioni o iscrizioni online: ogni corsa viene concordata
          individualmente tramite contatto diretto (telefono, email o WhatsApp).
        </p>
      </section>

      <section id="prenotazione">
        <h2 className="text-base font-medium mb-2">2. Prenotazione del servizio</h2>
        <p>
          Data, orario, tratta e corrispettivo di ogni corsa vengono concordati
          direttamente con il cliente prima dell&apos;esecuzione del servizio. La
          conferma tramite i canali di contatto indicati costituisce accordo tra le
          parti.
        </p>
      </section>

      <section id="whatsapp">
        <h2 className="text-base font-medium mb-2">3. Comunicazioni WhatsApp</h2>
        <p>
          Il servizio può utilizzare WhatsApp per aggiornamenti sullo stato della corsa
          (es. inizio/fine servizio). L&apos;utente che avvia una conversazione su
          WhatsApp con {siteConfig.nome} acconsente a ricevere questo tipo di messaggi
          operativi relativi alla corsa richiesta.
        </p>
      </section>

      <section id="responsabilita">
        <h2 className="text-base font-medium mb-2">4. Responsabilità</h2>
        <p>
          Il servizio è svolto nel rispetto della normativa vigente in materia di
          trasporto di persone mediante Noleggio Con Conducente.
          {siteConfig.licenzaNcc ? ` Licenza NCC n. ${siteConfig.licenzaNcc}.` : ""}
        </p>
      </section>

      <section id="contatti">
        <h2 className="text-base font-medium mb-2">5. Contatti</h2>
        <p>
          Per qualsiasi informazione: <a href={`mailto:${siteConfig.email}`} className="text-primary hover:underline">{siteConfig.email}</a>.
        </p>
      </section>
    </LegalPage>
  );
}
