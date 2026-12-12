// =============================================================
// Module Flotte — onglet « Documents » d'un engin (Mme SOULAMA, 12/12/2026) : un dossier par sorte de document
// (carte grise, facture d'achat, visite technique, assurance, carte de transport, autres documents), un bouton pour
// ajouter un document (photo ou PDF). Logique : functions/shared/flotte/documents.js ; dépôt : flotte-service.js.
// =============================================================
import React, { useMemo, useState } from "react";
import {
  FolderOpen, Folder, FileText, Receipt, ClipboardCheck, ShieldCheck, CreditCard, Files, Plus, ExternalLink, ChevronRight,
  Upload, Trash2, Inbox, Loader2, Image as IconeImage,
} from "lucide-react";
import { Carte, Fenetre, Champ, classeChamp } from "../caisse/ui";
import { BoutonRetour } from "../habillage";
import Select from "../Select";
import { DOSSIERS_DOCUMENTS, dossierDocument, dossiersEngin, cartesGrisesDrive, peutRetirerDocument } from "../../functions/shared/flotte/documents.js";
import { envoyerDocumentEngin, ajouterDocumentEngin, retirerDocumentEngin } from "./flotte-service";
import { demanderTexte } from "../Dialogues";
import { messageErreur } from "../session";

const ICONES = { carte_grise: CreditCard, facture_achat: Receipt, vt: ClipboardCheck, assurance: ShieldCheck, carte_transport: FileText, autre: Files };
const TEINTES = {
  carte_grise: "bg-indigo-50 text-indigo-700 border-indigo-100", facture_achat: "bg-emerald-50 text-emerald-700 border-emerald-100",
  vt: "bg-sky-50 text-sky-700 border-sky-100", assurance: "bg-violet-50 text-violet-700 border-violet-100",
  carte_transport: "bg-amber-50 text-amber-800 border-amber-100", autre: "bg-slate-100 text-slate-700 border-slate-200",
};
const iso = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "—");
const jj = (t) => (t ? new Date(t).toLocaleDateString("fr-FR") : "");
const fcfa = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR")} F`;
const SOURCES = { flotte: "Ajouté dans la Flotte", saisie: "Saisie de la Maintenance", drive: "Drive" };

export const statutEcheance = (date) => {
  if (!date) return { classe: "bg-slate-100 text-slate-600", texte: "Échéance non renseignée" };
  const j = Math.round((Date.parse(date) - Date.now()) / 86400000);
  if (j < 0) return { classe: "bg-red-100 text-red-700", texte: `Expirée depuis ${-j} j` };
  if (j <= 30) return { classe: "bg-amber-100 text-amber-800", texte: `Expire dans ${j} j` };
  return { classe: "bg-emerald-100 text-emerald-800", texte: `À jour (${iso(date)})` };
};

function Vide({ children }) {
  return <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-5 text-center text-sm text-slate-500 flex flex-col items-center gap-2"><Inbox className="w-6 h-6 text-slate-300" />{children}</div>;
}

/** Fenêtre d'ajout d'un document (dossier choisi ou à choisir) */
function FenetreAjout({ engin, dossierDepart, onFerme, onAjoute }) {
  const [v, setV] = useState({ dossier: dossierDepart || "carte_grise", titre: "", dateDocument: "", echeance: "", fournisseur: "", montant: "", note: "" });
  const [fichier, setFichier] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const def = dossierDocument(v.dossier);
  const maj = (k) => (e) => setV((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const pret = !!fichier && (!def.titreObligatoire || v.titre.trim());
  const enregistrer = async () => {
    setErreur(""); setEnvoi(true);
    try {
      const f = await envoyerDocumentEngin(engin.id, fichier);
      await ajouterDocumentEngin({ immat: engin.id, ...v, ...f });
      onAjoute(`Document ajouté au dossier « ${def.label} ».`);
    } catch (e) { setErreur(messageErreur(e)); setEnvoi(false); }
  };
  return (
    <Fenetre titre="Ajouter un document" Icone={Upload} sous={`${engin.id}${engin.marque ? ` · ${engin.marque}` : ""}`} onClose={() => !envoi && onFerme()}>
      <div className="space-y-3">
        <Champ label="Dossier" requis Icone={Folder}>
          <Select value={v.dossier} onChange={maj("dossier")} recherche={false} aria-label="Dossier">
            {DOSSIERS_DOCUMENTS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </Select>
        </Champ>
        <Champ label={def.titreObligatoire ? "Nom du document" : "Nom du document (facultatif)"} requis={def.titreObligatoire}>
          <input className={classeChamp} value={v.titre} onChange={maj("titre")} maxLength={120}
            placeholder={def.titreObligatoire ? "Ex. : contrat de location, PV de réception, manuel" : def.label} />
        </Champ>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Champ label="Date du document"><input type="date" className={classeChamp} value={v.dateDocument} onChange={maj("dateDocument")} /></Champ>
          {def.echeance && <Champ label="Date d'expiration"><input type="date" className={classeChamp} value={v.echeance} onChange={maj("echeance")} /></Champ>}
        </div>
        {def.montant && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Champ label="Fournisseur (facultatif)"><input className={classeChamp} value={v.fournisseur} onChange={maj("fournisseur")} maxLength={120} /></Champ>
            <Champ label="Montant en F (facultatif)"><input inputMode="numeric" className={classeChamp} value={v.montant} onChange={maj("montant")} /></Champ>
          </div>
        )}
        <Champ label="Note (facultative)"><textarea rows={2} className={classeChamp} value={v.note} onChange={maj("note")} maxLength={500} /></Champ>
        <Champ label="Document (photo ou PDF)" requis Icone={FileText}>
          <label className={`flex items-center gap-3 rounded-2xl border-2 border-dashed px-3 py-3 cursor-pointer ${fichier ? "border-emerald-300 bg-emerald-50" : "border-slate-300 bg-white hover:border-ls-blue-300"}`}>
            <span className="w-10 h-10 rounded-xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0"><Upload className="w-5 h-5" /></span>
            <span className="min-w-0 flex-1 text-sm">
              <b className="block text-[#0B1E45] mot-entier">{fichier ? fichier.name : "Prendre une photo ou choisir un fichier"}</b>
              <span className="block text-[11px] text-slate-500">{fichier ? `${Math.round(fichier.size / 1024).toLocaleString("fr-FR")} Ko` : "Photo (appareil ou galerie) ou PDF, 10 Mo au plus"}</span>
            </span>
            <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => setFichier(e.target.files?.[0] || null)} />
          </label>
        </Champ>
        {erreur && <p className="rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm px-3 py-2">{erreur}</p>}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button type="button" onClick={onFerme} disabled={envoi} className="py-3 rounded-xl border border-slate-200 bg-white font-bold text-sm text-slate-700">Annuler</button>
          <button type="button" onClick={enregistrer} disabled={!pret || envoi}
            className="py-3 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black text-sm shadow-md inline-flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
            {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}{envoi ? "Envoi…" : "Enregistrer"}
          </button>
        </div>
      </div>
    </Fenetre>
  );
}

/** Un document d'un dossier : ouvrir, et retirer s'il a été ajouté dans la Flotte */
function LigneDocument({ el, session, onRetire }) {
  const I = el.pdf || el.source !== "flotte" ? FileText : IconeImage;
  const retirable = el.source === "flotte" && peutRetirerDocument(session, el.brut);
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 flex gap-3">
      <span className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0"><I className="w-5 h-5" /></span>
      <div className="flex-1 min-w-0 space-y-0.5">
        <b className="block text-sm text-[#0B1E45] mot-entier">{el.titre}</b>
        <p className="text-[11px] text-slate-500 mot-entier">
          {[SOURCES[el.source], el.date && `du ${iso(el.date)}`, el.echeance && `expire le ${iso(el.echeance)}`, el.par && `par ${el.par}`, el.at ? `le ${jj(el.at)}` : null].filter(Boolean).join(" · ")}
        </p>
        {(el.fournisseur || el.montant) && <p className="text-xs text-slate-700">{el.fournisseur}{el.fournisseur && el.montant ? " · " : ""}{el.montant ? <b className="font-chiffres">{fcfa(el.montant)}</b> : null}</p>}
        {el.note && <p className="text-xs text-slate-600 mot-entier">{el.note}</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          {el.url ? <a href={el.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-ls-blue-50 text-ls-blue-700 text-xs font-bold"><ExternalLink className="w-3.5 h-3.5" />Ouvrir</a>
            : <span className="text-[11px] text-slate-400">Pas de fichier joint</span>}
          {retirable && <button type="button" onClick={() => onRetire(el)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-red-50 text-red-700 text-xs font-bold"><Trash2 className="w-3.5 h-3.5" />Retirer</button>}
        </div>
      </div>
    </div>
  );
}

/**
 * Onglet Documents. `deposes` = documents ajoutés dans la Flotte (lus par le serveur), `saisies` = saisies « document »
 * de la Maintenance, `fiche` = fiche de départ (échéances, liens du Drive), `cles` = écritures de la plaque.
 */
export default function DocumentsEngin({ engin, session, peutAjouter, deposes, chargement, saisies, fiche, cles, identite, onRecharger, onToast, demo = null }) {
  const [ouvert, setOuvert] = useState(demo?.ouvert || null);
  const [ajout, setAjout] = useState(demo?.ajout || null);
  const drive = useMemo(() => cartesGrisesDrive(cles), [cles]);
  const dossiers = useMemo(() => dossiersEngin({ deposes: deposes || [], saisies, drive, docsFiche: fiche.docs || [], fiche }), [deposes, saisies, drive, fiche]);
  const d = ouvert ? dossiers.find((x) => x.id === ouvert) : null;

  const retirer = async (el) => {
    const motif = await demanderTexte(`Retirer « ${el.titre} » du dossier ? Le document reste dans l'historique.`, { titre: "Retirer le document", ok: "Retirer", min: 3, placeholder: "Motif (ex. : mauvais engin, doublon)" });
    if (!motif) return;
    try { await retirerDocumentEngin(el.id, motif); onToast?.("Document retiré."); onRecharger(); }
    catch (e) { onToast?.(messageErreur(e), "err"); }
  };

  const fenetre = ajout && (
    <FenetreAjout engin={engin} dossierDepart={ajout} onFerme={() => setAjout(null)}
      onAjoute={(m) => { setAjout(null); onToast?.(m); onRecharger(); }} />
  );

  if (d) {
    const I = ICONES[d.id] || Folder;
    const st = d.echeance ? statutEcheance(d.echeanceActuelle) : null;
    return (
      <div className="space-y-3">
        <BoutonRetour onClick={() => setOuvert(null)}>Tous les dossiers</BoutonRetour>
        <div className={`rounded-3xl border p-4 flex items-center gap-3 ${TEINTES[d.id]}`}>
          <span className="w-12 h-12 rounded-2xl bg-white/80 flex items-center justify-center shrink-0"><I className="w-6 h-6" /></span>
          <div className="min-w-0 flex-1">
            <div className="text-lg font-black text-[#0B1E45] mot-entier">{d.label}</div>
            <div className="text-xs font-bold">{d.elements.length} document{d.elements.length > 1 ? "s" : ""}</div>
          </div>
          {st && <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${st.classe}`}>{st.texte}</span>}
        </div>
        {peutAjouter && (
          <button type="button" onClick={() => setAjout(d.id)} className="w-full py-3 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black text-sm shadow-md inline-flex items-center justify-center gap-2">
            <Plus className="w-4 h-4" />Ajouter un document dans « {d.label} »
          </button>
        )}
        {chargement ? <p className="text-sm text-slate-500 text-center py-3 inline-flex items-center gap-2 w-full justify-center"><Loader2 className="w-4 h-4 animate-spin" />Chargement des documents…</p> : null}
        {!d.elements.length ? <Vide>Aucun document dans ce dossier.</Vide>
          : <div className="space-y-2">{d.elements.map((el) => <LigneDocument key={`${el.source}-${el.id}`} el={el} session={session} onRetire={retirer} />)}</div>}
        {d.elements.some((x) => x.source === "drive") && <p className="text-[11px] text-slate-500">Les fichiers du Drive s'ouvrent avec un compte qui a accès au dossier du Drive.</p>}
        {fenetre}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {identite}
      <Carte titre="Dossiers de documents" Icone={FolderOpen}>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 auto-rows-fr">
          {dossiers.map((x) => {
            const I = ICONES[x.id] || Folder;
            const st = x.echeance ? statutEcheance(x.echeanceActuelle) : null;
            return (
              <button key={x.id} type="button" onClick={() => setOuvert(x.id)}
                className="rounded-2xl border border-slate-200 bg-white p-3 text-left shadow-sm hover:border-ls-blue-200 flex flex-col gap-2">
                <span className="flex items-center justify-between gap-2">
                  <span className={`w-10 h-10 rounded-xl border flex items-center justify-center ${TEINTES[x.id]}`}><I className="w-5 h-5" /></span>
                  <ChevronRight className="w-4 h-4 text-slate-300" />
                </span>
                <b className="text-sm text-[#0B1E45] leading-tight mot-entier">{x.label}</b>
                <span className="text-[11px] text-slate-500"><span className="font-chiffres font-bold text-slate-700">{x.elements.length}</span> document{x.elements.length > 1 ? "s" : ""}</span>
                {st && <span className={`self-start px-2 py-0.5 rounded-full text-[10.5px] font-bold ${st.classe}`}>{st.texte}</span>}
              </button>
            );
          })}
        </div>
        {peutAjouter && (
          <button type="button" onClick={() => setAjout("autre")} className="w-full mt-3 py-3 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black text-sm shadow-md inline-flex items-center justify-center gap-2">
            <Plus className="w-4 h-4" />Ajouter un document
          </button>
        )}
      </Carte>
      {fenetre}
    </div>
  );
}

