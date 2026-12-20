// =============================================================
// Contrôles de sécurité avant départ (Mme SOULAMA, 20/12/2026) : réponses données au pointage du matin par les chauffeurs
// et opérateurs (eux-mêmes et leur camion). Points graves en tête ; chaque chiffre se touche. Serveur : commande
// controlesAvantDepart (functions/pointage-securite.js).
// =============================================================
import React, { useEffect, useState } from "react";
import { ShieldCheck, ShieldAlert, AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Download, RefreshCw } from "lucide-react";
import { Carte, telechargerCsv } from "../caisse/ui";
import { appeler, messageErreur } from "../session";
import { Tuile } from "./habillageHse";
import { useDetail } from "../DetailChiffre";
import { ChargementZone } from "../habillage";
import { horloge } from "../../functions/shared/pointage/index.js";

const jourFr = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const decaler = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const COURT = { oui: "Oui", non: "Non", nc: "Pas concerné" };

export default function ControlesDepart() {
  const auj = horloge().date;
  const [date, setDate] = useState(auj);
  const [c, setC] = useState(null);
  const [erreur, setErreur] = useState("");
  const dt = useDetail();
  const charger = (d = date) => { setC(null); setErreur(""); appeler("controlesAvantDepart", { date: d }).then(setC).catch((e) => setErreur(messageErreur(e))); };
  useEffect(() => { charger(date); }, [date]); // eslint-disable-line react-hooks/exhaustive-deps
  const titre = "Sécurité avant départ";
  const nav = (
    <div className="flex items-center gap-2">
      <button type="button" onClick={() => setDate(decaler(date, -1))} className="w-9 h-9 rounded-full border border-slate-200 bg-white flex items-center justify-center" aria-label="Jour précédent"><ChevronLeft className="w-4 h-4" /></button>
      <p className="flex-1 text-center text-sm font-black text-[#0B1E45] first-letter:uppercase">{jourFr(date)}</p>
      <button type="button" onClick={() => setDate(decaler(date, 1))} disabled={date >= auj} className="w-9 h-9 rounded-full border border-slate-200 bg-white flex items-center justify-center disabled:opacity-30" aria-label="Jour suivant"><ChevronRight className="w-4 h-4" /></button>
    </div>
  );
  if (erreur) return <Carte titre={titre} Icone={ShieldCheck}>{nav}<p className="text-sm text-slate-600">{erreur}</p></Carte>;
  if (!c) return <Carte titre={titre} Icone={ShieldCheck}>{nav}<ChargementZone texte="Chargement des contrôles…" /></Carte>;
  const questions = [...c.chauffeur, ...c.camion];
  const ligne = (l) => ({
    cle: l.id, titre: `${l.nom}${l.vehicule ? ` · ${l.vehicule}` : ""}`, groupe: l.site || "Sans site", alerte: l.graves.length > 0,
    sous: [l.graves.length ? `Grave : ${l.graves.join(" ; ")}` : "", l.autres.length ? `À revoir : ${l.autres.join(" ; ")}` : "", l.note ? `« ${l.note} »` : "", l.assiste ? "avec le superviseur" : ""].filter(Boolean).join(" · ") || "Tout est en ordre",
  });
  const graves = c.lignes.filter((l) => l.graves.length);
  const autres = c.lignes.filter((l) => !l.graves.length && l.autres.length);
  const ok = c.lignes.filter((l) => !l.graves.length && !l.autres.length);
  const exporter = () => {
    const t = [["Nom", "Site", "Camion", ...questions.map((q) => q.libelle), "Précision", "Avec le superviseur"]];
    for (const l of c.lignes) t.push([l.nom, l.site, l.vehicule, ...questions.map((q) => COURT[l.reponses[q.cle]] || ""), l.note, l.assiste ? "Oui" : ""]);
    telechargerCsv(`Securite_avant_depart_${c.date}.csv`, t);
  };
  return (
    <Carte titre={titre} Icone={ShieldCheck}>
      {nav}
      <p className="text-xs text-slate-600">Réponses données au pointage du matin par les chauffeurs et opérateurs, pour eux-mêmes et leur camion. Un point grave vous a été signalé tout de suite.</p>
      <div className="grid grid-cols-2 auto-rows-fr gap-2">
        <Tuile libelle="Contrôles faits" valeur={c.lignes.length} Icone={ShieldCheck} teinte="bleu"
          onClick={() => dt.ouvrir({ titre: "Contrôles faits", lignes: c.lignes.map(ligne) })} />
        <Tuile libelle="Points graves" valeur={graves.length} sous="freins, direction, pneus, repos, alcool, santé" Icone={ShieldAlert} teinte="rose" alerte={graves.length > 0}
          onClick={() => dt.ouvrir({ titre: "Points graves", vide: "Aucun point grave ce jour-là.", lignes: graves.map(ligne) })} />
        <Tuile libelle="Remarques" valeur={autres.length} sous="autres « non »" Icone={AlertTriangle} teinte="ambre" alerte={autres.length > 0}
          onClick={() => dt.ouvrir({ titre: "Remarques (autres « non »)", vide: "Aucune remarque.", lignes: autres.map(ligne) })} />
        <Tuile libelle="Tout en ordre" valeur={ok.length} Icone={CheckCircle2} teinte="vert"
          onClick={() => dt.ouvrir({ titre: "Tout en ordre", lignes: ok.map(ligne) })} />
      </div>
      {c.lignes.length > 0 && (
        <div className="rounded-2xl border border-slate-200 overflow-hidden">
          <div className="grid grid-cols-[1fr_3rem] gap-x-3 px-3 py-2 bg-ls-blue-50 text-[11px] font-black text-[#0B1E45]"><span>Question</span><span className="text-right">« Non »</span></div>
          {questions.map((q, i) => {
            const n = c.synthese.parQuestion[q.cle] || 0;
            return (
              <button key={q.cle} type="button" disabled={!n}
                onClick={() => dt.ouvrir({ titre: q.libelle, sous: "Ont répondu « Non »", lignes: c.lignes.filter((l) => l.reponses[q.cle] === "non").map(ligne) })}
                className={`w-full grid grid-cols-[1fr_3rem] gap-x-3 px-3 py-2 text-left text-xs ${i % 2 ? "bg-slate-50" : "bg-white"}`}>
                <span className="mot-entier text-slate-800">{q.libelle}{q.grave && <b className="text-red-700"> · important</b>}</span>
                <span className={`text-right font-chiffres tabular-nums font-black ${n ? (q.grave ? "text-red-700" : "text-amber-700") : "text-slate-400"}`}>{n}</span>
              </button>
            );
          })}
        </div>
      )}
      {!c.lignes.length && <div className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500"><ShieldCheck className="w-6 h-6 mx-auto mb-1 text-slate-300" />Aucun contrôle ce jour-là.</div>}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => charger()} className="py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-700 flex items-center justify-center gap-1.5"><RefreshCw className="w-4 h-4" />Actualiser</button>
        <button type="button" onClick={exporter} disabled={!c.lignes.length} className="py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-sm font-bold flex items-center justify-center gap-1.5 disabled:from-slate-300 disabled:to-slate-300"><Download className="w-4 h-4" />Excel</button>
      </div>
      {dt.fenetre}
    </Carte>
  );
}
