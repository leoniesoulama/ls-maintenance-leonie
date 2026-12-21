// =============================================================
// Module HSE — inspection quotidienne des véhicules (Mme SOULAMA, 13/12/2026, fiche « Inspection Equipment Camion
// Benne »). Le HSE remplit la grille pour chaque camion ou engin enregistré sur un site par le superviseur (Opérations)
// ou pointé par un chauffeur ce jour-là, puis répond : « Acceptez-vous que le véhicule travaille ? Oui / Non ».
// Un Non attend la Direction : validé, il bloque le véhicule (convois, camion journalier, pointage) jusqu'à une nouvelle
// inspection acceptée. Logique : functions/shared/hse/inspections.js ; commandes : functions/hse-inspections.js.
// =============================================================
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Truck, ClipboardCheck, CheckCircle2, XCircle, Clock, Ban, MapPin, CalendarDays, User, Gauge, AlertTriangle, MessageSquareText,
  ShieldCheck, Lock, Unlock, Plus, ListChecks, SkipForward, Sun, Moon, ChevronLeft, ChevronRight, ClipboardList, Hammer, FileText, Cog, Siren, Droplets, Footprints, Disc3,
} from "lucide-react";
import { appeler, suivreSitesAjoutes } from "../session";
import { suivrePersonnel } from "../caisse/caisse-service";
import { tousLesSites } from "../../functions/shared/sites.js";
import {
  GROUPES_INSPECTION, NOTES_INSPECTION, RESULTATS_INSPECTION, STATUTS_INSPECTION, nettoyerInspection, controlerInspection, scoreInspection,
} from "../../functions/shared/hse/inspections.js";
import { Carte, Fenetre, classeChamp } from "../caisse/ui";
import { Champ, Bloc, ChoixBoutons, Tuile, Recherche } from "./habillageHse";
import { ChargementZone } from "../habillage";
import Select from "../Select";
import FicheActivite from "../FicheActivite";
import { ENGINS } from "../data/parc";
import { demanderTexte, confirmer } from "../Dialogues";

const pad = (n) => String(n).padStart(2, "0");
const aujourdhui = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const decaler = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const jour = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "—");

/**
 * Inspections à la suite (21/12/2026, Mme SOULAMA : « faire plusieurs rapports à la suite pour faciliter ») :
 * « Ma journée » et la question du matin demandent d'ouvrir la série dès l'arrivée sur l'onglet Inspections.
 */
const CLE_SUITE = "ls-hse-inspections-suite";
export function demarrerInspectionsALaSuite(site = "") {
  try { sessionStorage.setItem(CLE_SUITE, JSON.stringify({ site: site || "" })); } catch { /* rien */ }
}
const heure = (ms) => (ms ? new Date(ms).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "");
const ICONES_GROUPE = { acces_benne: Footprints, divers: ClipboardList, documentation: FileText, cabine: Truck, moteur: Cog, avertissement: Siren, hydraulique: Droplets, acces_cabine: Footprints, mouvement: Disc3 };
const COULEURS_NOTE = { G: "bg-emerald-600 border-emerald-600 text-white", B: "bg-red-600 border-red-600 text-white", CO: "bg-sky-600 border-sky-600 text-white", NA: "bg-slate-500 border-slate-500 text-white" };
const COURT_NOTE = { G: "Bon", B: "Mauvais", CO: "Corrigé", NA: "N/C" };
const PASTILLE_STATUT = {
  acceptee: ["bg-emerald-100 text-emerald-800", CheckCircle2],
  refus_attente: ["bg-amber-100 text-amber-800", Clock],
  refus_confirme: ["bg-red-100 text-red-800", Ban],
  refus_leve: ["bg-sky-100 text-sky-800", Unlock],
};

export function PastilleInspection({ statut }) {
  const [c, I] = PASTILLE_STATUT[statut] || ["bg-slate-100 text-slate-600", ClipboardCheck];
  return <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${c}`}><I className="w-3.5 h-3.5" />{STATUTS_INSPECTION[statut] || "À inspecter"}</span>;
}

/** Fiche d'une inspection (fiche d'activité commune, rapport PDF) */
export function ficheInspection(x) {
  const s = x.score || scoreInspection(x.notes);
  return {
    titre: `Inspection HSE — ${x.immat}`,
    sousTitre: `${jour(x.date)} · ${x.site} · ${STATUTS_INSPECTION[x.statut] || ""}`,
    rubrique: "INSPECTION HSE",
    nomFichier: `inspection-hse-${x.immat}-${x.date}`,
    sections: [
      { titre: "Inspection", lignes: [["Véhicule", x.immat], ["Site", x.site], ["Date", jour(x.date)], ["Inspecteur", x.par?.nom], ["Enregistrée le", heure(x.at)],
        ["Chauffeur / opérateur", x.chauffeur], ["Poste", x.poste === "nuit" ? "Nuit" : "Jour"], ["Compteur", x.compteur != null ? `${x.compteur} ${x.unite === "h" ? "h" : "km"}` : ""],
        ["Dommage à rapporter", x.dommage ? `Oui : ${x.dommageTexte}` : "Non"]] },
      { titre: "Résultat", lignes: [["Score", `${s.pourcent} % (${s.conformes} conforme(s) sur ${s.points}, ${s.nc} non-conformité(s))`], ["Résultat", RESULTATS_INSPECTION[x.resultat]],
        ["Autorisé à travailler (HSE)", x.travail ? "Oui" : "Non"], ["Statut", STATUTS_INSPECTION[x.statut]],
        ["Décision de la Direction", x.decision ? `${x.decision.decision === "confirmer" ? "Refus validé" : "Refus non retenu"} par ${x.decision.par?.nom} le ${heure(x.decision.at)}${x.decision.motif ? ` : ${x.decision.motif}` : ""}` : ""]] },
      ...GROUPES_INSPECTION.map((g) => ({ titre: g.libelle, tableau: { head: ["Point", "État", "Commentaire"],
        body: g.items.map(([k, l]) => [l, NOTES_INSPECTION[x.notes?.[k]] || "", x.commentaires?.[k] || ""]) } })),
      { titre: "Commentaires", liste: x.observations ? [x.observations] : [] },
      { titre: "Historique", tableau: { head: ["Date", "Action", "Par", "Note"], body: (x.histo || []).map((h) => [heure(h.at), h.action, h.par?.nom, h.note || ""]) } },
    ],
  };
}

/** Une ligne de la grille : Bon / Mauvais / Corrigé / Non concerné, commentaire si mauvais */
function PointGrille({ libelle, note, commentaire, onNote, onCommentaire }) {
  return (
    <li className={`rounded-xl border px-2.5 py-2 space-y-1.5 ${note === "B" ? "border-red-200 bg-red-50/60" : note ? "border-slate-200 bg-white" : "border-amber-200 bg-amber-50/50"}`}>
      <div className="text-sm font-bold text-slate-800 mot-entier">{libelle}</div>
      <div className="grid grid-cols-4 gap-1">
        {Object.keys(NOTES_INSPECTION).map((n) => (
          <button key={n} type="button" onClick={() => onNote(n)} title={NOTES_INSPECTION[n]}
            className={`min-h-[36px] rounded-lg border-2 text-[11px] font-bold leading-tight transition ${note === n ? COULEURS_NOTE[n] : "bg-white border-slate-200 text-slate-600"}`}>{COURT_NOTE[n]}</button>
        ))}
      </div>
      {note === "B" && <input value={commentaire || ""} onChange={(e) => onCommentaire(e.target.value)} placeholder="Ce qui ne va pas (facultatif)" className={`${classeChamp} text-sm`} />}
    </li>
  );
}

/** Fiche d'inspection à remplir (grille de la fiche papier + question finale) */
function FormulaireInspection({ vehicule, date, sites, onFermer, onToast, pleinePage = false, vehiculesDuJour = [], personnes = [], suite = null }) {
  const [v, setV] = useState(() => ({
    date, site: vehicule?.site || "", immat: vehicule?.immat || "", chauffeur: vehicule?.chauffeurs?.[0] || "", poste: "jour",
    compteur: "", unite: "km", dommage: false, dommageTexte: "", notes: {}, commentaires: {}, resultat: "", travail: null, observations: "",
  }));
  const [envoi, setEnvoi] = useState(false);
  const maj = (p) => setV((x) => ({ ...x, ...p }));
  const i = nettoyerInspection(v);
  const score = scoreInspection(v.notes);
  const erreur = controlerInspection(i, { aujourdhui: aujourdhui(), sites });
  const reponses = Object.keys(v.notes).length;
  const total = GROUPES_INSPECTION.reduce((n, g) => n + g.items.length, 0);
  const groupeEntier = (g, n) => maj({ notes: { ...v.notes, ...Object.fromEntries(g.items.map(([k]) => [k, n])) } });
  const enregistrer = async () => {
    if (erreur) { onToast?.(erreur, "err"); return; }
    if (!i.travail && !(await confirmer(`Vous refusez que ${i.immat} travaille. La Direction sera prévenue : si elle valide votre refus, le véhicule sera bloqué.`, { titre: "Refuser le véhicule", ok: "Envoyer le refus", danger: true }))) return;
    setEnvoi(true);
    try {
      const r = await appeler("enregistrerInspectionHse", i);
      onToast?.(r.statut === "acceptee" ? `Inspection enregistrée : ${i.immat} accepté au travail${r.debloque ? " (blocage levé)" : ""}.` : `Refus envoyé à la Direction pour ${i.immat}.`, "ok");
      onFermer(true);
    } catch (e) { onToast?.(e.message, "err"); } finally { setEnvoi(false); }
  };
  const vehicules = useMemo(() => ENGINS.filter((e) => !e.attelage).map((e) => e.id), []);
  // Fiche technique saisie à la main (21/12/2026) : listes déroulantes du jour (véhicules du site, chauffeurs)
  const duJourSite = vehiculesDuJour.filter((x) => !v.site || x.site === v.site);
  const choisirVehicule = (immat) => {
    const x = vehiculesDuJour.find((y) => y.immat === immat);
    maj({ immat, site: v.site || x?.site || "", chauffeur: v.chauffeur || x?.chauffeurs?.[0] || "" });
  };
  const chauffeursVeh = vehiculesDuJour.find((y) => y.immat === v.immat)?.chauffeurs || vehicule?.chauffeurs || [];
  const autresChauffeurs = personnes.filter((p) => !chauffeursVeh.includes(p));
  const toutBon = () => maj({ notes: Object.fromEntries(GROUPES_INSPECTION.flatMap((g) => g.items.map(([k]) => [k, v.notes[k] && v.notes[k] !== "G" ? v.notes[k] : "G"]))) });
  const corps = (
    <>
        {suite && (
          <div className="rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white px-3 py-2.5 space-y-2">
            <div className="flex items-center gap-2">
              <ListChecks className="w-5 h-5 shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-black">Inspections à la suite : véhicule {suite.rang} sur {suite.total}</div>
                <div className="text-[11px] text-white/85">{suite.faites} fiche(s) enregistrée(s){suite.site ? ` · ${suite.site}` : ""}. Après « Enregistrer », le véhicule suivant s'ouvre tout seul.</div>
              </div>
            </div>
            <div className="h-1.5 rounded-full bg-white/25 overflow-hidden"><div className="h-full bg-white" style={{ width: `${Math.round(((suite.rang - 1) / Math.max(1, suite.total)) * 100)}%` }} /></div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={suite.onPasser} className="min-h-[38px] rounded-xl bg-white/15 border border-white/30 text-xs font-black flex items-center justify-center gap-1.5"><SkipForward className="w-4 h-4" />Passer ce véhicule</button>
              <button type="button" onClick={suite.onArreter} className="min-h-[38px] rounded-xl bg-white/15 border border-white/30 text-xs font-black flex items-center justify-center gap-1.5"><XCircle className="w-4 h-4" />Arrêter la série</button>
            </div>
          </div>
        )}
        <Bloc Icone={Truck} titre="Véhicule et conducteur" teinte="bleu">
          {pleinePage && (
            <Champ label="Jour de l'inspection" Icone={CalendarDays}>
              <ChoixBoutons value={v.date} onChange={(x) => maj({ date: x })}
                options={[[aujourdhui(), "Aujourd'hui"], [decaler(aujourdhui(), -1), "Hier"], [decaler(aujourdhui(), -2), `Le ${jour(decaler(aujourdhui(), -2))}`]]} />
            </Champ>
          )}
          {!vehicule && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Champ label="Site" requis>
                <Select value={v.site} onChange={(e) => maj({ site: e.target.value })} recherche aria-label="Site">
                  <option value="">— Choisir —</option>
                  {sites.filter((s) => s !== "Hors site").map((s) => <option key={s} value={s}>{s}</option>)}
                </Select>
              </Champ>
              <Champ label="Camion ou engin" requis>
                <Select value={v.immat} onChange={(e) => choisirVehicule(e.target.value)} recherche aria-label="Camion ou engin">
                  <option value="">— Choisir —</option>
                  {duJourSite.length > 0 && (
                    <optgroup label={`Sur ${v.site || "les sites"} aujourd'hui`}>
                      {duJourSite.map((x) => <option key={`j-${x.immat}`} value={x.immat}>{x.immat}{!v.site && x.site ? ` — ${x.site}` : ""}{x.inspection ? " — déjà inspecté" : ""}</option>)}
                    </optgroup>
                  )}
                  <optgroup label="Tous les camions et engins">
                    {vehicules.filter((x) => !duJourSite.some((y) => y.immat === x)).map((x) => <option key={x} value={x}>{x}</option>)}
                  </optgroup>
                </Select>
              </Champ>
            </div>
          )}
          <Champ label="Chauffeur / opérateur" Icone={User}>
            {personnes.length > 0 ? (
              <Select value={v.chauffeur} onChange={(e) => maj({ chauffeur: e.target.value })} recherche aria-label="Chauffeur / opérateur">
                <option value="">— Choisir le conducteur —</option>
                {chauffeursVeh.length > 0 && <optgroup label="Pointé(s) sur ce véhicule">{chauffeursVeh.map((c) => <option key={`v-${c}`} value={c}>{c}</option>)}</optgroup>}
                <optgroup label="Chauffeurs et opérateurs">{autresChauffeurs.map((c) => <option key={c} value={c}>{c}</option>)}</optgroup>
                {v.chauffeur && !personnes.includes(v.chauffeur) && !chauffeursVeh.includes(v.chauffeur) && <option value={v.chauffeur}>{v.chauffeur}</option>}
              </Select>
            ) : <input value={v.chauffeur} onChange={(e) => maj({ chauffeur: e.target.value })} placeholder="Nom du conducteur" className={classeChamp} />}
            {(vehicule?.chauffeurs || []).length > 1 && (
              <div className="flex flex-wrap gap-1.5">{vehicule.chauffeurs.map((c) => <button key={c} type="button" onClick={() => maj({ chauffeur: c })} className="px-2 py-1 rounded-full bg-ls-blue-50 text-ls-blue-700 text-[11px] font-bold">{c}</button>)}</div>
            )}
          </Champ>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Champ label="Poste">
              <ChoixBoutons value={v.poste} onChange={(x) => maj({ poste: x })} options={[["jour", "Jour", Sun], ["nuit", "Nuit", Moon]]} />
            </Champ>
            <Champ label="Compteur (facultatif)" Icone={Gauge}>
              <div className="flex gap-1.5">
                <input inputMode="decimal" value={v.compteur} onChange={(e) => maj({ compteur: e.target.value })} placeholder="Ex. 87 450" className={classeChamp} />
                <div className="w-28 shrink-0"><ChoixBoutons value={v.unite} onChange={(x) => maj({ unite: x })} options={[["km", "km"], ["h", "h"]]} /></div>
              </div>
            </Champ>
          </div>
          <Champ label="Dommage à rapporter" Icone={AlertTriangle}>
            <ChoixBoutons value={v.dommage ? "oui" : "non"} onChange={(x) => maj({ dommage: x === "oui" })} options={[["non", "Non"], ["oui", "Oui"]]} />
            {v.dommage && <input value={v.dommageTexte} onChange={(e) => maj({ dommageTexte: e.target.value })} placeholder="Décrire le dommage" className={classeChamp} />}
          </Champ>
        </Bloc>

        <button type="button" onClick={toutBon}
          className="w-full min-h-[44px] rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-sm font-black shadow-sm flex items-center justify-center gap-2">
          <CheckCircle2 className="w-5 h-5" />Tout cocher « Bon » (puis changer ce qui ne va pas)
        </button>
        <div className="rounded-2xl bg-slate-100 px-3 py-2 text-xs text-slate-700 flex flex-wrap gap-x-3 gap-y-1 items-center">
          <b>{reponses} / {total} points</b>
          <span>Score : <b>{score.pourcent} %</b></span>
          <span className={score.nc ? "text-red-700 font-bold" : ""}>{score.nc} non-conformité(s)</span>
          <span className="text-slate-500">Bon = présent et en bon état · Mauvais = mauvais état ou absent · Corrigé = point fermé · N/C = non concerné</span>
        </div>

        {GROUPES_INSPECTION.map((g) => {
          const I = ICONES_GROUPE[g.k] || ClipboardList;
          const faits = g.items.filter(([k]) => v.notes[k]).length;
          return (
            <Bloc key={g.k} Icone={I} titre={`${g.libelle} (${faits}/${g.items.length})`} teinte={g.items.some(([k]) => v.notes[k] === "B") ? "rose" : faits === g.items.length ? "vert" : "ambre"}>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => groupeEntier(g, "G")} className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold border border-emerald-200">Tout en bon état</button>
                <button type="button" onClick={() => groupeEntier(g, "NA")} className="px-2.5 py-1 rounded-full bg-slate-50 text-slate-600 text-[11px] font-bold border border-slate-200">Non concerné</button>
              </div>
              <ul className="space-y-1.5">
                {g.items.map(([k, l]) => (
                  <PointGrille key={k} libelle={l} note={v.notes[k]} commentaire={v.commentaires[k]}
                    onNote={(n) => maj({ notes: { ...v.notes, [k]: n } })} onCommentaire={(c) => maj({ commentaires: { ...v.commentaires, [k]: c } })} />
                ))}
              </ul>
            </Bloc>
          );
        })}

        <Bloc Icone={ShieldCheck} titre="Résultat de l'inspection" teinte="violet">
          <div className="grid gap-1.5">
            {Object.entries(RESULTATS_INSPECTION).map(([k, l]) => (
              <button key={k} type="button" onClick={() => maj({ resultat: k, travail: k === "A" ? true : ["D", "E"].includes(k) ? false : v.travail })}
                className={`text-left min-h-[40px] px-3 py-2 rounded-xl border-2 text-sm font-bold flex items-center gap-2 ${v.resultat === k ? "bg-violet-600 border-violet-600 text-white" : "bg-white border-slate-200 text-slate-700"}`}>
                <span className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-black ${v.resultat === k ? "bg-white/20" : "bg-violet-50 text-violet-700"}`}>{k}</span>{l}
              </button>
            ))}
          </div>
          <Champ label="Commentaires" Icone={MessageSquareText}>
            <textarea rows={2} value={v.observations} onChange={(e) => maj({ observations: e.target.value })} placeholder={score.nc ? "Ce qui est à réparer" : "Facultatif si tout est en bon état"} className={classeChamp} />
          </Champ>
        </Bloc>

        <section className="rounded-3xl bg-gradient-to-br from-[#0B1E45] to-ls-blue-700 text-white p-4 space-y-3 shadow-lg">
          <div className="font-black text-base leading-tight">Acceptez-vous que le véhicule <span className="whitespace-nowrap">{v.immat || ""}</span> puisse travailler ?</div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => maj({ travail: true })}
              className={`min-h-[52px] rounded-2xl border-2 font-black flex items-center justify-center gap-2 ${v.travail === true ? "bg-emerald-500 border-emerald-300" : "bg-white/10 border-white/25"}`}><CheckCircle2 className="w-5 h-5" />Oui</button>
            <button type="button" onClick={() => maj({ travail: false })}
              className={`min-h-[52px] rounded-2xl border-2 font-black flex items-center justify-center gap-2 ${v.travail === false ? "bg-red-500 border-red-300" : "bg-white/10 border-white/25"}`}><XCircle className="w-5 h-5" />Non</button>
          </div>
          {v.travail === false && <p className="text-xs text-white/85">Votre refus part à la Direction. S'il est validé, le véhicule est bloqué (plus de convoi ni de pointage) jusqu'à une nouvelle inspection acceptée.</p>}
        </section>

        {erreur && <p className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-bold text-amber-800">{erreur}</p>}
        <button type="button" disabled={envoi || !!erreur} onClick={enregistrer}
          className="w-full min-h-[48px] rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none flex items-center justify-center gap-2">
          <ClipboardCheck className="w-5 h-5" />{envoi ? "Envoi…" : "Enregistrer l'inspection"}
        </button>
    </>
  );
  return pleinePage ? <div className="space-y-3">{corps}</div> : (
    <Fenetre titre={`Inspection ${v.immat || "d'un véhicule"}`} Icone={ClipboardCheck} sous={`${jour(v.date)}${v.site ? ` · ${v.site}` : ""}`} onClose={() => onFermer(false)}>
      <div className="space-y-3">{corps}</div>
    </Fenetre>
  );
}

/**
 * Onglet « Fiche technique » (21/12/2026, Mme SOULAMA : « un onglet où on clique pour faire la fiche technique
 * manuellement en cochant et avec des menus déroulants ») : la grille d'inspection sur une page, site, véhicule et
 * chauffeur choisis dans des listes, points à cocher ; les fiches du jour en dessous.
 */
export function FicheTechniqueHse({ session, onToast }) {
  const [donnees, setDonnees] = useState(null);
  const [sitesAjoutes, setSitesAjoutes] = useState([]);
  const [personnel, setPersonnel] = useState(null);
  const [n, setN] = useState(0);
  const [fiche, setFiche] = useState(null);
  useEffect(() => suivreSitesAjoutes(setSitesAjoutes), []);
  useEffect(() => suivrePersonnel(setPersonnel), []);
  const sites = useMemo(() => tousLesSites(sitesAjoutes), [sitesAjoutes]);
  useEffect(() => {
    let vivant = true;
    appeler("listerInspectionsHse", { date: aujourdhui() }).then((r) => vivant && setDonnees(r)).catch((e) => vivant && setDonnees({ erreur: e.message }));
    return () => { vivant = false; };
  }, [n]);
  const personnes = useMemo(() => [...new Set((personnel?.personnel || [])
    .filter((p) => /CHAUFF|CONDUC|OPERAT|OPÉRAT|CONDUITE/i.test(`${p.poste || ""} ${p.categorie || ""}`)).map((p) => String(p.nom || "").trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "fr")), [personnel]);
  if (!donnees) return <ChargementZone texte="Chargement…" />;
  if (donnees.erreur) return <Carte titre="Fiche technique"><p className="text-sm text-red-700">{donnees.erreur}</p></Carte>;
  const faites = (donnees.vehicules || []).filter((x) => x.inspection);
  return (
    <div className="space-y-3">
      {donnees.droits?.inspecter === false ? (
        <Carte titre="Fiche technique" Icone={ClipboardCheck}><p className="text-sm text-slate-700">Seuls les comptes HSE remplissent la fiche technique. Vous pouvez consulter les fiches du jour ci-dessous.</p></Carte>
      ) : (
        <FormulaireInspection key={n} pleinePage vehicule={null} date={aujourdhui()} sites={sites} onToast={onToast}
          vehiculesDuJour={donnees.vehicules || []} personnes={personnes}
          onFermer={(ok) => { if (ok) { setN((x) => x + 1); window.scrollTo(0, 0); } }} />
      )}
      <Carte titre={`Fiches techniques du jour (${faites.length})`} Icone={ClipboardList}>
        {!faites.length ? <p className="text-sm text-slate-500">Aucune fiche enregistrée aujourd'hui.</p> : (
          <ul className="space-y-1.5">
            {faites.map((x) => (
              <li key={x.cle}>
                <button type="button" onClick={() => setFiche(x.inspection)} className="w-full text-left rounded-xl border border-slate-200 bg-white px-3 py-2 flex items-center gap-2">
                  <Truck className="w-4 h-4 text-ls-blue-600 shrink-0" />
                  <span className="flex-1 min-w-0"><b className="font-mono">{x.immat}</b> <span className="text-xs text-slate-500">· {x.site}{x.inspection.par?.nom ? ` · ${x.inspection.par.nom}` : ""}</span></span>
                  <PastilleInspection statut={x.inspection.statut} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Carte>
      {fiche && <FicheActivite fiche={ficheInspection(fiche)} auteur={session?.nom} onClose={() => setFiche(null)} />}
    </div>
  );
}

/** Carte d'un véhicule de la liste du jour */
function LigneVehicule({ x, peut, onInspecter, onOuvrir }) {
  const i = x.inspection;
  return (
    <li className={`rounded-2xl border bg-white shadow-sm px-3 py-2.5 border-l-[5px] ${x.bloque ? "border-l-red-600" : !i ? "border-l-amber-400" : i.statut === "acceptee" ? "border-l-emerald-500" : "border-l-orange-500"}`}>
      <div className="flex items-start gap-2.5">
        <span className="w-9 h-9 rounded-xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0"><Truck className="w-5 h-5" /></span>
        <div className="flex-1 min-w-0 space-y-1">
          <div className="font-black text-slate-900 font-mono">{x.immat}</div>
          <div className="flex flex-wrap gap-1 text-[11px]">
            {x.sources.includes("operations") && <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold">Enregistré sur le site</span>}
            {x.sources.includes("pointage") && <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 font-bold mot-entier">Pointé{x.chauffeurs.length ? ` : ${x.chauffeurs.join(", ")}` : ""}</span>}
            {x.bloque && <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 font-bold inline-flex items-center gap-1"><Lock className="w-3 h-3" />Bloqué</span>}
          </div>
          {i ? <button type="button" onClick={() => onOuvrir(i)} className="text-left block space-y-0.5"><PastilleInspection statut={i.statut} /><span className="block text-[11px] text-slate-500 mot-entier">Par {i.par?.nom} · score {i.score?.pourcent ?? 0} % · voir la fiche</span></button>
            : <PastilleInspection statut={null} />}
        </div>
        {peut && (
          <button type="button" onClick={() => onInspecter(x)}
            className={`shrink-0 px-3 py-2 rounded-xl text-xs font-black text-white shadow-sm bg-gradient-to-r ${i ? "from-slate-500 to-slate-400" : "from-ls-orange-500 to-ls-orange-600"}`}>{i ? "Refaire" : "Remplir la fiche"}</button>
        )}
      </div>
    </li>
  );
}

export default function InspectionsHse({ session, onToast }) {
  const [date, setDate] = useState(aujourdhui());
  const [donnees, setDonnees] = useState(null);
  const [site, setSite] = useState("");
  const [filtre, setFiltre] = useState("tous");
  const [q, setQ] = useState("");
  const [form, setForm] = useState(null); // { vehicule } ou { vehicule: null } pour un véhicule hors liste
  const [fiche, setFiche] = useState(null);
  const [sitesAjoutes, setSitesAjoutes] = useState([]);
  const [rafraichir, setRafraichir] = useState(0);
  const [suite, setSuite] = useState(null); // { site, faites: [immat], passes: [immat], total }
  const dateLue = useRef("");
  useEffect(() => suivreSitesAjoutes(setSitesAjoutes), []);
  const sites = useMemo(() => tousLesSites(sitesAjoutes), [sitesAjoutes]);
  useEffect(() => {
    let vivant = true;
    // Relire sans vider l'écran pendant une série d'inspections : seul un changement de jour repart de zéro
    if (dateLue.current !== date) { dateLue.current = date; setDonnees(null); }
    appeler("listerInspectionsHse", { date }).then((r) => vivant && setDonnees(r)).catch((e) => { if (vivant) { setDonnees({ erreur: e.message }); } });
    return () => { vivant = false; };
  }, [date, rafraichir]);
  const droits = donnees?.droits || {};
  const liste = useMemo(() => (donnees?.vehicules || []).filter((x) => (!site || x.site === site)
    && (filtre === "tous" || (filtre === "a_faire" && !x.inspection) || (filtre === "acceptes" && x.inspection?.statut === "acceptee")
      || (filtre === "refus" && x.inspection && x.inspection.statut !== "acceptee") || (filtre === "bloques" && x.bloque))
    && (!q || `${x.immat} ${x.chauffeurs.join(" ")}`.toUpperCase().includes(q.toUpperCase()))), [donnees, site, filtre, q]);
  const parSite = useMemo(() => {
    const m = new Map();
    for (const x of liste) m.set(x.site, [...(m.get(x.site) || []), x]);
    return [...m.entries()];
  }, [liste]);
  const tous = donnees?.vehicules || [];
  const nb = (f) => tous.filter((x) => !site || x.site === site).filter(f).length;
  const peutSerie = !!droits.inspecter && date >= decaler(aujourdhui(), -2);
  const restants = (s, exclus = []) => tous.filter((x) => !x.inspection && (!s || x.site === s) && !exclus.includes(x.immat))
    .sort((a, b) => (a.site || "").localeCompare(b.site || "") || (b.sources.includes("pointage") - a.sources.includes("pointage")) || a.immat.localeCompare(b.immat));
  const demarrerSuite = (s) => {
    const l = restants(s);
    if (!l.length) { onToast?.(`Tous les véhicules${s ? ` de ${s}` : ""} ont déjà leur fiche aujourd'hui.`, "ok"); return; }
    setSuite({ site: s, faites: [], passes: [], total: l.length });
    setForm({ vehicule: l[0] });
  };
  const suivant = (st) => {
    const l = restants(st.site, [...st.faites, ...st.passes]);
    if (l.length) { setSuite(st); setForm({ vehicule: l[0] }); return; }
    setSuite(null); setForm(null); setRafraichir((n) => n + 1);
    onToast?.(`Série terminée : ${st.faites.length} fiche(s) enregistrée(s)${st.passes.length ? `, ${st.passes.length} véhicule(s) passé(s)` : ""}.`, "ok");
  };
  // Série demandée depuis « Ma journée » ou la question du matin
  useEffect(() => {
    if (!donnees || donnees.erreur || !peutSerie || date !== aujourdhui()) return;
    let demande = null;
    try { demande = JSON.parse(sessionStorage.getItem(CLE_SUITE) || "null"); sessionStorage.removeItem(CLE_SUITE); } catch { /* rien */ }
    if (!demande) return;
    const s = demande.site && restants(demande.site).length ? demande.site : "";
    if (s) setSite(s);
    demarrerSuite(s);
  }, [donnees]); // eslint-disable-line react-hooks/exhaustive-deps
  const decider = async (x, decision) => {
    const motif = decision === "lever"
      ? await demanderTexte(`Pourquoi ${x.immat} peut-il quand même travailler ?`, { titre: "Autoriser le véhicule", ok: "Autoriser", min: 4 })
      : await demanderTexte(`Valider le refus du HSE : ${x.immat} sera bloqué jusqu'à une nouvelle inspection acceptée. Commentaire (facultatif) :`, { titre: "Bloquer le véhicule", ok: "Valider le refus" });
    if (motif === null) return;
    try { await appeler("deciderInspectionHse", { id: x.id, decision, motif }); onToast?.(decision === "confirmer" ? `${x.immat} bloqué.` : `${x.immat} autorisé à travailler.`, "ok"); setRafraichir((n) => n + 1); }
    catch (e) { onToast?.(e.message, "err"); }
  };
  const debloquer = async (b) => {
    const motif = await demanderTexte(`Débloquer ${b.immat} sans nouvelle inspection ? Indiquer le motif :`, { titre: "Débloquer le véhicule", ok: "Débloquer", min: 4 });
    if (motif === null) return;
    try { await appeler("leverBlocageHse", { cle: b.cle, motif }); onToast?.(`${b.immat} débloqué.`, "ok"); setRafraichir((n) => n + 1); }
    catch (e) { onToast?.(e.message, "err"); }
  };

  if (!donnees) return <ChargementZone texte="Chargement des inspections…" />;
  if (donnees.erreur) return <Carte titre="Inspections"><p className="text-sm text-red-700">{donnees.erreur}</p></Carte>;
  return (
    <div className="space-y-3">
      <Carte titre="Journée d'inspection" Icone={CalendarDays}>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setDate(decaler(date, -1))} className="w-10 h-10 rounded-full border border-slate-200 bg-white flex items-center justify-center" aria-label="Jour précédent"><ChevronLeft className="w-5 h-5" /></button>
          <input type="date" value={date} max={aujourdhui()} onChange={(e) => e.target.value && setDate(e.target.value)} className={`${classeChamp} flex-1 min-w-0`} />
          <button type="button" disabled={date >= aujourdhui()} onClick={() => setDate(decaler(date, 1))} className="w-10 h-10 rounded-full border border-slate-200 bg-white flex items-center justify-center disabled:opacity-40" aria-label="Jour suivant"><ChevronRight className="w-5 h-5" /></button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Select value={site} onChange={(e) => setSite(e.target.value)} icone={MapPin} aria-label="Site">
            <option value="">Tous les sites</option>
            {[...new Set(tous.map((x) => x.site))].sort().map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
          <Recherche value={q} onChange={setQ} placeholder="Immatriculation, chauffeur…" />
        </div>
      </Carte>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Tuile libelle="À inspecter" valeur={nb((x) => !x.inspection)} Icone={ClipboardList} teinte="ambre" onClick={() => setFiltre(filtre === "a_faire" ? "tous" : "a_faire")} actif={filtre === "a_faire"} />
        <Tuile libelle="Acceptés" valeur={nb((x) => x.inspection?.statut === "acceptee")} Icone={CheckCircle2} teinte="vert" onClick={() => setFiltre(filtre === "acceptes" ? "tous" : "acceptes")} actif={filtre === "acceptes"} />
        <Tuile libelle="Refusés" valeur={nb((x) => x.inspection && x.inspection.statut !== "acceptee")} Icone={XCircle} teinte="orange" onClick={() => setFiltre(filtre === "refus" ? "tous" : "refus")} actif={filtre === "refus"} />
        <Tuile libelle="Bloqués" valeur={(donnees.blocages || []).filter((b) => !site || b.site === site).length} Icone={Lock} teinte="rose" alerte={(donnees.blocages || []).length > 0} onClick={() => setFiltre(filtre === "bloques" ? "tous" : "bloques")} actif={filtre === "bloques"} />
      </div>

      {(donnees.attente || []).length > 0 && (
        <Carte titre={`Refus du HSE à trancher par la Direction (${donnees.attente.length})`} Icone={AlertTriangle} classe="bg-amber-100 text-amber-700">
          <ul className="space-y-2">
            {donnees.attente.map((x) => (
              <li key={x.id} className="rounded-2xl border border-amber-200 bg-amber-50/60 px-3 py-2.5 space-y-2">
                <button type="button" onClick={() => setFiche(x)} className="text-left w-full">
                  <div className="font-black font-mono text-slate-900">{x.immat} <span className="font-sans text-xs text-slate-600">· {x.site} · {jour(x.date)}</span></div>
                  <div className="text-xs text-slate-700 mot-entier">{RESULTATS_INSPECTION[x.resultat]} — {x.observations}</div>
                  <div className="text-[11px] text-slate-500">Inspecté par {x.par?.nom} · {x.score?.nc || 0} non-conformité(s)</div>
                </button>
                {droits.decider ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => decider(x, "confirmer")} className="min-h-[40px] rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white text-xs font-black flex items-center justify-center gap-1.5"><Ban className="w-4 h-4" />Valider le refus</button>
                    <button type="button" onClick={() => decider(x, "lever")} className="min-h-[40px] rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-xs font-black flex items-center justify-center gap-1.5"><CheckCircle2 className="w-4 h-4" />Laisser travailler</button>
                  </div>
                ) : <p className="text-[11px] font-bold text-amber-800">En attente de la décision de la Direction.</p>}
              </li>
            ))}
          </ul>
        </Carte>
      )}

      {filtre === "bloques" && (donnees.blocages || []).length > 0 && (
        <Carte titre="Véhicules bloqués" Icone={Lock} classe="bg-red-100 text-red-700">
          <ul className="space-y-2">
            {donnees.blocages.filter((b) => !site || b.site === site).map((b) => (
              <li key={b.cle} className="rounded-2xl border border-red-200 bg-red-50/60 px-3 py-2.5 flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <div className="font-black font-mono">{b.immat} <span className="font-sans text-xs text-slate-600">· {b.site}</span></div>
                  <div className="text-xs text-slate-700 mot-entier">Bloqué le {heure(b.depuis)} par {b.par?.nom}{b.motif ? ` : ${b.motif}` : ""}</div>
                </div>
                {droits.decider && <button type="button" onClick={() => debloquer(b)} className="shrink-0 px-3 py-2 rounded-xl bg-white border border-red-200 text-red-700 text-xs font-black flex items-center gap-1"><Unlock className="w-4 h-4" />Débloquer</button>}
              </li>
            ))}
          </ul>
        </Carte>
      )}

      {peutSerie && nb((x) => !x.inspection) > 0 && (
        <button type="button" onClick={() => demarrerSuite(site)}
          className="w-full min-h-[52px] rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md flex items-center justify-center gap-2 px-3 text-center">
          <ListChecks className="w-5 h-5 shrink-0" />Inspecter à la suite ({nb((x) => !x.inspection)} sans fiche{site ? ` à ${site}` : ""})
        </button>
      )}
      {droits.inspecter && (
        <button type="button" onClick={() => setForm({ vehicule: null })}
          className="w-full min-h-[46px] rounded-2xl border-2 border-dashed border-ls-blue-300 bg-ls-blue-50/50 text-ls-blue-700 text-sm font-black flex items-center justify-center gap-2"><Plus className="w-5 h-5" />Inspecter un autre véhicule</button>
      )}

      {parSite.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
          <Truck className="w-7 h-7 text-slate-300" />Aucun véhicule enregistré sur un site ou pointé ce jour-là{filtre !== "tous" ? " pour ce filtre" : ""}.
        </div>
      ) : parSite.map(([s, l]) => (
        <Carte key={s} titre={`${s} (${l.length})`} Icone={MapPin} classe="bg-ls-blue-50 text-ls-blue-700">
          <ul className="space-y-2">
            {l.map((x) => <LigneVehicule key={x.cle} x={x} peut={droits.inspecter && date >= decaler(aujourdhui(), -2)} onInspecter={(veh) => setForm({ vehicule: veh })} onOuvrir={setFiche} />)}
          </ul>
        </Carte>
      ))}

      {form && (suite && form.vehicule ? (
        <FormulaireInspection key={`suite-${form.vehicule.immat}`} vehicule={form.vehicule} date={date} sites={sites} onToast={onToast}
          suite={{
            site: suite.site, total: suite.total, faites: suite.faites.length, rang: suite.faites.length + suite.passes.length + 1,
            onPasser: () => suivant({ ...suite, passes: [...suite.passes, form.vehicule.immat] }),
            onArreter: () => { setSuite(null); setForm(null); setRafraichir((n) => n + 1); },
          }}
          onFermer={(ok) => {
            if (!ok) { setSuite(null); setForm(null); setRafraichir((n) => n + 1); return; }
            setRafraichir((n) => n + 1);
            suivant({ ...suite, faites: [...suite.faites, form.vehicule.immat] });
          }} />
      ) : (
        <FormulaireInspection vehicule={form.vehicule} date={date} sites={sites} onToast={onToast}
          onFermer={(ok) => { setForm(null); if (ok) setRafraichir((n) => n + 1); }} />
      ))}
      {fiche && <FicheActivite fiche={ficheInspection(fiche)} auteur={session?.nom} onClose={() => setFiche(null)} />}
    </div>
  );
}
