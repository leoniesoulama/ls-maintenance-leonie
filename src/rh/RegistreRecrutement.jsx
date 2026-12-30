// =============================================================
// Registre des entretiens et des tests (Mme SOULAMA, 30/12/2026) : tous les entretiens et tests effectués, avec les noms
// et prénoms, le n° de CNI et les dates ; rempli par Mme KOUMA OUMOU et Mme YTE FATIMAH KPILE (et toute la RH).
// Une ligne ouvre la fiche de la personne (Recrutement > Candidats). Logique : functions/shared/rh/registre.js.
// =============================================================
import React, { useMemo, useState } from "react";
import { ClipboardList, Plus, Users, MessagesSquare, PenLine, Star, Contact as IdCard } from "lucide-react";
import Select from "../Select";
import Tableau from "../Tableau";
import BoutonsExport from "../ExportRapport";
import { Champ, Fenetre, classeChamp } from "../caisse/ui";
import { Recherche, Tuile } from "../hse/habillageHse";
import { appeler, messageErreur } from "../session";
import {
  registreRecrutement, filtrerRegistre, chiffresRegistre, texteEtatRegistre, lignesExportRegistre, FILTRES_REGISTRE,
} from "../../functions/shared/rh/registre.js";
import { normaliserCni, cniValide, MESSAGE_CNI, posteOuvert } from "../../functions/shared/rh/recrutement.js";

const dateCourte = (j) => (j ? String(j).split("-").reverse().join("/") : "");
const aujourdhui = () => new Date().toISOString().slice(0, 10);
const couleur = (l) => (l.note !== null && l.note !== undefined ? (l.note >= 70 ? "bg-emerald-100 text-emerald-800" : l.note >= 50 ? "bg-sky-100 text-sky-800" : "bg-red-100 text-red-700")
  : l.etat === "a_corriger" ? "bg-orange-100 text-orange-800" : "bg-amber-100 text-amber-900");

export default function RegistreRecrutement({ donnees, onOuvrir, onFait, onToast }) {
  const [q, setQ] = useState("");
  const [filtre, setFiltre] = useState("tous");
  const [du, setDu] = useState("");
  const [au, setAu] = useState("");
  const [fenetre, setFenetre] = useState(null);
  const tout = useMemo(() => registreRecrutement({ candidatures: donnees.candidatures || [], entretiens: donnees.entretiens || [], passages: donnees.passagesACorriger || [] }), [donnees]);
  const lignes = useMemo(() => filtrerRegistre(tout, { q, filtre, du, au }), [tout, q, filtre, du, au]);
  const ch = chiffresRegistre(lignes);
  const nom = `Registre-entretiens-tests-${aujourdhui()}`;

  return (
    <div className="space-y-3">
      <button onClick={() => setFenetre({ sorte: "saisie" })} className="w-full py-3 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-bold flex items-center justify-center gap-2 shadow">
        <Plus className="w-4 h-4" /> Enregistrer un entretien ou un test effectué
      </button>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Tuile libelle="Personnes" valeur={ch.personnes} Icone={Users} />
        <Tuile libelle="Entretiens" valeur={ch.entretiens} Icone={MessagesSquare} teinte="violet" actif={filtre === "entretien"} onClick={() => setFiltre(filtre === "entretien" ? "tous" : "entretien")} />
        <Tuile libelle="Tests" valeur={ch.tests} Icone={ClipboardList} teinte="vert" actif={filtre === "test"} onClick={() => setFiltre(filtre === "test" ? "tous" : "test")} />
        <Tuile libelle="Note à mettre" valeur={ch.aNoter} Icone={Star} teinte="orange" actif={filtre === "a_noter"} onClick={() => setFiltre(filtre === "a_noter" ? "tous" : "a_noter")} />
      </div>
      <Recherche value={q} onChange={setQ} placeholder="Nom, prénoms, n° de CNI ou téléphone…" />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <Select value={filtre} onChange={(e) => setFiltre(e.target.value)} aria-label="Afficher">
          {Object.entries(FILTRES_REGISTRE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
        <label className="flex items-center gap-2 text-sm font-bold text-slate-600">Du<input type="date" max={au || aujourdhui()} className={classeChamp} value={du} onChange={(e) => setDu(e.target.value)} /></label>
        <label className="flex items-center gap-2 text-sm font-bold text-slate-600">Au<input type="date" min={du || undefined} max={aujourdhui()} className={classeChamp} value={au} onChange={(e) => setAu(e.target.value)} /></label>
      </div>
      <p className="text-xs text-slate-500">{lignes.length} entretien(s) et test(s) affiché(s){du || au ? ` du ${dateCourte(du) || "début"} au ${dateCourte(au) || "aujourd'hui"}` : ""}. Toucher une ligne ouvre la fiche de la personne.</p>
      <Tableau lignes={lignes} largeurMin={820} vide="Aucun entretien ni test enregistré : « Enregistrer un entretien ou un test effectué »."
        onLigne={(l) => l.candidatureId && onOuvrir(l.candidatureId)} colonnes={[
          { titre: "Date", rendu: (l) => <span className="font-chiffres whitespace-nowrap">{dateCourte(l.date)}</span> },
          { titre: "Nom et prénoms", rendu: (l) => <span className="font-bold text-[#0B1E45] mot-entier">{l.nom}</span> },
          { titre: "N° de CNI", rendu: (l) => <span className="font-mono">{l.cni || "—"}</span> },
          { titre: "Téléphone", rendu: (l) => l.telephone
            ? <a href={`tel:${l.telephone}`} onClick={(e) => e.stopPropagation()} className="font-chiffres whitespace-nowrap text-ls-blue-700 hover:underline">{telLisible(l.telephone)}</a>
            : <span className="text-[11px] font-bold text-orange-600 whitespace-nowrap">À compléter</span> },
          { titre: "Entretien / test", rendu: (l) => <span className="mot-entier">{l.type}{l.intitule ? <span className="block text-[11px] text-slate-500">{l.intitule}</span> : null}</span> },
          { titre: "Poste", rendu: (l) => <span className="mot-entier text-slate-600">{[l.poste, l.site].filter(Boolean).join(" · ") || "—"}</span> },
          { titre: "Note", classe: "text-right", rendu: (l) => (
            <span className="inline-flex flex-col items-end gap-1">
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-black whitespace-nowrap ${couleur(l)}`}>{texteEtatRegistre(l)}</span>
              {l.etat === "a_noter" && l.evaluationId && (
                <button onClick={(e) => { e.stopPropagation(); setFenetre({ sorte: "note", l }); }} className="text-[11px] font-bold text-ls-blue-700 hover:underline">Mettre la note</button>
              )}
            </span>
          ) },
        ]} />
      <BoutonsExport nom={nom} lignes={() => lignesExportRegistre(lignes, { du, au, filtre })} rubrique="RESSOURCES HUMAINES" onToast={onToast} whatsapp={false} />
      {fenetre?.sorte === "saisie" && <FenetreSaisie donnees={donnees} onClose={() => setFenetre(null)} onFait={onFait} onToast={onToast} />}
      {fenetre?.sorte === "note" && <FenetreNote l={fenetre.l} appreciations={donnees.appreciations || {}} onClose={() => setFenetre(null)} onFait={onFait} onToast={onToast} />}
    </div>
  );
}

const telLisible = (t) => { const c = String(t || "").replace(/\D/g, ""); return c.length === 10 ? c.replace(/(\d{2})(?=\d)/g, "$1 ") : c; };

function FenetreSaisie({ donnees, onClose, onFait, onToast }) {
  const types = donnees.typesEvaluation || {};
  const appreciations = donnees.appreciations || {};
  const postes = (donnees.postes || []).filter(posteOuvert);
  const [f, setF] = useState({ nom: "", cni: "", telephone: "", posteId: "", poste: "", type: "entretien", intitule: "", date: aujourdhui(), note: "", appreciation: "", commentaire: "" });
  const [envoi, setEnvoi] = useState(false);
  const cni = normaliserCni(f.cni);
  const connue = cniValide(cni) ? (donnees.candidatures || []).find((c) => c.cni === cni) : null;
  const v = Number(String(f.note).replace(",", "."));
  const noteFausse = String(f.note).trim() !== "" && (!Number.isFinite(v) || v < 0 || v > 100);
  const telChiffres = f.telephone.replace(/\D/g, "");
  const telFaux = !!f.telephone && telChiffres.length !== 10;
  // Téléphone obligatoire, sauf s'il est déjà sur la fiche de la même CNI
  const telOk = telChiffres.length === 10 || (!f.telephone && !!connue?.telephone);
  const ok = f.nom.trim().length >= 3 && cniValide(cni) && f.type && f.date && !noteFausse && telOk;
  const valider = async () => {
    setEnvoi(true);
    try {
      const r = await appeler("enregistrerRegistreRH", { ...f, sur: "100" });
      onToast?.(r.nouvelle ? "Enregistré. La personne a été ajoutée aux candidats." : `Enregistré sur la fiche de ${r.nom} (même n° de CNI).`);
      await onFait?.();
      onClose();
    } catch (e) { onToast?.(messageErreur(e), "err"); }
    setEnvoi(false);
  };
  return (
    <Fenetre titre="Entretien ou test effectué" Icone={ClipboardList} onClose={onClose}>
      <div className="space-y-3">
        <Champ label="Nom et prénoms" requis><input className={classeChamp} value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} placeholder="Tels qu'écrits sur la CNI" /></Champ>
        <Champ label="N° de CNI (ou de la pièce d'identité)" requis Icone={IdCard}>
          <input className={`${classeChamp} font-mono uppercase ${f.cni && !cniValide(cni) ? "border-red-400" : ""}`} value={f.cni} onChange={(e) => setF({ ...f, cni: e.target.value })} autoComplete="off" />
        </Champ>
        {f.cni && !cniValide(cni) && <p className="text-xs text-red-700 font-bold">{MESSAGE_CNI}</p>}
        {connue && <p className="text-xs rounded-xl bg-sky-50 border border-sky-200 text-sky-900 p-2">Déjà connue : {connue.nom} ({connue.poste}). L'entretien ou le test sera ajouté à sa fiche.</p>}
        <Champ label="Numéro de téléphone du candidat" requis={!connue?.telephone}>
          <input type="tel" inputMode="numeric" className={`${classeChamp} font-chiffres ${telFaux ? "border-red-400" : ""}`} value={f.telephone} onChange={(e) => setF({ ...f, telephone: e.target.value })}
            placeholder={connue?.telephone ? `Déjà sur la fiche : ${telLisible(connue.telephone)}` : "10 chiffres, ex. 07 00 00 00 00"} />
        </Champ>
        {telFaux && <p className="text-xs text-red-700 font-bold">Le numéro doit avoir 10 chiffres.</p>}
        {connue?.telephone && !f.telephone && <p className="text-xs text-slate-500">Laissez vide pour garder le numéro de la fiche, ou écrivez le nouveau numéro.</p>}
        {!connue && (
          <Champ label="Poste visé (facultatif)">
            <Select value={f.posteId} onChange={(e) => setF({ ...f, posteId: e.target.value })} aria-label="Poste visé">
              <option value="">— Aucun poste ouvert / à écrire —</option>
              {postes.map((p) => <option key={p.id} value={p.id}>{p.intitule} — {p.site || p.service}</option>)}
            </Select>
          </Champ>
        )}
        {!connue && !f.posteId && <Champ label="Poste (si pas dans la liste)"><input className={classeChamp} value={f.poste} onChange={(e) => setF({ ...f, poste: e.target.value })} placeholder="Ex. Chauffeur poids lourd" /></Champ>}
        <Champ label="Entretien ou test" requis>
          <Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} aria-label="Entretien ou test">
            {Object.entries(types).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </Champ>
        <Champ label="Intitulé (facultatif)"><input className={classeChamp} value={f.intitule} onChange={(e) => setF({ ...f, intitule: e.target.value })} placeholder="Ex. Test de conduite, code de la route" /></Champ>
        <Champ label="Date" requis><input type="date" max={aujourdhui()} className={classeChamp} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Champ>
        <Champ label="Note sur 100 (facultatif : peut être mise plus tard)">
          <input inputMode="decimal" className={`${classeChamp} ${noteFausse ? "border-red-400" : ""}`} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Ex. 72" />
        </Champ>
        {noteFausse && <p className="text-xs text-red-700 font-bold">La note doit être entre 0 et 100.</p>}
        <Champ label="Appréciation (facultatif)">
          <Select value={f.appreciation} onChange={(e) => setF({ ...f, appreciation: e.target.value })} aria-label="Appréciation">
            <option value="">— Aucune —</option>
            {Object.entries(appreciations).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </Champ>
        <Champ label="Commentaire (facultatif)"><textarea rows={2} className={classeChamp} value={f.commentaire} onChange={(e) => setF({ ...f, commentaire: e.target.value })} /></Champ>
        <button disabled={!ok || envoi} onClick={valider} className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-bold disabled:from-slate-300 disabled:to-slate-300">{envoi ? "Enregistrement…" : "Enregistrer"}</button>
      </div>
    </Fenetre>
  );
}

function FenetreNote({ l, appreciations, onClose, onFait, onToast }) {
  const [f, setF] = useState({ note: "", appreciation: "" });
  const [envoi, setEnvoi] = useState(false);
  const v = Number(String(f.note).replace(",", "."));
  const ok = String(f.note).trim() !== "" && Number.isFinite(v) && v >= 0 && v <= 100;
  const valider = async () => {
    setEnvoi(true);
    try { await appeler("completerNoteRH", { id: l.candidatureId, evaluationId: l.evaluationId, ...f }); onToast?.("Note enregistrée"); await onFait?.(); onClose(); }
    catch (e) { onToast?.(messageErreur(e), "err"); }
    setEnvoi(false);
  };
  return (
    <Fenetre titre={`Note de ${l.nom}`} sous={`${l.type} du ${dateCourte(l.date)}`} Icone={PenLine} onClose={onClose}>
      <div className="space-y-3">
        <Champ label="Note sur 100" requis><input inputMode="decimal" className={classeChamp} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Ex. 72" /></Champ>
        <Champ label="Appréciation (facultatif)">
          <Select value={f.appreciation} onChange={(e) => setF({ ...f, appreciation: e.target.value })} aria-label="Appréciation">
            <option value="">— Aucune —</option>
            {Object.entries(appreciations).map(([k, a]) => <option key={k} value={k}>{a}</option>)}
          </Select>
        </Champ>
        <button disabled={!ok || envoi} onClick={valider} className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 text-white font-bold disabled:from-slate-300 disabled:to-slate-300">{envoi ? "Enregistrement…" : "Enregistrer la note"}</button>
      </div>
    </Fenetre>
  );
}
