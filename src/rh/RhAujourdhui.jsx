// =============================================================
// « RH aujourd'hui » (cahier et maquette de Mme SOULAMA du 16/12/2026) : qui est attendu sur chaque site, quelles relèves
// organiser, quels dossiers traiter, quels recrutements suivre. Données : commande rhAujourdhui (functions/rh-aujourdhui.js,
// logique shared/rh/aujourdhui.js). Chaque chiffre = nombre de lignes de sa liste ; la liste s'ouvre sous les cartes.
// Date, site et indicateur sont gardés pour le retour d'une fiche (sessionStorage « ls-rh-aujourdhui »).
// =============================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Users, HardHat, Truck, CalendarCheck, FolderOpen, UserPlus, ChevronRight, CalendarDays, MapPin, Clock, AlertTriangle,
  X, ExternalLink, FileText, RefreshCw, Inbox, ChevronLeft,
} from "lucide-react";
import Logo from "../Logo";
import Select from "../Select";
import { Cloche } from "../accueils/Accueils";
import { ChargementZone, FlecheRetour, BoutonAccueilTexte } from "../habillage";
import { FriseCompacte } from "../caisse/ui";
import { GrilleOnglets } from "../hse/habillageHse";
import { appeler, messageErreur } from "../session";
import { filtrerSite, STATUTS_POINTAGE } from "../../functions/shared/rh/aujourdhui.js";

const MARINE = "#0B1E45";
const CLE = "ls-vue-rh-aujourdhui"; // effacé à la déconnexion (oublierVues)
const lireEtat = () => { try { return JSON.parse(sessionStorage.getItem(CLE) || "null") || {}; } catch { return {}; } };
const garder = (x) => { try { sessionStorage.setItem(CLE, JSON.stringify(x)); } catch { /* rien */ } };
const aujourdhuiIso = () => new Date().toISOString().slice(0, 10); // Abidjan = UTC
const dateLongue = (j) => new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const dateCourte = (j) => (j ? j.split("-").reverse().join("/") : "");
const heureLisible = (hh) => { const [h, m] = String(hh || "").split(":"); return h ? `${h} h ${m || "00"}` : ""; };
const heureDe = (t) => (t ? new Date(t).toISOString().slice(11, 16).replace(":", " h ") : "");
const PAR_PAGE = 20;

/** Rubriques et indicateurs, dans l'ordre de la maquette */
const RUBRIQUES = [
  { k: "presences", titre: "Présences et pointages", Icone: HardHat, fond: "linear-gradient(135deg,#2459F0 0%,#0E37C2 100%)",
    ind: [["attendus", "Attendus à cette heure"], ["confirme", "Confirmés"], ["a_valider", "À valider"], ["sans_pointage", "Sans pointage"]] },
  { k: "mouvements", titre: "Montées et descentes", Icone: Truck, fond: "linear-gradient(135deg,#FB8C1E 0%,#E5650A 100%)",
    ind: [["montees", "Montées prévues"], ["arrivees", "Arrivées confirmées"], ["descentes", "Descentes prévues"], ["releves", "Relèves à confirmer"]] },
  { k: "absences", titre: "Repos, congés et reprises", Icone: CalendarCheck, fond: "linear-gradient(135deg,#21A653 0%,#127A3B 100%)",
    ind: [["repos", "En repos"], ["conge", "En congé"], ["arret", "En arrêt"], ["reprises", "Reprises prévues"]] },
  { k: "dossiers", titre: "Dossiers à traiter", Icone: FolderOpen, fond: "linear-gradient(135deg,#9333EA 0%,#6B21C0 100%)",
    ind: [["habilitations", "Habilitations"], ["piecesManquantes", "Pièce manquante"], ["rations", "Rations à vérifier"]] },
];
const TITRES = Object.fromEntries([...RUBRIQUES.flatMap((r) => r.ind), ["postes", "Postes ouverts"], ["candidatures", "Candidatures à examiner"], ["entretiens", "Entretiens aujourd'hui"]]);

/** Listes de chaque indicateur (mêmes données que le chiffre), filtrées par site */
function listes(data, site) {
  if (!data) return {};
  const f = (l) => filtrerSite(l || [], site);
  const att = f(data.presences.attendus);
  return {
    attendus: att, confirme: att.filter((l) => l.statut === "confirme"), a_valider: att.filter((l) => l.statut === "a_valider"), sans_pointage: att.filter((l) => l.statut === "sans_pointage"),
    plusTard: f(data.presences.plusTard),
    montees: f(data.montees), arrivees: f(data.arrivees), descentes: f(data.descentes), releves: f(data.releves),
    repos: f(data.repos), conge: f(data.conge), arret: f(data.arret), reprises: f(data.reprises),
    habilitations: f(data.habilitations), piecesManquantes: f(data.piecesManquantes), rations: f(data.rations),
    postes: f(data.recrutement.postesOuverts), candidatures: f(data.recrutement.candidaturesAExaminer), entretiens: f(data.recrutement.entretiens),
    actions: f(data.actions), parSite: site ? data.parSite.filter((x) => filtrerSite([x], site).length) : data.parSite,
  };
}

export default function RhAujourdhui({ session, onMenu, onCloche, onAller, ouvrirDossier, onOuvrirDemande, onRecrutement, onToast, ecrans = [], onEcran }) {
  const depart = useMemo(() => lireEtat(), []);
  const [date, setDate] = useState(depart.date && depart.date <= aujourdhuiIso() ? depart.date : aujourdhuiIso());
  const [site, setSite] = useState(depart.site || "");
  const [indic, setIndic] = useState(depart.indic || null);
  const [page, setPage] = useState(depart.page || 0);
  const [data, setData] = useState(null);
  const [erreur, setErreur] = useState("");
  const [charge, setCharge] = useState(false);
  const [fiche, setFiche] = useState(null);
  const detailRef = useRef(null);
  useEffect(() => garder({ date, site, indic, page }), [date, site, indic, page]);

  const charger = useCallback(() => {
    setCharge(true);
    appeler("rhAujourdhui", { date })
      .then((r) => { setData(r); setErreur(""); })
      .catch((e) => setErreur(messageErreur(e)))
      .finally(() => setCharge(false));
  }, [date]);
  useEffect(() => { setData(null); charger(); }, [charger]);
  // Aujourd'hui : relu toutes les minutes et au retour sur l'application (un pointage validé fait bouger les chiffres)
  useEffect(() => {
    if (date !== aujourdhuiIso()) return undefined;
    const t = setInterval(charger, 60000);
    const vis = () => document.visibilityState === "visible" && charger();
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, [date, charger]);

  const L = useMemo(() => listes(data, site), [data, site]);
  const choisir = (k) => { setIndic(k); setPage(0); setTimeout(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60); };
  const ouvrirAction = (a) => {
    const c = a.cible || {};
    if (c.sorte === "entree") return onAller?.("arrivees");
    if (c.demande && onOuvrirDemande && c.sorte === "transport") return onOuvrirDemande(c.demande);
    if (c.sorte === "entretien") return onRecrutement?.({ onglet: "entretiens", id: c.id });
    if (c.matricule) return ouvrirDossier?.(c.matricule);
    setFiche(c);
  };
  const passe = data && data.date < data.aujourdhui;
  const sites = data?.sites || [];
  const libelleEntretiens = date === aujourdhuiIso() ? "Entretiens aujourd'hui" : "Entretiens du jour sélectionné";

  return (
    <div className="min-h-screen bg-[#EEF2F8] pb-28">
      {/* En-tête : logo, titre, visuel minier, cloche */}
      <header className="sticky top-0 z-30 shadow-lg overflow-hidden" style={{ background: MARINE }}>
        <div className="max-w-6xl mx-auto h-[64px] sm:h-[76px] flex items-center gap-2 sm:gap-4 px-3 sm:px-5 relative">
          <span className="flex items-center gap-2 shrink-0 relative z-10">
            <FlecheRetour />
            <span className="hidden min-[400px]:inline-flex"><Logo size={30} /></span>
            <span className="text-white leading-[1.05] hidden sm:block">
              <span className="block font-black text-[15px] sm:text-[19px] tracking-tight">LOGISTIC</span>
              <span className="block font-bold text-[10px] sm:text-[13px] tracking-tight">&amp;TRANSPORT</span>
            </span>
          </span>
          <span aria-hidden className="hidden min-[400px]:block w-px h-10 bg-white/40 shrink-0 relative z-10" />
          <h1 className="text-white font-black text-base min-[400px]:text-xl sm:text-[34px] tracking-tight relative z-10 whitespace-nowrap">RH aujourd’hui</h1>
          <span className="flex-1" />
          <div aria-hidden className="hidden md:block absolute inset-y-0 right-24 w-[44%] max-w-[560px]"
            style={{ clipPath: "polygon(10% 0,100% 0,90% 100%,0 100%)" }}>
            <img src="/rh-entete.jpg" alt="" className="w-full h-full object-cover" />
          </div>
          <span aria-hidden className="hidden md:block absolute inset-y-0 right-24 w-[44%] max-w-[560px] pointer-events-none"
            style={{ clipPath: "polygon(10% 0,12% 0,2% 100%,0 100%)", background: "#F57F17" }} />
          <span className="relative z-10"><BoutonAccueilTexte petit /></span>
          {onMenu && (
            <button onClick={onMenu} title="Mon compte" aria-label="Mon compte"
              className="relative z-10 w-9 h-9 rounded-full bg-white/10 border border-white/30 text-white text-xs font-black flex items-center justify-center shrink-0 hover:bg-white/20">
              {String(session?.nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase()}
            </button>
          )}
          <span className="relative z-10">{session?.uid && <Cloche uid={session.uid} onClick={onCloche} />}</span>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-3 sm:px-4 pt-3 space-y-3">
        {/* Date, site, heure de référence */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <label className="relative flex items-center gap-2 px-3 py-2.5 rounded-xl border border-ls-blue-200 bg-white shadow-sm flex-1 sm:flex-none min-w-[170px] cursor-pointer">
            <CalendarDays className="w-5 h-5 text-[#0B1E45] shrink-0" />
            <span className="font-bold text-[#0B1E45] text-[15px]">{dateLongue(date)}</span>
            <input type="date" value={date} max={aujourdhuiIso()} onChange={(e) => { if (e.target.value) { setDate(e.target.value); setPage(0); } }}
              aria-label="Date" className="absolute inset-0 opacity-0 cursor-pointer w-full" />
          </label>
          <span aria-hidden className="hidden sm:block w-px h-8 bg-slate-300" />
          <div className="min-w-[160px] flex-1 sm:flex-none sm:w-[260px] rounded-xl border border-ls-blue-200 bg-white shadow-sm">
            <Select value={site} onChange={(e) => { setSite(e.target.value); setPage(0); }} icone={MapPin} aria-label="Site" titre="Site">
              <option value="">Tous les sites</option>
              {sites.map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </div>
          <span className="flex-1" />
          <span className="flex items-center gap-3">
            <span aria-hidden className="hidden sm:block w-px h-8 bg-slate-300" />
            <span className="font-black text-[#0B1E45] text-[15px] sm:text-lg font-chiffres">
              {!data ? "Situation…" : passe ? "Situation en fin de journée" : `Situation à ${heureLisible(data.heure)}`}
            </span>
            <button onClick={charger} disabled={charge} aria-label="Actualiser" title="Actualiser"
              className="w-9 h-9 rounded-full bg-white border border-slate-200 shadow-sm flex items-center justify-center text-ls-blue-700 disabled:opacity-50">
              <RefreshCw className={`w-4 h-4 ${charge ? "animate-spin" : ""}`} />
            </button>
          </span>
        </div>

        {erreur && !data && (
          <div className="rounded-2xl border-2 border-dashed border-red-200 bg-red-50 p-4 text-sm text-red-800 flex items-start gap-2">
            <AlertTriangle className="w-5 h-5 shrink-0" /><span><b>Donnée indisponible.</b> {erreur}</span>
          </div>
        )}
        {!data && !erreur && <ChargementZone texte="Lecture des pointages, du planning et des dossiers…" />}

        {data && (<>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {RUBRIQUES.map((r) => (
              <CarteRubrique key={r.k} r={r} L={L} indic={indic} onChoisir={choisir} />
            ))}
          </div>
          {/* Planning incomplet */}
          {L.parSite.some((x) => x.nonPlanifies > 0) && (
            <p className="text-xs text-slate-600 flex items-start gap-1.5 -mt-1">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
              <span><b>Planning à compléter</b> pour {L.parSite.filter((x) => x.nonPlanifies > 0).map((x) => `${x.site} (${x.nonPlanifies})`).join(", ")} : personnes attendues sans case au planning ce jour-là.</span>
            </p>
          )}
          {L.plusTard.length > 0 && (
            <button onClick={() => choisir("plusTard")} className="text-xs text-slate-600 flex items-center gap-1.5 -mt-1 hover:underline">
              <Clock className="w-4 h-4 text-ls-blue-600" />
              <span><b className="font-chiffres">{L.plusTard.length}</b> affecté(s) prendront leur poste plus tard (poste de nuit…) : pas encore comptés dans les attendus</span>
            </button>
          )}

          {/* Recrutement, toute la largeur */}
          <section className="rounded-2xl shadow-md text-white overflow-hidden" style={{ background: "linear-gradient(135deg,#176E84 0%,#0D4D60 100%)" }}>
            <div className="flex flex-col md:flex-row md:items-stretch">
              <div className="flex items-center gap-3 px-4 pt-3 md:py-3 md:w-[34%] shrink-0">
                <UserPlus className="w-11 h-11 md:w-14 md:h-14 shrink-0" strokeWidth={1.6} />
                <span aria-hidden className="hidden md:block w-px self-stretch bg-white/60" />
                <h2 className="font-black text-xl md:text-[28px] tracking-tight">Recrutement</h2>
              </div>
              <div className="grid grid-cols-3 flex-1 px-1 pb-1 md:pb-0">
                {[["postes", "Postes ouverts"], ["candidatures", "Candidatures à examiner"], ["entretiens", libelleEntretiens]].map(([k, lib], i) => (
                  <Indicateur key={k} valeur={L[k]?.length} libelle={lib} actif={indic === k} onClick={() => choisir(k)} separateur={i > 0} grand />
                ))}
              </div>
            </div>
            {onRecrutement && (
              <button onClick={() => onRecrutement({})} className="w-full text-left px-4 py-2 bg-black/15 hover:bg-black/25 text-[13px] font-bold flex items-center gap-1.5">
                Ouvrir les dossiers de recrutement <ChevronRight className="w-4 h-4" />
              </button>
            )}
            {onAller && (
              <button onClick={() => onAller("tests")} className="w-full text-left px-4 py-2 bg-black/25 hover:bg-black/35 text-[13px] font-bold flex items-center gap-1.5 border-t border-white/10">
                Tests en ligne : générer un code pour un candidat <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </section>

          {/* Détail de l'indicateur choisi */}
          <div ref={detailRef} className="scroll-mt-24">
            {indic && <Detail k={indic} titre={indic === "entretiens" ? libelleEntretiens : indic === "plusTard" ? "Affectés : prise de poste plus tard" : TITRES[indic]}
              lignes={L[indic] || []} page={page} setPage={setPage} onFermer={() => setIndic(null)} passe={passe} feuilles={data.feuilles}
              onFiche={setFiche} onAller={onAller} ouvrirDossier={ouvrirDossier} onOuvrirDemande={onOuvrirDemande} onRecrutement={onRecrutement} site={site} />}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-3">
            <PointagesParSite parSite={L.parSite} onChoisir={(s, k) => { setSite(s); choisir(k); }} />
            <ATraiter actions={L.actions} passe={passe} onOuvrir={ouvrirAction} />
          </div>
        </>)}
        {ecrans.length > 0 && onEcran && (
          <section className="rounded-3xl bg-white border border-slate-200 shadow-sm p-3 sm:p-4">
            <h3 className="text-[15px] font-black text-[#0B1E45] mb-0.5">Tous les écrans RH</h3>
            <p className="text-xs text-slate-500 mb-3">Pointage, absences, congés, dossiers… : touchez pour ouvrir.</p>
            <GrilleOnglets onglets={ecrans} actif={null} onChange={onEcran} colonnes={typeof window !== "undefined" && window.innerWidth >= 640 ? 6 : 3} />
          </section>
        )}
      </main>
      {fiche && <FicheLigne l={fiche} feuille={fiche.demande ? data?.feuilles?.[fiche.demande] : null} onClose={() => setFiche(null)} onOuvrirDemande={onOuvrirDemande} onAller={onAller} ouvrirDossier={ouvrirDossier} />}
    </div>
  );
}

// ---------------------------------------------------------------- Cartes de couleur
function CarteRubrique({ r, L, indic, onChoisir }) {
  const I = r.Icone;
  const etroit = typeof window !== "undefined" && window.innerWidth < 520;
  return (
    <section className="rounded-2xl shadow-md text-white overflow-hidden" style={{ background: r.fond }}>
      <div className="flex items-stretch">
        <div className="hidden min-[420px]:flex items-center justify-center px-3 sm:px-4 shrink-0">
          {r.k === "presences" ? <span className="relative"><Users className="w-12 h-12 sm:w-14 sm:h-14" strokeWidth={1.5} /></span> : <I className="w-12 h-12 sm:w-14 sm:h-14" strokeWidth={1.5} />}
        </div>
        <span aria-hidden className="hidden min-[420px]:block w-px my-3 bg-white/70" />
        <div className="flex-1 min-w-0 px-2 sm:px-3 pt-2.5 pb-2">
          <h2 className="font-black text-[19px] sm:text-[26px] tracking-tight leading-tight px-1">{r.titre}</h2>
          <div className={`grid items-stretch gap-y-1.5 ${r.ind.length === 3 ? "grid-cols-3" : "grid-cols-2 min-[520px]:grid-cols-4"} mt-1`}>
            {r.ind.map(([k, lib], i) => (
              <Indicateur key={k} valeur={L[k]?.length} libelle={lib} actif={indic === k} onClick={() => onChoisir(k)} separateur={i > 0 && !(r.ind.length === 4 && i === 2 && etroit)} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/** Chiffre, libellé et chevron : une seule zone tactile ; chiffres alignés en haut, comme sur la maquette */
function Indicateur({ valeur, libelle, actif, onClick, separateur, grand = false }) {
  const indisponible = valeur === undefined || valeur === null;
  return (
    <button onClick={onClick} aria-pressed={actif}
      className={`relative text-left pl-2.5 pr-1.5 sm:pl-3 py-1 min-w-0 self-stretch flex flex-col justify-start rounded-xl transition-colors ${actif ? "bg-white/20 ring-2 ring-white/70" : "hover:bg-white/10"} ${separateur ? "before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-px before:bg-white/60" : ""}`}>
      <span className={`block font-black font-chiffres leading-none ${grand ? "text-[34px] sm:text-[40px]" : "text-[32px] sm:text-[40px]"}`}>{indisponible ? "—" : valeur}</span>
      <span className="mt-0.5 flex items-start gap-1">
        <span className="flex-1 min-w-0 text-[12.5px] sm:text-[14px] font-semibold leading-[1.15] mot-entier">{indisponible ? "Donnée indisponible" : libelle}</span>
        <ChevronRight className="w-5 h-5 shrink-0 -mt-0.5" strokeWidth={2.6} />
      </span>
    </button>
  );
}

// ---------------------------------------------------------------- Détail d'un indicateur
const COULEUR_STATUT = { confirme: "bg-emerald-100 text-emerald-800", a_valider: "bg-amber-100 text-amber-800", sans_pointage: "bg-red-100 text-red-700" };
function Detail({ k, titre, lignes, page, setPage, onFermer, passe, feuilles, onFiche, onAller, ouvrirDossier, onOuvrirDemande, onRecrutement, site }) {
  const pages = Math.max(1, Math.ceil(lignes.length / PAR_PAGE));
  const p = Math.min(page, pages - 1);
  const vue = lignes.slice(p * PAR_PAGE, p * PAR_PAGE + PAR_PAGE);
  const ouvrir = (l) => {
    if (["habilitations", "piecesManquantes"].includes(k) && l.matricule && ouvrirDossier) return ouvrirDossier(l.matricule);
    if (["postes", "candidatures", "entretiens"].includes(k) && onRecrutement) return onRecrutement({ onglet: k, id: l.id });
    if (k === "releves" && l.sorte === "entree" && onAller) return onAller("arrivees");
    return onFiche(l);
  };
  const vide = {
    attendus: "Personne n'est attendu à cette heure.", sans_pointage: "Tout le monde attendu a pointé.", a_valider: "Aucun pointage en attente de validation.",
    confirme: "Aucun pointage confirmé pour l'instant.", rations: "Aucune feuille de présence à l'étape RH.", entretiens: "Aucun entretien ce jour-là.",
  }[k] || "Aucun résultat.";
  return (
    <section className="rounded-3xl bg-white border border-slate-200 shadow-sm overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-100">
        <h3 className="flex-1 min-w-0 font-black text-[#0B1E45] text-[17px]">{titre}{site ? ` · ${site}` : ""} <span className="text-slate-500 font-bold text-sm">— {lignes.length} résultat{lignes.length > 1 ? "s" : ""}</span></h3>
        <button onClick={onFermer} aria-label="Fermer" className="w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center"><X className="w-4 h-4" /></button>
      </div>
      {passe && <p className="px-4 pt-2 text-[12px] text-slate-500">Jour passé : situation reconstituée d'après les pointages et le planning enregistrés.</p>}
      {!lignes.length ? (
        <div className="m-4 rounded-2xl border-2 border-dashed border-slate-200 p-5 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
          <Inbox className="w-6 h-6 text-slate-400" />{vide}<span className="text-[11px]">Zéro vérifié sur les données du moment.</span>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {vue.map((l, i) => (
            <li key={l.id || l.cle || `${l.nom}-${i}`}>
              <button onClick={() => ouvrir(l)} className="w-full text-left px-4 py-2.5 hover:bg-slate-50 flex items-start gap-3">
                <span className="flex-1 min-w-0">
                  <span className="block font-bold text-[#0B1E45] text-[14px] mot-entier">{l.nom || l.intitule || l.candidat}</span>
                  <span className="block text-[12.5px] text-slate-600 mot-entier">{sousLigne(k, l)}</span>
                </span>
                <span className="shrink-0 flex flex-col items-end gap-1">
                  {l.statut && <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${COULEUR_STATUT[l.statut] || "bg-slate-100 text-slate-700"}`}>{STATUTS_POINTAGE[l.statut] || l.statut}</span>}
                  {l.site && <span className="text-[11px] text-slate-500 flex items-center gap-0.5"><MapPin className="w-3 h-3" />{l.site}</span>}
                </span>
                <ChevronRight className="w-4 h-4 text-ls-orange-500 shrink-0 mt-1" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <div className="flex items-center justify-center gap-3 py-2.5 border-t border-slate-100 text-sm">
          <button disabled={p === 0} onClick={() => setPage(p - 1)} className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center disabled:opacity-40"><ChevronLeft className="w-4 h-4" /></button>
          <span className="font-bold text-slate-600 font-chiffres">{p + 1} / {pages}</span>
          <button disabled={p >= pages - 1} onClick={() => setPage(p + 1)} className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center disabled:opacity-40"><ChevronRight className="w-4 h-4" /></button>
        </div>
      )}
    </section>
  );
}

function sousLigne(k, l) {
  if (["attendus", "confirme", "a_valider", "sans_pointage", "plusTard"].includes(k)) {
    return [l.fonction, `Prise de poste ${heureLisible(l.prise)}${l.service === "nuit" ? " (nuit)" : ""}`,
      l.heurePointage ? `Pointé à ${heureDe(l.heurePointage)}` : l.retournee ? "Pointage retourné : à refaire" : "Pas de pointage",
      l.superviseur ? `Superviseur : ${l.superviseur}` : "", l.prevuPar && l.prevuPar !== "Pointage" ? `Prévu par : ${l.prevuPar}` : ""].filter(Boolean).join(" · ");
  }
  if (["montees", "arrivees", "descentes", "releves"].includes(k)) {
    return [dateCourte(l.date), l.remplace ? `Remplace ${l.remplace}` : "", l.remplacant && k !== "montees" ? `Remplaçant : ${l.remplacant}` : "", l.num ? `Demande ${l.num}` : "", l.source].filter(Boolean).join(" · ");
  }
  if (["repos", "conge", "arret", "reprises"].includes(k)) {
    return [`Du ${dateCourte(l.debut)} au ${dateCourte(l.fin)}`, l.reprise ? `Reprise prévue le ${dateCourte(l.reprise)}` : "Reprise non planifiée", l.source].filter(Boolean).join(" · ");
  }
  if (["habilitations", "piecesManquantes", "rations"].includes(k)) {
    return [l.motif, l.echeance ? `Échéance : ${dateCourte(l.echeance)}` : "", l.action].filter(Boolean).join(" · ");
  }
  if (k === "postes") return [l.service, l.responsable?.nom ? `Responsable : ${l.responsable.nom}` : "Responsable à désigner", l.avancement, `${l.candidatures} candidature(s)`].filter(Boolean).join(" · ");
  if (k === "candidatures") return [l.poste, `Reçue le ${dateCourte(l.recuLe)}`, l.cv ? "CV joint" : "Sans CV"].filter(Boolean).join(" · ");
  if (k === "entretiens") return [heureLisible(l.heure), l.poste, `Avec ${l.interlocuteur}`, l.lieu || (l.lien ? "Visioconférence" : "")].filter(Boolean).join(" · ");
  return "";
}

// ---------------------------------------------------------------- Pointages par site
function PointagesParSite({ parSite, onChoisir }) {
  const C = ({ s, k, v }) => (
    <td className="px-1 sm:px-2 py-2 text-center">
      <button onClick={() => onChoisir(s, k)} className="font-chiffres font-bold text-[14px] sm:text-[15px] text-[#0B1E45] hover:underline min-w-[2rem]">{v}</button>
    </td>
  );
  return (
    <section className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
      <h3 className="px-4 py-2.5 text-white font-black text-lg" style={{ background: MARINE }}>Pointages par site</h3>
      {!parSite.length ? (
        <p className="m-4 rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">Aucune personne attendue sur ce site.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[330px]">
            <thead>
              <tr className="bg-slate-100 text-[#0B1E45] text-[13px] [&>th+th]:border-l [&>th+th]:border-slate-200">
                {[["Site", "Site"], ["Attendus", "Att."], ["Confirmés", "Conf."], ["À valider", "À val."], ["Sans pointage", "Sans pt."], ["Mise à jour", "Màj"]].map(([t, court], i) => (
                  <th key={t} title={t} className={`px-2 py-2 font-black text-[11.5px] sm:text-[13px] sm:whitespace-nowrap leading-tight ${i ? "text-center" : "text-left pl-3 sm:pl-4"} ${i === 5 ? "bg-amber-100" : ""}`}><span className="sm:hidden">{court}</span><span className="hidden sm:inline">{t}</span></th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {parSite.map((x) => (
                <tr key={x.site} className="[&>td+td]:border-l [&>td+td]:border-slate-100">
                  <td className="pl-3 sm:pl-4 pr-1 py-2">
                    <span className="block font-black text-[#0B1E45] text-[13.5px] sm:text-[15px] mot-entier">{String(x.site).split("/").map((m, j) => <React.Fragment key={j}>{j ? <>/<wbr /></> : null}{m}</React.Fragment>)}</span>
                    {x.nonPlanifies > 0 && <span className="text-[10.5px] font-bold text-amber-700">Planning à compléter ({x.nonPlanifies})</span>}
                  </td>
                  <C s={x.site} k="attendus" v={x.attendus} />
                  <C s={x.site} k="confirme" v={x.confirme} />
                  <C s={x.site} k="a_valider" v={x.a_valider} />
                  <C s={x.site} k="sans_pointage" v={x.sans_pointage} />
                  <td className="px-1 sm:px-2 py-2 text-center bg-amber-50 font-chiffres font-bold text-[13px] sm:text-[15px] text-[#0B1E45] whitespace-nowrap">{x.maj ? heureDe(x.maj) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- À traiter ce matin
function ATraiter({ actions, passe, onOuvrir }) {
  return (
    <section className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
      <h3 className="px-4 py-2.5 text-white font-black text-lg" style={{ background: MARINE }}>À traiter ce matin</h3>
      <div className="p-3 space-y-2">
        {passe ? (
          <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">Les actions concernent la journée en cours.</p>
        ) : !actions.length ? (
          <p className="rounded-2xl border-2 border-dashed border-emerald-200 bg-emerald-50 p-4 text-center text-sm text-emerald-800">Rien en attente : tout est traité.</p>
        ) : actions.slice(0, 30).map((a) => (
          <button key={a.id} onClick={() => onOuvrir(a)}
            className="w-full text-left rounded-xl border border-slate-200 hover:border-ls-blue-300 hover:bg-ls-blue-50/40 px-3 py-2.5 flex items-center gap-2 shadow-sm">
            <span className="flex-1 min-w-0 text-[14px] text-slate-800 mot-entier"><b className="text-[#0B1E45]">{a.site}</b> • {a.texte}</span>
            <ChevronRight className="w-5 h-5 text-ls-orange-500 shrink-0" strokeWidth={2.8} />
          </button>
        ))}
        {actions.length > 30 && <p className="text-[12px] text-slate-500 text-center">… et {actions.length - 30} autre(s) action(s) : ouvrez les indicateurs.</p>}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- Fiche d'une ligne (relève, ration…)
function FicheLigne({ l, feuille, onClose, onOuvrirDemande, onAller, ouvrirDossier }) {
  const infos = [
    ["Personne", l.nom], ["Fonction", l.fonction], ["Site", l.site], ["Date", dateCourte(l.date)], ["Statut", STATUTS_POINTAGE[l.statut] || l.statut],
    ["Prise de poste", l.prise ? heureLisible(l.prise) : ""], ["Pointé à", l.heurePointage ? heureDe(l.heurePointage) : ""], ["Superviseur", l.superviseur],
    ["Remplace", l.remplace], ["Remplaçant", l.remplacant], ["Période", l.debut ? `du ${dateCourte(l.debut)} au ${dateCourte(l.fin)}` : ""], ["Reprise prévue", dateCourte(l.reprise)],
    ["Motif", l.motif], ["Échéance", dateCourte(l.echeance)], ["Action attendue", l.action], ["Origine", l.source || l.prevuPar], ["Demande", l.num],
  ].filter(([, v]) => v);
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 bg-white flex items-center gap-2 px-4 py-3 border-b border-slate-100">
          <FileText className="w-5 h-5 text-ls-blue-600" />
          <h3 className="flex-1 font-black text-[#0B1E45] mot-entier">{l.nom || "Détail"}</h3>
          <button onClick={onClose} aria-label="Fermer" className="w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center"><X className="w-4 h-4" /></button>
        </div>
        <dl className="px-4 py-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
          {infos.map(([k, v]) => (<React.Fragment key={k}><dt className="text-slate-500">{k}</dt><dd className="font-bold text-slate-800 mot-entier">{v}</dd></React.Fragment>))}
        </dl>
        {feuille && (
          <div className="px-4 pb-3 space-y-2">
            <h4 className="font-black text-[#0B1E45] text-sm">Feuille de présence {feuille.num} · {Number(feuille.total || 0).toLocaleString("fr-FR")} F</h4>
            <FriseCompacte etapes={feuille.circuit.map((e, i) => ({ titre: [e.niveau, e.nom].filter(Boolean).join(" – "), etat: e.fait ? "fait" : i === feuille.etape ? "encours" : "attente" }))} />
            {feuille.circuit.some((e) => e.fait) && <p className="text-[11.5px] text-slate-600">{feuille.circuit.filter((e) => e.fait).map((e) => `${e.niveau} validé${e.par ? ` par ${e.par}` : ""}`).join(" · ")}</p>}
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <table className="w-full text-[12.5px]">
                <thead className="bg-slate-50"><tr>{["Date", "Nom", "Poste", "Montant"].map((t) => <th key={t} className="px-2 py-1.5 text-left font-black text-[#0B1E45]">{t}</th>)}</tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {feuille.lignes.map((x, i) => (
                    <tr key={i}><td className="px-2 py-1">{dateCourte(x.date)}</td><td className="px-2 py-1 font-bold mot-entier">{x.nom}</td><td className="px-2 py-1 mot-entier">{x.poste}</td><td className="px-2 py-1 font-chiffres text-right">{x.montant.toLocaleString("fr-FR")}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <div className="px-4 pb-4 grid gap-2">
          {l.demande && onOuvrirDemande && (
            <button onClick={() => onOuvrirDemande(l.demande)} className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold flex items-center justify-center gap-2">
              <ExternalLink className="w-4 h-4" /> Ouvrir la demande dans la Caisse {l.sorte === "transport" || feuille ? "pour la valider" : ""}
            </button>
          )}
          {l.sorte === "entree" && onAller && (
            <button onClick={() => onAller("arrivees")} className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold">Ouvrir les arrivées sur site</button>
          )}
          {l.matricule && ouvrirDossier && (
            <button onClick={() => ouvrirDossier(l.matricule)} className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold">Ouvrir le dossier</button>
          )}
        </div>
      </div>
    </div>
  );
}
