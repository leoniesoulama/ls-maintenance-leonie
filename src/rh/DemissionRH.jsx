// Démission et préavis (31/12/2026) : carte de la fiche salarié, liste des départs en cours, certificats médicaux reçus
import React, { useEffect, useState } from "react";
import { DoorOpen, Loader2, CheckSquare, Square, CalendarClock, FileHeart, Ban } from "lucide-react";
import { Carte, Champ, Fenetre, classeChamp, formatDateHeure } from "../caisse/ui";
import { ChoixBoutons } from "../hse/habillageHse";
import { commandeRH } from "./rh-service";
import { commandePointage } from "../pointage/pointage-service";
import { CertificatMaladie } from "../pointage/DisciplinePointage";
import {
  OPTIONS_DEMISSION, LISTE_SORTIE, finPreavis, preavisParDefaut, controlerDemission, etatDemission, avancementSortie,
} from "../../functions/shared/rh/demissions.js";

const aujourdhui = () => new Date().toISOString().slice(0, 10);
const dateFr = (d) => String(d || "").split("-").reverse().join("/");
const messageErreur = (e) => e?.message || "Erreur";

/** Carte « Démission » de la fiche salarié */
export function BlocDemission({ s, onToast }) {
  const [ouvert, setOuvert] = useState(false);
  const [annuler, setAnnuler] = useState(false);
  const d = s.demission && s.demission.statut !== "annulee" ? s.demission : null;
  const jour = aujourdhui();
  if (s.statut === "sorti" && !d) return null;
  if (!d) {
    return (
      <>
        <button onClick={() => setOuvert(true)} className="w-full py-2.5 rounded-2xl border-2 border-dashed border-red-200 bg-white text-red-700 font-bold text-sm flex items-center justify-center gap-2">
          <DoorOpen className="w-4 h-4" />Enregistrer une démission
        </button>
        {ouvert && <FenetreDemission s={s} onToast={onToast} onClose={() => setOuvert(false)} />}
      </>
    );
  }
  const etat = etatDemission(d, jour);
  const av = avancementSortie(d.liste || {});
  const cocher = async (k, fait) => {
    try { await commandeRH("cocherSortieRH", { matricule: s.matricule, item: k, fait }); } catch (e) { onToast(messageErreur(e), "err"); }
  };
  return (
    <Carte titre={`Démission : ${d.statut === "terminee" ? "contrat terminé" : etat?.texte || ""}`} Icone={DoorOpen} classe="text-red-700 bg-red-50">
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-xl bg-white border border-slate-200 p-2"><span className="block text-slate-500">Reçue le</span><b>{dateFr(d.recueLe)}</b></div>
        <div className="rounded-xl bg-white border border-slate-200 p-2"><span className="block text-slate-500">Fin du contrat</span><b className="text-red-700">{dateFr(d.dateFin)}</b></div>
        <div className="rounded-xl bg-white border border-slate-200 p-2 col-span-2"><span className="block text-slate-500">Option retenue</span><b>{OPTIONS_DEMISSION[d.option]}</b> · préavis de {d.preavisMois} mois (jusqu'au {dateFr(finPreavis(d.recueLe, d.preavisMois))})</div>
      </div>
      {d.statut === "en_cours" && (
        <p className="text-xs rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-amber-900 flex items-start gap-2"><CalendarClock className="w-4 h-4 shrink-0" />
          {etat?.droitsRetires ? "Ses droits de validation sont retirés." : `Ses droits de validation seront retirés le ${dateFr(new Date(Date.parse(`${d.dateFin}T12:00:00Z`) - 86400000).toISOString().slice(0, 10))}.`} La sortie de l'entreprise se fera d'office le lendemain du {dateFr(d.dateFin)}.
        </p>
      )}
      <div>
        <p className="text-xs font-bold text-slate-700 mb-1">Liste de sortie : {av.faits} / {av.total}</p>
        <ul className="space-y-1">
          {LISTE_SORTIE.map((x) => {
            const f = d.liste?.[x.k];
            return (
              <li key={x.k}>
                <button disabled={d.statut !== "en_cours"} onClick={() => cocher(x.k, !f?.fait)} className="w-full text-left flex items-start gap-2 text-xs rounded-lg px-2 py-1.5 hover:bg-white">
                  {f?.fait ? <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" /> : <Square className="w-4 h-4 text-slate-400 shrink-0" />}
                  <span className="min-w-0">{x.libelle}{x.facultatif ? <span className="text-slate-400"> (si confié)</span> : ""}{f?.fait && <span className="block text-[10px] text-slate-500">{f.par?.nom}, {formatDateHeure(f.at)}</span>}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {d.statut === "en_cours" && (
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => setOuvert(true)} className="py-2 rounded-xl border-2 border-slate-300 bg-white font-bold text-xs text-slate-700">Modifier</button>
          <button onClick={() => setAnnuler(true)} className="py-2 rounded-xl border-2 border-red-200 bg-white font-bold text-xs text-red-700 flex items-center justify-center gap-1"><Ban className="w-3.5 h-3.5" />Annuler</button>
        </div>
      )}
      {ouvert && <FenetreDemission s={s} initial={d} onToast={onToast} onClose={() => setOuvert(false)} />}
      {annuler && <FenetreAnnulation s={s} onToast={onToast} onClose={() => setAnnuler(false)} />}
    </Carte>
  );
}

function FenetreDemission({ s, initial = null, onToast, onClose }) {
  const mois = initial?.preavisMois || preavisParDefaut(s.groupe, s.poste);
  const [v, setV] = useState({
    recueLe: initial?.recueLe || aujourdhui(), dateDemandee: initial?.dateDemandee || "", option: initial?.option || "", preavisMois: mois,
    dateFin: initial?.dateFin || "", note: initial?.note || "", motif: "",
  });
  const [envoi, setEnvoi] = useState(false);
  const fin = finPreavis(v.recueLe, v.preavisMois);
  const choisirOption = (o) => setV({ ...v, option: o, dateFin: o === "complet" ? fin : v.dateDemandee && v.dateDemandee <= fin ? v.dateDemandee : v.dateFin });
  const d = { ...v, preavisMois: Number(v.preavisMois) || 0 };
  const erreur = controlerDemission(d, { aujourdhui: aujourdhui() });
  const envoyer = async () => {
    setEnvoi(true);
    try { await commandeRH("enregistrerDemissionRH", { matricule: s.matricule, ...d }); onToast("✅ Démission enregistrée : la Direction est prévenue."); onClose(); } catch (e) { onToast(messageErreur(e), "err"); setEnvoi(false); }
  };
  return (
    <Fenetre titre={initial ? "Modifier la démission" : "Enregistrer une démission"} Icone={DoorOpen} sous={`${s.nom} · ${s.matricule}`} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-xs text-slate-600">Répondez au salarié par écrit dans les 5 jours (lettre type), et faites-lui signer « lu et approuvé ». La date de fin enregistrée ici devient définitive.</p>
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Démission reçue le"><input type="date" max={aujourdhui()} className={classeChamp} value={v.recueLe} onChange={(e) => setV({ ...v, recueLe: e.target.value, dateFin: v.option === "complet" ? finPreavis(e.target.value, v.preavisMois) : v.dateFin })} /></Champ>
          <Champ label="Préavis du contrat (mois)"><input type="number" min="1" max="6" className={classeChamp} value={v.preavisMois} onChange={(e) => setV({ ...v, preavisMois: e.target.value, dateFin: v.option === "complet" ? finPreavis(v.recueLe, e.target.value) : v.dateFin })} /></Champ>
        </div>
        <Champ label="Date de départ demandée par le salarié (facultatif)"><input type="date" className={classeChamp} value={v.dateDemandee} onChange={(e) => setV({ ...v, dateDemandee: e.target.value })} /></Champ>
        <p className="text-xs rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">Fin du préavis complet : <b>{fin ? dateFr(fin) : "—"}</b></p>
        <span className="block text-xs font-bold text-slate-700">Option retenue par l'entreprise</span>
        <ChoixBoutons value={v.option} onChange={choisirOption} colonnes={1} options={Object.entries(OPTIONS_DEMISSION)} />
        <Champ label="Fin du contrat (définitive)"><input type="date" className={classeChamp} value={v.dateFin} disabled={v.option === "complet"} onChange={(e) => setV({ ...v, dateFin: e.target.value })} /></Champ>
        <Champ label="Note (facultatif)"><textarea rows={2} className={classeChamp} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></Champ>
        {initial && <Champ label="Motif de la modification"><input className={classeChamp} value={v.motif} onChange={(e) => setV({ ...v, motif: e.target.value })} /></Champ>}
        {erreur && v.option && <p className="text-xs font-bold text-red-700">{erreur}</p>}
        <button disabled={envoi || !!erreur || (initial && v.motif.trim().length < 4)} onClick={envoyer} className="w-full py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white font-bold text-sm disabled:from-slate-300 disabled:to-slate-300 flex items-center justify-center gap-2">
          {envoi && <Loader2 className="w-4 h-4 animate-spin" />}Enregistrer
        </button>
      </div>
    </Fenetre>
  );
}

function FenetreAnnulation({ s, onToast, onClose }) {
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const envoyer = async () => {
    setEnvoi(true);
    try { await commandeRH("annulerDemissionRH", { matricule: s.matricule, motif }); onToast("Démission annulée."); onClose(); } catch (e) { onToast(messageErreur(e), "err"); setEnvoi(false); }
  };
  return (
    <Fenetre titre="Annuler la démission" sous={s.nom} onClose={onClose}>
      <div className="space-y-3">
        <Champ label="Motif (démission retirée, erreur…)"><textarea rows={2} className={classeChamp} value={motif} onChange={(e) => setMotif(e.target.value)} /></Champ>
        <button disabled={envoi || motif.trim().length < 4} onClick={envoyer} className="w-full py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white font-bold text-sm disabled:from-slate-300 disabled:to-slate-300">Annuler la démission</button>
      </div>
    </Fenetre>
  );
}

/** Liste des départs en cours (en tête des dossiers RH) */
export function DepartsEnCours({ onOuvrir }) {
  const [d, setD] = useState(null);
  useEffect(() => { commandeRH("listerDemissionsRH", {}).then(setD).catch(() => setD({ demissions: [] })); }, []);
  const liste = (d?.demissions || []).filter((x) => x.demission.statut === "en_cours");
  if (!liste.length) return null;
  return (
    <Carte titre={`Départs en cours (${liste.length})`} Icone={DoorOpen} classe="text-red-700 bg-red-50">
      <ul className="space-y-1.5">
        {liste.map((x) => {
          const av = avancementSortie(x.demission.liste || {});
          return (
            <li key={x.matricule}>
              <button onClick={() => onOuvrir(x.matricule)} className="w-full text-left rounded-xl border border-red-200 bg-white px-3 py-2 text-xs flex items-center justify-between gap-2">
                <span className="min-w-0 mot-entier"><b>{x.nom}</b> · {x.poste} · fin le {dateFr(x.demission.dateFin)}</span>
                <span className="shrink-0 font-bold text-red-700">{x.etat?.texte} · {av.faits}/{av.total}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Carte>
  );
}

/** Certificats médicaux reçus (60 derniers jours) et dépôt pour une personne */
export function CertificatsMedicaux({ onToast }) {
  const [d, setD] = useState(null);
  const [pour, setPour] = useState("");
  const [ouvert, setOuvert] = useState(false);
  const charger = () => commandePointage("listerCertificats", {}).then(setD).catch(() => setD({ certificats: [] }));
  useEffect(() => { charger(); }, []);
  if (!d) return null;
  return (
    <Carte titre={`Certificats médicaux reçus (${(d.certificats || []).length})`} Icone={FileHeart}>
      {(d.certificats || []).length ? (
        <ul className="space-y-1.5 max-h-72 overflow-auto">
          {d.certificats.map((c) => (
            <li key={c.id} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs flex items-center justify-between gap-2">
              <span className="min-w-0 mot-entier"><b>{c.nom}</b> · du {dateFr(c.du)} au {dateFr(c.au)}{c.medecin ? ` · ${c.medecin}` : ""} <span className="text-slate-500">(reçu le {formatDateHeure(c.at)})</span></span>
              {c.photo?.url && <a href={c.photo.url} target="_blank" rel="noreferrer" className="shrink-0 font-bold text-ls-blue-700 underline">Voir</a>}
            </li>
          ))}
        </ul>
      ) : <p className="text-xs text-slate-500">Aucun certificat sur les 60 derniers jours.</p>}
      {d.rh && (
        <div className="flex gap-2 items-end">
          <Champ label="Joindre pour une personne (nom)"><input className={classeChamp} value={pour} onChange={(e) => setPour(e.target.value)} placeholder="Nom et prénoms" /></Champ>
          <button disabled={pour.trim().length < 3} onClick={() => setOuvert(true)} className="shrink-0 px-3 py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold text-xs disabled:from-slate-300 disabled:to-slate-300">Joindre</button>
        </div>
      )}
      {ouvert && <CertificatMaladie forcer nom={pour.trim()} onToast={onToast} onFini={() => { setOuvert(false); setPour(""); charger(); }} />}
    </Carte>
  );
}
