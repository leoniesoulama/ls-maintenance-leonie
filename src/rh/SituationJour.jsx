import React, { useEffect, useMemo, useState } from "react";
import { Briefcase, BedDouble, Palmtree, Thermometer, Plane, UserX, ChevronLeft, ChevronRight, MapPin, Users, RotateCcw } from "lucide-react";
import Select from "../Select";
import Tableau from "../Tableau";
import { Carte } from "../caisse/ui";
import { Tuile, Recherche } from "../hse/habillageHse";
import { ChargementZone } from "../habillage";
import { appeler, messageErreur } from "../session";
import { comptesJour, CATEGORIES_JOUR } from "../../functions/shared/pointage/synthese-rh.js";

// =============================================================
// Tableau de bord de la RH : situation du personnel du jour (Mme SOULAMA, 14/12/2026) — au travail, en repos, en congé,
// pas encore pointé, avec un filtre par site. Données du pointage (journées déclarées ou confirmées), congés RH et planning.
// =============================================================
const DECO = {
  travail: [Briefcase, "vert"], repos: [BedDouble, "ciel"], conge: [Palmtree, "violet"],
  malade: [Thermometer, "rose"], autre: [Plane, "ambre"], nonPointe: [UserX, "orange"],
};
const jourFr = (d) => String(d || "").split("-").reverse().join("/");
const decaler = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

export default function SituationJour({ onToast }) {
  const [date, setDate] = useState(null);
  const [donnees, setDonnees] = useState(null);
  const [site, setSite] = useState("");
  const [categorie, setCategorie] = useState(null);
  const [q, setQ] = useState("");
  const charger = (d) => {
    setDonnees(null);
    appeler("syntheseJourRH", d ? { date: d } : {})
      .then((r) => { setDonnees(r); setDate(r.date); })
      .catch((e) => { onToast?.(messageErreur(e), "err"); setDonnees({ lignes: [], sites: [], erreur: true }); });
  };
  useEffect(() => { charger(null); }, []);
  const lignesSite = useMemo(() => (donnees?.lignes || []).filter((l) => !site || l.site === site), [donnees, site]);
  const { compte } = comptesJour(lignesSite);
  const liste = lignesSite.filter((l) => !categorie || l.categorie === categorie).filter((l) => !q || norm(`${l.nom} ${l.fonction} ${l.vehicule || ""}`).includes(norm(q)));
  const aujourdhui = donnees?.aujourdhui;
  const libelleJour = date && date === aujourdhui ? "aujourd’hui" : `le ${jourFr(date)}`;
  return (
    <Carte titre="Situation du personnel" Icone={Users} classe="bg-ls-blue-100 text-ls-blue-700">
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
          <Select value={site} onChange={(e) => setSite(e.target.value)} icone={MapPin} aria-label="Site">
            <option value="">Tous les sites</option>
            {(donnees?.sites || []).map((s) => <option key={s}>{s}</option>)}
          </Select>
          <button onClick={() => charger(date)} aria-label="Actualiser" className="w-10 h-10 rounded-xl bg-white border-2 border-slate-200 grid place-items-center"><RotateCcw className="w-4 h-4 text-ls-blue-700" /></button>
        </div>
        {!donnees ? <ChargementZone texte="Lecture du pointage…" /> : (<>
          <p className="text-xs text-slate-600">{compte.total} personne{compte.total > 1 ? "s" : ""} {site ? `à ${site}` : "au total"}, {libelleJour}. Touchez un chiffre pour voir les noms.</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {CATEGORIES_JOUR.map((c) => {
              const [I, t] = DECO[c.k];
              return <Tuile key={c.k} libelle={c.libelle} valeur={compte[c.k]} Icone={I} teinte={t} actif={categorie === c.k}
                alerte={c.k === "nonPointe" && compte[c.k] > 0} onClick={() => setCategorie(categorie === c.k ? null : c.k)} />;
            })}
          </div>
          {!site && !categorie && (donnees.sites || []).length > 0 && (
            <Tableau largeurMin={420} cle={(l) => l.site} onLigne={(l) => setSite(l.site)}
              colonnes={[
                { titre: "Site", rendu: (l) => <span className="font-bold mot-entier">{l.site}</span> },
                { titre: "Travail", classe: "text-right", rendu: (l) => l.travail },
                { titre: "Repos", classe: "text-right", rendu: (l) => l.repos },
                { titre: "Congé", classe: "text-right", rendu: (l) => l.conge },
                { titre: "Pas pointé", classe: "text-right", rendu: (l) => <span className={l.nonPointe ? "text-red-700" : ""}>{l.nonPointe}</span> },
              ]}
              lignes={(donnees.sites || []).map((s) => ({ site: s, ...donnees.parSite[s] }))} />
          )}
          {categorie && (<>
            <Recherche value={q} onChange={setQ} placeholder="Nom, fonction, camion…" />
            <Tableau largeurMin={420} cle={(l) => l.cle} vide="Personne dans cette catégorie."
              colonnes={[
                { titre: "Nom", rendu: (l) => <span><b className="mot-entier">{l.nom}</b>{l.fonction && <span className="block text-[11px] text-slate-500">{l.fonction}</span>}</span> },
                { titre: "Site", rendu: (l) => <span className="mot-entier">{l.site}{l.prevu && <span className="block text-[11px] text-slate-500">prévu ({l.prevu})</span>}</span> },
                { titre: "Situation", rendu: (l) => <span>{l.situation || "—"}{l.nuit && " · nuit"}{l.vehicule && <span className="block text-[11px] font-mono text-slate-500">{l.vehicule}</span>}{l.etat === "declaree" && <span className="block text-[11px] text-amber-700">à confirmer</span>}</span> },
              ]}
              lignes={liste} />
          </>)}
        </>)}
      </div>
    </Carte>
  );
}
