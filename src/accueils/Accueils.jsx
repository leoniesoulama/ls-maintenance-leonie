// =====================================================================
// TROIS ACCUEILS SELON LE PROFIL (maquette « Accueils LS » de Mme SOULAMA, 16/12/2026)
//   - Accueil général (administratif, superviseurs, responsables, Direction) : recherche, « Demande de paiement »,
//     douze modules selon les droits ;
//   - Mon espace atelier (maintenanciers) : Pointage, Mes interventions, Demander une pièce, Mon dossier administratif ;
//   - Mon espace terrain (chauffeurs, opérateurs, débâcheurs) : voir terrain/EspaceTerrain.jsx (mêmes éléments).
// Même en-tête bleu marine avec la cloche (nombre réel de notifications non lues) sur les trois accueils.
// =====================================================================
import { EtatBonPanne, BoutonAvoirRecu } from "../maintenance/BonIntervention";
import React, { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot, query, where, orderBy, limit } from "firebase/firestore";
import {
  Bell, Search, CreditCard, ChevronRight, HardHat, Truck, Wrench, ShieldCheck, Boxes, Users, Files, Coins, Handshake, ReceiptText,
  ClipboardCheck, BarChart3, Clock, Cog, FolderOpen, MapPin, User, Inbox, CheckCircle2, Bike, Wallet, BookOpen, HelpCircle, Package, Gauge, Hourglass, Hammer } from "lucide-react";
import MonTravail from "../maintenance/MonTravail";
import { mesTravauxDuJour } from "../../functions/shared/maintenance/mon-travail.js";
import { ouvrirAide } from "../aide/store";
import { db } from "../firebase";
import BoutonVoix from "../BoutonVoix";
import Logo from "../Logo";
import { consommerLien } from "../lienEntrant";
import { BoutonRetour, ChargementZone, FlecheRetour } from "../habillage";
import { useNavigation } from "../navigation";
import { cartesAutorisees, rechercherAccueil, peutDemanderPaiement } from "../../functions/shared/espaces.js";
import { intervenantsDe } from "../../functions/shared/maintenance/cycle.js";
import { cleMotsTries } from "../../functions/shared/caisse/personnel.js";

const MARINE = "#0B1E45";

// ---------------------------------------------------------------- Cloche : notifications personnelles non lues
export function useNonLues(uid) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!uid) return undefined;
    const q = query(collection(db, "notifications"), where("uids", "array-contains", uid), orderBy("at", "desc"), limit(200));
    return onSnapshot(q, (s) => setN(s.docs.filter((d) => !d.data().lus?.[uid]).length), () => setN(0));
  }, [uid]);
  return n;
}

export function Cloche({ uid, onClick }) {
  const n = useNonLues(uid);
  return (
    <button onClick={onClick} aria-label={n ? `${n} notification(s) non lue(s)` : "Notifications"} title="Mes notifications"
      className="relative w-12 h-12 -mr-1 rounded-full flex items-center justify-center text-white hover:bg-white/10 shrink-0">
      <Bell className="w-8 h-8" strokeWidth={2.2} />
      {n > 0 && (
        <span className="absolute top-0.5 right-0 min-w-[22px] h-[22px] px-1 rounded-full bg-red-600 border-2 border-[#0B1E45] text-white text-[12px] font-black flex items-center justify-center font-chiffres">
          {n > 99 ? "99+" : n}
        </span>
      )}
    </button>
  );
}

const initiales = (nom) => String(nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();

/** En-tête bleu marine commun : logo LS, titre facultatif, compte, cloche */
export function EnTeteAccueil({ titre = "", session, onMenu, onCloche }) {
  const pas = useNavigation();
  return (
    <header className="sticky top-0 z-30 shadow-lg" style={{ background: MARINE }}>
      <div className="max-w-5xl mx-auto px-3 sm:px-5 h-[64px] sm:h-[68px] flex items-center gap-2 sm:gap-3">
        {pas > 0 && <span className="text-white"><FlecheRetour /></span>}
        <span className="flex items-center gap-2 shrink-0">
          <Logo size={30} />
          <span className="text-white leading-[1.05]">
            <span className="block font-black text-[15px] sm:text-[17px] tracking-tight">LOGISTIC</span>
            <span className="block font-bold text-[10px] sm:text-[11.5px] tracking-tight">&amp;TRANSPORT</span>
          </span>
        </span>
        <span aria-hidden className="w-px h-9 bg-white/40 shrink-0" />
        <span className="flex-1 min-w-0 text-white font-black text-[15px] min-[400px]:text-lg sm:text-xl truncate">{titre}</span>
        <BoutonVoix />
        <button onClick={() => ouvrirAide({})} title="Mode d'emploi" aria-label="Mode d'emploi"
          className="w-10 h-10 rounded-full bg-ls-orange-500 hover:bg-ls-orange-600 text-white flex items-center justify-center shrink-0 shadow">
          <BookOpen className="w-5 h-5" />
        </button>
        {onMenu && (
          <button onClick={onMenu} title="Mon compte" aria-label="Mon compte"
            className="w-9 h-9 rounded-full bg-white/10 border border-white/30 text-white text-xs font-black flex items-center justify-center shrink-0 hover:bg-white/20">
            {initiales(session?.nom)}
          </button>
        )}
        {session?.uid && <Cloche uid={session.uid} onClick={onCloche} />}
      </div>
    </header>
  );
}

/** Bandeau illustré : titre à gauche sur le bleu marine, photo à droite coupée en biais, liseré orange */
export function Banniere({ titre, photo, haut = "h-[150px] sm:h-[170px]", coupe = 34 }) {
  const biais = `polygon(${coupe}% 0, 100% 0, 100% 100%, 0 100%)`;
  return (
    <div className={`relative overflow-hidden ${haut}`} style={{ background: MARINE }}>
      <div className="absolute inset-y-0 right-0 w-[58%] sm:w-[56%]">
        <div className="absolute inset-0 -translate-x-[10px] bg-ls-orange-500" style={{ clipPath: biais }} />
        <img src={photo} alt="" className="absolute inset-0 w-full h-full object-cover" style={{ clipPath: biais }} />
      </div>
      <h1 className="relative h-full max-w-[54%] flex items-center px-4 sm:px-8 text-white font-black text-[25px] min-[400px]:text-[28px] sm:text-[40px] leading-[1.08] tracking-tight">{titre}</h1>
    </div>
  );
}

/** Grand bouton coloré de l'espace terrain et de l'espace atelier : toute la surface est tactile */
const COULEURS_BOUTON = {
  bleu: "from-[#1747C9] to-[#0B35A8]", orange: "from-ls-orange-500 to-[#E25E12]", vert: "from-emerald-600 to-[#0E7A3C]", violet: "from-purple-700 to-[#5B1497]",
};
export function GrandBouton({ couleur, Icone, titre, sous = "", onClick, grand = false, badge = 0 }) {
  return (
    <button onClick={onClick}
      className={`w-full rounded-2xl bg-gradient-to-b ${COULEURS_BOUTON[couleur]} text-white shadow-lg active:scale-[0.99] transition-transform text-left px-4 ${grand ? "py-5" : "py-4"}`}>
      <span className="flex items-center gap-3">
        <Icone className={`${grand ? "w-12 h-12" : "w-10 h-10"} shrink-0`} strokeWidth={1.9} />
        <span aria-hidden className={`w-px ${grand ? "h-12" : "h-10"} bg-white/60 shrink-0`} />
        <span className={`flex-1 min-w-0 font-black leading-tight ${grand ? "text-[26px] min-[400px]:text-[28px] sm:text-[32px]" : "text-[20px] min-[400px]:text-[22px] sm:text-[26px]"}`}>{titre}</span>
        {badge > 0 && <span className="min-w-[30px] h-[30px] px-1.5 rounded-full bg-white text-[#0B1E45] text-sm font-black flex items-center justify-center shrink-0 font-chiffres">{badge}</span>}
        <ChevronRight className="w-7 h-7 shrink-0" strokeWidth={2.6} />
      </span>
      {sous && <span className="block mt-2.5 text-center text-[13px] sm:text-sm font-bold text-white/95">{sous}</span>}
    </button>
  );
}

/** Entrée « Mode d'emploi » des accueils (16/12/2026) : questions illustrées sur toute l'application */
export function CarteModeEmploi({ compact = false }) {
  return (
    <button onClick={() => ouvrirAide({})}
      className={`w-full rounded-2xl bg-white border-2 border-ls-orange-200 shadow-sm hover:shadow-md flex items-center gap-3 text-left ${compact ? "p-3" : "p-4"}`}>
      <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-ls-orange-500 to-[#E25E12] text-white flex items-center justify-center shadow shrink-0"><BookOpen className="w-7 h-7" /></span>
      <span className="flex-1 min-w-0">
        <span className="block font-black text-[#0B1E45] text-[16px] leading-tight">Mode d'emploi</span>
        <span className="block text-[12px] text-slate-500 leading-snug mt-0.5">Comment faire ? Toutes les questions, avec des images</span>
      </span>
      <ChevronRight className="w-6 h-6 text-ls-orange-500 shrink-0" />
    </button>
  );
}

/** Petit bouton de service (espace terrain : panne, ÉPI, transport, prêt ou avance) */
export function PetitBouton({ Icone, titre, sous, teinte, onClick }) {
  return (
    <button onClick={onClick} className="rounded-2xl bg-white border border-slate-200 shadow-sm hover:shadow-md p-3 flex items-center gap-3 text-left min-h-[72px]">
      <span className={`w-11 h-11 rounded-xl bg-gradient-to-br ${teinte} text-white flex items-center justify-center shadow-sm shrink-0`}><Icone className="w-6 h-6" /></span>
      <span className="min-w-0"><span className="block font-black text-[#0B1E45] text-sm leading-tight">{titre}</span><span className="block text-[11px] text-slate-500 leading-tight mt-0.5">{sous}</span></span>
    </button>
  );
}

// ---------------------------------------------------------------- Accueil général
const DECO_CARTES = {
  pilotage: { Icone: Gauge, teinte: "from-[#0B1E45] to-ls-blue-700" },
  operations: { Icone: HardHat, teinte: "from-[#1747C9] to-[#0B35A8]" },
  flotte: { Icone: Truck, teinte: "from-ls-orange-500 to-[#E25E12]" },
  maintenance: { Icone: Wrench, teinte: "from-emerald-500 to-emerald-700" },
  hse: { Icone: ShieldCheck, teinte: "from-emerald-500 to-emerald-700" },
  achats: { Icone: Boxes, teinte: "from-[#1747C9] to-[#0B35A8]" },
  rh: { Icone: Users, teinte: "from-purple-600 to-purple-800" },
  administration: { Icone: Files, teinte: "from-purple-600 to-purple-800" },
  comptabilite: { Icone: Coins, teinte: "from-ls-orange-500 to-[#E25E12]" },
  commercial: { Icone: Handshake, teinte: "from-[#1747C9] to-[#0B35A8]" },
  facturation: { Icone: ReceiptText, teinte: "from-ls-orange-500 to-[#E25E12]" },
  taches: { Icone: ClipboardCheck, teinte: "from-emerald-500 to-emerald-700" },
  direction: { Icone: BarChart3, teinte: "from-purple-600 to-purple-800" },
};

function CarteModule({ c, onClick }) {
  const { Icone, teinte } = DECO_CARTES[c.k];
  const plein = c.k === "operations";
  return (
    <button onClick={onClick} title={c.sous}
      className={`relative rounded-2xl p-2 sm:p-2.5 flex items-center gap-3 text-left shadow-md active:scale-[0.99] transition-transform min-h-[68px] sm:min-h-[80px] ${plein ? `bg-gradient-to-b ${teinte} text-white` : "bg-white border border-slate-200"} ${c.bientot ? "opacity-60" : ""}`}>
      <span className={`w-[50px] h-[50px] sm:w-[58px] sm:h-[58px] rounded-xl flex items-center justify-center shrink-0 ${plein ? "" : `bg-gradient-to-br ${teinte} text-white shadow-sm`}`}>
        <Icone className="w-8 h-8 sm:w-9 sm:h-9" strokeWidth={1.8} />
      </span>
      <span aria-hidden className={`w-px h-10 shrink-0 ${plein ? "bg-white/60" : "bg-slate-300"}`} />
      <span className="flex-1 min-w-0">
        <span className={`block font-black text-[17px] leading-[1.15] mot-entier ${plein ? "text-white" : "text-[#0B1E45]"}`}>{c.titre}</span>
        {c.bientot && <span className="block text-[11px] font-bold text-slate-500 mt-0.5">Bientôt disponible</span>}
      </span>
      <ChevronRight className={`w-6 h-6 shrink-0 ${plein ? "text-white" : "text-[#0B1E45]"}`} strokeWidth={2.6} />
    </button>
  );
}

const ICONES_RESULTAT = { site: MapPin, engin: Truck, personne: User, rubrique: ChevronRight };

export function AccueilGeneral({ session, modules, encadrement, sites = [], engins = [], personnes = [], onOuvrir, onDemandePaiement, onRapportHse, onDossier = null, onMenu, onCloche, onToast, version, avant = null, tete = null }) {
  const cartes = useMemo(() => cartesAutorisees({ modules, u: session, encadrement }), [modules, session, encadrement]);
  const [q, setQ] = useState("");
  const [carte, setCarte] = useState(null);
  const resultats = useMemo(() => rechercherAccueil(q, { cartes, sites, engins, personnes, modules }), [q, cartes, sites, engins, personnes, modules]);
  // Questions du mode d'emploi dans la recherche de l'accueil (chargées à la demande)
  const [aide, setAide] = useState(null);
  useEffect(() => {
    if (q.trim().length < 2) return;
    if (!aide) Promise.all([import("../../functions/shared/aide/contenu.js"), import("../../functions/shared/aide/index.js")]).then(([c, i]) => setAide({ c, i })).catch(() => {});
  }, [q, aide]);
  const questions = useMemo(() => (aide && q.trim().length >= 2 ? aide.i.rechercherAide(q, aide.c.QUESTIONS, { modules, max: 4 }) : []), [aide, q, modules]);
  const ouvrirCarte = (c) => {
    if (c.bientot) { onToast?.("Ce module sera bientôt disponible.", "info"); return; }
    if (c.direct || c.rubriques.length === 1) { onOuvrir(c.rubriques[0]); return; }
    setCarte(c); window.scrollTo(0, 0);
  };
  const paiement = peutDemanderPaiement(session, modules);
  if (carte) {
    const { Icone, teinte } = DECO_CARTES[carte.k];
    return (
      <div className="min-h-screen bg-slate-50">
        <EnTeteAccueil titre="Encadrement" session={session} onMenu={onMenu} onCloche={onCloche} />
        <main className="max-w-3xl mx-auto p-4 space-y-4">
          <BoutonRetour onClick={() => setCarte(null)}>Accueil général</BoutonRetour>
          <div className="flex items-center gap-3">
            <span className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${teinte} text-white flex items-center justify-center shadow-md`}><Icone className="w-8 h-8" /></span>
            <h1 className="text-2xl font-black text-[#0B1E45] leading-tight">{carte.titre}</h1>
          </div>
          <ul className="space-y-2">
            {carte.rubriques.map((r) => (
              <li key={r.k}>
                <button onClick={() => onOuvrir(r)} className="w-full rounded-2xl bg-white border border-slate-200 shadow-sm hover:shadow-md p-4 flex items-center gap-3 text-left">
                  <span className={`w-11 h-11 rounded-xl bg-gradient-to-br ${teinte} text-white flex items-center justify-center shrink-0`}><Icone className="w-6 h-6" /></span>
                  <span className="flex-1 min-w-0"><span className="block font-black text-[#0B1E45]">{r.titre}</span>{r.sous && <span className="block text-xs text-slate-500">{r.sous}</span>}</span>
                  <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
                </button>
              </li>
            ))}
          </ul>
        </main>
      </div>
    );
  }
  return (
    <div className="min-h-screen bg-slate-50 pb-8">
      <EnTeteAccueil titre="Encadrement" session={session} onMenu={onMenu} onCloche={onCloche} />
      {/* Fin de service tout en haut de l'accueil général (22/12/2026) */}
      {tete && <div className="max-w-5xl mx-auto px-3 sm:px-5 pt-3">{tete}</div>}
      {/* Mon dossier administratif à tout moment, prêt ou avance compris (22/12/2026) */}
      {onDossier && (
        <div className="max-w-5xl mx-auto px-3 sm:px-5 pt-3">
          <button onClick={onDossier} className="w-full rounded-2xl bg-white border border-slate-200 shadow-sm p-3 flex items-center gap-3 text-left hover:border-ls-blue-300">
            <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-purple-700 to-purple-500 text-white flex items-center justify-center shrink-0 shadow-sm"><FolderOpen className="w-5 h-5" /></span>
            <span className="flex-1 min-w-0">
              <span className="block font-black text-[15px] text-[#0B1E45]">Mon dossier administratif</span>
              <span className="block text-[12px] text-slate-500">Fiches de paie, jours de travail, documents, prêt ou avance</span>
            </span>
            <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
          </button>
        </div>
      )}
      <div className="max-w-5xl mx-auto"><Banniere titre="Accueil général" photo="/banniere-general.jpg" coupe={16} haut="h-[130px] sm:h-[160px]" /></div>
      <main className="max-w-5xl mx-auto px-3 sm:px-5 py-4 space-y-4">
        {avant}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-5 h-5 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un site, un véhicule, un dossier…" aria-label="Rechercher"
              className="w-full pl-11 pr-3 py-3 rounded-xl border border-slate-300 bg-white text-sm sm:text-[15px] shadow-sm focus:outline-none focus:ring-2 focus:ring-ls-blue-300" />
            {q.trim().length >= 2 && (
              <div className="absolute z-20 left-0 right-0 mt-1.5 rounded-2xl bg-white border border-slate-200 shadow-xl max-h-[60vh] overflow-y-auto overscroll-contain">
                {questions.map((x) => (
                  <button key={x.id} onClick={() => { setQ(""); ouvrirAide({ question: x.id }); }} className="w-full px-3 py-2.5 flex items-center gap-3 text-left hover:bg-ls-orange-50 border-b border-slate-100">
                    <span className="w-9 h-9 rounded-xl bg-ls-orange-50 text-ls-orange-700 flex items-center justify-center shrink-0"><HelpCircle className="w-5 h-5" /></span>
                    <span className="min-w-0"><span className="block font-bold text-slate-800 mot-entier">{x.q}</span><span className="block text-[11px] text-slate-500">Mode d'emploi</span></span>
                  </button>
                ))}
                {!resultats.length ? (
                  <button onClick={() => { const t = q; setQ(""); ouvrirAide({ q: t }); }} className="w-full p-4 text-sm text-slate-500 text-center hover:bg-slate-50">
                    {questions.length ? "Rien d'autre parmi ce que vous pouvez consulter." : "Aucun résultat parmi ce que vous pouvez consulter."} <span className="font-black text-ls-blue-700">Chercher dans le mode d'emploi</span>
                  </button>
                )
                  : resultats.map((r, i) => {
                    const I = ICONES_RESULTAT[r.sorte] || ChevronRight;
                    return (
                      <button key={i} onClick={() => { setQ(""); onOuvrir(r.cible); }} className="w-full px-3 py-2.5 flex items-center gap-3 text-left hover:bg-slate-50 border-b border-slate-100 last:border-b-0">
                        <span className="w-9 h-9 rounded-xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0"><I className="w-5 h-5" /></span>
                        <span className="min-w-0"><span className={`block font-bold text-slate-800 mot-entier ${r.sorte === "engin" ? "font-mono" : ""}`}>{r.titre}</span><span className="block text-[11px] text-slate-500">{r.sous}</span></span>
                      </button>
                    );
                  })}
              </div>
            )}
          </div>
          {paiement && (
            <button onClick={onDemandePaiement} className="sm:w-auto px-5 py-3 rounded-xl bg-gradient-to-b from-ls-orange-500 to-[#E25E12] text-white font-black text-[15px] shadow-md flex items-center justify-center gap-2.5 whitespace-nowrap">
              <CreditCard className="w-6 h-6" /> Demande de paiement
            </button>
          )}
          {onRapportHse && (
            <button onClick={onRapportHse} className="sm:w-auto px-5 py-3 rounded-xl bg-gradient-to-b from-ls-blue-600 to-ls-blue-800 text-white font-black text-[15px] shadow-md flex items-center justify-center gap-2.5 whitespace-nowrap">
              <ShieldCheck className="w-6 h-6" /> Mon rapport HSE du jour
            </button>
          )}
        </div>
        {!cartes.length ? (
          <div className="rounded-2xl bg-white border-2 border-dashed border-slate-200 p-6 text-center text-sm text-slate-500"><Inbox className="w-9 h-9 mx-auto text-slate-300 mb-2" />Aucun module ne vous est encore attribué. Voyez avec la Direction générale.</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 auto-rows-fr">
            {cartes.map((c) => <CarteModule key={c.k} c={c} onClick={() => ouvrirCarte(c)} />)}
          </div>
        )}
        <CarteModeEmploi />
        {version && <p className="text-center text-xs text-slate-400 pt-2">{version}</p>}
      </main>
    </div>
  );
}

// ---------------------------------------------------------------- Mon espace atelier
/** Interventions attribuées : ouvertes d'abord (plus anciennes en tête), puis terminées depuis 30 jours */
export function mesInterventions(entries = [], nom, maintenant = Date.now()) {
  const cle = cleMotsTries(String(nom || "").split(" (")[0]);
  if (!cle) return { ouvertes: [], terminees: [] };
  const miennes = entries.filter((e) => !e?._supprime && intervenantsDe(e).some((n) => cleMotsTries(n) === cle));
  const ts = (e) => Date.parse(typeof e.ts === "string" ? e.ts : e.ts?.toDate?.()?.toISOString?.() || "") || 0;
  const ouvertes = miennes.filter((e) => e.statut !== "termine").sort((a, b) => ts(a) - ts(b));
  const terminees = miennes.filter((e) => e.statut === "termine" && (Date.parse(e.closed_at || "") || ts(e)) >= maintenant - 30 * 86400000)
    .sort((a, b) => (Date.parse(b.closed_at || "") || ts(b)) - (Date.parse(a.closed_at || "") || ts(a)));
  return { ouvertes, terminees };
}

function LigneIntervention({ e, libelleType, onClick }) {
  const fini = e.statut === "termine";
  const jour = String(typeof e.ts === "string" ? e.ts : "").slice(0, 10).split("-").reverse().join("/");
  return (
    <button onClick={onClick} className={`w-full rounded-2xl bg-white border shadow-sm p-3 flex items-start gap-3 text-left border-l-[5px] ${fini ? "border-slate-200 border-l-slate-300" : "border-emerald-200 border-l-emerald-500"}`}>
      <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${fini ? "bg-slate-100 text-slate-500" : "bg-gradient-to-br from-emerald-600 to-emerald-500 text-white"}`}>{fini ? <CheckCircle2 className="w-6 h-6" /> : <Wrench className="w-6 h-6" />}</span>
      <span className="flex-1 min-w-0">
        <span className="flex items-center gap-2 flex-wrap">
          <span className="font-black font-mono text-[#0B1E45]">{e.camion || "Engin"}</span>
          <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${fini ? "bg-slate-100 text-slate-600" : "bg-emerald-50 text-emerald-700"}`}>{fini ? "Terminée" : "À faire"}</span>
        </span>
        <span className="block text-[12px] text-slate-500 mt-0.5">
          {(e.ticket_numero || e.ot_numero) && <>{e.ticket_numero || e.ot_numero} · </>}{libelleType(e.type)}{e.site ? ` · ${e.site}` : ""}{jour ? ` · ${jour}` : ""}
        </span>
        {e.description && <span className="block text-sm font-semibold text-slate-800 mt-1 line-clamp-2">{e.description}</span>}
        {!fini && <EtatBonPanne e={e} compact />}
      </span>
      <ChevronRight className="w-5 h-5 text-slate-400 shrink-0 mt-3" />
    </button>
  );
}

export function EspaceAtelier({ session, entries, libelleType = (t) => t, onMenu, onCloche, onToast,
  rendreFiche, onDemanderPiece, onFicheVehicule, onOuvrirMaintenance, onPieces, Pointage, Dossier, autres = [], onModule, onTravail, sites = [] }) {
  // Lien d'une notification : « /?espace=dossier » (dossier), « /?espace=intervention&id=… » (l'intervention attribuée)
  const [depart] = useState(() => { const l = consommerLien("espace"); return { l, id: l === "intervention" ? consommerLien("id") : null }; });
  const [vue, setVue] = useState(depart.l === "dossier" ? "dossier" : depart.l === "intervention" ? "interventions" : "accueil");
  const [ouverte, setOuverte] = useState(depart.id);
  const { ouvertes, terminees } = useMemo(() => mesInterventions(entries || [], session.nom), [entries, session.nom]);
  const fiche = ouverte && (entries || []).find((e) => e.id === ouverte);
  const aRecevoir = ouvertes.filter((e) => e.bon_intervention?.statut === "attribue");
  const travauxJour = useMemo(() => mesTravauxDuJour(entries || [], session.nom).length, [entries, session.nom]);
  const retour = <BoutonRetour onClick={() => setVue("accueil")}>Mon espace atelier</BoutonRetour>;
  if (vue !== "accueil") {
    return (
      <div className="min-h-screen bg-slate-50 pb-10">
        <EnTeteAccueil session={session} onMenu={onMenu} onCloche={onCloche} />
        <main className="max-w-3xl mx-auto p-4 space-y-4">
          {retour}
          {vue === "pointage" && Pointage}
          {vue === "dossier" && Dossier}
          {/* v649 : le maintenancier enregistre lui-même son travail (compte pour sa ration) */}
          {vue === "travail" && <MonTravail session={session} entries={entries} sites={sites} onEnregistrer={onTravail} onToast={onToast} />}
          {vue === "interventions" && (
            <>
              <h1 className="flex items-center gap-3 text-2xl font-black text-[#0B1E45]"><span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-600 to-emerald-500 text-white flex items-center justify-center"><Wrench className="w-7 h-7" /></span>Mes interventions</h1>
              {entries === null ? <ChargementZone /> : (
                <>
                  <h2 className="text-sm font-black text-slate-600">À faire ({ouvertes.length})</h2>
                  {!ouvertes.length ? <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-5 text-center text-sm text-slate-500">Aucune intervention ne vous est attribuée en ce moment.</div>
                    : <div className="space-y-2">{ouvertes.map((e) => <LigneIntervention key={e.id} e={e} libelleType={libelleType} onClick={() => setOuverte(e.id)} />)}</div>}
                  {terminees.length > 0 && <>
                    <h2 className="text-sm font-black text-slate-600 pt-2">Terminées depuis 30 jours ({terminees.length})</h2>
                    <div className="space-y-2">{terminees.map((e) => <LigneIntervention key={e.id} e={e} libelleType={libelleType} onClick={() => setOuverte(e.id)} />)}</div>
                  </>}
                </>
              )}
            </>
          )}
        </main>
        {fiche && rendreFiche(fiche, () => setOuverte(null), (
          <div className="space-y-2">
          {/* Bon d'intervention (22/12/2026) : « Avoir reçu » démarre le temps prévu */}
          <BoutonAvoirRecu e={fiche} nom={session.nom} onToast={onToast} />
          {fiche.statut !== "termine" && <EtatBonPanne e={fiche} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {onFicheVehicule && fiche.camion && <button onClick={() => onFicheVehicule(fiche)} className="py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black flex items-center justify-center gap-2"><Truck className="w-5 h-5" /> Fiche du véhicule</button>}
            {onDemanderPiece && fiche.statut !== "termine" && <button onClick={() => onDemanderPiece(fiche)} className="py-3 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black flex items-center justify-center gap-2"><Cog className="w-5 h-5" /> Demander une pièce</button>}
          </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <EnTeteAccueil session={session} onMenu={onMenu} onCloche={onCloche} />
      <div className="max-w-3xl mx-auto"><Banniere titre={<>Mon espace<br />atelier</>} photo="/banniere-atelier.jpg" coupe={36} haut="h-[170px] sm:h-[190px]" /></div>
      <main className="max-w-3xl mx-auto px-3 sm:px-4 py-5 space-y-3.5">
        {aRecevoir.length > 0 && (
          <button onClick={() => { setVue("interventions"); if (aRecevoir.length === 1) setOuverte(aRecevoir[0].id); }}
            className="w-full rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white p-4 text-left shadow-md flex items-center gap-3 animate-pulse">
            <Hourglass className="w-8 h-8 shrink-0" />
            <span><span className="block font-black text-lg">{aRecevoir.length > 1 ? `${aRecevoir.length} bons d'intervention à recevoir` : `Bon d'intervention : ${aRecevoir[0].camion || "engin"}`}</span>
              <span className="block text-sm">Touchez ici puis « Avoir reçu » : le temps prévu commence.</span></span>
          </button>
        )}
        <GrandBouton couleur="bleu" Icone={Clock} titre="Pointage" onClick={() => setVue("pointage")} />
        {onTravail && <GrandBouton couleur="vert" Icone={Hammer} titre="Mon travail du jour" badge={travauxJour} grand
          sous={travauxJour ? `${travauxJour} travail${travauxJour > 1 ? "x" : ""} enregistré${travauxJour > 1 ? "s" : ""} aujourd'hui` : "À faire chaque jour : sinon pas de ration"} onClick={() => setVue("travail")} />}
        <GrandBouton couleur="vert" Icone={Wrench} titre="Mes interventions" badge={ouvertes.length} onClick={() => setVue("interventions")} />
        <GrandBouton couleur="orange" Icone={Cog} titre="Demander une pièce" onClick={() => onDemanderPiece?.(null)} />
        {onPieces && <GrandBouton couleur="bleu" Icone={Package} titre="Suivi des pièces" sous="Pièces reçues, à poser" onClick={onPieces} />}
        <GrandBouton couleur="violet" Icone={FolderOpen} titre={<>Mon dossier<br />administratif</>} onClick={() => setVue("dossier")} />
        <CarteModeEmploi compact />
        {onOuvrirMaintenance && (
          <button onClick={onOuvrirMaintenance} className="w-full pt-2 text-center text-sm font-bold text-ls-blue-700 underline underline-offset-4 flex items-center justify-center gap-1.5">
            <Wrench className="w-4 h-4" /> Ouvrir la Maintenance (saisies, tâches, stock)
          </button>
        )}
        {/* Aucun accès perdu (16/12/2026) : les autres modules du compte restent ouvrables d'ici */}
        {autres.length > 0 && onModule && (
          <div className="pt-1">
            <p className="text-xs font-bold text-slate-500 text-center mb-2">Mes autres services</p>
            <div className="flex flex-wrap justify-center gap-2">
              {autres.map((m) => (
                <button key={m.k} onClick={() => onModule(m.k)} className="px-3.5 py-2 rounded-full bg-white border border-slate-200 shadow-sm text-sm font-bold text-[#0B1E45] flex items-center gap-1.5">
                  {m.titre} <ChevronRight className="w-4 h-4 text-slate-400" />
                </button>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}


/**
 * Espace coursier (Mme SOULAMA, 16/12/2026) : comme les chauffeurs, son menu seulement : ses courses (et son pointage,
 * dans le module Coursiers), la Caisse, son dossier administratif. Le profil s'ouvre par ses initiales en haut.
 */
export function EspaceCoursier({ session, onMenu, onCloche, onCourses, onCaisse, onPieces, Dossier }) {
  const [depart] = useState(() => consommerLien("espace"));
  const [vue, setVue] = useState(depart === "dossier" ? "dossier" : "accueil");
  if (vue === "dossier") {
    return (
      <div className="min-h-screen bg-slate-50 pb-10">
        <EnTeteAccueil session={session} onMenu={onMenu} onCloche={onCloche} />
        <main className="max-w-3xl mx-auto p-4 space-y-4">
          <BoutonRetour onClick={() => setVue("accueil")}>Mon espace coursier</BoutonRetour>
          {Dossier}
        </main>
      </div>
    );
  }
  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <EnTeteAccueil session={session} onMenu={onMenu} onCloche={onCloche} />
      <div className="max-w-3xl mx-auto"><Banniere titre={<>Mon espace<br />coursier</>} photo="/banniere-general.jpg" coupe={36} haut="h-[170px] sm:h-[190px]" /></div>
      <main className="max-w-3xl mx-auto px-3 sm:px-4 py-5 space-y-3.5">
        <GrandBouton couleur="vert" Icone={Bike} titre="Mes courses" sous="Courses à faire · Mon pointage" grand onClick={onCourses} />
        {onPieces && <GrandBouton couleur="bleu" Icone={Package} titre="Pièces à acheter" sous="Achat, dépôt à la gare" onClick={onPieces} />}
        {onCaisse && <GrandBouton couleur="orange" Icone={Wallet} titre="Caisse" sous="Mes demandes de paiement" onClick={onCaisse} />}
        <GrandBouton couleur="violet" Icone={FolderOpen} titre={<>Mon dossier<br />administratif</>} onClick={() => setVue("dossier")} />
        <CarteModeEmploi compact />
      </main>
    </div>
  );
}
