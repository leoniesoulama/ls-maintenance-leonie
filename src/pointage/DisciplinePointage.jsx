// Règles du 31/12/2026 côté écran : certificat médical, ordres de mission, étiquettes (retard, ordre, certificat)
import React, { useEffect, useMemo, useState } from "react";
import { FileHeart, Briefcase, Clock, Loader2, Plus, X, CheckCircle2, AlertTriangle } from "lucide-react";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import Select from "../Select";
import BoutonsPhoto from "./BoutonsPhoto";
import { commandePointage, envoyerPhotoPointage } from "./pointage-service";
import { compresserImage, suivrePersonnel } from "../caisse/caisse-service";
import { texteRetard, MESSAGE_CERTIFICAT } from "../../functions/shared/pointage/discipline.js";
import { horloge } from "../../functions/shared/pointage/index.js";

const dateFr = (d) => String(d || "").split("-").reverse().join("/");
const ajouterJours = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** Étiquettes d'une journée : retard au siège, ordre de mission, certificat médical */
export function EtiquettesDiscipline({ j }) {
  if (!j) return null;
  const malade = j.situation === "malade" && j.etat !== "retournee";
  return (
    <>
      {j.retard > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 text-orange-800 px-2 py-0.5 text-[11px] font-bold"><Clock className="w-3 h-3" />{texteRetard(j.retard)}</span>}
      {j.ordreMission && <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 text-indigo-800 px-2 py-0.5 text-[11px] font-bold"><Briefcase className="w-3 h-3" />Ordre {j.ordreMission.numero}{j.ordreMission.par ? ` (${j.ordreMission.par})` : ""}</span>}
      {malade && (j.certificat
        ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[11px] font-bold"><CheckCircle2 className="w-3 h-3" />Certificat reçu</span>
        : <span className="inline-flex items-center gap-1 rounded-full bg-red-100 text-red-800 px-2 py-0.5 text-[11px] font-bold"><AlertTriangle className="w-3 h-3" />Certificat attendu</span>)}
    </>
  );
}

/** Journées « Malade » des 10 derniers jours sans certificat */
export function joursSansCertificat(jours = []) {
  const depuis = ajouterJours(horloge().date, -10);
  return (jours || []).filter((j) => j.situation === "malade" && j.etat !== "retournee" && !j.certificat && j.date >= depuis).sort((a, b) => a.date.localeCompare(b.date));
}

/** Carte « Certificat médical à joindre » (Ma journée), ou fenêtre pour la RH (`nom` d'une autre personne) */
export function CertificatMaladie({ jours = [], onToast, nom = "", forcer = false, onFini = null }) {
  const manquants = useMemo(() => joursSansCertificat(jours), [jours]);
  const [ouvert, setOuvert] = useState(forcer);
  if (!forcer && !manquants.length) return null;
  const du = manquants[0]?.date || horloge().date;
  const au = manquants[manquants.length - 1]?.date || du;
  return (
    <>
      {!forcer && (
        <div className="rounded-2xl border-2 border-red-300 bg-red-50 p-3 space-y-2">
          <p className="flex items-start gap-2 text-sm font-bold text-red-900"><FileHeart className="w-5 h-5 shrink-0" />Certificat médical à joindre</p>
          <p className="text-xs text-red-900">Vous avez pointé « Malade » le {manquants.map((j) => dateFr(j.date)).join(", ")}. {MESSAGE_CERTIFICAT} Pendant un arrêt maladie, vous ne pouvez rien valider.</p>
          <button onClick={() => setOuvert(true)} className="w-full py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white font-bold text-sm">Joindre mon certificat</button>
        </div>
      )}
      {ouvert && <FenetreCertificat nom={nom} duDefaut={du} auDefaut={au} onToast={onToast} onClose={() => { setOuvert(false); onFini?.(); }} />}
    </>
  );
}

function FenetreCertificat({ nom = "", duDefaut, auDefaut, onToast, onClose }) {
  const [v, setV] = useState({ du: duDefaut, au: auDefaut, medecin: "", note: "" });
  const [photo, setPhoto] = useState(null);
  const [apercu, setApercu] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const choisir = async (file) => {
    if (!file) return;
    try { const b = await compresserImage(file, 1800, 0.82); setPhoto(b); setApercu(URL.createObjectURL(b)); } catch { onToast?.("Photo illisible", "err"); }
  };
  const envoyer = async () => {
    if (!photo) { onToast?.("Prenez en photo le certificat médical.", "err"); return; }
    setEnvoi(true);
    try {
      const p = await envoyerPhotoPointage(photo);
      const r = await commandePointage("joindreCertificatMaladie", { ...v, ...(nom ? { nom } : {}), photo: p });
      onToast?.(`Certificat envoyé à la RH${r.jours ? ` (${r.jours} journée(s) couvertes)` : ""}. Remettez l'original à votre retour.`);
      onClose();
    } catch (e) { onToast?.(e.message, "err"); setEnvoi(false); }
  };
  return (
    <Fenetre titre={nom ? `Certificat médical de ${nom}` : "Joindre mon certificat médical"} Icone={FileHeart} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-xs text-slate-600">Recopiez les dates de l'arrêt écrites sur le certificat. Seuls ces jours sont justifiés.</p>
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Arrêt du"><input type="date" className={classeChamp} value={v.du} onChange={(e) => setV({ ...v, du: e.target.value })} /></Champ>
          <Champ label="Au (inclus)"><input type="date" className={classeChamp} value={v.au} onChange={(e) => setV({ ...v, au: e.target.value })} /></Champ>
        </div>
        <Champ label="Médecin ou centre médical (facultatif)"><input className={classeChamp} value={v.medecin} onChange={(e) => setV({ ...v, medecin: e.target.value })} /></Champ>
        <span className="block text-xs font-bold text-slate-600">Photo du certificat<span className="text-red-600"> *</span></span>
        <BoutonsPhoto photo={photo} galerie={false} onChoix={choisir} avis="" />
        {apercu && <img src={apercu} alt="" className="w-full max-h-64 object-contain rounded-lg bg-slate-100" />}
        <button disabled={envoi} onClick={envoyer} className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold text-sm disabled:from-slate-300 disabled:to-slate-300 flex items-center justify-center gap-2">
          {envoi && <Loader2 className="w-4 h-4 animate-spin" />}Envoyer le certificat
        </button>
      </div>
    </Fenetre>
  );
}

/** Ordres de mission : les miens, et pour un responsable « Donner un ordre de mission » */
export function OrdresMission({ onToast, personnes = [] }) {
  const [d, setD] = useState(null);
  const [ouvert, setOuvert] = useState(false);
  const [annulerOrdre, setAnnulerOrdre] = useState(null);
  const charger = () => commandePointage("listerOrdresMission", {}).then(setD).catch(() => setD({ peut: false, ordres: [], miens: [] }));
  useEffect(() => { charger(); }, []);
  if (!d) return null;
  const aujourdhui = horloge().date;
  const miens = (d.miens || []).filter((o) => !o.annule && o.au >= aujourdhui);
  if (!d.peut && !miens.length) return null;
  const annuler = (o) => setAnnulerOrdre(o);
  return (
    <Carte titre="Ordres de mission" Icone={Briefcase}>
      {miens.length > 0 && (
        <ul className="space-y-1.5">
          {miens.map((o) => (
            <li key={o.id} className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
              <b>{o.numero}</b> · du {dateFr(o.du)}{o.au !== o.du ? ` au ${dateFr(o.au)}` : ""} · {o.lieu} : {o.objet} <span className="text-indigo-700">(donné par {o.par?.nom})</span>
            </li>
          ))}
        </ul>
      )}
      {d.peut && (
        <>
          <p className="text-xs text-slate-600">Au siège, « Mission » et « Mixte » ne sont acceptés au pointage qu'avec un ordre enregistré ici avant le pointage.</p>
          <button onClick={() => setOuvert(true)} className="w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-700 to-indigo-500 text-white font-bold text-sm flex items-center justify-center gap-2"><Plus className="w-4 h-4" />Donner un ordre de mission</button>
          {(d.ordres || []).filter((o) => !o.annule && o.au >= aujourdhui).length > 0 && (
            <ul className="space-y-1.5">
              {(d.ordres || []).filter((o) => !o.annule && o.au >= aujourdhui).slice(0, 15).map((o) => (
                <li key={o.id} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs flex items-start justify-between gap-2">
                  <span className="min-w-0 mot-entier"><b>{o.numero}</b> · {o.nom} · {dateFr(o.du)}{o.au !== o.du ? ` → ${dateFr(o.au)}` : ""} · {o.lieu}</span>
                  <button onClick={() => annuler(o)} className="shrink-0 text-red-700 font-bold flex items-center gap-1"><X className="w-3 h-3" />Annuler</button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {ouvert && <FenetreOrdre personnes={personnes} onToast={onToast} onClose={(ok) => { setOuvert(false); if (ok) charger(); }} />}
      {annulerOrdre && <FenetreAnnulerOrdre o={annulerOrdre} onToast={onToast} onClose={(ok) => { setAnnulerOrdre(null); if (ok) charger(); }} />}
    </Carte>
  );
}

function FenetreOrdre({ personnes: donnees = [], onToast, onClose }) {
  const aujourdhui = horloge().date;
  const [liste, setListe] = useState(null);
  useEffect(() => suivrePersonnel((d) => setListe(Array.isArray(d?.personnel) ? d.personnel : [])), []);
  const personnes = donnees.length ? donnees : liste || [];
  const [v, setV] = useState({ nom: "", du: aujourdhui, au: aujourdhui, lieu: "", objet: "", vehicule: "" });
  const [envoi, setEnvoi] = useState(false);
  const envoyer = async () => {
    setEnvoi(true);
    try {
      const r = await commandePointage("donnerOrdreMission", v);
      onToast?.(`Ordre ${r.numero} enregistré : la personne peut pointer « Mission » ou « Mixte ».`);
      onClose(true);
    } catch (e) { onToast?.(e.message, "err"); setEnvoi(false); }
  };
  const options = [...new Set(personnes.map((p) => p.nom).filter(Boolean))].sort();
  return (
    <Fenetre titre="Donner un ordre de mission" Icone={Briefcase} onClose={() => onClose(false)}>
      <div className="space-y-3">
        <Champ label="Personne">
          <Select value={v.nom} onChange={(e) => setV({ ...v, nom: e.target.value })} recherche aria-label="Personne">
            <option value="">— Choisir —</option>
            {options.map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        </Champ>
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Du"><input type="date" min={aujourdhui} className={classeChamp} value={v.du} onChange={(e) => setV({ ...v, du: e.target.value, au: v.au < e.target.value ? e.target.value : v.au })} /></Champ>
          <Champ label="Au (inclus)"><input type="date" min={v.du} className={classeChamp} value={v.au} onChange={(e) => setV({ ...v, au: e.target.value })} /></Champ>
        </div>
        <Champ label="Lieu"><input className={classeChamp} placeholder="Ville, quartier, site, client" value={v.lieu} onChange={(e) => setV({ ...v, lieu: e.target.value })} /></Champ>
        <Champ label="Objet de la mission"><textarea rows={2} className={classeChamp} value={v.objet} onChange={(e) => setV({ ...v, objet: e.target.value })} /></Champ>
        <Champ label="Véhicule (facultatif)"><input className={classeChamp} value={v.vehicule} onChange={(e) => setV({ ...v, vehicule: e.target.value })} /></Champ>
        <button disabled={envoi || !v.nom} onClick={envoyer} className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-700 to-indigo-500 text-white font-bold text-sm disabled:from-slate-300 disabled:to-slate-300 flex items-center justify-center gap-2">
          {envoi && <Loader2 className="w-4 h-4 animate-spin" />}Enregistrer l'ordre
        </button>
      </div>
    </Fenetre>
  );
}

function FenetreAnnulerOrdre({ o, onToast, onClose }) {
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const envoyer = async () => {
    setEnvoi(true);
    try { await commandePointage("annulerOrdreMission", { id: o.id, motif }); onToast?.(`Ordre ${o.numero} annulé.`); onClose(true); } catch (e) { onToast?.(e.message, "err"); setEnvoi(false); }
  };
  return (
    <Fenetre titre={`Annuler l'ordre ${o.numero}`} onClose={() => onClose(false)}>
      <div className="space-y-3">
        <p className="text-xs text-slate-600">{o.nom} · {o.lieu} : {o.objet}</p>
        <Champ label="Motif de l'annulation"><textarea rows={2} className={classeChamp} value={motif} onChange={(e) => setMotif(e.target.value)} /></Champ>
        <button disabled={envoi || motif.trim().length < 4} onClick={envoyer} className="w-full py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white font-bold text-sm disabled:from-slate-300 disabled:to-slate-300">Annuler l'ordre</button>
      </div>
    </Fenetre>
  );
}
