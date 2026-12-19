// Jours travaillés sur jours dus, pour tout le personnel et une période (Mme SOULAMA, 16/12/2026 : « consulter dans RH le
// nombre de jours travaillés sur le nombre de jours qu'il aurait dû travailler sur cette période ; extraire tous les jours
// travaillés »). Jours dus = jours de la période moins repos, congés et maladie ; un jour sans pointage reste dû.
// Commande joursTravaillesPeriodeRH (logique : functions/shared/jours-travailles.js, joursPeriode).
import React, { useEffect, useMemo, useState } from "react";
import { Users, CalendarCheck, CalendarClock, Percent, Download, RefreshCw, MapPin, Moon, AlertTriangle, ClipboardCheck, CalendarRange } from "lucide-react";
import { appeler } from "../session";
import Select from "../Select";
import Tableau from "../Tableau";
import { Fenetre, classeChamp, telechargerCsv } from "../caisse/ui";
import { ChargementZone } from "../habillage";
import { defiler } from "../DetailChiffre";
import { Tuile, ChoixBoutons, Recherche, GrilleOnglets } from "../hse/habillageHse";
import JourneesSites from "../clotures/JourneesSites";
import { correspondRecherche } from "../../functions/shared/caisse/outils.js";

const iso = (d) => d.toISOString().slice(0, 10);
const jourFr = (d) => String(d || "").split("-").reverse().join("/");
function bornes(p, libre) {
  const a = iso(new Date());
  if (p === "mois") return [`${a.slice(0, 7)}-01`, a];
  if (p === "precedent") {
    const [y, m] = a.slice(0, 7).split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1, 0));
    return [`${iso(d).slice(0, 7)}-01`, iso(d)];
  }
  if (p === "30") return [iso(new Date(Date.now() - 29 * 86400000)), a];
  return [libre.debut || a, libre.fin || a];
}
const couleurTaux = (t) => (t === null ? "text-slate-500" : t >= 90 ? "text-emerald-700" : t >= 70 ? "text-amber-700" : "text-red-700");
const nombre = (n) => String(n).replace(".", ",");

function DetailPersonne({ l, onClose }) {
  return (
    <Fenetre titre={l.nom} Icone={CalendarCheck} sous={`${l.fonction || "—"} · ${l.site || "site non connu"}`} onClose={onClose}>
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          <Tuile libelle="Travaillés" valeur={nombre(l.travailles)} teinte="vert" />
          <Tuile libelle="Dus" valeur={l.dus} teinte="bleu" />
          <Tuile libelle="Taux" valeur={l.taux === null ? "—" : `${l.taux} %`} teinte="orange" />
        </div>
        <p className="text-xs text-slate-600">Repos : {l.repos} · congés : {l.conges} · maladie : {l.maladie} · nuits : {l.nuit} · demi-journées : {l.demi}</p>
        {l.nonPointes.length > 0 && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-900">
            <b className="flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" />{l.nonPointes.length} jour(s) dû(s) sans pointage :</b>
            <span className="mot-entier">{l.nonPointes.map(jourFr).join(", ")}</span>
          </div>
        )}
        <Tableau largeurMin={320} cle={(x) => x[0]} lignes={l.jours} vide="Aucun jour travaillé sur la période." colonnes={[
          { titre: "Date", rendu: (x) => <b className="whitespace-nowrap">{jourFr(x[0])}</b> },
          { titre: "Jour", rendu: (x) => (x[2] === "N" ? <span className="inline-flex items-center gap-1"><Moon className="w-3 h-3" />Nuit</span> : "Jour") },
          { titre: "Durée", classe: "text-right", rendu: (x) => nombre(x[1]) },
          { titre: "Site", rendu: (x) => <span className="mot-entier">{x[4] || "—"}</span> },
          { titre: "Détail", rendu: (x) => <span className="text-xs mot-entier">{[x[5], x[6]].filter(Boolean).join(" · ")}{x[3] === "A" ? " · à confirmer" : ""}</span> },
        ]} />
      </div>
    </Fenetre>
  );
}

export default function JoursPeriodeRH({ onToast }) {
  const [onglet, setOnglet] = useState("personnes");
  const [periode, setPeriode] = useState("mois");
  const [libre, setLibre] = useState({ debut: "", fin: "" });
  const [debut, fin] = bornes(periode, libre);
  const [donnees, setDonnees] = useState(null);
  const [site, setSite] = useState("");
  const [recherche, setRecherche] = useState("");
  const [tri, setTri] = useState("nom");
  const [ouvert, setOuvert] = useState(null);
  const charger = () => {
    if (!debut || !fin) return;
    setDonnees(null);
    appeler("joursTravaillesPeriodeRH", { debut, fin }).then(setDonnees).catch((e) => { onToast?.(e.message || "Lecture impossible", "err"); setDonnees({ lignes: [] }); });
  };
  useEffect(() => { if (onglet === "personnes") charger(); }, [debut, fin, onglet]);
  const sites = useMemo(() => [...new Set((donnees?.lignes || []).map((l) => l.site).filter(Boolean))].sort(), [donnees]);
  const lignes = useMemo(() => {
    const l = (donnees?.lignes || []).filter((x) => (!site || x.site === site) && (!recherche.trim() || correspondRecherche(`${x.nom} ${x.fonction}`, recherche)));
    if (tri === "taux") return [...l].sort((a, b) => (a.taux ?? 999) - (b.taux ?? 999));
    if (tri === "travailles") return [...l].sort((a, b) => b.travailles - a.travailles);
    return l;
  }, [donnees, site, recherche, tri]);
  const total = lignes.reduce((t, l) => ({ travailles: t.travailles + l.travailles, dus: t.dus + l.dus, nonPointes: t.nonPointes + l.nonPointes.length }), { travailles: 0, dus: 0, nonPointes: 0 });
  const taux = total.dus ? Math.round((total.travailles / total.dus) * 100) : null;
  const exporterJours = () => telechargerCsv(`jours-travailles-${debut}-${fin}.csv`, [["Nom", "Fonction", "Catégorie", "Site habituel", "Date", "Jour / nuit", "Durée (jour)", "Site du jour", "Camion / engin", "Statut", "Détail"],
    ...lignes.flatMap((l) => l.jours.map((x) => [l.nom, l.fonction, l.categorie, l.site, jourFr(x[0]), x[2] === "N" ? "Nuit" : "Jour", nombre(x[1]), x[4], x[5], x[3] === "C" ? "Confirmé" : "À confirmer", x[6]]))]);
  const exporterResume = () => telechargerCsv(`jours-dus-${debut}-${fin}.csv`, [["Nom", "Fonction", "Catégorie", "Site", "Jours travaillés", "dont nuits", "dont demi-journées", "Jours dus", "Taux (%)", "Repos", "Congés", "Maladie", "Jours dus sans pointage", "Dates sans pointage"],
    ...lignes.map((l) => [l.nom, l.fonction, l.categorie, l.site, nombre(l.travailles), l.nuit, l.demi, l.dus, l.taux ?? "", l.repos, l.conges, l.maladie, l.nonPointes.length, l.nonPointes.map(jourFr).join(" ")])]);
  return (
    <div className="space-y-3">
      <GrilleOnglets colonnes={2} actif={onglet} onChange={setOnglet} onglets={[
        { id: "personnes", libelle: "Jours travaillés / jours dus", Icone: CalendarCheck },
        { id: "sites", libelle: "Journées clôturées par site", Icone: ClipboardCheck, teinte: "vert" },
      ]} />
      {onglet === "sites" ? <JourneesSites onToast={onToast} vue="personnes" /> : (<>
        <ChoixBoutons options={[["mois", "Ce mois"], ["precedent", "Mois précédent"], ["30", "30 jours"], ["libre", "Dates"]]} value={periode} onChange={setPeriode} colonnes={4} />
        {periode === "libre" && (
          <div className="grid grid-cols-2 gap-2">
            <input type="date" value={libre.debut} onChange={(e) => setLibre({ ...libre, debut: e.target.value })} aria-label="Du" className={classeChamp} />
            <input type="date" value={libre.fin} onChange={(e) => setLibre({ ...libre, fin: e.target.value })} aria-label="Au" className={classeChamp} />
          </div>
        )}
        <p className="text-xs text-slate-600 flex items-center gap-1.5"><CalendarRange className="w-4 h-4 text-ls-blue-700" />Du {jourFr(debut)} au {jourFr(fin)} · jours dus = jours de la période moins repos, congés et maladie ; un jour sans pointage reste dû (62 jours au plus).</p>
        <div className="flex gap-2">
          <Select value={site} onChange={(e) => setSite(e.target.value)} icone={MapPin} aria-label="Site" className={classeChamp}>
            <option value="">Tous les sites</option>
            {sites.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
          <button onClick={charger} aria-label="Actualiser" className="px-3 rounded-xl border-2 border-slate-200 bg-white text-slate-700"><RefreshCw className="w-4 h-4" /></button>
        </div>
        <Recherche value={recherche} onChange={setRecherche} placeholder="Rechercher un nom ou une fonction…" />
        {!donnees ? <ChargementZone texte="Calcul des jours de chaque personne…" /> : (<>
          <div className="grid grid-cols-2 min-[460px]:grid-cols-4 gap-2">
            <Tuile libelle="Personnes" valeur={lignes.length} Icone={Users} teinte="bleu" onClick={() => { setTri("nom"); defiler("rh-jours-liste"); }} />
            <Tuile libelle="Jours travaillés" valeur={nombre(Math.round(total.travailles * 10) / 10)} Icone={CalendarCheck} teinte="vert" onClick={() => { setTri("travailles"); defiler("rh-jours-liste"); }} />
            <Tuile libelle="Jours dus" valeur={total.dus} Icone={CalendarClock} teinte="orange" onClick={() => { setTri("taux"); defiler("rh-jours-liste"); }} />
            <Tuile libelle="Taux" valeur={taux === null ? "—" : `${taux} %`} Icone={Percent} teinte="violet" sous={total.nonPointes ? `${total.nonPointes} jour(s) sans pointage` : ""} alerte={taux !== null && taux < 70} onClick={() => { setTri("taux"); defiler("rh-jours-liste"); }} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={exporterJours} disabled={!lignes.length} className="py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 disabled:from-slate-300 disabled:to-slate-300"><Download className="w-4 h-4" />Extraire tous les jours travaillés</button>
            <button onClick={exporterResume} disabled={!lignes.length} className="py-2.5 rounded-xl border-2 border-ls-blue-200 bg-white text-ls-blue-800 font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"><Download className="w-4 h-4" />Récapitulatif (Excel)</button>
          </div>
          <ChoixBoutons options={[["nom", "Par nom"], ["taux", "Taux le plus bas"], ["travailles", "Plus de jours"]]} value={tri} onChange={setTri} colonnes={3} />
          <div id="rh-jours-liste" className="scroll-mt-4" />
          <Tableau largeurMin={520} cle={(l) => l.nom} onLigne={setOuvert} lignes={lignes} vide="Personne sur cette période." colonnes={[
            { titre: "Nom", rendu: (l) => <span className="block mot-entier"><b>{l.nom}</b><span className="block text-[11px] text-slate-500">{l.fonction || "—"}</span></span> },
            { titre: "Site", rendu: (l) => <span className="text-xs mot-entier">{l.site || "—"}</span> },
            { titre: "Travaillés", classe: "text-right", rendu: (l) => <span>{nombre(l.travailles)}{l.nuit ? <span className="block text-[10px] text-slate-500">{l.nuit} nuit(s)</span> : null}</span> },
            { titre: "Dus", classe: "text-right", rendu: (l) => l.dus },
            { titre: "Taux", classe: "text-right", rendu: (l) => <b className={couleurTaux(l.taux)}>{l.taux === null ? "—" : `${l.taux} %`}</b> },
            { titre: "Sans pointage", classe: "text-right", rendu: (l) => (l.nonPointes.length ? <b className="text-red-700">{l.nonPointes.length}</b> : 0) },
          ]} />
        </>)}
      </>)}
      {ouvert && <DetailPersonne l={ouvert} onClose={() => setOuvert(null)} />}
    </div>
  );
}
