// =============================================================
// Accueil des Opérations (maquette du 16/12/2026) : bandeau « Accueil Opérations », filtres Site et Date (un seul jour
// pour tout l'écran), 4 cartes et 10 indicateurs cliquables ; le détail du chiffre choisi s'ouvre juste en dessous.
// Composant d'affichage seul : les chiffres et les listes viennent de `indicateursAccueilOps`
// (functions/shared/operations/indicateurs-accueil.js), qui calcule les deux ensemble (chiffre = nombre de lignes).
// =============================================================
import React, { useEffect, useRef, useState } from "react";
import { Users, Truck, Bell, ChevronRight, ChevronLeft, CalendarDays, Bus, Info, Loader2, AlertTriangle, Plus } from "lucide-react";
import Logo from "../Logo";
import Select from "../Select";
import { INDICATEURS_OPS, STATUTS_POINTAGE_OPS, texteSuperviseur } from "../../functions/shared/operations/indicateurs-accueil.js";
import { joursAttente, JOURS_URGENT } from "../../functions/shared/bons/index.js";
import { exportIndicateur } from "../../functions/shared/operations/export-exploitation.js";
import BoutonsExport from "../ExportRapport";

const nf = (n) => Number(n || 0).toLocaleString("fr-FR");
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const dateLongue = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || "") ? `${Number(d.slice(8, 10))} ${MOIS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : "");
const heure = (ms) => (ms ? new Date(ms).toISOString().slice(11, 16).replace(":", " h ") : "—");

/** Convoi de camions (pictogramme de la carte « Convois et bons ») */
function IconeConvoi({ className = "" }) {
  return (
    <svg viewBox="0 0 64 32" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <rect x="2" y="6" width="24" height="16" rx="1.5" /><path d="M26 11h6l4 5v6h-10" /><circle cx="9" cy="24.5" r="3" /><circle cx="29" cy="24.5" r="3" />
      <rect x="38" y="9" width="14" height="13" rx="1.5" /><path d="M52 13h4l4 4.5V22h-8" /><circle cx="43" cy="24.5" r="2.6" /><circle cx="56" cy="24.5" r="2.6" />
    </svg>
  );
}

/** Les quatre cartes, dans l'ordre de lecture de la maquette */
export const CARTES_OPS = [
  { id: "personnel", titre: "Personnel et pointages", Icone: Users, fond: "linear-gradient(60deg,#0030a3 0%,#0a43c9 45%,#2563e6 100%)", deco: "/ops-deco-personnel.jpg", cles: ["surplace", "autravail", "pasautravail"] },
  { id: "camions", titre: "Camions et engins", Icone: Truck, fond: "linear-gradient(60deg,#a83a00 0%,#c95112 45%,#e8701f 100%)", deco: "/ops-deco-camions.jpg", cles: ["vehicules", "immobilises", "disponibles"] },
  { id: "convois", titre: "Convois et bons", Icone: IconeConvoi, fond: "linear-gradient(60deg,#015d54 0%,#03776b 50%,#0a9a8b 100%)", deco: "/ops-deco-convois.jpg", cles: ["convois", "bons"] },
  { id: "alertes", titre: "Alertes à traiter", Icone: Bell, fond: "linear-gradient(60deg,#48129a 0%,#6420b8 50%,#7d36d3 100%)", deco: "/ops-deco-alertes.jpg", cles: ["alertes", "prioritaires"] },
];

/** Bandeau : logo sur blanc, titre sur bleu marine, visuel minier à droite avec la découpe orange */
function Bandeau() {
  return (
    <div className="relative rounded-3xl overflow-hidden bg-white shadow-[0_6px_24px_rgba(11,30,69,0.12)] h-[132px] sm:h-[168px]">
      <img src="/ops-accueil-mine.jpg" alt="" aria-hidden className="absolute inset-y-0 right-0 h-full w-[40%] sm:w-[54%] object-cover object-[70%_50%]"
        style={{ clipPath: "polygon(20% 0, 100% 0, 100% 100%, 0 100%)" }} />
      {/* découpe diagonale orange */}
      <div aria-hidden className="absolute inset-y-0 right-0 w-[40%] sm:w-[54%] bg-ls-orange-500" style={{ clipPath: "polygon(19% 0, 20.6% 0, 1.6% 100%, 0 100%)" }} />
      <div className="relative h-full flex flex-col">
        <div className="flex items-center gap-2.5 px-4 sm:px-6 pt-3 sm:pt-4 h-[56px] sm:h-[78px]">
          <Logo size={40} />
          <span className="leading-none">
            <span className="block text-[17px] sm:text-[30px] font-black tracking-tight text-ls-blue-600">LOGISTIC</span>
            <span className="block text-[12px] sm:text-[21px] font-black tracking-tight text-ls-orange-500">&amp;TRANSPORT</span>
          </span>
          <span aria-hidden className="hidden sm:block h-10 w-px bg-slate-200 ml-3" />
        </div>
        <div className="mt-auto h-[64px] sm:h-[84px] w-[80%] sm:w-[58%] bg-[#0B1E45] flex items-center pl-4 sm:pl-6 pr-6"
          style={{ clipPath: "polygon(0 0, 100% 0, calc(100% - 26px) 100%, 0 100%)" }}>
          <h1 className="text-white font-black tracking-tight text-[21px] sm:text-[38px] leading-none whitespace-nowrap">Accueil Opérations</h1>
        </div>
      </div>
    </div>
  );
}

/** Filtres Site et Date (un seul jour pour tout l'écran) */
function Filtres({ site, sites, onSite, date, aujourdhui, onDate }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-1">
      <label className="flex items-center gap-2.5 flex-1 min-w-[230px] sm:flex-none">
        <span className="text-[15px] font-black text-[#0B1E45] w-10 sm:w-auto">Site</span>
        <div className="flex-1 sm:w-60">
          <Select value={site} onChange={(e) => onSite(e.target.value)} aria-label="Site"
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 px-3 text-[15px] font-bold text-slate-800 shadow-sm">
            <option value="">Tous les sites</option>{sites.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        </div>
      </label>
      <span aria-hidden className="hidden sm:block h-8 w-px bg-slate-300" />
      <label className="flex items-center gap-2.5 flex-1 min-w-[230px] sm:flex-none">
        <span className="text-[15px] font-black text-[#0B1E45] w-10 sm:w-auto">Date</span>
        <span className="relative flex-1 sm:w-64">
          <input type="date" value={date} max={aujourdhui} onChange={(e) => e.target.value && onDate(e.target.value)} aria-label="Date"
            className="peer w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-3 pr-10 text-[15px] font-semibold text-transparent shadow-sm focus:outline-none focus:ring-2 focus:ring-ls-blue-200 [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer" />
          <span className="pointer-events-none absolute inset-y-0 left-3 right-10 flex items-center text-[15px] font-semibold text-slate-800">{dateLongue(date)}</span>
          <CalendarDays className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-600" />
        </span>
      </label>
    </div>
  );
}

/** Une carte et ses indicateurs (chiffre + libellé + chevron : toute la zone est cliquable) */
function CarteIndicateurs({ carte, ind, choix, onChoix }) {
  const { Icone } = carte;
  return (
    <section className="relative rounded-3xl overflow-hidden text-white shadow-[0_8px_24px_rgba(11,30,69,0.18)] px-4 sm:px-6 pt-4 pb-4 sm:pb-5" style={{ background: carte.fond }}>
      {/* illustration ton sur ton, fondue vers la gauche */}
      <img src={carte.deco} alt="" aria-hidden className="pointer-events-none absolute right-0 bottom-0 h-full w-auto max-w-[42%] object-cover object-left-bottom opacity-40 sm:opacity-100"
        style={{ WebkitMaskImage: "linear-gradient(to right, transparent 0%, #000 45%)", maskImage: "linear-gradient(to right, transparent 0%, #000 45%)" }} />
      <h2 className="relative flex items-center gap-3 text-[19px] sm:text-[29px] font-black tracking-tight leading-tight">
        <Icone className="w-8 h-8 sm:w-11 sm:h-11 shrink-0" strokeWidth={1.8} />
        <span aria-hidden className="w-px h-7 sm:h-9 bg-white/50" />
        <span className="min-w-0">{carte.titre}</span>
      </h2>
      <div className="relative mt-3 flex items-stretch md:pr-[22%]">
        {carte.cles.map((k, i) => {
          const x = ind?.[k];
          const actif = choix === k;
          const valeur = !x || x.chargement ? "…" : x.indisponible ? "—" : nf(x.nombre);
          return (
            <React.Fragment key={k}>
              {i > 0 && <span aria-hidden className="w-px my-2 bg-white/35 shrink-0" />}
              <button type="button" onClick={() => onChoix(k)} aria-pressed={actif} aria-label={`${INDICATEURS_OPS[k].libelle} : ${valeur}`}
                className={`flex-1 min-w-0 rounded-2xl px-1 sm:px-2 py-1.5 sm:py-2 flex flex-col items-center justify-center text-center transition-colors border-2
                  ${actif ? "border-white bg-white/10 shadow-[0_0_0_1px_rgba(255,255,255,0.25)]" : "border-transparent hover:bg-white/10"}`}>
                <span className="flex items-center gap-1">
                  <span className="font-chiffres tabular-nums font-black leading-none text-[38px] sm:text-[58px]">{valeur}</span>
                  <ChevronRight className="w-5 h-5 sm:w-7 sm:h-7 opacity-90" strokeWidth={3} />
                </span>
                <span className="mt-1 text-[13px] sm:text-[19px] font-semibold leading-tight">{INDICATEURS_OPS[k].libelle}</span>
              </button>
            </React.Fragment>
          );
        })}
      </div>
    </section>
  );
}

const Pastille = ({ c, children }) => <span className={`inline-flex items-center px-2.5 sm:px-3 py-0.5 rounded-lg text-[12.5px] sm:text-[15px] font-bold whitespace-nowrap ${c}`}>{children}</span>;
/** États d'un bon (accueil des Opérations, 19/12/2026) : bon de travail du pointage, ou BL d'un convoi seul */
const ETATS_BON = { attendu: ["Attendu", "bg-red-100 text-red-800"], remis: ["Remis", "bg-sky-100 text-sky-800"], recu: ["Reçu", "bg-emerald-100 text-emerald-800"], bl: ["BL du convoi", "bg-slate-100 text-slate-700"] };
const COUL_POINTAGE = { confirme: "bg-emerald-100 text-emerald-800", attente: "bg-amber-100 text-amber-900", retourne: "bg-red-100 text-red-800", aucun: "bg-slate-100 text-slate-700" };
const ETATS_VEH = { immobilise: ["Immobilisé", "bg-[#fbd3b6] text-[#b2470c]"], travail: ["Au travail", "bg-emerald-100 text-emerald-800"], disponible: ["Disponible", "bg-ls-blue-100 text-ls-blue-800"] };

/** Colonnes du tableau de détail, selon l'indicateur */
const jjmm = (d) => (d ? String(d).split("-").reverse().join("/") : "—");
const leJour = (ms) => (ms ? new Date(ms).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");

function colonnes(k, tousSites, actionBon) {
  const site = tousSites ? [{ titre: "Site", rendu: (l) => <span className="mot-entier">{l.site || "—"}</span> }] : [];
  const nom = { titre: "Nom", rendu: (l) => <b className="mot-entier text-[#0B1E45]">{l.nom}</b> };
  const fonction = { titre: "Fonction", rendu: (l) => <span className="mot-entier text-slate-700">{l.fonction || "—"}</span> };
  const vehicule = { titre: "Véhicule", rendu: (l) => (
    <span className="block">
      <b className="text-[#0B1E45] mot-entier">{l.nom}</b>{l.sousTraitant ? <span className="font-normal text-slate-500"> ({l.sousTraitant})</span> : null}
      {l.etat === "immobilise" && (l.cause || l.depuis) ? <span className="block text-[11.5px] sm:text-[12.5px] font-normal text-slate-500 mot-entier">{l.cause}{l.depuis ? ` · depuis le ${l.depuis.split("-").reverse().join("/")}` : ""}{l.chauffeur ? ` · ${l.chauffeur}` : ""}</span> : null}
      {l.etat === "immobilise" && l.maintenancier ? <span className={`block text-[11.5px] sm:text-[12.5px] font-bold mot-entier ${l.aucunMaintenancier ? "text-red-700" : "text-ls-blue-700"}`}>{l.maintenancier}</span> : null}
      {l.etat === "immobilise" && l.detailPanne ? <span className="block text-[11px] sm:text-[12px] font-normal text-slate-600 mot-entier">{l.detailPanne}</span> : null}
      {l.preuves?.length ? <span className="block text-[11px] sm:text-[12px] font-normal text-slate-500 mot-entier">{l.preuves.slice(0, 2).join(" · ")}{l.affecteAilleurs ? ` · affecté à ${l.affecteAilleurs}` : ""}</span> : null}
      {l.superviseur ? <span className={`block text-[11.5px] sm:text-[12.5px] font-semibold mot-entier ${l.superviseur.travail ? "text-emerald-700" : "text-amber-800"}`}>{texteSuperviseur(l.superviseur)}</span> : null}
      {l.ecartMaintenance ? <span className="block text-[11px] sm:text-[12px] font-normal text-amber-800 mot-entier">En panne pour la Maintenance : état à mettre à jour</span> : null}
    </span>) };
  const etatVeh = { titre: "État", rendu: (l) => <Pastille c={ETATS_VEH[l.etat][1]}>{ETATS_VEH[l.etat][0]}{l.etat === "immobilise" && l.jours ? ` · ${l.jours} j` : ""}</Pastille> };
  const situationCol = { titre: "Situation", rendu: (l) => (
    <span className="block"><b className={`mot-entier ${l.travail ? "text-emerald-700" : "text-slate-700"}`}>{l.libelleSituation || "—"}</b>{l.service === "nuit" ? <span className="text-slate-500"> · nuit</span> : null}
      {l.vehicule ? <span className="block text-[11.5px] sm:text-[12.5px] font-mono text-slate-500">{l.vehicule}</span> : null}</span>) };
  const validation = { titre: "Pointage", rendu: (l) => <Pastille c={COUL_POINTAGE[l.etat]}>{STATUTS_POINTAGE_OPS[l.etat]}</Pastille> };
  const objet = { titre: "Objet", rendu: (l) => <span className="mot-entier font-semibold text-[#0B1E45]">{l.titre}</span> };
  const prio = { titre: "Priorité", rendu: (l) => (l.prioritaire ? <Pastille c="bg-red-100 text-red-800">Prioritaire</Pastille> : <Pastille c="bg-amber-100 text-amber-900">À suivre</Pastille>) };
  const statut = { titre: "Statut", rendu: (l) => <Pastille c={l.statut === "En cours" ? "bg-violet-100 text-violet-800" : "bg-slate-100 text-slate-600"}>{l.statut}{l.statut === "En cours" && !l.lue ? " · non lue" : ""}</Pastille> };
  return {
    surplace: [nom, fonction, ...site, situationCol, validation],
    autravail: [nom, fonction, ...site, situationCol, validation],
    pasautravail: [nom, fonction, ...site, situationCol, validation],
    vehicules: [vehicule, { titre: "Type", rendu: (l) => l.type }, { titre: "Site", rendu: (l) => <span className="mot-entier">{l.site}</span> }, etatVeh],
    immobilises: [vehicule, { titre: "Site", rendu: (l) => <span className="mot-entier">{l.site}</span> }, etatVeh],
    disponibles: [vehicule, { titre: "Type", rendu: (l) => l.type }, ...site, etatVeh],
    convois: [{ titre: "Référence", rendu: (l) => <b className="font-mono text-[#0B1E45]">{l.id}</b> }, ...site, { titre: "Trajet", rendu: (l) => <span className="mot-entier">{l.trajet}</span> },
      { titre: "Véhicule", rendu: (l) => <span className="font-mono text-[12px] mot-entier">{l.vehicules.join(", ") || "—"}</span> }],
    bons: [{ titre: "N° du bon", rendu: (l) => (l.bl ? <b className="font-mono text-[#0B1E45]">{l.bl}</b>
        : l.statut === "attendu" && actionBon?.peut(l) ? (
          <button type="button" onClick={(e) => { e.stopPropagation(); actionBon.ajouter(l); }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white text-[12px] sm:text-[13px] font-black shadow-sm whitespace-nowrap">
            <Plus className="w-4 h-4" />Ajouter le bon</button>)
        : <span className="text-slate-400 text-[12px] sm:text-[14px]">Pas encore remis</span>) },
      { titre: "Date", rendu: (l) => {
        const j = l.statut === "attendu" ? joursAttente(l.bon) : 0;
        return (
          <span className="block whitespace-nowrap">
            <b className="font-chiffres text-[#0B1E45]">{jjmm(l.date)}</b>{l.service === "nuit" ? <span className="text-slate-500"> · nuit</span> : null}
            {l.statut === "attendu" && l.bon?.confirmeLe ? <span className={`block text-[11px] sm:text-[12px] font-bold ${j >= JOURS_URGENT ? "text-red-700" : "text-slate-500"}`}>attendu depuis {j ? `${j} j` : "aujourd'hui"}</span> : null}
            {l.bon?.remisLe ? <span className="block text-[11px] sm:text-[12px] text-slate-500">remis le {leJour(l.bon.remisLe)}</span> : null}
            {l.statut === "recu" && l.bon?.recuLe ? <span className="block text-[11px] sm:text-[12px] text-emerald-700">reçu le {leJour(l.bon.recuLe)}</span> : null}
          </span>);
      } },
      { titre: "Véhicule", rendu: (l) => (
        <span className="block"><b className="font-mono text-[#0B1E45]">{l.immat}</b>{l.service === "nuit" ? <span className="text-slate-500"> · nuit</span> : null}
          {tousSites && l.site ? <span className="block text-[11.5px] sm:text-[12.5px] text-slate-500 mot-entier">{l.site}</span> : null}
          {l.chauffeurs?.length ? <span className="block text-[11.5px] sm:text-[12.5px] text-slate-500 mot-entier">{l.chauffeurs.slice(0, 2).join(", ")}</span> : null}
          {l.convoi ? <span className="block text-[11px] sm:text-[12px] font-mono text-slate-500">{l.convoi}</span> : null}
          {l.quantite ? <b className="block text-[12px] sm:text-[13px] font-chiffres text-slate-700">{l.quantite}</b> : null}
        </span>) },
      { titre: "État", rendu: (l) => <Pastille c={ETATS_BON[l.statut]?.[1] || "bg-slate-100 text-slate-700"}>{ETATS_BON[l.statut]?.[0] || l.statut}</Pastille> }],
    alertes: [objet, prio, statut],
    prioritaires: [objet, prio, statut],
  }[k];
}

const PAR_PAGE = 20;

/** Tableau du détail (maquette) : bande d'en-tête grise arrondie, lignes séparées par un trait fin, ligne cliquable */
function TableDetail({ colonnes: cols, lignes, vide, onLigne }) {
  if (!lignes.length) return <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/60 p-6 text-center text-sm font-semibold text-slate-600 flex items-center justify-center gap-2"><Info className="w-4 h-4 text-slate-400" />{vide}</div>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-[14px] sm:text-[17px]">
        <thead>
          <tr>
            {cols.map((c, i) => (
              <th key={i} className={`bg-[#dfe4ee] text-left font-black text-[#0B1E45] px-3 sm:px-7 py-2 sm:py-2.5 whitespace-nowrap ${i === 0 ? "rounded-l-xl" : ""} ${i === cols.length - 1 ? "rounded-r-xl" : ""}`}>{c.titre}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lignes.map((l, i) => (
            <tr key={l.cle || l.id || i} onClick={onLigne ? () => onLigne(l) : undefined} className={onLigne ? "cursor-pointer hover:bg-ls-blue-50/60" : ""}>
              {cols.map((c, j) => <td key={j} className="px-3 sm:px-7 py-2 sm:py-2.5 border-b border-slate-200 align-middle text-slate-800">{c.rendu(l)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Détail de l'indicateur choisi, juste sous les cartes */
export function Detail({ k, x, tousSites, onLigne, pied, actionBon, exporter }) {
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [k, x?.nombre]);
  const def = INDICATEURS_OPS[k];
  const carte = CARTES_OPS.find((c) => c.cles.includes(k));
  const Ic = k === "immobilises" ? Bus : carte.Icone;
  const lignes = x?.lignes || [];
  const pages = Math.max(1, Math.ceil(lignes.length / PAR_PAGE));
  const vues = lignes.slice(page * PAR_PAGE, page * PAR_PAGE + PAR_PAGE);
  return (
    <section className="rounded-3xl bg-white border border-slate-200 shadow-[0_6px_24px_rgba(11,30,69,0.08)] px-3 sm:px-5 py-4">
      <h2 className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1">
        <Ic className="w-8 h-8 sm:w-9 sm:h-9 text-[#0B1E45] shrink-0" strokeWidth={1.8} />
        <span aria-hidden className="w-px h-7 bg-slate-300" />
        <span className="text-[20px] sm:text-[28px] font-black tracking-tight text-[#0B1E45] leading-tight">{def.titre}</span>
        {x && !x.chargement && !x.indisponible && <span className="text-[15px] sm:text-[19px] text-slate-700">— {nf(x.nombre)} résultat{x.nombre > 1 ? "s" : ""}</span>}
      </h2>
      {x?.note && <p className="mt-2 px-1 text-[11.5px] text-amber-800 flex gap-1.5"><Info className="w-3.5 h-3.5 shrink-0 mt-px" />{x.note}</p>}
      {/* 22/12/2026 : la liste ouverte se télécharge (camions : immobilisés avec leur cause, puis au travail ; personnes sur le site) */}
      {exporter && x && !x.chargement && !x.indisponible && (
        <div className="mt-3 px-1 space-y-1">
          <p className="text-[11.5px] font-bold text-slate-600">{["vehicules", "immobilises", "disponibles"].includes(k) ? "Télécharger les camions et engins : immobilisés (avec la cause), au travail, disponibles"
            : ["surplace", "autravail", "pasautravail"].includes(k) ? "Télécharger les personnes sur le site : au travail et pas au travail" : "Télécharger cette liste"}</p>
          <BoutonsExport compact auteur={exporter.auteur} rubrique="OPÉRATIONS" onToast={exporter.onToast} obtenir={() => exportIndicateur(k, exporter.donnees())} />
        </div>
      )}
      <div className="mt-3">
        {!x || x.chargement ? (
          <div className="py-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />Chargement…</div>
        ) : x.indisponible ? (
          <div className="rounded-2xl border-2 border-dashed border-red-200 bg-red-50/50 p-6 text-center text-sm font-bold text-red-800 flex items-center justify-center gap-2"><AlertTriangle className="w-4 h-4" />Donnée indisponible</div>
        ) : (
          <TableDetail colonnes={colonnes(k, tousSites, actionBon)} lignes={vues} vide={def.vide} onLigne={onLigne} />
        )}
      </div>
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-center gap-3 text-sm">
          <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)} className="w-9 h-9 rounded-full border border-slate-300 flex items-center justify-center disabled:opacity-40"><ChevronLeft className="w-4 h-4" /></button>
          <span className="font-bold text-slate-700 font-chiffres">{page * PAR_PAGE + 1}–{Math.min(lignes.length, (page + 1) * PAR_PAGE)} sur {nf(lignes.length)}</span>
          <button type="button" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} className="w-9 h-9 rounded-full border border-slate-300 flex items-center justify-center disabled:opacity-40"><ChevronRight className="w-4 h-4" /></button>
        </div>
      )}
      {pied}
    </section>
  );
}

/**
 * Accueil des Opérations.
 * ind = résultat de indicateursAccueilOps ; choix / onChoix = indicateur ouvert ; onLigne(k, ligne) ; cliquable(k) ;
 * piedDetail(k) = actions sous le détail ; demo = aperçu de la maquette (mention « Données de démonstration »).
 */
export default function AccueilOperations({ site, sites, onSite, date, aujourdhui, onDate, ind, choix, onChoix, onLigne, cliquable = () => false, piedDetail, actionBon = null, demo = false, apresCartes = null, exporter = null, sansCartes = false, children }) {
  const refDetail = useRef(null);
  const choisir = (k) => {
    onChoix(k);
    // Téléphone : amener le détail dans la zone visible
    requestAnimationFrame(() => refDetail.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  };
  return (
    <div className="space-y-4">
      <Bandeau />
      <Filtres site={site} sites={sites} onSite={onSite} date={date} aujourdhui={aujourdhui} onDate={onDate} />
      {!sansCartes && <div className="grid gap-3 sm:gap-4 md:grid-cols-2">
        {CARTES_OPS.map((c) => <CarteIndicateurs key={c.id} carte={c} ind={ind} choix={choix} onChoix={choisir} />)}
      </div>}
      {apresCartes}
      <div ref={refDetail} className="scroll-mt-4">
        {!sansCartes && choix && INDICATEURS_OPS[choix] && (
          <Detail k={choix} x={ind?.[choix]} tousSites={!site} onLigne={cliquable(choix) ? (l) => onLigne(choix, l) : undefined} pied={piedDetail ? piedDetail(choix) : null} actionBon={actionBon}
            exporter={exporter ? { ...exporter, donnees: () => ({ ind, site: site || "", date }) } : null} />
        )}
      </div>
      {children}
      {demo && <div className="-mx-4 mt-2 bg-[#0B1E45] text-white/90 text-center italic text-sm py-3">Données de démonstration</div>}
    </div>
  );
}
