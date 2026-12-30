// =============================================================
// Recrutement (« RH aujourd'hui », 16/12/2026) : postes ouverts, candidatures (avec CV), entretiens.
// v538 (21/12/2026) : n° de CNI de chaque candidat (recherche par nom ou CNI), notes des tests et de l'entretien,
// tests vierges à télécharger (Storage « rh/tests/… », lien signé).
// v539 (21/12/2026) : notes sur 100 ; « Recrutée » avec sa date (qui peut venir après) ; « Retenue pour plus tard » (vivier).
// Lecture et écriture par commandes (functions/rh-aujourdhui.js) ; CV déposés dans Storage
// « rh/dossiers/RECRUTEMENT/… » (dépôt seul, ouverture par lien signé de 5 minutes).
// =============================================================
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ClipboardCheck, ClipboardList, Briefcase, Users, CalendarClock, Plus, FileText, Check, X, Phone, MapPin, Video, ChevronRight, Inbox, UserCheck, RefreshCw, Contact as IdCard, Star, Download, FileDown, Trash2, PenLine, AlertTriangle, Bookmark } from "lucide-react";
import Select from "../Select";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import { GrilleOnglets, Recherche } from "../hse/habillageHse";
import { ChargementZone } from "../habillage";
import { HistoriqueFiche } from "../vuesFiche";
import { demanderTexte, confirmer } from "../Dialogues";
import { appeler, messageErreur } from "../session";
import { envoyerFichierDossier, envoyerTestVierge } from "./rh-service";
import TestsEnLigne from "./TestsEnLigne";
import RegistreRecrutement from "./RegistreRecrutement";
import { tousLesSites } from "../../functions/shared/sites.js";
import {
  posteOuvert, cniMasquee, normaliserCni, cniValide, candidatCorrespond, moyenneCandidat, evaluationsValables, noteSur100, texteNote, dateRecrutementManquante, JOURS_MAX_DATE_RECRUTEMENT, autresCandidatures, MESSAGE_CNI,
} from "../../functions/shared/rh/recrutement.js";

const dateCourte = (j) => (j ? String(j).split("-").reverse().join("/") : "");
const aujourdhuiIso = () => new Date().toISOString().slice(0, 10);
const histo = (l = []) => [...l].reverse().map((h) => ({ quand: h.at ? new Date(h.at).toLocaleString("fr-FR", { timeZone: "UTC", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "", titre: h.action, par: h.par?.nom }));
const COULEUR_CAND = { a_examiner: "bg-amber-100 text-amber-800", retenue: "bg-sky-100 text-sky-800", entretien: "bg-violet-100 text-violet-800", reserve: "bg-indigo-100 text-indigo-800", refusee: "bg-red-100 text-red-700", embauchee: "bg-emerald-100 text-emerald-800" };
/** Filtre de la liste des candidats */
const FILTRES_CAND = { tous: ["Tous les candidats", () => true], a_examiner: ["À examiner", (c) => c.statut === "a_examiner"], en_cours: ["En cours (présélectionnés, entretiens)", (c) => ["retenue", "entretien"].includes(c.statut)],
  reserve: ["Retenus pour plus tard", (c) => c.statut === "reserve"], embauchee: ["Recrutés", (c) => c.statut === "embauchee"], refusee: ["Refusés", (c) => c.statut === "refusee"] };
const pastilleCand = (c, statuts) => (dateRecrutementManquante(c) ? "Recrutée · date à compléter" : c.statut === "embauchee" && c.recrutement?.date ? `Recrutée le ${dateCourte(c.recrutement.date)}` : statuts[c.statut]);
const fmtNote = (n) => (n === null || n === undefined ? "" : String(n).replace(".", ","));
// Notes sur 100 (v539)
const couleurNote = (n) => (n === null ? "bg-slate-100 text-slate-600" : n >= 70 ? "bg-emerald-100 text-emerald-800" : n >= 50 ? "bg-sky-100 text-sky-800" : "bg-red-100 text-red-700");
const COULEUR_ENT = { prevu: "bg-sky-100 text-sky-800", fait: "bg-emerald-100 text-emerald-800", annule: "bg-slate-200 text-slate-600" };

export default function Recrutement({ onToast, cible = {} }) {
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState("");
  const [onglet, setOnglet] = useState(["candidatures", "entretiens", "tests", "enligne", "registre"].includes(cible.onglet) ? cible.onglet : "postes");
  const [tri, setTri] = useState("recent");
  const [filtreCand, setFiltreCand] = useState(["reserve", "embauchee"].includes(cible.filtre) ? cible.filtre : "tous");
  const [q, setQ] = useState("");
  const [ouvert, setOuvert] = useState(cible.id ? { sorte: cible.onglet || "postes", id: cible.id } : null);
  const [fenetre, setFenetre] = useState(null);
  const charger = useCallback(() => appeler("listerRecrutementRH", {}).then((r) => { setDonnees(r); setErreur(""); }).catch((e) => setErreur(messageErreur(e))), []);
  useEffect(() => { charger(); }, [charger]);
  const agir = async (type, data, ok) => {
    try { await appeler(type, data); onToast?.(ok); await charger(); return true; } catch (e) { onToast?.(messageErreur(e), "err"); return false; }
  };

  if (!donnees) return erreur ? <p className="rounded-2xl border-2 border-dashed border-red-200 bg-red-50 p-4 text-sm text-red-800">{erreur}</p> : <ChargementZone texte="Lecture du recrutement…" />;
  const { postes, candidatures, entretiens, etats, statuts, statutsEntretien } = donnees;
  const testsVierges = donnees.testsVierges || [];
  const typesEvaluation = donnees.typesEvaluation || {};
  const appreciations = donnees.appreciations || {};
  const categoriesTest = donnees.categoriesTest || {};
  const etroit = typeof window !== "undefined" && window.innerWidth < 640;
  const trouve = (t) => !q || String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(q.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""));

  if (ouvert) {
    const retour = () => setOuvert(null);
    if (ouvert.sorte === "postes") {
      const p = postes.find((x) => x.id === ouvert.id);
      if (!p) return <Introuvable onRetour={retour} />;
      return <>
        <FichePoste p={p} etats={etats} candidatures={candidatures.filter((c) => c.posteId === p.id)} statuts={statuts} onRetour={retour}
          onCandidature={(id) => setOuvert({ sorte: "candidatures", id })} onAjouter={() => setFenetre({ sorte: "candidature", posteId: p.id })}
          onModifier={() => setFenetre({ sorte: "poste", p })} onEtat={(etat) => agir("modifierPosteRH", { id: p.id, etat }, "Poste mis à jour")} />
        {fenetre?.sorte === "poste" && <FenetrePoste p={fenetre.p} etats={etats} onClose={() => setFenetre(null)} agir={agir} />}
        {fenetre?.sorte === "candidature" && <FenetreCandidature postes={postes.filter(posteOuvert)} posteId={fenetre.posteId} onClose={() => setFenetre(null)} onFait={charger} onToast={onToast} />}
      </>;
    }
    if (ouvert.sorte === "candidatures") {
      const c = candidatures.find((x) => x.id === ouvert.id);
      if (!c) return <Introuvable onRetour={retour} />;
      return <>
        <FicheCandidature c={c} statuts={statuts} entretiens={entretiens.filter((e) => e.candidatureId === c.id)} statutsEntretien={statutsEntretien}
          typesEvaluation={typesEvaluation} appreciations={appreciations} autres={autresCandidatures(c, candidatures)}
          onAutre={(id) => setOuvert({ sorte: "candidatures", id })}
          onRetour={retour} agir={agir} onToast={onToast} onEntretien={() => setFenetre({ sorte: "entretien", c })}
          onNote={() => setFenetre({ sorte: "note", c })} onModifier={() => setFenetre({ sorte: "modifier", c })}
          onRecruter={() => setFenetre({ sorte: "recruter", c })} onDate={() => setFenetre({ sorte: "date", c })} />
        {fenetre?.sorte === "entretien" && <FenetreEntretien c={fenetre.c} onClose={() => setFenetre(null)} agir={agir} />}
        {fenetre?.sorte === "note" && <FenetreNote c={fenetre.c} typesEvaluation={typesEvaluation} appreciations={appreciations} onClose={() => setFenetre(null)} agir={agir} />}
        {fenetre?.sorte === "modifier" && <FenetreModifierCandidat c={fenetre.c} onClose={() => setFenetre(null)} agir={agir} />}
        {(fenetre?.sorte === "recruter" || fenetre?.sorte === "date") && <FenetreRecrutement c={fenetre.c} dateSeule={fenetre.sorte === "date"} onClose={() => setFenetre(null)} agir={agir} />}
      </>;
    }
    const e = entretiens.find((x) => x.id === ouvert.id);
    if (!e) return <Introuvable onRetour={retour} />;
    return <FicheEntretien e={e} statutsEntretien={statutsEntretien} appreciations={appreciations} onRetour={retour} agir={agir}
      onCandidature={() => setOuvert({ sorte: "candidatures", id: e.candidatureId })} />;
  }

  const listePostes = postes.filter((p) => trouve(`${p.intitule} ${p.site} ${p.service} ${p.responsable?.nom}`))
    .sort((a, b) => Number(posteOuvert(b)) - Number(posteOuvert(a)) || (a.intitule || "").localeCompare(b.intitule || "", "fr"));
  const listeCand = candidatures.filter((c) => candidatCorrespond(c, q) && (FILTRES_CAND[filtreCand] || FILTRES_CAND.tous)[1](c)).sort((a, b) => {
    if (tri === "note") { const na = moyenneCandidat(a) ?? -1, nb = moyenneCandidat(b) ?? -1; return nb - na || (a.nom || "").localeCompare(b.nom || "", "fr"); }
    if (tri === "nom") return (a.nom || "").localeCompare(b.nom || "", "fr");
    return (a.statut === "a_examiner" ? 0 : 1) - (b.statut === "a_examiner" ? 0 : 1) || (b.recuLe || "").localeCompare(a.recuLe || "");
  });
  const listeTests = testsVierges.filter((t) => trouve(`${t.titre} ${t.description} ${categoriesTest[t.categorie] || ""}`));
  const listeEnt = entretiens.filter((e) => trouve(`${e.candidat} ${e.poste} ${e.site} ${e.interlocuteur}`))
    .sort((a, b) => (a.statut === "prevu" ? 0 : 1) - (b.statut === "prevu" ? 0 : 1) || `${a.date} ${a.heure}`.localeCompare(`${b.date} ${b.heure}`));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setFenetre({ sorte: "poste" })} className="flex-1 min-w-[160px] py-3 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-bold flex items-center justify-center gap-2 shadow">
          <Plus className="w-4 h-4" /> Ouvrir un poste
        </button>
        <button onClick={() => setFenetre({ sorte: "candidature" })} disabled={!postes.some(posteOuvert)} className="flex-1 min-w-[160px] py-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold flex items-center justify-center gap-2 shadow disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
          <Plus className="w-4 h-4" /> Ajouter une candidature
        </button>
        <button onClick={charger} aria-label="Actualiser" className="w-12 rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-ls-blue-700"><RefreshCw className="w-4 h-4" /></button>
      </div>
      <GrilleOnglets colonnes={etroit ? 2 : 3} actif={onglet} onChange={setOnglet} onglets={[
        { id: "registre", libelle: "Registre des entretiens et tests", Icone: ClipboardList, teinte: "violet" },
        { id: "postes", libelle: `Postes (${postes.filter(posteOuvert).length} ouverts)`, Icone: Briefcase },
        { id: "candidatures", libelle: `Candidats (${candidatures.filter((c) => c.statut === "a_examiner").length} à examiner)`, Icone: Users },
        { id: "entretiens", libelle: `Entretiens (${entretiens.filter((e) => e.statut === "prevu").length} prévus)`, Icone: CalendarClock },
        { id: "tests", libelle: `Tests vierges (${testsVierges.length})`, Icone: FileDown, teinte: "vert" },
        { id: "enligne", libelle: "Tests en ligne", Icone: ClipboardCheck, teinte: "orange" },
      ]} />
      {onglet === "enligne" && <TestsEnLigne onToast={onToast} />}
      {onglet === "registre" && <RegistreRecrutement donnees={donnees} onOuvrir={(id) => setOuvert({ sorte: "candidatures", id })} onFait={charger} onToast={onToast} />}
      {!["enligne", "registre"].includes(onglet) && <Recherche value={q} onChange={setQ} placeholder={onglet === "candidatures" ? "Nom ou n° de CNI du candidat…" : onglet === "tests" ? "Rechercher un test…" : "Rechercher un nom, un poste, un site…"} />}
      {onglet === "candidatures" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Select value={filtreCand} onChange={(e) => setFiltreCand(e.target.value)} aria-label="Afficher les candidats">
            {Object.entries(FILTRES_CAND).map(([k, [l, f]]) => <option key={k} value={k}>{`${l} (${candidatures.filter(f).length})`}</option>)}
          </Select>
          <Select value={tri} onChange={(e) => setTri(e.target.value)} aria-label="Classer les candidats">
            <option value="recent">À examiner d'abord, puis les plus récents</option>
            <option value="note">Meilleure moyenne d'abord</option>
            <option value="nom">Par nom (A → Z)</option>
          </Select>
        </div>
      )}
      {onglet === "postes" && <Liste vide="Aucun poste pour l'instant : « Ouvrir un poste ».">
        {listePostes.map((p) => (
          <Ligne key={p.id} titre={p.intitule} sous={[p.site || p.service, p.responsable?.nom ? `Responsable : ${p.responsable.nom}` : "", `${candidatures.filter((c) => c.posteId === p.id).length} candidature(s)`].filter(Boolean).join(" · ")}
            pastille={etats[p.etat]?.libelle} couleur={posteOuvert(p) ? "bg-sky-100 text-sky-800" : "bg-slate-200 text-slate-600"} onClick={() => setOuvert({ sorte: "postes", id: p.id })} />
        ))}
      </Liste>}
      {onglet === "candidatures" && <Liste vide="Aucune candidature enregistrée.">
        {listeCand.map((c) => {
          const m = moyenneCandidat(c);
          return (
            <Ligne key={c.id} titre={c.nom} sous={[c.cni ? `CNI ${cniMasquee(c.cni)}` : "CNI à compléter", c.poste, c.site, `Reçue le ${dateCourte(c.recuLe)}`, c.cv ? "CV joint" : "Sans CV"].filter(Boolean).join(" · ")}
              note={m} pastille={pastilleCand(c, statuts)} couleur={dateRecrutementManquante(c) ? "bg-amber-100 text-amber-900" : COULEUR_CAND[c.statut]} onClick={() => setOuvert({ sorte: "candidatures", id: c.id })} />
          );
        })}
      </Liste>}
      {onglet === "entretiens" && <Liste vide="Aucun entretien planifié.">
        {listeEnt.map((e) => (
          <Ligne key={e.id} titre={`${dateCourte(e.date)} à ${e.heure} · ${e.candidat}`} sous={[e.poste, `Avec ${e.interlocuteur}`, e.lieu || (e.lien ? "Visioconférence" : "")].filter(Boolean).join(" · ")}
            pastille={statutsEntretien[e.statut]} couleur={COULEUR_ENT[e.statut]} onClick={() => setOuvert({ sorte: "entretiens", id: e.id })} />
        ))}
      </Liste>}
      {onglet === "tests" && <>
        <button onClick={() => setFenetre({ sorte: "test" })} className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-bold flex items-center justify-center gap-2 shadow">
          <Plus className="w-4 h-4" /> Ajouter un test vierge
        </button>
        <Liste vide="Aucun test vierge : « Ajouter un test vierge » (PDF, Word, Excel ou photo).">
          {listeTests.map((t) => <LigneTest key={t.id} t={t} categories={categoriesTest} onToast={onToast} agir={agir} />)}
        </Liste>
      </>}
      {fenetre?.sorte === "test" && <FenetreTest categories={categoriesTest} onClose={() => setFenetre(null)} agir={agir} onToast={onToast} />}
      {fenetre?.sorte === "poste" && <FenetrePoste p={fenetre.p} etats={etats} onClose={() => setFenetre(null)} agir={agir} />}
      {fenetre?.sorte === "candidature" && <FenetreCandidature postes={postes.filter(posteOuvert)} posteId={fenetre.posteId} onClose={() => setFenetre(null)} onFait={charger} onToast={onToast} />}
    </div>
  );
}

const Liste = ({ children, vide }) => (React.Children.count(children)
  ? <div className="space-y-2">{children}</div>
  : <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-5 text-center text-sm text-slate-500 flex flex-col items-center gap-2"><Inbox className="w-6 h-6 text-slate-400" />{vide}</div>);

function Ligne({ titre, sous, pastille, couleur, onClick, note }) {
  return (
    <button onClick={onClick} className="w-full text-left rounded-2xl bg-white border border-slate-200 shadow-sm hover:border-ls-blue-300 px-4 py-3 flex items-center gap-3">
      <span className="flex-1 min-w-0">
        <span className="block font-bold text-[#0B1E45] mot-entier">{titre}</span>
        <span className="block text-[12.5px] text-slate-600 mot-entier">{sous}</span>
      </span>
      <span className="flex flex-col items-end gap-1 shrink-0">
        {note !== undefined && note !== null && <span className={`px-2 py-0.5 rounded-full text-[11px] font-black whitespace-nowrap font-chiffres tabular-nums ${couleurNote(note)}`}>{fmtNote(note)}/100</span>}
        {pastille && <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${couleur || "bg-slate-100 text-slate-700"}`}>{pastille}</span>}
      </span>
      <ChevronRight className="w-4 h-4 text-ls-orange-500 shrink-0" />
    </button>
  );
}

const Introuvable = ({ onRetour }) => (
  <div className="space-y-3"><RetourListe onClick={onRetour} /><p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">Élément introuvable (supprimé ou pas encore chargé).</p></div>
);
const RetourListe = ({ onClick }) => (
  <button onClick={onClick} className="inline-flex items-center gap-2 pl-1.5 pr-4 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm text-[#0B1E45] font-bold text-sm">
    <span className="w-7 h-7 rounded-full bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white flex items-center justify-center"><ChevronRight className="w-4 h-4 rotate-180" /></span>Recrutement
  </button>
);

// ---------------------------------------------------------------- Fiches
function FichePoste({ p, etats, candidatures, statuts, onRetour, onCandidature, onAjouter, onModifier, onEtat }) {
  return (
    <div className="space-y-3">
      <RetourListe onClick={onRetour} />
      <Carte titre={p.intitule} Icone={Briefcase}>
        <div className="space-y-1 text-sm">
          <p><b>Site / service :</b> {p.site || p.service}{p.site && p.service ? ` · ${p.service}` : ""}</p>
          <p><b>Responsable du recrutement :</b> {p.responsable?.nom || "À désigner"}</p>
          <p><b>Nombre de postes :</b> {p.nombre || 1}</p>
          {p.description && <p className="whitespace-pre-wrap text-slate-700">{p.description}</p>}
        </div>
        <div className="mt-3">
          <Champ label="Avancement">
            <Select value={p.etat} onChange={(e) => onEtat(e.target.value)} aria-label="Avancement">
              {Object.entries(etats).map(([k, v]) => <option key={k} value={k}>{v.libelle}</option>)}
            </Select>
          </Champ>
        </div>
        <div className="grid grid-cols-2 gap-2 mt-3">
          <button onClick={onModifier} className="py-2.5 rounded-xl bg-white border border-slate-200 font-bold text-sm text-[#0B1E45]">Modifier</button>
          {posteOuvert(p) && <button onClick={onAjouter} className="py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold text-sm">Ajouter une candidature</button>}
        </div>
      </Carte>
      <Carte titre={`Candidatures (${candidatures.length})`} Icone={Users}>
        <Liste vide="Aucune candidature pour ce poste.">
          {candidatures.map((c) => <Ligne key={c.id} titre={c.nom} note={moyenneCandidat(c)} sous={`${c.cni ? `CNI ${cniMasquee(c.cni)} · ` : ""}Reçue le ${dateCourte(c.recuLe)}${c.cv ? " · CV joint" : ""}`} pastille={pastilleCand(c, statuts)} couleur={COULEUR_CAND[c.statut]} onClick={() => onCandidature(c.id)} />)}
        </Liste>
      </Carte>
      <Carte titre="Historique"><HistoriqueFiche lignes={histo(p.histo)} /></Carte>
    </div>
  );
}

function FicheCandidature({ c, statuts, entretiens, statutsEntretien, typesEvaluation, appreciations, autres = [], onAutre, onRetour, agir, onToast, onEntretien, onNote, onModifier, onRecruter, onDate }) {
  const moyenne = moyenneCandidat(c);
  const evals = [...(c.evaluations || [])].sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.at || 0) - (a.at || 0));
  const annulerNote = async (ev) => {
    const motif = await demanderTexte(`Annuler la note ${texteNote(ev)} ? Indiquez pourquoi (la note reste dans l'historique).`, { titre: "Annuler une note", ok: "Annuler la note", min: 3 });
    if (motif === null) return;
    agir("annulerNoteRH", { id: c.id, evaluationId: ev.id, motif }, "Note annulée");
  };
  const close = c.statut === "refusee";
  const recrutee = c.statut === "embauchee";
  const ouvrirCv = async () => {
    const f = window.open("", "_blank");
    try { const r = await appeler("ouvrirCvRH", { id: c.id }); if (f) f.location.href = r.url; else window.location.href = r.url; } catch (e) { f?.close(); onToast?.(messageErreur(e), "err"); }
  };
  const decider = async (decision) => {
    let note = "";
    if (decision === "refusee") { note = await demanderTexte(recrutee ? "Pourquoi le recrutement est-il annulé ?" : "Motif du refus (visible dans l'historique)", { titre: "Refuser la candidature", ok: "Refuser", min: 3 }); if (note === null) return; }
    else if (decision === "reserve" && recrutee) {
      note = await demanderTexte(`Annuler le recrutement de ${c.nom} ? La candidature redevient « Retenue pour plus tard ». Indiquez pourquoi.`, { titre: "Annuler le recrutement", ok: "Annuler le recrutement", min: 3, placeholder: "Ex. ne s'est pas présenté(e)" });
      if (note === null) return;
    } else if (!(await confirmer(decision === "reserve" ? `Retenir ${c.nom} pour plus tard ? La candidature est gardée : la personne pourra être recrutée plus tard selon les besoins.`
      : `Présélectionner la candidature de ${c.nom} ?`, { ok: "Confirmer" }))) return;
    agir("deciderCandidatureRH", { id: c.id, decision, note }, "Candidature mise à jour");
  };
  return (
    <div className="space-y-3">
      <RetourListe onClick={onRetour} />
      <Carte titre={c.nom} Icone={UserCheck}>
        <p className="mb-2"><span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${COULEUR_CAND[c.statut]}`}>{statuts[c.statut]}</span></p>
        {c.statut === "reserve" && <p className="mb-2 rounded-xl bg-indigo-50 border border-indigo-200 px-3 py-2 text-sm text-indigo-900">Candidature gardée : la personne peut être recrutée plus tard selon les besoins.</p>}
        {recrutee && (
          <div className={`mb-2 rounded-xl border px-3 py-2 text-sm ${c.recrutement?.date ? "bg-emerald-50 border-emerald-200 text-emerald-900" : "bg-amber-50 border-amber-200 text-amber-900"}`}>
            <p className="font-bold flex items-center gap-1"><UserCheck className="w-4 h-4" />{c.recrutement?.date ? `Recrutée le ${dateCourte(c.recrutement.date)}` : "Recrutée · date de recrutement à compléter"}</p>
            <div className="grid grid-cols-2 gap-2 mt-2">
              <button onClick={onDate} className="py-2 rounded-xl bg-white border border-emerald-300 text-emerald-800 font-bold text-sm">{c.recrutement?.date ? "Modifier la date" : "Indiquer la date"}</button>
              <button onClick={() => decider("reserve")} className="py-2 rounded-xl bg-white border border-red-200 text-red-700 font-bold text-sm">Annuler le recrutement</button>
            </div>
          </div>
        )}
        <div className="space-y-1 text-sm">
          <p className="flex items-center gap-1"><IdCard className="w-3.5 h-3.5 text-ls-blue-700" /><b>N° de CNI :</b>{" "}
            {c.cni ? <span className="font-mono font-bold tracking-wide">{c.cni}</span> : <span className="text-red-700 font-bold">à compléter</span>}</p>
          <p><b>Poste :</b> {c.poste} {c.site ? `· ${c.site}` : ""}</p>
          <p><b>Reçue le :</b> {dateCourte(c.recuLe)}</p>
          {c.telephone && <p className="flex items-center gap-1"><Phone className="w-3.5 h-3.5" />{c.telephone}</p>}
          {c.note && <p className="whitespace-pre-wrap text-slate-700">{c.note}</p>}
          {c.revue?.note && <p className="text-slate-600"><b>Décision :</b> {c.revue.note}</p>}
        </div>
        {autres.length > 0 && (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-bold flex items-center gap-1"><AlertTriangle className="w-4 h-4" />Même n° de CNI : déjà vu(e) {autres.length} autre(s) fois</p>
            {autres.map((a) => <button key={a.id} onClick={() => onAutre(a.id)} className="block text-left underline mt-1">{a.nom} · {a.poste} · {dateCourte(a.recuLe)} · {statuts[a.statut]}{moyenneCandidat(a) !== null ? ` · ${fmtNote(moyenneCandidat(a))}/100` : ""}</button>)}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 mt-3">
          <button onClick={onModifier} className="py-2.5 rounded-xl bg-white border border-slate-200 font-bold text-sm text-[#0B1E45] flex items-center justify-center gap-1"><PenLine className="w-4 h-4" />Modifier (nom, CNI…)</button>
          <button onClick={onNote} className="py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 text-white font-bold text-sm flex items-center justify-center gap-1"><Star className="w-4 h-4" />Ajouter une note</button>
          {c.cv && <button onClick={ouvrirCv} className="col-span-2 py-2.5 rounded-xl bg-white border border-slate-200 font-bold text-sm text-[#0B1E45] flex items-center justify-center gap-2"><FileText className="w-4 h-4" />Ouvrir le CV</button>}
          {!close && !recrutee && c.statut === "a_examiner" && <button onClick={() => decider("retenue")} className="py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-sky-500 text-white font-bold text-sm flex items-center justify-center gap-1"><Check className="w-4 h-4" />Présélectionner</button>}
          {!close && !recrutee && <button onClick={onEntretien} className="py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold text-sm flex items-center justify-center gap-1"><CalendarClock className="w-4 h-4" />Planifier un entretien</button>}
          {!close && !recrutee && <button onClick={onRecruter} className="py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-1"><UserCheck className="w-4 h-4" />Recrutée</button>}
          {!close && !recrutee && c.statut !== "reserve" && <button onClick={() => decider("reserve")} className="py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-500 text-white font-bold text-sm flex items-center justify-center gap-1"><Bookmark className="w-4 h-4" />Retenir pour plus tard</button>}
          {!close && !recrutee && <button onClick={() => decider("refusee")} className="py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white font-bold text-sm flex items-center justify-center gap-1"><X className="w-4 h-4" />Refuser</button>}
        </div>
      </Carte>
      <Carte titre="Notes des tests et de l'entretien" Icone={Star}>
        <div className={`rounded-2xl p-3 mb-3 flex items-center justify-between ${couleurNote(moyenne)}`}>
          <span className="text-sm font-bold">Moyenne sur 100 ({evaluationsValables(c).length} note{evaluationsValables(c).length > 1 ? "s" : ""})</span>
          <span className="text-2xl font-black font-chiffres tabular-nums">{moyenne === null ? "—" : fmtNote(moyenne)}</span>
        </div>
        <Liste vide="Aucune note : « Ajouter une note » après chaque test.">
          {evals.map((ev) => (
            <div key={ev.id} className={`rounded-xl border px-3 py-2 text-sm ${ev.annulee ? "border-slate-200 bg-slate-50 opacity-70" : "border-slate-200 bg-white"}`}>
              <div className="flex items-start gap-2">
                <span className="flex-1 min-w-0">
                  <span className={`block font-bold text-[#0B1E45] mot-entier ${ev.annulee ? "line-through" : ""}`}>{typesEvaluation[ev.type] || ev.type}{ev.intitule ? ` · ${ev.intitule}` : ""}</span>
                  <span className="block text-[12.5px] text-slate-600">{dateCourte(ev.date)} · noté par {ev.par?.nom || "?"}{ev.appreciation ? ` · ${appreciations[ev.appreciation] || ev.appreciation}` : ""}</span>
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[12px] font-black font-chiffres tabular-nums whitespace-nowrap ${ev.annulee ? "bg-slate-200 text-slate-500" : couleurNote(noteSur100(ev))}`}>{texteNote(ev)}</span>
              </div>
              {ev.commentaire && <p className="text-slate-700 mt-1 whitespace-pre-wrap">{ev.commentaire}</p>}
              {ev.annulee
                ? <p className="text-[12px] text-red-700 mt-1">Annulée{ev.annulation?.motif ? ` : ${ev.annulation.motif}` : ""}</p>
                : <button onClick={() => annulerNote(ev)} className="mt-1 text-[12px] text-red-700 font-bold underline">Annuler cette note</button>}
            </div>
          ))}
        </Liste>
      </Carte>
      <Carte titre={`Entretiens (${entretiens.length})`} Icone={CalendarClock}>
        <Liste vide="Aucun entretien.">
          {entretiens.sort((a, b) => `${a.date} ${a.heure}`.localeCompare(`${b.date} ${b.heure}`)).map((e) => (
            <div key={e.id} className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <p className="font-bold text-[#0B1E45]">{dateCourte(e.date)} à {e.heure} · {statutsEntretien[e.statut]}{e.note ? ` · note ${texteNote(e.note)}` : ""}</p>
              <p className="text-slate-600">Avec {e.interlocuteur} · {e.lieu || (e.lien ? "Visioconférence" : "")}</p>
              {e.compteRendu && <p className="text-slate-700 mt-1">{e.compteRendu}</p>}
            </div>
          ))}
        </Liste>
      </Carte>
      <Carte titre="Historique"><HistoriqueFiche lignes={histo(c.histo)} /></Carte>
    </div>
  );
}

function FicheEntretien({ e, statutsEntretien, appreciations, onRetour, agir, onCandidature }) {
  const [fait, setFait] = useState(false);
  const maj = async (statut) => {
    if (statut === "fait") { setFait(true); return; }
    const cr = await demanderTexte(statut === "fait" ? "Compte rendu de l'entretien (facultatif)" : "Motif de l'annulation", { titre: statut === "fait" ? "Entretien fait" : "Annuler l'entretien", ok: "Enregistrer", min: statut === "fait" ? 0 : 3 });
    if (cr === null) return;
    agir("majEntretienRH", { id: e.id, statut, compteRendu: cr }, "Entretien mis à jour");
  };
  return (
    <div className="space-y-3">
      <RetourListe onClick={onRetour} />
      <Carte titre={`Entretien de ${e.candidat}`} Icone={CalendarClock}>
        <p className="mb-2"><span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${COULEUR_ENT[e.statut]}`}>{statutsEntretien[e.statut]}</span></p>
        <div className="space-y-1 text-sm">
          <p><b>Date :</b> {dateCourte(e.date)} à {e.heure}</p>
          <p><b>Poste :</b> {e.poste} {e.site ? `· ${e.site}` : ""}</p>
          <p><b>Interlocuteur :</b> {e.interlocuteur}</p>
          {e.lieu && <p className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{e.lieu}</p>}
          {e.lien && <a href={e.lien} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-ls-blue-700 underline"><Video className="w-3.5 h-3.5" />Rejoindre la visioconférence</a>}
          {e.note && <p className="flex items-center gap-1"><Star className="w-3.5 h-3.5 text-amber-500" /><b>Note :</b> {texteNote(e.note)}{e.note.appreciation ? ` · ${appreciations[e.note.appreciation] || ""}` : ""}</p>}
          {e.compteRendu && <p className="whitespace-pre-wrap text-slate-700">{e.compteRendu}</p>}
        </div>
        <div className="grid grid-cols-2 gap-2 mt-3">
          <button onClick={onCandidature} className="col-span-2 py-2.5 rounded-xl bg-white border border-slate-200 font-bold text-sm text-[#0B1E45]">Ouvrir la candidature</button>
          {e.statut === "prevu" && <button onClick={() => maj("fait")} className="py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-bold text-sm">Entretien fait</button>}
          {e.statut === "prevu" && <button onClick={() => maj("annule")} className="py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white font-bold text-sm">Annuler</button>}
        </div>
      </Carte>
      <Carte titre="Historique"><HistoriqueFiche lignes={histo(e.histo)} /></Carte>
      {fait && <FenetreEntretienFait e={e} appreciations={appreciations} onClose={() => setFait(false)} agir={agir} />}
    </div>
  );
}

// ---------------------------------------------------------------- Tests vierges
const ICONE_EXT = { pdf: "PDF", doc: "Word", docx: "Word", xls: "Excel", xlsx: "Excel", jpg: "Photo", jpeg: "Photo", png: "Photo" };
function LigneTest({ t, categories, onToast, agir }) {
  const ext = String(t.fichier?.nom || "").split(".").pop().toLowerCase();
  const telecharger = async () => {
    const f = window.open("", "_blank");
    try { const r = await appeler("ouvrirTestViergeRH", { id: t.id }); if (f) f.location.href = r.url; else window.location.href = r.url; } catch (e) { f?.close(); onToast?.(messageErreur(e), "err"); }
  };
  const retirer = async () => {
    if (!(await confirmer(`Retirer « ${t.titre} » de la liste des tests vierges ?`, { titre: "Retirer un test", ok: "Retirer", danger: true }))) return;
    agir("retirerTestViergeRH", { id: t.id }, "Test retiré");
  };
  return (
    <div className="rounded-2xl bg-white border border-slate-200 shadow-sm px-4 py-3 flex items-center gap-3">
      <span className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 flex flex-col items-center justify-center shrink-0">
        <FileText className="w-5 h-5" /><span className="text-[9px] font-black">{ICONE_EXT[ext] || "Fichier"}</span>
      </span>
      <span className="flex-1 min-w-0">
        <span className="block font-bold text-[#0B1E45] mot-entier">{t.titre}</span>
        <span className="block text-[12.5px] text-slate-600 mot-entier">{[categories[t.categorie] || "Autre", t.description].filter(Boolean).join(" · ")}</span>
      </span>
      <button onClick={telecharger} aria-label={`Télécharger ${t.titre}`} className="px-3 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-bold text-sm flex items-center gap-1 shrink-0"><Download className="w-4 h-4" /><span className="hidden sm:inline">Télécharger</span></button>
      <button onClick={retirer} aria-label="Retirer" className="w-9 h-9 rounded-xl bg-white border border-slate-200 text-red-600 flex items-center justify-center shrink-0"><Trash2 className="w-4 h-4" /></button>
    </div>
  );
}

function FenetreTest({ categories, onClose, agir, onToast }) {
  const [f, setF] = useState({ titre: "", categorie: "test_ecrit", description: "" });
  const [fichier, setFichier] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const ok = f.titre.trim().length >= 3 && fichier;
  const valider = async () => {
    setEnvoi(true);
    let fich;
    try { fich = await envoyerTestVierge(fichier); } catch (e) { onToast?.(messageErreur(e), "err"); setEnvoi(false); return; }
    const r = await agir("ajouterTestViergeRH", { ...f, fichier: fich }, "Test vierge ajouté");
    setEnvoi(false); if (r) onClose();
  };
  return (
    <Fenetre titre="Ajouter un test vierge" Icone={FileDown} onClose={onClose}>
      <div className="space-y-3">
        <Champ label="Nom du test" requis><input className={classeChamp} value={f.titre} onChange={(e) => setF({ ...f, titre: e.target.value })} placeholder="Ex. Test écrit chauffeur poids lourd" /></Champ>
        <Champ label="Type">
          <Select value={f.categorie} onChange={(e) => setF({ ...f, categorie: e.target.value })} aria-label="Type de test">
            {Object.entries(categories).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Champ>
        <Champ label="Précision (facultatif)"><input className={classeChamp} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Ex. 20 questions, 30 minutes" /></Champ>
        <Champ label="Fichier du test (PDF, Word, Excel ou photo)" requis>
          <input type="file" data-galerie accept="application/pdf,.doc,.docx,.xls,.xlsx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,image/jpeg,image/png"
            className={classeChamp} onChange={(e) => setFichier(e.target.files?.[0] || null)} />
        </Champ>
        <button disabled={!ok || envoi} onClick={valider} className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-bold disabled:from-slate-300 disabled:to-slate-300">{envoi ? "Envoi…" : "Enregistrer le test"}</button>
      </div>
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Notes
const aujourdhuiNote = () => new Date().toISOString().slice(0, 10);
// Notes sur 100 (v539, Mme SOULAMA du 21/12/2026)
const SUR = 100;
function ChampsNote({ f, setF, appreciations }) {
  const valeur = Number(String(f.note).replace(",", "."));
  const fausse = String(f.note).trim() !== "" && (!Number.isFinite(valeur) || valeur < 0 || valeur > SUR);
  return <>
    <Champ label="Note obtenue (sur 100)" requis>
      <div className="flex items-center gap-2">
        <input inputMode="decimal" className={`${classeChamp} ${fausse ? "border-red-400" : ""}`} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Ex. 72" />
        <span className="shrink-0 font-black text-slate-600 font-chiffres">/ 100</span>
      </div>
    </Champ>
    {fausse && <p className="text-xs text-red-700 font-bold">La note doit être entre 0 et 100.</p>}
    <Champ label="Appréciation (facultatif)">
      <Select value={f.appreciation} onChange={(e) => setF({ ...f, appreciation: e.target.value })} aria-label="Appréciation">
        <option value="">— Aucune —</option>
        {Object.entries(appreciations).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </Select>
    </Champ>
  </>;
}
const noteValide = (f) => { const v = Number(String(f.note).replace(",", ".")); return String(f.note).trim() !== "" && Number.isFinite(v) && v >= 0 && v <= SUR; };

function FenetreNote({ c, typesEvaluation, appreciations, onClose, agir }) {
  const [f, setF] = useState({ type: "test_ecrit", intitule: "", date: aujourdhuiNote(), note: "", sur: String(SUR), appreciation: "", commentaire: "" });
  const [envoi, setEnvoi] = useState(false);
  const ok = f.type && f.date && noteValide(f);
  const valider = async () => { setEnvoi(true); const r = await agir("noterCandidatureRH", { id: c.id, ...f }, "Note enregistrée"); setEnvoi(false); if (r) onClose(); };
  return (
    <Fenetre titre={`Note de ${c.nom}`} Icone={Star} onClose={onClose}>
      <div className="space-y-3">
        <Champ label="Type de test" requis>
          <Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} aria-label="Type de test">
            {Object.entries(typesEvaluation).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Champ>
        <Champ label="Nom du test (facultatif)"><input className={classeChamp} value={f.intitule} onChange={(e) => setF({ ...f, intitule: e.target.value })} placeholder="Ex. Code de la route" /></Champ>
        <Champ label="Date du test" requis><input type="date" max={aujourdhuiNote()} className={classeChamp} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Champ>
        <ChampsNote f={f} setF={setF} appreciations={appreciations} />
        <Champ label="Commentaire (facultatif)"><textarea rows={2} className={classeChamp} value={f.commentaire} onChange={(e) => setF({ ...f, commentaire: e.target.value })} /></Champ>
        <button disabled={!ok || envoi} onClick={valider} className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 text-white font-bold disabled:from-slate-300 disabled:to-slate-300">{envoi ? "Enregistrement…" : "Enregistrer la note"}</button>
      </div>
    </Fenetre>
  );
}

function FenetreEntretienFait({ e, appreciations, onClose, agir }) {
  const [f, setF] = useState({ note: "", sur: String(SUR), appreciation: "", compteRendu: "" });
  const [envoi, setEnvoi] = useState(false);
  const ok = String(f.note).trim() === "" || noteValide(f);
  const valider = async () => {
    setEnvoi(true);
    const r = await agir("majEntretienRH", { id: e.id, statut: "fait", ...f }, "Entretien enregistré");
    setEnvoi(false); if (r) onClose();
  };
  return (
    <Fenetre titre={`Entretien de ${e.candidat} : fait`} Icone={Check} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm text-slate-600">La note (facultative) s'ajoute aux notes du candidat.</p>
        <ChampsNote f={f} setF={setF} appreciations={appreciations} />
        <Champ label="Compte rendu (facultatif)"><textarea rows={3} className={classeChamp} value={f.compteRendu} onChange={(ev) => setF({ ...f, compteRendu: ev.target.value })} /></Champ>
        <button disabled={!ok || envoi} onClick={valider} className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-bold disabled:from-slate-300 disabled:to-slate-300">{envoi ? "Enregistrement…" : "Enregistrer"}</button>
      </div>
    </Fenetre>
  );
}

/** « Recrutée » : la date de recrutement est facultative, elle peut être indiquée plus tard */
function FenetreRecrutement({ c, dateSeule, onClose, agir }) {
  const [date, setDate] = useState(c.recrutement?.date || "");
  const [envoi, setEnvoi] = useState(false);
  const max = new Date(Date.now() + JOURS_MAX_DATE_RECRUTEMENT * 86400000).toISOString().slice(0, 10);
  const ok = dateSeule ? !!date : true;
  const valider = async () => {
    setEnvoi(true);
    const r = dateSeule ? await agir("dateRecrutementRH", { id: c.id, date }, "Date de recrutement enregistrée")
      : await agir("deciderCandidatureRH", { id: c.id, decision: "embauchee", dateRecrutement: date }, `${c.nom} : recrutée`);
    setEnvoi(false); if (r) onClose();
  };
  return (
    <Fenetre titre={dateSeule ? "Date de recrutement" : `${c.nom} : recrutée`} Icone={UserCheck} sous={dateSeule ? c.nom : c.poste} onClose={onClose}>
      <div className="space-y-3">
        <Champ label={dateSeule ? "Date de recrutement" : "Date de recrutement (facultatif)"} requis={dateSeule}>
          <input type="date" min={c.recuLe || undefined} max={max} className={classeChamp} value={date} onChange={(e) => setDate(e.target.value)} />
        </Champ>
        {!dateSeule && <p className="text-sm text-slate-600">Vous ne connaissez pas encore la date ? Laissez vide : vous l'indiquerez plus tard dans la fiche du candidat.</p>}
        <button disabled={!ok || envoi} onClick={valider} className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-bold disabled:from-slate-300 disabled:to-slate-300">{envoi ? "Enregistrement…" : "Enregistrer"}</button>
      </div>
    </Fenetre>
  );
}

function FenetreModifierCandidat({ c, onClose, agir }) {
  const [f, setF] = useState({ nom: c.nom || "", cni: c.cni || "", telephone: c.telephone || "", note: c.note || "" });
  const [envoi, setEnvoi] = useState(false);
  const cniOk = cniValide(f.cni);
  const ok = f.nom.trim().length >= 3 && cniOk;
  const valider = async () => { setEnvoi(true); const r = await agir("modifierCandidatureRH", { id: c.id, ...f }, "Fiche modifiée"); setEnvoi(false); if (r) onClose(); };
  return (
    <Fenetre titre={`Modifier ${c.nom}`} Icone={PenLine} onClose={onClose}>
      <div className="space-y-3">
        <Champ label="Nom du candidat" requis><input className={classeChamp} value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} /></Champ>
        <ChampCni value={f.cni} onChange={(cni) => setF({ ...f, cni })} />
        <Champ label="Téléphone"><input inputMode="numeric" className={classeChamp} value={f.telephone} onChange={(e) => setF({ ...f, telephone: e.target.value })} placeholder="10 chiffres" /></Champ>
        <Champ label="Note (facultatif)"><textarea rows={2} className={classeChamp} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Champ>
        <button disabled={!ok || envoi} onClick={valider} className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold disabled:from-slate-300 disabled:to-slate-300">{envoi ? "Enregistrement…" : "Enregistrer"}</button>
      </div>
    </Fenetre>
  );
}

function ChampCni({ value, onChange }) {
  const n = normaliserCni(value);
  const faux = String(value || "").trim() !== "" && !cniValide(n);
  return <>
    <Champ label="N° de CNI (ou de la pièce d'identité)" requis Icone={IdCard}>
      <input className={`${classeChamp} font-mono uppercase ${faux ? "border-red-400" : ""}`} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Tel qu'écrit sur la carte" autoComplete="off" />
    </Champ>
    {faux && <p className="text-xs text-red-700 font-bold">{MESSAGE_CNI}</p>}
  </>;
}

// ---------------------------------------------------------------- Fenêtres de saisie
function FenetrePoste({ p, etats, onClose, agir }) {
  const sites = useMemo(() => tousLesSites().filter((s) => s !== "Hors site"), []);
  const [f, setF] = useState({ intitule: p?.intitule || "", site: p?.site || "", service: p?.service || "", responsable: p?.responsable?.nom || "", nombre: p?.nombre || 1, description: p?.description || "", etat: p?.etat || "ouvert" });
  const [envoi, setEnvoi] = useState(false);
  const ok = f.intitule.trim().length >= 3 && (f.site || f.service.trim());
  const valider = async () => {
    setEnvoi(true);
    const data = { ...f, responsable: f.responsable.trim() ? { nom: f.responsable.trim() } : null };
    const r = await agir(p ? "modifierPosteRH" : "creerPosteRH", p ? { id: p.id, ...data } : data, p ? "Poste modifié" : "Poste ouvert");
    setEnvoi(false); if (r) onClose();
  };
  return (
    <Fenetre titre={p ? "Modifier le poste" : "Ouvrir un poste"} Icone={Briefcase} onClose={onClose}>
      <div className="space-y-3">
        <Champ label="Intitulé du poste" requis><input className={classeChamp} value={f.intitule} onChange={(e) => setF({ ...f, intitule: e.target.value })} placeholder="Ex. Chauffeur poids lourd" /></Champ>
        <Champ label="Site">
          <Select value={f.site} onChange={(e) => setF({ ...f, site: e.target.value })} aria-label="Site">
            <option value="">— Aucun site (service) —</option>
            {sites.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        </Champ>
        <Champ label="Service demandeur"><input className={classeChamp} value={f.service} onChange={(e) => setF({ ...f, service: e.target.value })} placeholder="Ex. Maintenance, Administration" /></Champ>
        <Champ label="Responsable du recrutement"><input className={classeChamp} value={f.responsable} onChange={(e) => setF({ ...f, responsable: e.target.value })} placeholder="Nom" /></Champ>
        <Champ label="Nombre de postes"><input type="number" min={1} max={50} className={classeChamp} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></Champ>
        {p && <Champ label="Avancement"><Select value={f.etat} onChange={(e) => setF({ ...f, etat: e.target.value })} aria-label="Avancement">{Object.entries(etats).map(([k, v]) => <option key={k} value={k}>{v.libelle}</option>)}</Select></Champ>}
        <Champ label="Description (facultatif)"><textarea rows={3} className={classeChamp} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Champ>
        <button disabled={!ok || envoi} onClick={valider} className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-bold disabled:from-slate-300 disabled:to-slate-300">{envoi ? "Enregistrement…" : "Enregistrer"}</button>
      </div>
    </Fenetre>
  );
}

function FenetreCandidature({ postes, posteId, onClose, onFait, onToast }) {
  const [f, setF] = useState({ posteId: posteId || (postes.length === 1 ? postes[0].id : ""), nom: "", cni: "", telephone: "", recuLe: aujourdhuiIso(), note: "" });
  const [fichier, setFichier] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const telC = f.telephone.replace(/\D/g, "");
  const ok = f.posteId && f.nom.trim().length >= 3 && f.recuLe && cniValide(f.cni) && telC.length === 10;
  const valider = async () => {
    setEnvoi(true);
    let cv = null;
    try { if (fichier) cv = await envoyerFichierDossier(fichier, "RECRUTEMENT"); } catch (e) { onToast?.(messageErreur(e), "err"); setEnvoi(false); return; }
    try {
      const r = await appeler("ajouterCandidatureRH", { ...f, cv });
      onToast?.(r.dejaVu?.length ? `Candidature enregistrée. Ce n° de CNI était déjà connu (${r.dejaVu.length} fois) : voyez la fiche.` : "Candidature enregistrée", r.dejaVu?.length ? "info" : undefined);
      await onFait?.();
      onClose();
    } catch (e) { onToast?.(messageErreur(e), "err"); }
    setEnvoi(false);
  };
  return (
    <Fenetre titre="Ajouter une candidature" Icone={Users} onClose={onClose}>
      <div className="space-y-3">
        <Champ label="Poste visé" requis>
          <Select value={f.posteId} onChange={(e) => setF({ ...f, posteId: e.target.value })} aria-label="Poste visé">
            <option value="">— Choisir —</option>
            {postes.map((p) => <option key={p.id} value={p.id}>{p.intitule} — {p.site || p.service}</option>)}
          </Select>
        </Champ>
        <Champ label="Nom du candidat" requis><input className={classeChamp} value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} /></Champ>
        <ChampCni value={f.cni} onChange={(cni) => setF({ ...f, cni })} />
        <Champ label="Numéro de téléphone du candidat" requis><input type="tel" inputMode="numeric" className={`${classeChamp} ${f.telephone && telC.length !== 10 ? "border-red-400" : ""}`} value={f.telephone} onChange={(e) => setF({ ...f, telephone: e.target.value })} placeholder="10 chiffres, ex. 07 00 00 00 00" /></Champ>
        {f.telephone && telC.length !== 10 && <p className="text-xs text-red-700 font-bold">Le numéro doit avoir 10 chiffres.</p>}
        <Champ label="Date de réception" requis><input type="date" max={aujourdhuiIso()} className={classeChamp} value={f.recuLe} onChange={(e) => setF({ ...f, recuLe: e.target.value })} /></Champ>
        <Champ label="CV (PDF ou photo)"><input type="file" accept="application/pdf,image/*" data-galerie className={classeChamp} onChange={(e) => setFichier(e.target.files?.[0] || null)} /></Champ>
        <Champ label="Note (facultatif)"><textarea rows={2} className={classeChamp} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Champ>
        <button disabled={!ok || envoi} onClick={valider} className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold disabled:from-slate-300 disabled:to-slate-300">{envoi ? "Envoi…" : "Enregistrer la candidature"}</button>
      </div>
    </Fenetre>
  );
}

function FenetreEntretien({ c, onClose, agir }) {
  const [f, setF] = useState({ date: aujourdhuiIso(), heure: "10:00", interlocuteur: "", lieu: "", lien: "" });
  const [envoi, setEnvoi] = useState(false);
  const ok = f.date && /^\d{2}:\d{2}$/.test(f.heure) && f.interlocuteur.trim().length >= 3 && (f.lieu.trim() || /^https?:\/\//i.test(f.lien));
  const valider = async () => { setEnvoi(true); const r = await agir("planifierEntretienRH", { candidatureId: c.id, ...f }, "Entretien planifié"); setEnvoi(false); if (r) onClose(); };
  return (
    <Fenetre titre={`Entretien de ${c.nom}`} Icone={CalendarClock} onClose={onClose}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Date" requis><input type="date" className={classeChamp} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Champ>
          <Champ label="Heure" requis><input type="time" className={classeChamp} value={f.heure} onChange={(e) => setF({ ...f, heure: e.target.value })} /></Champ>
        </div>
        <Champ label="Interlocuteur de LS" requis><input className={classeChamp} value={f.interlocuteur} onChange={(e) => setF({ ...f, interlocuteur: e.target.value })} /></Champ>
        <Champ label="Lieu"><input className={classeChamp} value={f.lieu} onChange={(e) => setF({ ...f, lieu: e.target.value })} placeholder="Ex. Siège LS, Deux Plateaux" /></Champ>
        <Champ label="Lien de visioconférence (sinon)"><input className={classeChamp} value={f.lien} onChange={(e) => setF({ ...f, lien: e.target.value })} placeholder="https://…" /></Champ>
        <button disabled={!ok || envoi} onClick={valider} className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold disabled:from-slate-300 disabled:to-slate-300">{envoi ? "Enregistrement…" : "Planifier"}</button>
      </div>
    </Fenetre>
  );
}
