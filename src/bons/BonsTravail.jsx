import React, { useEffect, useMemo, useState } from "react";
import { ouvrirPanne } from "../ouvrirPanne";
import { AlertTriangle, CheckCircle2, Clock, FileCheck2, FileWarning, Moon, Search, Send, Sun, Truck, User, XCircle, Inbox, Image as ImageIcon, Ban, UserPlus, ClipboardCheck } from "lucide-react";
import { appeler } from "../session";
import { Fenetre, Champ, TuileEtat, classeChamp, Visionneuse } from "../caisse/ui.jsx";
import { ChargementZone } from "../habillage";
import Select from "../Select";
import BoutonsPhoto from "../pointage/BoutonsPhoto";
import { envoyerPhotoBL } from "../operations/operations-service";
import { demanderTexte } from "../Dialogues";
import { libelleBon, niveauBon, texteDecompte, joursAttente, STATUTS_BON, JOURS_URGENT, JOURS_DIRECTION } from "../../functions/shared/bons/index.js";

// =============================================================
// Bons de travail attendus par le service financier (Mme SOULAMA, 13/12/2026).
// Superviseur (Pointage > Bons) : bons de ses sites, décompte, remise (n° + photo).
// Service financier (Financier > Bons) : tous les bons, confirmer la réception ou refuser.
// =============================================================
const jourFr = (d) => String(d || "").split("-").reverse().join("/");
const FILTRES = [
  ["attendu", "Attendus", AlertTriangle, "#C00000"],
  ["urgent", `${JOURS_URGENT} jours et +`, Clock, "#ED7D31"],
  ["remis", "Remis", Send, "#2F75B5"],
  ["recu", "Reçus (30 j)", CheckCircle2, "#00B050"],
];
const TEINTE = { normal: "border-l-amber-400", urgent: "border-l-orange-500", direction: "border-l-red-600" };

export default function BonsTravail({ session, onToast, finance = false, onRemplacer = null }) {
  const [donnees, setDonnees] = useState(null);
  const [filtre, setFiltre] = useState(finance ? "remis" : "attendu");
  const [site, setSite] = useState("");
  const [cherche, setCherche] = useState("");
  const [remise, setRemise] = useState(null);
  const [photo, setPhoto] = useState(null);
  const charger = () => appeler("listerBons", {}).then(setDonnees).catch((e) => { onToast?.(e.message, "err"); setDonnees({ bons: [], compte: {} }); });
  useEffect(() => { charger(); }, []);
  const now = donnees?.maintenant || Date.now();
  const bons = donnees?.bons || [];
  const sites = useMemo(() => [...new Set(bons.map((b) => b.site).filter(Boolean))].sort(), [bons]);
  const urgents = bons.filter((b) => ["urgent", "direction"].includes(niveauBon(b, now)));
  const liste = useMemo(() => bons
    // Journées non complètes (15/12/2026) : en grisé avec le motif, à la fin de la liste des bons attendus
    .filter((b) => (filtre === "urgent" ? ["urgent", "direction"].includes(niveauBon(b, now)) : b.statut === filtre || (filtre === "attendu" && b.statut === "non_produit")))
    .filter((b) => !site || b.site === site)
    .filter((b) => !cherche || `${b.plaque} ${(b.chauffeurs || []).join(" ")}`.toUpperCase().replace(/[^A-Z0-9 ]/g, "").includes(cherche.toUpperCase().replace(/[^A-Z0-9 ]/g, "")))
    .sort((a, b) => (a.statut === "non_produit") - (b.statut === "non_produit") || (filtre === "recu" ? (b.recuLe || 0) - (a.recuLe || 0) : (a.confirmeLe || 0) - (b.confirmeLe || 0)) || String(b.date).localeCompare(String(a.date))), [bons, filtre, site, cherche, now]);
  const nombre = (k) => (k === "urgent" ? urgents.length : bons.filter((b) => b.statut === k).length);

  const decider = async (b, recu) => {
    let motif = "";
    if (!recu) { motif = await demanderTexte(`Pourquoi le bon ${libelleBon(b)} est-il refusé ?`, { titre: "Refuser le bon", ok: "Refuser", min: 4 }); if (!motif) return; }
    try { await appeler("deciderBon", { cle: b.cle, decision: recu ? "recu" : "refuse", motif }); onToast?.(recu ? "Bon reçu" : "Bon refusé : le superviseur est prévenu"); charger(); }
    catch (e) { onToast?.(e.message, "err"); }
  };

  if (!donnees) return <ChargementZone texte="Chargement des bons…" />;
  return (
    <div className="space-y-3">
      {!finance && (
        <p className="rounded-2xl bg-ls-blue-50 border border-ls-blue-200 px-3 py-2 text-xs text-ls-blue-900">
          Chaque journée complète confirmée par le chauffeur le soir (sur son camion, sans panne ni arrêt), ou validée par le superviseur à la clôture du site, donne un bon (immatriculation · date · jour ou nuit · site), attendu par le service financier. Une journée non complète apparaît en grisé avec son motif.
          Après {JOURS_URGENT} jours sans remise : alerte urgente. Après {JOURS_DIRECTION} jours : la Direction générale est prévenue et vous êtes déclaré responsable.
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        {FILTRES.map(([k, l, I, c]) => <TuileEtat key={k} Icone={I} label={l} nombre={nombre(k)} couleur={c} choisie={filtre === k} onClick={() => setFiltre(k)} />)}
      </div>
      {urgents.length > 0 && (
        <div className="rounded-2xl border-2 border-red-300 bg-red-50 px-3 py-2 text-sm font-bold text-red-800 flex items-start gap-2">
          <FileWarning className="w-5 h-5 shrink-0" />
          {urgents.length} bon{urgents.length > 1 ? "s" : ""} attendu{urgents.length > 1 ? "s" : ""} depuis {JOURS_URGENT} jours ou plus{finance ? "" : " : remettez-les aujourd'hui"}.
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Select value={site} onChange={(e) => setSite(e.target.value)} icone={Truck} aria-label="Site">
          <option value="">Tous les sites</option>
          {sites.map((s) => <option key={s}>{s}</option>)}
        </Select>
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={cherche} onChange={(e) => setCherche(e.target.value)} placeholder="Immatriculation ou chauffeur" className={`${classeChamp} pl-9`} />
        </div>
      </div>
      {!liste.length ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox className="w-4 h-4" />Aucun bon ici.</div>
      ) : (
        <ul className="space-y-2.5">
          {liste.map((b) => {
            const n = niveauBon(b, now);
            if (b.statut === "non_produit") return (
              <li key={b.cle} className="rounded-2xl bg-slate-100 border border-slate-200 border-l-4 border-l-slate-400 p-3 space-y-1.5 text-slate-500">
                <div className="flex items-start gap-2">
                  <span className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 bg-slate-400"><Ban className="w-4 h-4" /></span>
                  <div className="flex-1 min-w-0">
                    <div className="font-mono font-black text-sm text-slate-600">{b.plaque}</div>
                    <div className="text-xs">{jourFr(b.date)} · {b.service === "nuit" ? "Nuit" : "Jour"} · {b.site}</div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold text-white shrink-0 bg-slate-400">Pas de bon</span>
                </div>
                <div className="text-xs font-bold text-slate-600 flex items-start gap-1.5 mot-entier"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />Journée non complète · {b.motif}</div>
                {b.panne && <button type="button" onClick={() => ouvrirPanne({ immat: b.plaque, info: { site: b.site, cause: b.motif, depuis: b.date, chauffeur: (b.chauffeurs || []).join(", "), source: "Fin de journée du chauffeur" } })}
                  className="inline-flex items-center gap-1 rounded-lg bg-white border border-red-200 px-2 py-1 text-[11px] font-bold text-red-800 hover:bg-red-50"><AlertTriangle className="w-3.5 h-3.5" />Voir la panne ›</button>}
                {(b.chauffeurs || []).length > 0 && <div className="text-xs flex items-center gap-1.5 mot-entier"><User className="w-3.5 h-3.5" />{b.chauffeurs.join(", ")}</div>}
                {onRemplacer && !finance && b.panne && (b.chauffeurs || []).map((nom) => (
                  <div key={nom} className="flex justify-end"><button type="button" onClick={() => onRemplacer({ personne: { nom, site: b.site }, motif: "Panne qui a bloqué la journée", origine: "panne", origineRef: b.cle })}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white border-2 border-ls-orange-200 text-ls-orange-700 inline-flex items-center gap-1.5"><UserPlus className="w-3.5 h-3.5" />Remplacer {nom}</button></div>
                ))}
              </li>
            );
            return (
              <li key={b.cle} className={`rounded-2xl bg-white border border-slate-200 border-l-4 ${n ? TEINTE[n] : b.statut === "recu" ? "border-l-emerald-500" : "border-l-ls-blue-500"} shadow-sm p-3 space-y-2`}>
                <div className="flex items-start gap-2">
                  <span className={`w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 ${b.service === "nuit" ? "bg-indigo-600" : "bg-amber-500"}`}>{b.service === "nuit" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}</span>
                  <div className="flex-1 min-w-0">
                    <div className="font-mono font-black text-[#0B1E45] text-sm">{b.plaque}</div>
                    <div className="text-xs text-slate-600">{jourFr(b.date)} · {b.service === "nuit" ? "Nuit" : "Jour"} · {b.site}</div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold text-white shrink-0" style={{ backgroundColor: STATUTS_BON[b.statut]?.couleur }}>{STATUTS_BON[b.statut]?.libelle.split(",")[0]}</span>
                </div>
                {(b.chauffeurs || []).length > 0 && <div className="text-xs text-slate-700 flex items-center gap-1.5 mot-entier"><User className="w-3.5 h-3.5 text-slate-400" />{b.chauffeurs.join(", ")}{b.superviseurs?.length ? <span className="text-slate-500"> · confirmé par {b.superviseurs.join(", ")}</span> : null}</div>}
                {b.statut === "attendu" && (
                  <div className={`rounded-xl px-2.5 py-1.5 text-xs font-bold ${n === "direction" ? "bg-red-100 text-red-800" : n === "urgent" ? "bg-orange-100 text-orange-800" : "bg-amber-50 text-amber-800"}`}>
                    <div className="flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" />{texteDecompte(b, now)}</div>
                    <div className="mt-1 h-1.5 rounded-full bg-white/70 overflow-hidden"><div className="h-full bg-current" style={{ width: `${Math.min(100, (joursAttente(b, now) / JOURS_DIRECTION) * 100)}%` }} /></div>
                  </div>
                )}
                {b.voyagesEstimes > 0 && <div className="text-[11px] font-bold text-ls-blue-700 flex items-center gap-1"><Truck className="w-3.5 h-3.5" />Estimation : {b.voyagesEstimes} voyage{b.voyagesEstimes > 1 ? "s" : ""} complet{b.voyagesEstimes > 1 ? "s" : ""} (bennages)</div>}
                {b.suivi?.statut === "complet" && <div className="text-[11px] font-bold text-emerald-700 flex items-center gap-1"><ClipboardCheck className="w-3.5 h-3.5" />Convoi confirmé par le suivi des convois{b.suivi.par?.nom ? ` (${b.suivi.par.nom})` : ""}{b.suivi.heure ? ` à ${b.suivi.heure}` : ""}</div>}
                {b.cloture?.travaille && <div className="text-[11px] font-bold text-emerald-700 flex items-center gap-1"><ClipboardCheck className="w-3.5 h-3.5" />Validé le soir par le superviseur : {b.cloture.duree === "demi" ? "demi-journée" : "journée complète"}</div>}
                {b.refus?.length > 0 && b.statut === "attendu" && <div className="text-[11px] text-red-700">Refusé par la finance : {b.refus.at(-1).motif}</div>}
                {b.remise && (
                  <div className="flex items-center gap-2 text-xs text-slate-700">
                    <FileCheck2 className="w-4 h-4 text-ls-blue-600" />Bon n° <b>{b.remise.numero}</b> remis par {b.remise.par?.nom}
                    {b.remise.photo?.url && <button type="button" onClick={() => setPhoto(b.remise.photo.url)} className="ml-auto inline-flex items-center gap-1 px-2 py-1 rounded-full bg-slate-100 font-bold"><ImageIcon className="w-3.5 h-3.5" />Photo</button>}
                  </div>
                )}
                <div className="flex flex-wrap gap-2 justify-end">
                  {b.statut === "attendu" && b.peutRemettre && (
                    <button type="button" onClick={() => setRemise(b)} className="px-3 py-2 rounded-xl text-xs font-black text-white bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 inline-flex items-center gap-1.5"><Send className="w-3.5 h-3.5" />Remettre le bon</button>
                  )}
                  {donnees.finance && b.statut === "remis" && (<>
                    <button type="button" onClick={() => decider(b, false)} className="px-3 py-2 rounded-xl text-xs font-black text-white bg-gradient-to-r from-red-600 to-red-500 inline-flex items-center gap-1.5"><XCircle className="w-3.5 h-3.5" />Refuser</button>
                    <button type="button" onClick={() => decider(b, true)} className="px-3 py-2 rounded-xl text-xs font-black text-white bg-gradient-to-r from-emerald-600 to-emerald-500 inline-flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5" />Bon reçu</button>
                  </>)}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {(donnees?.bennagesSansBon || []).length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 space-y-1.5">
          <div className="text-sm font-black text-amber-900 flex items-center gap-1.5"><Truck className="w-4 h-4" />Camions bennés sans bon (pas de journée pointée avec ce camion)</div>
          {donnees.bennagesSansBon.slice(0, 30).map((x) => (
            <div key={`${x.plaque}_${x.date}_${x.service}`} className="text-xs text-amber-900 flex justify-between gap-2">
              <span className="font-mono font-bold">{x.plaque}</span><span>{jourFr(x.date)} · {x.service === "nuit" ? "Nuit" : "Jour"}</span><b>{x.voyages} voyage{x.voyages > 1 ? "s" : ""}</b>
            </div>
          ))}
        </div>
      )}
      {remise && <FenetreRemise bon={remise} onClose={() => setRemise(null)} onFait={() => { setRemise(null); charger(); }} onToast={onToast} />}
      {photo && <Visionneuse url={photo} onClose={() => setPhoto(null)} />}
    </div>
  );
}

export function FenetreRemise({ bon, onClose, onFait, onToast }) {
  const [numero, setNumero] = useState("");
  const [fichier, setFichier] = useState(null);
  const [galerie, setGalerie] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const pret = numero.trim().length >= 2 && fichier;
  const envoyer = async () => {
    if (!pret) return;
    setEnvoi(true);
    try {
      const photo = await envoyerPhotoBL(fichier);
      await appeler("remettreBon", { cle: bon.cle, numero: numero.trim(), photo });
      onToast?.(`Bon ${libelleBon(bon)} remis au service financier`);
      onFait();
    } catch (e) { onToast?.(e.message, "err"); } finally { setEnvoi(false); }
  };
  return (
    <Fenetre titre="Remettre le bon" sous={libelleBon(bon)} Icone={Send} onClose={onClose}>
      <div className="space-y-3">
        <Champ label="Numéro du bon" requis>
          <input value={numero} onChange={(e) => setNumero(e.target.value)} className={classeChamp} placeholder="ex. 001245" />
        </Champ>
        <div className="space-y-1">
          <span className="block text-xs font-bold text-[#0B1E45]">Photo du bon <span className="text-red-600">*</span></span>
          <BoutonsPhoto photo={fichier} galerie={galerie} onChoix={(f, g) => { if (f) { setFichier(f); setGalerie(g); } }} avis="" />
        </div>
        <button type="button" disabled={!pret || envoi} onClick={envoyer}
          className="w-full py-3 rounded-2xl text-sm font-black text-white bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 disabled:from-slate-300 disabled:to-slate-300 inline-flex items-center justify-center gap-2">
          <Send className="w-4 h-4" />{envoi ? "Envoi…" : "Remettre au service financier"}
        </button>
      </div>
    </Fenetre>
  );
}
