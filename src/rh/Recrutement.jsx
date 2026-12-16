// =============================================================
// Recrutement (« RH aujourd'hui », 16/12/2026) : postes ouverts, candidatures (avec CV), entretiens.
// Lecture et écriture par commandes (functions/rh-aujourdhui.js) ; CV déposés dans Storage
// « rh/dossiers/RECRUTEMENT/… » (dépôt seul, ouverture par lien signé de 5 minutes).
// =============================================================
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Briefcase, Users, CalendarClock, Plus, FileText, Check, X, Phone, MapPin, Video, ChevronRight, Inbox, UserCheck, RefreshCw } from "lucide-react";
import Select from "../Select";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import { GrilleOnglets, Recherche } from "../hse/habillageHse";
import { ChargementZone } from "../habillage";
import { HistoriqueFiche } from "../vuesFiche";
import { demanderTexte, confirmer } from "../Dialogues";
import { appeler, messageErreur } from "../session";
import { envoyerFichierDossier } from "./rh-service";
import { tousLesSites } from "../../functions/shared/sites.js";
import { posteOuvert } from "../../functions/shared/rh/recrutement.js";

const dateCourte = (j) => (j ? String(j).split("-").reverse().join("/") : "");
const aujourdhuiIso = () => new Date().toISOString().slice(0, 10);
const histo = (l = []) => [...l].reverse().map((h) => ({ quand: h.at ? new Date(h.at).toLocaleString("fr-FR", { timeZone: "UTC", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "", titre: h.action, par: h.par?.nom }));
const COULEUR_CAND = { a_examiner: "bg-amber-100 text-amber-800", retenue: "bg-sky-100 text-sky-800", entretien: "bg-violet-100 text-violet-800", refusee: "bg-red-100 text-red-700", embauchee: "bg-emerald-100 text-emerald-800" };
const COULEUR_ENT = { prevu: "bg-sky-100 text-sky-800", fait: "bg-emerald-100 text-emerald-800", annule: "bg-slate-200 text-slate-600" };

export default function Recrutement({ onToast, cible = {} }) {
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState("");
  const [onglet, setOnglet] = useState(cible.onglet === "candidatures" || cible.onglet === "entretiens" ? cible.onglet : "postes");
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
  const trouve = (t) => !q || String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(q.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""));

  if (ouvert) {
    const retour = () => setOuvert(null);
    if (ouvert.sorte === "postes") {
      const p = postes.find((x) => x.id === ouvert.id);
      if (!p) return <Introuvable onRetour={retour} />;
      return <FichePoste p={p} etats={etats} candidatures={candidatures.filter((c) => c.posteId === p.id)} statuts={statuts} onRetour={retour}
        onCandidature={(id) => setOuvert({ sorte: "candidatures", id })} onAjouter={() => setFenetre({ sorte: "candidature", posteId: p.id })}
        onModifier={() => setFenetre({ sorte: "poste", p })} onEtat={(etat) => agir("modifierPosteRH", { id: p.id, etat }, "Poste mis à jour")} />;
    }
    if (ouvert.sorte === "candidatures") {
      const c = candidatures.find((x) => x.id === ouvert.id);
      if (!c) return <Introuvable onRetour={retour} />;
      return <>
        <FicheCandidature c={c} statuts={statuts} entretiens={entretiens.filter((e) => e.candidatureId === c.id)} statutsEntretien={statutsEntretien}
          onRetour={retour} agir={agir} onToast={onToast} onEntretien={() => setFenetre({ sorte: "entretien", c })} />
        {fenetre?.sorte === "entretien" && <FenetreEntretien c={fenetre.c} onClose={() => setFenetre(null)} agir={agir} />}
      </>;
    }
    const e = entretiens.find((x) => x.id === ouvert.id);
    if (!e) return <Introuvable onRetour={retour} />;
    return <FicheEntretien e={e} statutsEntretien={statutsEntretien} onRetour={retour} agir={agir}
      onCandidature={() => setOuvert({ sorte: "candidatures", id: e.candidatureId })} />;
  }

  const listePostes = postes.filter((p) => trouve(`${p.intitule} ${p.site} ${p.service} ${p.responsable?.nom}`))
    .sort((a, b) => Number(posteOuvert(b)) - Number(posteOuvert(a)) || (a.intitule || "").localeCompare(b.intitule || "", "fr"));
  const listeCand = candidatures.filter((c) => trouve(`${c.nom} ${c.poste} ${c.site}`)).sort((a, b) => (a.statut === "a_examiner" ? 0 : 1) - (b.statut === "a_examiner" ? 0 : 1) || (b.recuLe || "").localeCompare(a.recuLe || ""));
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
      <GrilleOnglets colonnes={3} actif={onglet} onChange={setOnglet} onglets={[
        { id: "postes", libelle: `Postes (${postes.filter(posteOuvert).length} ouverts)`, Icone: Briefcase },
        { id: "candidatures", libelle: `Candidatures (${candidatures.filter((c) => c.statut === "a_examiner").length} à examiner)`, Icone: Users },
        { id: "entretiens", libelle: `Entretiens (${entretiens.filter((e) => e.statut === "prevu").length} prévus)`, Icone: CalendarClock },
      ]} />
      <Recherche value={q} onChange={setQ} placeholder="Rechercher un nom, un poste, un site…" />
      {onglet === "postes" && <Liste vide="Aucun poste pour l'instant : « Ouvrir un poste ».">
        {listePostes.map((p) => (
          <Ligne key={p.id} titre={p.intitule} sous={[p.site || p.service, p.responsable?.nom ? `Responsable : ${p.responsable.nom}` : "", `${candidatures.filter((c) => c.posteId === p.id).length} candidature(s)`].filter(Boolean).join(" · ")}
            pastille={etats[p.etat]?.libelle} couleur={posteOuvert(p) ? "bg-sky-100 text-sky-800" : "bg-slate-200 text-slate-600"} onClick={() => setOuvert({ sorte: "postes", id: p.id })} />
        ))}
      </Liste>}
      {onglet === "candidatures" && <Liste vide="Aucune candidature enregistrée.">
        {listeCand.map((c) => (
          <Ligne key={c.id} titre={c.nom} sous={[c.poste, c.site, `Reçue le ${dateCourte(c.recuLe)}`, c.cv ? "CV joint" : "Sans CV"].filter(Boolean).join(" · ")}
            pastille={statuts[c.statut]} couleur={COULEUR_CAND[c.statut]} onClick={() => setOuvert({ sorte: "candidatures", id: c.id })} />
        ))}
      </Liste>}
      {onglet === "entretiens" && <Liste vide="Aucun entretien planifié.">
        {listeEnt.map((e) => (
          <Ligne key={e.id} titre={`${dateCourte(e.date)} à ${e.heure} · ${e.candidat}`} sous={[e.poste, `Avec ${e.interlocuteur}`, e.lieu || (e.lien ? "Visioconférence" : "")].filter(Boolean).join(" · ")}
            pastille={statutsEntretien[e.statut]} couleur={COULEUR_ENT[e.statut]} onClick={() => setOuvert({ sorte: "entretiens", id: e.id })} />
        ))}
      </Liste>}
      {fenetre?.sorte === "poste" && <FenetrePoste p={fenetre.p} etats={etats} onClose={() => setFenetre(null)} agir={agir} />}
      {fenetre?.sorte === "candidature" && <FenetreCandidature postes={postes.filter(posteOuvert)} posteId={fenetre.posteId} onClose={() => setFenetre(null)} agir={agir} onToast={onToast} />}
    </div>
  );
}

const Liste = ({ children, vide }) => (React.Children.count(children)
  ? <div className="space-y-2">{children}</div>
  : <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-5 text-center text-sm text-slate-500 flex flex-col items-center gap-2"><Inbox className="w-6 h-6 text-slate-400" />{vide}</div>);

function Ligne({ titre, sous, pastille, couleur, onClick }) {
  return (
    <button onClick={onClick} className="w-full text-left rounded-2xl bg-white border border-slate-200 shadow-sm hover:border-ls-blue-300 px-4 py-3 flex items-center gap-3">
      <span className="flex-1 min-w-0">
        <span className="block font-bold text-[#0B1E45] mot-entier">{titre}</span>
        <span className="block text-[12.5px] text-slate-600 mot-entier">{sous}</span>
      </span>
      {pastille && <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${couleur || "bg-slate-100 text-slate-700"}`}>{pastille}</span>}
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
          {candidatures.map((c) => <Ligne key={c.id} titre={c.nom} sous={`Reçue le ${dateCourte(c.recuLe)}${c.cv ? " · CV joint" : ""}`} pastille={statuts[c.statut]} couleur={COULEUR_CAND[c.statut]} onClick={() => onCandidature(c.id)} />)}
        </Liste>
      </Carte>
      <Carte titre="Historique"><HistoriqueFiche lignes={histo(p.histo)} /></Carte>
    </div>
  );
}

function FicheCandidature({ c, statuts, entretiens, statutsEntretien, onRetour, agir, onToast, onEntretien }) {
  const close = ["refusee", "embauchee"].includes(c.statut);
  const ouvrirCv = async () => {
    const f = window.open("", "_blank");
    try { const r = await appeler("ouvrirCvRH", { id: c.id }); if (f) f.location.href = r.url; else window.location.href = r.url; } catch (e) { f?.close(); onToast?.(messageErreur(e), "err"); }
  };
  const decider = async (decision) => {
    let note = "";
    if (decision === "refusee") { note = await demanderTexte("Motif du refus (visible dans l'historique)", { titre: "Refuser la candidature", ok: "Refuser", min: 3 }); if (note === null) return; }
    else if (!(await confirmer(decision === "embauchee" ? `Marquer ${c.nom} comme embauché(e) ?` : `Retenir la candidature de ${c.nom} ?`, { ok: "Confirmer" }))) return;
    agir("deciderCandidatureRH", { id: c.id, decision, note }, "Candidature mise à jour");
  };
  return (
    <div className="space-y-3">
      <RetourListe onClick={onRetour} />
      <Carte titre={c.nom} Icone={UserCheck}>
        <p className="mb-2"><span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${COULEUR_CAND[c.statut]}`}>{statuts[c.statut]}</span></p>
        <div className="space-y-1 text-sm">
          <p><b>Poste :</b> {c.poste} {c.site ? `· ${c.site}` : ""}</p>
          <p><b>Reçue le :</b> {dateCourte(c.recuLe)}</p>
          {c.telephone && <p className="flex items-center gap-1"><Phone className="w-3.5 h-3.5" />{c.telephone}</p>}
          {c.note && <p className="whitespace-pre-wrap text-slate-700">{c.note}</p>}
          {c.revue?.note && <p className="text-slate-600"><b>Décision :</b> {c.revue.note}</p>}
        </div>
        <div className="grid grid-cols-2 gap-2 mt-3">
          {c.cv && <button onClick={ouvrirCv} className="col-span-2 py-2.5 rounded-xl bg-white border border-slate-200 font-bold text-sm text-[#0B1E45] flex items-center justify-center gap-2"><FileText className="w-4 h-4" />Ouvrir le CV</button>}
          {!close && c.statut === "a_examiner" && <button onClick={() => decider("retenue")} className="py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-1"><Check className="w-4 h-4" />Retenir</button>}
          {!close && <button onClick={onEntretien} className="py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold text-sm flex items-center justify-center gap-1"><CalendarClock className="w-4 h-4" />Planifier un entretien</button>}
          {!close && c.statut !== "a_examiner" && <button onClick={() => decider("embauchee")} className="py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-bold text-sm">Embauché(e)</button>}
          {!close && <button onClick={() => decider("refusee")} className="py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white font-bold text-sm flex items-center justify-center gap-1"><X className="w-4 h-4" />Refuser</button>}
        </div>
      </Carte>
      <Carte titre={`Entretiens (${entretiens.length})`} Icone={CalendarClock}>
        <Liste vide="Aucun entretien.">
          {entretiens.sort((a, b) => `${a.date} ${a.heure}`.localeCompare(`${b.date} ${b.heure}`)).map((e) => (
            <div key={e.id} className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <p className="font-bold text-[#0B1E45]">{dateCourte(e.date)} à {e.heure} · {statutsEntretien[e.statut]}</p>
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

function FicheEntretien({ e, statutsEntretien, onRetour, agir, onCandidature }) {
  const maj = async (statut) => {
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
          {e.compteRendu && <p className="whitespace-pre-wrap text-slate-700">{e.compteRendu}</p>}
        </div>
        <div className="grid grid-cols-2 gap-2 mt-3">
          <button onClick={onCandidature} className="col-span-2 py-2.5 rounded-xl bg-white border border-slate-200 font-bold text-sm text-[#0B1E45]">Ouvrir la candidature</button>
          {e.statut === "prevu" && <button onClick={() => maj("fait")} className="py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-bold text-sm">Entretien fait</button>}
          {e.statut === "prevu" && <button onClick={() => maj("annule")} className="py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white font-bold text-sm">Annuler</button>}
        </div>
      </Carte>
      <Carte titre="Historique"><HistoriqueFiche lignes={histo(e.histo)} /></Carte>
    </div>
  );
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

function FenetreCandidature({ postes, posteId, onClose, agir, onToast }) {
  const [f, setF] = useState({ posteId: posteId || (postes.length === 1 ? postes[0].id : ""), nom: "", telephone: "", recuLe: aujourdhuiIso(), note: "" });
  const [fichier, setFichier] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const ok = f.posteId && f.nom.trim().length >= 3 && f.recuLe;
  const valider = async () => {
    setEnvoi(true);
    let cv = null;
    try { if (fichier) cv = await envoyerFichierDossier(fichier, "RECRUTEMENT"); } catch (e) { onToast?.(messageErreur(e), "err"); setEnvoi(false); return; }
    const r = await agir("ajouterCandidatureRH", { ...f, cv }, "Candidature enregistrée");
    setEnvoi(false); if (r) onClose();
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
        <Champ label="Téléphone"><input inputMode="numeric" className={classeChamp} value={f.telephone} onChange={(e) => setF({ ...f, telephone: e.target.value })} placeholder="10 chiffres" /></Champ>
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
