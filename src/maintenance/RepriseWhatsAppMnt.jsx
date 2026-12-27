// =============================================================
// Reprise de l'historique du groupe WhatsApp de la Maintenance (demande de Mme SOULAMA du 27/12/2026).
// Direction : « Voir ce qui sera repris » (aperçu, rien n'est écrit) puis « Reprendre dans l'application ».
// Commande serveur importerMaintenanceWhatsApp (functions/reprise-maintenance-whatsapp.js).
// =============================================================
import React, { useMemo, useState } from "react";
import { MessageCircle, Download, CheckCircle2, AlertTriangle, Users, CalendarDays, ListChecks, Search } from "lucide-react";
import { EnTetePage, BoutonRetour } from "../habillage";
import { Carte, classeChamp } from "../caisse/ui";
import Tableau, { Pastille } from "../Tableau";
import { Tuile } from "../hse/habillageHse";
import { appeler, messageErreur } from "../session";
import { confirmer } from "../Dialogues";

const jj = (d) => String(d || "").split("-").reverse().join("/");
const NOMS_MOIS = ["", "janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const mois = (m) => `${NOMS_MOIS[Number(m.slice(5, 7))]} ${m.slice(0, 4)}`;
const SORTES = [
  ["panne", "Pannes déclarées", "bg-red-50 text-red-700"],
  ["reparation", "Réparations", "bg-ls-blue-50 text-ls-blue-700"],
  ["pneu", "Pneus", "bg-slate-100 text-slate-700"],
  ["graissage", "Graissages", "bg-amber-50 text-amber-800"],
  ["vidange", "Vidanges", "bg-emerald-50 text-emerald-700"],
  ["soudure", "Soudures", "bg-purple-50 text-purple-700"],
];
const couleur = (s) => SORTES.find((x) => x[0] === s)?.[2] || "bg-slate-100 text-slate-700";

export default function RepriseWhatsAppMnt({ onBack, onToast }) {
  const [r, setR] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [voir, setVoir] = useState("mois");
  const [q, setQ] = useState("");

  const lancer = async (mode) => {
    if (mode === "importer" && !(await confirmer(`Reprendre ${r?.aEcrire || 0} interventions et pannes dans l'application ? Ce qui est déjà saisi dans l'application n'est pas touché, et rien n'est écrit deux fois.`, { titre: "Reprise du groupe WhatsApp de la Maintenance", ok: "Reprendre" }))) return;
    setEnvoi(true);
    try {
      const res = await appeler("importerMaintenanceWhatsApp", { mode });
      setR(res);
      if (mode === "importer") onToast?.(`✓ ${res.ecrits} intervention(s) et panne(s) reprises dans l'application`);
    } catch (e) { onToast?.(messageErreur(e), "err"); }
    finally { setEnvoi(false); }
  };

  const lignes = useMemo(() => {
    const k = q.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const l = r?.lignes || [];
    if (!k) return l;
    return l.filter((x) => [x.camion, x.site, x.description, x.travaux, x.chauffeur, ...(x.intervenants || [])].join(" ").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(k));
  }, [r, q]);

  return (
    <div className="p-4 space-y-3 max-w-5xl mx-auto">
      <BoutonRetour onClick={onBack}>Accueil</BoutonRetour>
      <EnTetePage Icone={MessageCircle} titre="Reprise du groupe WhatsApp" sousTitre="Historique de la Maintenance, septembre à décembre 2026" />
      <Carte titre="Ce qui sera repris" Icone={ListChecks}>
        <p className="text-sm text-slate-600">
          Les rapports du groupe WhatsApp de la Maintenance deviennent des saisies déjà terminées, dans le dossier de chaque camion :
          dépannages et rapports du jour, soudures, vidanges et entretiens moteur, graissages, pneus, et pannes déclarées par les chauffeurs.
          Les maintenanciers nommés dans le rapport sont notés comme ceux qui ont travaillé.
        </p>
        <ul className="text-xs text-slate-500 mt-2 list-disc pl-5 space-y-0.5">
          <li>Une saisie déjà faite dans l'application (même camion, même jour, même type) n'est pas reprise. Rien n'est écrit deux fois.</li>
          <li>Aucune alerte n'est envoyée et l'état des camions ne change pas.</li>
          <li>Ces saisies ne comptent pas comme du travail saisi par quelqu'un (ration, rapport du soir).</li>
          <li>Une panne est close par la réparation du même camion dans les 10 jours ; sinon « suite non indiquée ».</li>
          <li>Les photos, vidéos et PDF du groupe ne sont pas dans l'export et ne sont donc pas repris.</li>
        </ul>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
          <button onClick={() => lancer("apercu")} disabled={envoi}
            className="py-3 rounded-xl font-bold text-ls-blue-700 bg-white border border-ls-blue-200 hover:bg-ls-blue-50 disabled:opacity-50">
            {envoi && !r ? "Lecture…" : "Voir ce qui sera repris"}
          </button>
          <button onClick={() => lancer("importer")} disabled={envoi || !r || !r.aEcrire}
            className="py-3 rounded-xl font-bold text-white bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 hover:from-ls-orange-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none inline-flex items-center justify-center gap-2">
            <Download className="w-4 h-4" /> Reprendre dans l'application
          </button>
        </div>
      </Carte>
      {r && (
        <div className="space-y-3">
          {r.ecrit && (
            <div className="rounded-xl border-l-4 border-emerald-500 bg-emerald-50 p-3 text-sm text-emerald-900 flex gap-2">
              <CheckCircle2 className="w-5 h-5 shrink-0" /> {r.ecrits} saisie(s) reprises. Elles apparaissent dans l'historique de la Maintenance, les tickets, le dossier de chaque camion et les pannes par chauffeur.
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Tuile valeur={r.aEcrire} libelle={r.ecrit ? "Restant à reprendre" : "À reprendre"} />
            <Tuile valeur={r.parSorte?.panne || 0} libelle="Pannes déclarées" />
            <Tuile valeur={(r.parSorte?.reparation || 0) + (r.parSorte?.soudure || 0) + (r.parSorte?.pneu || 0)} libelle="Réparations et pneus" />
            <Tuile valeur={(r.parSorte?.graissage || 0) + (r.parSorte?.vidange || 0)} libelle="Graissages et vidanges" />
          </div>
          <p className="text-xs text-slate-500">
            Du {jj(r.du)} au {jj(r.au)} · {r.rapports} rapports lus
            {r.ignorees?.dejaDansAppli ? ` · ${r.ignorees.dejaDansAppli} déjà saisis dans l'application` : ""}
            {r.ignorees?.dejaImportees ? ` · ${r.ignorees.dejaImportees} déjà repris` : ""}
            {r.pannesSansSuite ? ` · ${r.pannesSansSuite} panne(s) sans réparation retrouvée` : ""}.
          </p>
          <div className="flex flex-wrap gap-2">
            {[["mois", "Mois par mois", CalendarDays], ["liste", "Le détail", ListChecks], ["noms", "Maintenanciers", Users], ["camions", "Camions hors registre", AlertTriangle]].map(([k, l, I]) => (
              <button key={k} onClick={() => setVoir(k)} className={`px-3 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1 ${voir === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white" : "bg-white border border-slate-200 text-slate-600"}`}>
                <I className="w-3.5 h-3.5" /> {l}
              </button>
            ))}
          </div>
          {voir === "mois" && (
            <Tableau largeurMin={560} lignes={r.parMois || []} cle={(m) => m.mois} colonnes={[
              { titre: "Mois", rendu: (m) => <span className="font-bold mot-entier">{mois(m.mois)}</span> },
              ...SORTES.map(([k, l]) => ({ titre: l, classe: "text-right", rendu: (m) => m[k] || "—" })),
              { titre: "Total", classe: "text-right", rendu: (m) => <b>{m.total}</b> },
            ]} />
          )}
          {voir === "liste" && (
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Camion, site, maintenancier, panne…" className={`${classeChamp} pl-9`} />
              </div>
              {(r.lignes?.length || 0) < r.aEcrire && <p className="text-xs text-slate-500">Les {r.lignes.length} plus récentes sur {r.aEcrire} sont affichées.</p>}
              <Tableau largeurMin={640} lignes={lignes} cle={(x) => x.id} colonnes={[
                { titre: "Date", rendu: (x) => <span className="font-bold whitespace-nowrap">{jj(x.date)}</span> },
                { titre: "Camion", rendu: (x) => <span className="font-mono font-bold">{x.camion}{x.horsRegistre && <span className="block text-[10px] text-amber-700 font-sans">hors registre</span>}</span> },
                { titre: "Type", rendu: (x) => <Pastille classe={couleur(x.sorte)}>{x.libelle}</Pastille> },
                { titre: "Ce qui s'est passé", rendu: (x) => (
                  <span className="text-[12.5px] mot-entier">
                    {x.description}
                    {x.travaux && x.travaux !== x.description && <span className="block text-slate-500">→ {x.travaux}</span>}
                    {x.sansSuite && <span className="block text-amber-700">suite non indiquée</span>}
                  </span>
                ) },
                { titre: "Qui", rendu: (x) => <span className="text-[12px] mot-entier">{(x.intervenants || []).join(", ") || (x.chauffeur ? `chauffeur : ${x.chauffeur}` : "—")}</span> },
              ]} />
            </div>
          )}
          {voir === "noms" && (
            <div className="space-y-3 text-sm">
              <div>
                <p className="font-bold text-[#0B1E45] mb-1">Reconnus dans la liste du personnel</p>
                <div className="flex flex-wrap gap-2">{(r.intervenants?.reconnus || []).map((x) => <span key={x.nom} className="px-2 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xs font-bold mot-entier">{x.nom} · {x.n}</span>)}</div>
              </div>
              {!!(r.intervenants?.aVerifier?.length || r.intervenants?.inconnus?.length) && (
                <div>
                  <p className="font-bold text-[#0B1E45] mb-1">Pas dans la liste du personnel</p>
                  <p className="text-xs text-slate-500 mb-1">Gardés tels qu'écrits dans le rapport (prénom seul, prestataire, nom mal orthographié…). Pour les rattacher, corrigez la liste du personnel puis relancez la reprise avant d'importer.</p>
                  {(r.intervenants?.aVerifier || []).map((x) => (
                    <div key={x.nom} className="rounded-xl border border-amber-200 bg-amber-50 p-2 mb-1"><b className="mot-entier">{x.nom}</b> <span className="text-xs text-amber-800">ressemble à : {x.proches.join(", ")}</span></div>
                  ))}
                  <div className="flex flex-wrap gap-2">{(r.intervenants?.inconnus || []).map((x) => <span key={x.nom} className="px-2 py-1 rounded-full bg-slate-100 text-slate-700 text-xs mot-entier">{x.nom} · {x.n}</span>)}</div>
                </div>
              )}
              {!!r.intervenants?.encadrement?.length && (
                <p className="text-xs text-slate-500">Non comptés comme maintenanciers (encadrement) : {r.intervenants.encadrement.map((x) => x.nom).join(", ")}.</p>
              )}
            </div>
          )}
          {voir === "camions" && (
            <div className="space-y-2 text-sm">
              <p className="text-xs text-slate-500">Plaques absentes du registre du parc (sous-traitants, plaques provisoires ou camions à ajouter dans Flotte). Elles sont reprises telles quelles.</p>
              <div className="flex flex-wrap gap-2">{(r.horsRegistre || []).map((x) => <span key={x} className="px-2 py-1 rounded-full bg-slate-100 font-mono text-xs">{x}</span>)}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
