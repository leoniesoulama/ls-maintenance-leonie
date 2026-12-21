// =====================================================================
// VISION D'UN COLLABORATEUR (v543) : la Direction choisit un collaborateur et voit l'application exactement
// comme lui (accueil, modules, première page de son service, ses listes), en consultation seulement.
// Le serveur exécute les lectures au nom du collaborateur ; toute action est refusée (functions/voir-comme.js).
// =====================================================================
import React, { useEffect, useMemo, useState } from "react";
import { Eye, Search, ChevronRight, ShieldCheck } from "lucide-react";
import { EnTeteModule, EnTetePage } from "../habillage";
import { suivreUtilisateurs, LIBELLES_ROLE_CAISSE, LIBELLES_ROLE_MAINTENANCE } from "../session";
import { demarrerVoirComme } from "../voirComme";
import { comptesVisibles } from "../../functions/shared/voir-comme.js";

const initiales = (n) => String(n || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();

function profilCourt(c) {
  const morceaux = [];
  if (c.terrain) morceaux.push("Espace chauffeur");
  if (c.roleCaisse) morceaux.push(`Caisse : ${LIBELLES_ROLE_CAISSE[c.roleCaisse] || c.roleCaisse}`);
  if (c.roleMaintenance) morceaux.push(`Maintenance : ${LIBELLES_ROLE_MAINTENANCE[c.roleMaintenance] || c.roleMaintenance}`);
  return morceaux.join(" · ");
}

export default function ChoixCollaborateur({ session, onMenu }) {
  const [comptes, setComptes] = useState(null);
  const [recherche, setRecherche] = useState("");
  useEffect(() => suivreUtilisateurs(setComptes), []);
  const liste = useMemo(() => comptesVisibles(comptes || [], session?.uid, recherche), [comptes, session?.uid, recherche]);

  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <EnTeteModule module="Vision" session={session} onMenu={onMenu} recherche={false} />
      <div className="max-w-3xl mx-auto p-4 space-y-3">
        <EnTetePage Icone={Eye} titre="Voir comme un collaborateur"
          sousTitre="Ce que voit la personne quand elle ouvre l'application ou un module" />
        <div className="rounded-2xl border border-purple-200 bg-purple-50 p-3 text-sm text-purple-900 flex gap-2">
          <ShieldCheck className="w-5 h-5 shrink-0 text-purple-700" />
          <p>
            Vous verrez son accueil, ses modules, la page sur laquelle il arrive et ses listes, comme lui.
            <b> Consultation seulement</b> : aucun pointage, aucune demande, aucune validation ne part en son nom.
            Quittez la vision avec le bouton violet en bas de l'écran.
          </p>
        </div>
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Nom, poste, site…"
            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white shadow-sm text-base focus:outline-none focus:ring-2 focus:ring-ls-blue-200" />
        </div>
        {comptes === null ? (
          <p className="text-sm text-slate-500 text-center py-6">Chargement des comptes…</p>
        ) : liste.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">Aucun collaborateur trouvé.</div>
        ) : (
          <>
            <p className="text-xs font-bold text-slate-500">{liste.length} collaborateur{liste.length > 1 ? "s" : ""}</p>
            <div className="space-y-2">
              {liste.map((c) => (
                <button key={c.uid} onClick={() => demarrerVoirComme({ uid: c.uid, nom: c.nom, poste: c.poste }, session.uid)}
                  className="w-full text-left rounded-2xl bg-white border border-slate-200 shadow-sm hover:border-purple-300 hover:bg-purple-50/40 transition p-3 flex items-center gap-3">
                  <span className="w-10 h-10 rounded-xl bg-purple-100 text-purple-800 font-black flex items-center justify-center shrink-0">{initiales(c.nom)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-black text-slate-900 mot-entier">{c.nom}</span>
                    <span className="block text-xs text-slate-600 mot-entier">{[c.poste, c.site].filter(Boolean).join(" · ") || "Poste non renseigné"}</span>
                    {profilCourt(c) && <span className="block text-[11px] text-slate-500 mot-entier">{profilCourt(c)}</span>}
                  </span>
                  <span className="text-xs font-bold text-purple-700 inline-flex items-center gap-0.5 shrink-0"><Eye className="w-4 h-4" />Voir<ChevronRight className="w-4 h-4" /></span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
