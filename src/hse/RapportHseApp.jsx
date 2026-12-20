// Module « Rapport HSE » (20/12/2026) : rapport journalier HSE ouvert depuis une notification par ceux qui n'ont pas le
// module HSE (Direction, Opérations, Maintenance, superviseurs). Les comptes HSE le trouvent aussi dans le module HSE.
import React from "react";
import { ShieldCheck } from "lucide-react";
import { EnTeteModule, EnTetePage } from "../habillage";
import { IllustrationHse } from "../IllustrationsModules";
import RapportJourHse from "./RapportJourHse";

export default function RapportHseApp({ session, onMenu, onToast }) {
  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <EnTeteModule module="Rapport HSE" cle="rapport_hse" session={session} onMenu={onMenu} recherche={false} />
      <main className="max-w-3xl mx-auto px-4 py-4 space-y-4">
        <EnTetePage Icone={ShieldCheck} decor={<IllustrationHse />} titre="Rapport journalier HSE" sousTitre="Activités, contrôles des chauffeurs et inspections de chaque site, visés par le responsable HSE" />
        <RapportJourHse session={session} onToast={onToast} />
      </main>
    </div>
  );
}
