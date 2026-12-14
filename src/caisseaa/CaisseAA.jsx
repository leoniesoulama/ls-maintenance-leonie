// =============================================================
// Caisse AA (Mme SOULAMA, 14/12/2026 : « ajouter sur le profil de M. SOULAMA la caisse de l'Abidjanaise, dans l'onglet
// Caisse AA ; il pourra faire ses validations de l'Abidjanaise depuis l'appli LS »).
// L'appli de L'Abidjanaise (projet Firebase séparé, https://abidjanaise-fae0f.web.app) s'ouvre telle quelle dans
// l'appli LS : même écran, même code d'accès de l'Abidjanaise, mêmes validations. Rien n'est recopié dans la base de LS.
// Réservé à la Direction (DG), jamais le compte support.
// =============================================================
import React, { useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { EnTeteModule } from "../habillage";
import { estChequesAA } from "./acces";

export const ADRESSE_CAISSE_AA = "https://abidjanaise-fae0f.web.app/";

/** Qui voit l'onglet Caisse AA : la Direction (M. et Mme SOULAMA), pas le support */
export const accesCaisseAA = (session) => !!session && session.roleCaisse === "DG" && !session.support;

// Chèques de L'Abidjanaise (Mme SOULAMA, 14/12/2026 : « M. Ouattara aura l'onglet Abidjanaise où il verra tous les chèques
// qu'il a à faire ; il y mettra la photo du chèque, le numéro et l'intitulé ») : la page « Chèques » de l'appli de
// l'Abidjanaise s'ouvre directement pour lui (membre m24 de cette appli).
export { estChequesAA };
/** Onglet « Abidjanaise » : la Direction (Caisse AA) ou M. Ouattara (chèques) */
export const accesAbidjanaise = (session) => accesCaisseAA(session) || estChequesAA(session);
export const adresseAbidjanaise = (session) => (estChequesAA(session) && !accesCaisseAA(session) ? ADRESSE_CAISSE_AA + "?vue=cheques&m=m24" : ADRESSE_CAISSE_AA);
export const libelleAbidjanaise = (session) => (estChequesAA(session) && !accesCaisseAA(session) ? "Abidjanaise" : "Caisse AA");

/** Cadre qui affiche l'appli de l'Abidjanaise (aussi utilisé par l'onglet « Caisse AA » du module Caisse) */
export function CadreCaisseAA({ className = "", src = ADRESSE_CAISSE_AA }) {
  const [charge, setCharge] = useState(false);
  return (
    <div className={`relative ${className}`}>
      {!charge && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin text-ls-blue-600" />Ouverture de la caisse de l'Abidjanaise…
        </div>
      )}
      <iframe title="Caisse de L'Abidjanaise" src={src} onLoad={() => setCharge(true)}
        allow="geolocation; camera; clipboard-write" className="absolute inset-0 w-full h-full border-0 bg-white rounded-2xl" />
    </div>
  );
}

export default function CaisseAA({ session, onMenu }) {
  return (
    <div className="h-[100dvh] flex flex-col bg-slate-50">
      <EnTeteModule module={libelleAbidjanaise(session).toUpperCase()} session={session} onMenu={onMenu} titreCompte={`Mon compte — ${session?.nom || ""}`}>
        <a href={adresseAbidjanaise(session)} target="_blank" rel="noopener noreferrer" title="Ouvrir la caisse de l'Abidjanaise dans une nouvelle fenêtre"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/15 border border-white/25 text-[11px] font-bold text-white whitespace-nowrap">
          <ExternalLink className="w-3.5 h-3.5" /><span className="hidden sm:inline">Nouvelle fenêtre</span>
        </a>
      </EnTeteModule>
      <CadreCaisseAA className="flex-1 min-h-0" src={adresseAbidjanaise(session)} />
    </div>
  );
}
