import React, { useEffect, useMemo, useState } from "react";
import { Users, UserX, Briefcase, BedDouble, TrendingUp, TrendingDown, MapPin, RotateCcw, ChevronLeft, ChevronRight } from "lucide-react";
import Select from "../Select";
import Tableau from "../Tableau";
import { Carte } from "../caisse/ui";
import { Tuile, Recherche } from "../hse/habillageHse";
import { ChargementZone } from "../habillage";
import { appeler, messageErreur } from "../session";
import { classerParJours, JOURS_ROTATION_RH } from "../../functions/shared/pointage/synthese-rh.js";

// =============================================================
// Rotation du personnel dans le module RH (Mme SOULAMA, 15/12/2026) : comme la Rotation des Opérations, un site à la
// fois et seulement les personnes de ce site ; filtres « sur le site », « en repos », « au travail », « travaillent le
// plus », « travaillent le moins » (jours travaillés des 30 derniers jours, d'après le pointage). Lecture seule.
// =============================================================
const FILTRES = [
  { k: "site", libelle: "Sur le site", Icone: Users, teinte: "bleu" },
  { k: "nonPointe", libelle: "Pas pointés", Icone: UserX, teinte: "rose" },
  { k: "travail", libelle: "Au travail", Icone: Briefcase, teinte: "vert" },
  { k: "repos", libelle: "En repos", Icone: BedDouble, teinte: "ciel" },
  { k: "plus", libelle: "Travaillent le plus", Icone: TrendingUp, teinte: "orange" },
  { k: "moins", libelle: "Travaillent le moins", Icone: TrendingDown, teinte: "violet" },
];
const jourFr = (d) => String(d || "").split("-").reverse().join("/");
const decaler = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
const nf = (n) => Number(n || 0).toLocaleString("fr-FR");

export default function RotationRH({ onToast }) {
  const [donnees, setDonnees] = useState(null);
  const [date, setDate] = useState(null);
  const [site, setSite] = useState("");
  const [filtre, setFiltre] = useState("site");
  const [q, setQ] = useState("");
  const charger = (d) => {
    setDonnees(null);
    appeler("syntheseJourRH", d ? { date: d } : {})
      .then((r) => { setDonnees(r); setDate(r.date); })
      .catch((e) => { onToast?.(messageErreur(e), "err"); setDonnees({ lignes: [], sites: [], erreur: true }); });
  };
  useEffect(() => { charger(null); }, []);
  const aujourdhui = donnees?.aujourdhui;
  // Seulement les personnes du site choisi (site du pointage du jour, sinon site prévu) ; « Site non connu » à part
  const duSite = useMemo(() => (donnees?.lignes || []).filter((l) => !site || l.site === site), [donnees, site]);
  const nb = {
    // Sur le site (16/12/2026) : seulement les personnes qui ont pointé sur le site, au travail ou non (ni congé, ni mission)
    site: duSite.filter((l) => l.surPlace).length,
    nonPointe: duSite.filter((l) => l.categorie === "nonPointe").length,
    travail: duSite.filter((l) => l.categorie === "travail").length,
    repos: duSite.filter((l) => l.categorie === "repos").length,
    plus: duSite.length, moins: duSite.length,
  };
  const liste = useMemo(() => {
    let l = duSite;
    if (filtre === "site") l = l.filter((x) => x.surPlace);
    else if (filtre === "nonPointe") l = l.filter((x) => x.categorie === "nonPointe");
    else if (filtre === "travail") l = l.filter((x) => x.categorie === "travail");
    else if (filtre === "repos") l = l.filter((x) => x.categorie === "repos");
    if (filtre === "plus" || filtre === "moins") l = classerParJours(l, filtre);
    return l.filter((x) => !q || norm(`${x.nom} ${x.fonction} ${x.vehicule || ""}`).includes(norm(q)));
  }, [duSite, filtre, q]);
  const nbSite = (s) => (donnees?.lignes || []).filter((l) => l.site === s && l.surPlace).length;
  const libelleJour = date && date === aujourdhui ? "aujourd’hui" : `le ${jourFr(date)}`;
  return (
    <Carte titre="Rotation du personnel" Icone={Users} classe="bg-ls-blue-100 text-ls-blue-700">
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <button onClick={() => date && charger(decaler(date, -1))} aria-label="Jour précédent" className="w-9 h-9 rounded-full bg-white border-2 border-slate-200 grid place-items-center shrink-0"><ChevronLeft className="w-4 h-4" /></button>
          <div className="flex-1 min-w-0 text-center">
            <input type="date" value={date || ""} max={aujourdhui || undefined} onChange={(e) => e.target.value && charger(e.target.value)} className="px-2 py-1.5 rounded-xl border border-slate-200 text-sm font-bold text-[#0B1E45]" aria-label="Jour" />
          </div>
          <button onClick={() => date && date < aujourdhui && charger(decaler(date, 1))} disabled={!date || date >= aujourdhui} aria-label="Jour suivant" className="w-9 h-9 rounded-full bg-white border-2 border-slate-200 grid place-items-center shrink-0 disabled:opacity-40"><ChevronRight className="w-4 h-4" /></button>
          {date && aujourdhui && date !== aujourdhui && <button onClick={() => charger(null)} className="px-3 py-1.5 rounded-full text-xs font-bold bg-ls-blue-50 text-ls-blue-800 shrink-0">Aujourd’hui</button>}
        </div>
        <div className="grid grid-cols-[1fr_auto] gap-2 items-center">
          <Select value={site} onChange={(e) => setSite(e.target.value)} icone={MapPin} aria-label="Site de la rotation">
            <option value="">Tous les sites</option>
            {(donnees?.sites || []).map((s) => <option key={s} value={s}>{s} · {nbSite(s)} sur place</option>)}
          </Select>
          <button onClick={() => charger(date)} aria-label="Actualiser" className="w-10 h-10 rounded-xl bg-white border-2 border-slate-200 grid place-items-center"><RotateCcw className="w-4 h-4 text-ls-blue-700" /></button>
        </div>
        {!donnees ? <ChargementZone texte="Lecture du pointage…" /> : (<>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 auto-rows-fr">
            {FILTRES.map((f) => (
              <Tuile key={f.k} libelle={f.libelle} valeur={f.k === "plus" || f.k === "moins" ? "" : nf(nb[f.k])} Icone={f.Icone} teinte={f.teinte}
                actif={filtre === f.k} onClick={() => setFiltre(f.k)} />
            ))}
          </div>
          <p className="text-xs text-slate-600">
            {site ? `${site}` : "Tous les sites"}, {libelleJour}.{" "}
            {(filtre === "plus" || filtre === "moins") ? `Classement d’après les jours travaillés du ${jourFr(donnees.debut30)} au ${jourFr(date)} (${JOURS_ROTATION_RH} jours, pointage déclaré ou confirmé).` : filtre === "site" ? "Sur le site = pointé sur ce site ce jour-là, au travail ou non (repos, malade). Les personnes pas encore pointées sont dans « Pas pointés »." : "Touchez un filtre pour changer la liste."}
          </p>
          <Recherche value={q} onChange={setQ} placeholder="Nom, fonction, camion…" />
          <Tableau largeurMin={420} cle={(l) => l.cle} vide="Personne pour ce filtre."
            colonnes={[
              { titre: "Nom", rendu: (l) => <span><b className="mot-entier">{l.nom}</b>{l.fonction && <span className="block text-[11px] text-slate-500 mot-entier">{l.fonction}</span>}</span> },
              ...(site ? [] : [{ titre: "Site", rendu: (l) => <span className="mot-entier">{l.site}{l.prevu && <span className="block text-[11px] text-slate-500">prévu ({l.prevu})</span>}</span> }]),
              { titre: "Situation du jour", rendu: (l) => <span>{l.categorie === "nonPointe" ? <span className="text-orange-700">Pas encore pointé</span> : (l.situation || "—")}{l.nuit && " · nuit"}{l.vehicule && <span className="block text-[11px] font-mono text-slate-500">{l.vehicule}</span>}{l.etat === "declaree" && <span className="block text-[11px] text-amber-700">à confirmer</span>}</span> },
              { titre: `Jours (${JOURS_ROTATION_RH} j)`, classe: "text-right", rendu: (l) => <b className="font-chiffres tabular-nums">{nf(l.jours30)}</b> },
            ]}
            lignes={liste} />
        </>)}
      </div>
    </Carte>
  );
}
