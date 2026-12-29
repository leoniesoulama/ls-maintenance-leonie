// Onglet « Ratios » de Comptabilité et trésorerie (Mme SOULAMA, 29/12/2026) : les ratios du mois, chacun avec sa norme.
// Chiffres du Pilotage (chiffre d'affaires part LS, charges payées, masse salariale saisie) et délai de paiement des clients.
import React, { useEffect, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import Select from "../Select";
import BoutonsExport from "../ExportRapport";
import { appeler, messageErreur } from "../session";
import { formatF } from "../../functions/shared/caisse/outils.js";
import { ratiosTresorerie } from "../../functions/shared/financier/ratios.js";

const ETATS = {
  bon: { point: "bg-emerald-500", barre: "bg-emerald-500", texte: "Bon" },
  surveiller: { point: "bg-amber-500", barre: "bg-amber-500", texte: "À surveiller" },
  alerte: { point: "bg-red-500", barre: "bg-red-500", texte: "Alerte" },
  info: { point: "bg-slate-400", barre: "bg-slate-400", texte: "Information" },
};
const moisLong = (m) => {
  if (!/^\d{4}-\d{2}$/.test(m || "")) return m || "";
  const noms = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  return `${noms[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
};

export default function RatiosTresorerie({ treso, auteur, onToast }) {
  const moisPasse = new Date(Date.now() - 28 * 864e5).toISOString().slice(0, 7);
  const [periode, setPeriode] = useState(moisPasse);
  const [r, setR] = useState(null);
  const [erreur, setErreur] = useState("");
  useEffect(() => {
    let vivant = true;
    setR(null); setErreur("");
    appeler("pilotageRentabilite", { periode }).then((x) => vivant && setR(x)).catch((e) => vivant && setErreur(messageErreur(e)));
    return () => { vivant = false; };
  }, [periode]);
  if (erreur) return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 flex gap-2">
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
      <span>Les ratios viennent du module Pilotage (réservé à la Direction, à Mme Tano et aux personnes désignées). {erreur}</span>
    </div>
  );
  if (!r) return <div className="py-6 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />Calcul des ratios…</div>;
  const x = ratiosTresorerie(r, treso);
  const mois = r.moisProposes || [periode];
  const lignesExport = () => [
    [`Ratios de ${moisLong(periode)}`],
    [],
    ["Chiffre d'affaires part LS", formatF(x.ca)],
    ["Marge directe", x.entete ? formatF(x.entete.marge) : "—"],
    [],
    ["Ratio", "Valeur", "Norme", "État"],
    ...x.lignes.map((l) => [l.libelle, l.valeur, l.norme, ETATS[l.etat]?.texte || ""]),
  ];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-black text-[#0B1E45]">Mois</span>
        <div className="w-52">
          <Select value={periode} onChange={(e) => setPeriode(e.target.value)} aria-label="Mois" className="w-full rounded-xl border border-slate-300 bg-white py-2 px-3 text-sm font-bold">
            {[...new Set([periode, ...mois])].sort().reverse().map((m) => <option key={m} value={m}>{moisLong(m)}</option>)}
          </Select>
        </div>
      </div>
      {!x.lignes.length ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">{x.vide}</div>
      ) : (<>
        <div className="rounded-2xl p-4 text-white grid grid-cols-1 sm:grid-cols-3 gap-3" style={{ background: "linear-gradient(135deg,#1E2A4A,#2E4A86)" }}>
          <div><div className="text-[11.5px] text-white/80">Chiffre d'affaires part LS</div><div className="text-2xl font-black font-chiffres">{formatF(x.ca)}</div></div>
          <div><div className="text-[11.5px] text-white/80">Marge directe</div><div className="text-2xl font-black font-chiffres">{formatF(x.entete.marge)}</div>
            {x.entete.margePct != null && <div className="text-[11.5px] text-emerald-200">{String(x.entete.margePct).replace(".", ",")} % du CA</div>}</div>
          <div><div className="text-[11.5px] text-white/80">Résultat après structure</div><div className="text-2xl font-black font-chiffres">{x.entete.resultatGlobal == null ? "—" : formatF(x.entete.resultatGlobal)}</div>
            {x.entete.margeGlobale != null && <div className="text-[11.5px] text-emerald-200">{String(x.entete.margeGlobale).replace(".", ",")} % du CA</div>}</div>
        </div>
        {(r.manquants || []).length > 0 && (
          <p className="text-[11.5px] text-amber-800 flex gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />{r.manquants.length} journée(s) sans rapport d'activité ce mois-ci : ouvrez le Pilotage pour les calculer, le chiffre d'affaires sera plus juste.</p>
        )}
        <div className="grid gap-2.5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
          {x.lignes.map((l) => {
            const e = ETATS[l.etat] || ETATS.info;
            return (
              <div key={l.k} className="rounded-2xl border border-slate-200 bg-white p-3 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${e.point}`} aria-hidden />
                  <span className="flex-1 text-[13px] font-bold text-slate-700 mot-entier">{l.libelle}</span>
                  <span className="text-[10.5px] font-bold text-slate-500">{e.texte}</span>
                </div>
                <div className="text-2xl font-black text-[#0B1E45] font-chiffres">{l.valeur}</div>
                {l.barre != null && <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden"><div className={`h-full rounded-full ${e.barre}`} style={{ width: `${l.barre}%` }} /></div>}
                <div className="text-[11.5px] text-slate-500 mot-entier">{l.norme}</div>
              </div>
            );
          })}
        </div>
        <BoutonsExport compact whatsapp={false} nom={`Ratios_${periode}`} auteur={auteur} rubrique="COMPTABILITÉ · RATIOS" onToast={onToast} lignes={lignesExport} />
      </>)}
    </div>
  );
}
