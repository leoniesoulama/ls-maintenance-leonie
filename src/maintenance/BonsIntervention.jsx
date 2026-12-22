// =============================================================
// Bons d'intervention (Mme SOULAMA, 22/12/2026) : chaque panne a son bon. Le superviseur de maintenance choisit le
// maintenancier et le temps prévu ; le maintenancier touche « Avoir reçu » et le temps commence. Sans attribution :
// Loïc au bout de 2 h, la Maintenance et les superviseurs du site au bout de 4 h.
// Serveur : functions/bons-intervention.js ; logique : functions/shared/maintenance/bons-intervention.js.
// =============================================================
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ClipboardCheck, Hourglass, Users, AlertTriangle, CheckCircle2, Clock, Truck, MapPin, RefreshCw, Loader2, ChevronDown, Inbox } from "lucide-react";
import { BoutonRetour, EnTetePage, ChargementZone } from "../habillage";
import { GrilleOnglets, Recherche } from "../hse/habillageHse";
import { appeler, messageErreur } from "../session";
import { ouvrirPanne, ouvrirActionPanne } from "../ouvrirPanne";
import { lireLien } from "./lienBon";
import {
  etatBon, categorieBon, trierBons, memeNom, dureeLisible, dateHeure, NIVEAUX_ESCALADE,
} from "../../functions/shared/maintenance/bons-intervention.js";
import { correspondRecherche } from "../../functions/shared/caisse/outils.js";
import { useMaintenant } from "./BonIntervention";

const ONGLETS = [
  { id: "a_attribuer", libelle: "À attribuer", Icone: Users, teinte: "orange" },
  { id: "attribue", libelle: "Attend « reçu »", Icone: Hourglass, teinte: "bleu" },
  { id: "en_cours", libelle: "En cours", Icone: Clock, teinte: "vert" },
  { id: "retard", libelle: "En retard", Icone: AlertTriangle, teinte: "rose" },
  { id: "termine", libelle: "Terminés (7 j)", Icone: CheckCircle2, teinte: "ardoise" },
];

function CarteBon({ b, now, me, droits, ouvert, onBasculer, onRecevoir, enCours, onActualiser }) {
  const etat = etatBon(b, now);
  const moi = b.statut === "attribue" && (b.attribution?.maintenanciers || []).some((n) => memeNom(n, me));
  const bord = etat.alerte ? "border-l-red-500" : b.statut === "a_attribuer" ? "border-l-amber-500" : b.statut === "en_cours" ? "border-l-emerald-500" : "border-l-ls-blue-500";
  return (
    <div id={`bon-${b.entreeId}`} className={`rounded-2xl bg-white border border-slate-200 border-l-[5px] ${bord} shadow-sm p-3 space-y-2`}>
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0"><ClipboardCheck className="w-5 h-5" /></span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-black font-mono text-[#0B1E45] whitespace-nowrap">{b.camion || "Engin"}</span>
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${etat.couleur}`}>{etat.nom}</span>
          </div>
          <div className="text-[11.5px] text-slate-500 mt-0.5 flex flex-wrap gap-x-2">
            <span className="font-mono whitespace-nowrap">{b.num}</span>
            {b.site && <span className="inline-flex items-center gap-0.5"><MapPin className="w-3 h-3" />{b.site}</span>}
            <span>créé le {dateHeure(b.creeLe)}</span>
          </div>
          {b.description && <div className="text-sm font-semibold text-slate-800 mt-1">{b.description}</div>}
          {etat.texte && <div className={`text-[12.5px] mt-1 ${etat.alerte ? "text-red-700 font-bold" : "text-slate-600"}`}>{etat.texte}</div>}
          {b.attribution && <div className="text-[12px] text-slate-600 mt-0.5"><Users className="w-3.5 h-3.5 inline mr-1 text-ls-blue-600" />{b.attribution.maintenanciers.join(", ")} · {dureeLisible(b.attribution.dureeMin)} prévus · attribué par {b.attribution.par}</div>}
          {b.statut === "a_attribuer" && (b.niveau || 0) > 0 && <div className="text-[12px] font-bold text-red-700 mt-0.5"><AlertTriangle className="w-3.5 h-3.5 inline mr-1" />Alerte envoyée : {NIVEAUX_ESCALADE[b.niveau]}</div>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {moi && <button onClick={() => onRecevoir(b)} disabled={enCours}
          className="flex-1 min-w-[140px] py-2.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black text-sm flex items-center justify-center gap-1.5 disabled:from-slate-300 disabled:to-slate-300">
          {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Hourglass className="w-4 h-4" />}Avoir reçu</button>}
        {droits.attribuer && ["a_attribuer", "attribue", "en_cours"].includes(b.statut) && (
          <button onClick={() => ouvrirActionPanne({ action: "affecter", id: b.entreeId, onFait: onActualiser })}
            className="flex-1 min-w-[140px] py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black text-sm flex items-center justify-center gap-1.5">
            <Users className="w-4 h-4" />{b.statut === "a_attribuer" ? "Attribuer" : "Modifier"}</button>
        )}
        <button onClick={() => ouvrirPanne({ id: b.entreeId })} className="flex-1 min-w-[120px] py-2.5 rounded-xl bg-white border border-slate-200 text-ls-blue-700 font-bold text-sm flex items-center justify-center gap-1.5"><Truck className="w-4 h-4" />Voir la panne</button>
      </div>
      {(b.histo || []).length > 0 && (
        <div>
          <button onClick={onBasculer} className="text-[12px] font-bold text-slate-500 flex items-center gap-1"><ChevronDown className={`w-4 h-4 transition ${ouvert ? "rotate-180" : ""}`} />Historique du bon ({b.histo.length})</button>
          {ouvert && (
            <ol className="mt-1.5 space-y-1 border-l-2 border-slate-200 pl-3">
              {b.histo.map((h, i) => <li key={i} className="text-[12px] text-slate-700"><b className="text-slate-500 font-chiffres">{dateHeure(h.at)}</b> · {h.texte}{h.par ? ` (${h.par})` : ""}</li>)}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}

export default function BonsIntervention({ me, onBack, onToast }) {
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState("");
  const [onglet, setOnglet] = useState(null);
  const [recherche, setRecherche] = useState("");
  const [ouverts, setOuverts] = useState({});
  const [envoi, setEnvoi] = useState("");
  const [cible] = useState(() => lireLien());
  const now = useMaintenant(true);

  const charger = useCallback(async () => {
    try { setDonnees(await appeler("listerBonsIntervention", {})); setErreur(""); }
    catch (e) { setErreur(messageErreur(e)); }
  }, []);
  useEffect(() => { charger(); const i = setInterval(charger, 60000); return () => clearInterval(i); }, [charger]);

  const bons = useMemo(() => trierBons(donnees?.bons || [], now), [donnees, now]);
  const compte = useMemo(() => { const c = {}; for (const b of bons) { const k = categorieBon(b, now); c[k] = (c[k] || 0) + 1; } return c; }, [bons, now]);
  // Onglet de départ : le bon du lien, sinon ce qui demande une action
  useEffect(() => {
    if (onglet || !donnees) return;
    const b = cible && bons.find((x) => x.entreeId === cible);
    setOnglet(b ? categorieBon(b, now) : ["a_attribuer", "retard", "attribue", "en_cours"].find((k) => compte[k]) || "a_attribuer");
    if (b) { setOuverts({ [b.entreeId]: true }); setTimeout(() => document.getElementById(`bon-${b.entreeId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 300); }
  }, [donnees]); // eslint-disable-line react-hooks/exhaustive-deps
  const liste = bons.filter((b) => categorieBon(b, now) === onglet && (!recherche || correspondRecherche([b.camion, b.num, b.site, b.description, ...(b.attribution?.maintenanciers || [])].join(" "), recherche)));

  const recevoir = async (b) => {
    setEnvoi(b.entreeId);
    try {
      const r = await appeler("recevoirBonIntervention", { entreeId: b.entreeId });
      onToast?.(`✅ Bon reçu : vous avez ${dureeLisible(r.dureeMin)} pour cette panne.`);
      await charger(); setOnglet("en_cours");
    } catch (e) { onToast?.("❌ " + messageErreur(e), "err"); }
    setEnvoi("");
  };

  return (
    <div className="p-4 space-y-3 max-w-3xl mx-auto">
      <BoutonRetour onClick={onBack}>Maintenance</BoutonRetour>
      <EnTetePage titre="Bons d'intervention" Icone={ClipboardCheck}
        sousTitre="Chaque panne : le superviseur choisit le maintenancier et le temps prévu, le maintenancier touche « Avoir reçu »." />
      <div className="rounded-2xl bg-ls-blue-50 border border-ls-blue-100 px-3 py-2.5 text-[12.5px] text-[#0B1E45] leading-snug">
        Sans attribution, l'alerte part à <b>Loïc au bout de 2 h</b>, puis à <b>la Maintenance et aux superviseurs du site au bout de 4 h</b>.
        Quand le maintenancier touche « Avoir reçu », le temps prévu commence et Loïc, la Direction et le responsable du site sont informés.
      </div>
      <GrilleOnglets colonnes={3} actif={onglet} onChange={setOnglet}
        onglets={ONGLETS.map((o) => ({ ...o, libelle: `${o.libelle} (${compte[o.id] || 0})`, badge: ["a_attribuer", "retard"].includes(o.id) ? compte[o.id] : 0 }))} />
      <div className="flex gap-2">
        <Recherche value={recherche} onChange={setRecherche} placeholder="Camion, n°, maintenancier" className="flex-1" />
        <button onClick={charger} aria-label="Actualiser" className="px-3 rounded-xl bg-white border border-slate-200 text-ls-blue-700"><RefreshCw className="w-4 h-4" /></button>
      </div>
      {erreur && <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{erreur}</div>}
      {!donnees && !erreur ? <ChargementZone texte="Lecture des bons…" /> : !liste.length ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
          <Inbox className="w-7 h-7 text-slate-300" />Aucun bon dans cet onglet.
        </div>
      ) : (
        <div className="space-y-2">
          {liste.map((b) => (
            <CarteBon key={b.entreeId} b={b} now={now} me={me} droits={donnees?.droits || {}} ouvert={!!ouverts[b.entreeId]}
              onBasculer={() => setOuverts((o) => ({ ...o, [b.entreeId]: !o[b.entreeId] }))} onRecevoir={recevoir} enCours={envoi === b.entreeId} onActualiser={charger} />
          ))}
        </div>
      )}
    </div>
  );
}
