// =====================================================================
// « Ai-je pointé aujourd'hui ? » (v400, demande de Mme SOULAMA du 12/12/2026) : après la connexion, quel que soit le profil,
// sauf la Direction. Non → pointage obligatoire avant d'entrer. Oui → vérifié : sans pointage retrouvé, la personne est
// prévenue (journée non comptée, pas de ration) et renvoyée au pointage.
// =====================================================================
import React, { useEffect, useState } from "react";
import { CheckCircle2, XCircle, Loader2, AlertTriangle, LogOut, ArrowRight, FolderOpen } from "lucide-react";
import { FondPhoto } from "../AccueilProfils";
import { MaJournee } from "./PointageApp";
import { suivreConfigPointage, suivreMesJours } from "./pointage-service";
import { suivreAttente } from "./attente-service";
import { suivreSitesAjoutes } from "../session";
import { tousLesSites } from "../../functions/shared/sites.js";
import { horloge, estAdministratif } from "../../functions/shared/pointage/index.js";
import { jourAvecAttente } from "../../functions/shared/pointage/attente.js";
import { aPointe, MESSAGE_POINTAGE_INTROUVABLE } from "../../functions/shared/terrain.js";
import { marquerPointageConfirme } from "../profilAccueil";
import { EnTeteModule, ChargementZone } from "../habillage";

const dateLongue = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const prenom = (nom) => String(nom || "").split(/\s+/).slice(1).join(" ") || String(nom || "");

/** Ma journée du jour (pointée en ligne, ou gardée sur le téléphone hors connexion) */
function useJourDuJour(uid) {
  const { date } = horloge();
  const [jours, setJours] = useState(null);
  const [attente, setAttente] = useState([]);
  useEffect(() => suivreMesJours(uid, setJours), [uid]);
  useEffect(() => suivreAttente(uid, setAttente), [uid]);
  const jour = jours === null ? undefined : jourAvecAttente(jours.find((j) => j.date === date) || null, attente.filter((e) => !e.assiste), date);
  return { date, jour };
}

/**
 * Mme SOULAMA, 22/12/2026 : « tous les collaborateurs doivent pouvoir entrer dans leur dossier, même en repos, en congé ou
 * peu importe ». Entrer sans pointer : la journée n'est pas comptée (pas de pointage, pas de salaire), mais le dossier,
 * les fiches de paie et les demandes de prêt ou d'avance restent accessibles.
 */
function BoutonAbsent({ onClick }) {
  return (
    <button onClick={onClick} className="w-full rounded-2xl border-2 border-slate-200 bg-white px-3 py-3 text-left flex items-center gap-3 hover:border-ls-blue-300">
      <span className="w-10 h-10 rounded-xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0"><FolderOpen className="w-5 h-5" /></span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-black text-[#0B1E45]">Je ne travaille pas aujourd’hui</span>
        <span className="block text-[11.5px] text-slate-500">Repos, congé, maladie… : entrer pour voir mon dossier ou faire une demande. La journée ne sera pas comptée.</span>
      </span>
      <ArrowRight className="w-5 h-5 text-slate-400 shrink-0" />
    </button>
  );
}

export default function ConfirmationPointage({ session, categorie = "", onFini, onToast, onDeconnexion }) {
  const { date, jour } = useJourDuJour(session.uid);
  const [phase, setPhase] = useState("question"); // question | verification | pointer
  const [introuvable, setIntrouvable] = useState(false);
  const [config, setConfig] = useState(null);
  const [sitesAjoutes, setSitesAjoutes] = useState([]);
  useEffect(() => suivreConfigPointage(setConfig), []);
  useEffect(() => suivreSitesAjoutes(setSitesAjoutes), []);
  const pointe = aPointe(jour);

  const entrer = () => { marquerPointageConfirme(session.uid, date); onFini(); };

  // « Oui » : vérification dès que la journée est lue
  useEffect(() => {
    if (phase !== "verification" || jour === undefined) return;
    if (pointe) entrer();
    else { setIntrouvable(true); setPhase("pointer"); }
  }, [phase, jour, pointe]); // eslint-disable-line react-hooks/exhaustive-deps

  if (phase !== "pointer") {
    return (
      <FondPhoto>
        <div className="w-full max-w-md rounded-3xl bg-white/95 shadow-2xl p-5 space-y-4">
          <div>
            <p className="text-xs font-black text-ls-orange-600">Bonjour {prenom(session.nom)}</p>
            <h1 className="text-2xl font-black text-[#0B1E45] leading-tight">Avez-vous pointé aujourd’hui ?</h1>
            <p className="text-sm text-slate-600 first-letter:uppercase">{dateLongue(date)}</p>
          </div>
          {phase === "verification" ? (
            <ChargementZone texte="Nous cherchons votre pointage…" />
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => setPhase("verification")}
                className="py-5 rounded-2xl bg-gradient-to-br from-emerald-600 to-emerald-500 text-white font-black text-xl shadow-lg flex flex-col items-center gap-1">
                <CheckCircle2 className="w-8 h-8" /> Oui
              </button>
              <button onClick={() => { setIntrouvable(false); setPhase("pointer"); }}
                className="py-5 rounded-2xl bg-gradient-to-br from-ls-orange-500 to-ls-orange-600 text-white font-black text-xl shadow-lg flex flex-col items-center gap-1">
                <XCircle className="w-8 h-8" /> Non
              </button>
            </div>
          )}
          {phase === "question" && <BoutonAbsent onClick={entrer} />}
          <button onClick={onDeconnexion} className="w-full text-xs font-bold text-slate-500 flex items-center justify-center gap-1.5"><LogOut className="w-3.5 h-3.5" /> Ce n’est pas moi : se déconnecter</button>
        </div>
      </FondPhoto>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <EnTeteModule module="POINTAGE" session={session} />
      <main className="max-w-3xl mx-auto px-4 py-4 space-y-4">
        {introuvable && !pointe ? (
          <div className="rounded-2xl border-2 border-red-300 bg-red-50 p-4 flex gap-3">
            <AlertTriangle className="w-6 h-6 text-red-600 shrink-0" />
            <p className="text-sm font-bold text-red-800">{MESSAGE_POINTAGE_INTROUVABLE}</p>
          </div>
        ) : !pointe ? (
          <div className="rounded-2xl border-2 border-ls-orange-300 bg-ls-orange-50 p-4">
            <p className="text-base font-black text-ls-orange-800">Pointage obligatoire</p>
            <p className="text-sm text-ls-orange-900">Pointez votre journée pour entrer dans l’application. Sans pointage, votre journée n’est pas comptée et vous n’avez pas de ration.</p>
          </div>
        ) : null}
        {pointe && (
          <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-4 space-y-3">
            <p className="text-base font-black text-emerald-800 flex items-center gap-2"><CheckCircle2 className="w-5 h-5" /> Votre pointage du jour est enregistré.</p>
            <button onClick={entrer} className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black flex items-center justify-center gap-2 shadow-md">
              Entrer dans l’application <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        )}
        {!config ? <ChargementZone /> : (
          <MaJournee session={session} config={config} sites={tousLesSites(sitesAjoutes)}
            administratif={estAdministratif({ categorie }) || estAdministratif(session)} onToast={onToast} />
        )}
        {!pointe && <BoutonAbsent onClick={entrer} />}
        <button onClick={onDeconnexion} className="w-full py-2 text-xs font-bold text-slate-500 flex items-center justify-center gap-1.5"><LogOut className="w-3.5 h-3.5" /> Se déconnecter</button>
        {jour === undefined && <p className="text-center text-xs text-slate-400"><Loader2 className="inline w-3.5 h-3.5 animate-spin" /> Lecture de votre journée…</p>}
      </main>
    </div>
  );
}
