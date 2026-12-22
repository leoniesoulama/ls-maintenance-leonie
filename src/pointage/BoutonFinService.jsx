// =============================================================
// Bouton « fin de service » tout en haut de l'accueil général (Mme SOULAMA, 22/12/2026 : « ajouter tout en haut du
// tableau à l'accueil général le bouton de fin de service »).
// Léger (pas d'écran du module Pointage chargé d'avance) : le formulaire s'ouvre à la demande (FinServicePanneau).
// États : arrivée pas pointée → « Pointer mon arrivée » ; arrivée pointée, fin attendue → « Pointer ma fin de service » ;
// service de nuit d'hier pas fermé (avant midi) → « Pointer ma fin de service d'hier » ; fin pointée → bandeau vert.
// Pas pour la Direction ni le support (ils ne pointent pas), ni quand le pointage n'est pas en service.
// =============================================================
import React, { lazy, Suspense, useEffect, useState } from "react";
import { LogOut, LogIn, CheckCircle2, Moon, ChevronRight } from "lucide-react";
import { suivreMesJours } from "./pointage-service";
import { suivreAttente } from "./attente-service";
import { doitConfirmerPointage } from "../../functions/shared/terrain.js";
import { horloge, veilleDe, finDeVeillePossible } from "../../functions/shared/pointage/index.js";
import { jourAvecAttente } from "../../functions/shared/pointage/attente.js";
import { etatFinService } from "../../functions/shared/pointage/fin-service.js";

const FinServicePanneau = lazy(() => import("./FinServicePanneau"));

export default function BoutonFinService({ session, config, onToast }) {
  const actif = doitConfirmerPointage(session, config);
  const uid = session?.uid;
  const [jours, setJours] = useState(null);
  const [attente, setAttente] = useState([]);
  const [ouvert, setOuvert] = useState(null);
  useEffect(() => (actif && uid ? suivreMesJours(uid, setJours) : undefined), [actif, uid]);
  useEffect(() => (actif && uid ? suivreAttente(uid, setAttente) : undefined), [actif, uid]);
  // L'heure compte (fin de la nuit d'hier jusqu'à midi) : l'état se recalcule chaque minute
  const [, setMinute] = useState(0);
  useEffect(() => { const t = setInterval(() => setMinute((m) => m + 1), 60000); return () => clearInterval(t); }, []);
  if (!actif || jours === null) return null;
  const { date } = horloge();
  const miennes = (attente || []).filter((e) => !e.assiste);
  const jour = jourAvecAttente(jours.find((j) => j.date === date) || null, miennes, date);
  const veille = jours.find((j) => j.date === veilleDe(date)) || null;
  const e = etatFinService({ jour, veille, finVeillePossible: finDeVeillePossible() });

  const deco = {
    veille: { Icone: Moon, fond: "from-indigo-700 to-indigo-500", titre: "Pointer ma fin de service d'hier", sous: "Votre service de nuit n'est pas encore fermé (avant midi)" },
    fin: { Icone: LogOut, fond: "from-ls-orange-600 to-ls-orange-500", titre: "Pointer ma fin de service", sous: "À faire avant de partir : sans elle, votre journée n'est pas complète" },
    arrivee: { Icone: LogIn, fond: "from-ls-blue-700 to-ls-blue-500", titre: "Pointer mon arrivée", sous: "Vous n'avez pas encore pointé aujourd'hui" },
  }[e.etat];

  return (
    <>
      {deco ? (
        <button onClick={() => setOuvert(e)} className={`w-full rounded-2xl bg-gradient-to-r ${deco.fond} text-white shadow-md px-4 py-3.5 flex items-center gap-3 text-left`}>
          <span className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center shrink-0"><deco.Icone className="w-6 h-6" /></span>
          <span className="flex-1 min-w-0">
            <span className="block font-black text-[16px] leading-tight">{deco.titre}</span>
            <span className="block text-[12px] text-white/90 mot-entier">{deco.sous}</span>
          </span>
          <ChevronRight className="w-6 h-6 shrink-0" />
        </button>
      ) : e.etat === "fait" ? (
        <div className="w-full rounded-2xl border-2 border-emerald-200 bg-emerald-50 px-4 py-2.5 flex items-center gap-3">
          <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
          <span className="text-sm font-bold text-emerald-900">{e.texte}</span>
        </div>
      ) : null}
      {ouvert && (
        <Suspense fallback={null}>
          <FinServicePanneau session={session} etat={ouvert.etat} jour={ouvert.etat === "veille" ? veille : jour} onToast={onToast} onClose={() => setOuvert(null)} />
        </Suspense>
      )}
    </>
  );
}
