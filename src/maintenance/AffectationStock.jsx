// =============================================================
// Affiliation d'un article du stock (v634) : camion ou engin, logement ou personne.
// Tout se choisit dans des listes déroulantes (Mme SOULAMA : « pour ne pas qu'il y ait d'erreur »).
// =============================================================
import React, { useMemo, useState } from "react";
import { Truck, Home, User, Link2, Unlink, Save, Boxes } from "lucide-react";
import Select from "../Select";
import ListeCoches from "../ListeCoches";
import { Fenetre, classeChamp } from "../caisse/ui";
import { ChoixBoutons } from "../hse/habillageHse";
import { ENGINS } from "../data/parc";
import { affilierArticlesStock } from "../firestore-service";
import {
  TYPES_AFFECTATION, nettoyerAffectation, controlerAffectation, affectationDe, libelleAffectation, ligneHistorique,
} from "../../functions/shared/maintenance/affectation-stock.js";

export const ICONES_AFFECTATION = { engin: Truck, logement: Home, personne: User };
const TEINTES = { engin: "bg-ls-blue-50 text-ls-blue-800 border-ls-blue-200", logement: "bg-emerald-50 text-emerald-800 border-emerald-200", personne: "bg-purple-50 text-purple-800 border-purple-200" };

/** Pastille « Affilié à » d'un article (rien si l'article n'est pas affilié) */
export function PastilleAffectation({ it, vide = null }) {
  const a = affectationDe(it);
  if (!a) return vide;
  const I = ICONES_AFFECTATION[a.type];
  return (
    <span className={`inline-flex items-start gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${TEINTES[a.type]}`}>
      <I className="w-3 h-3 shrink-0 mt-px" /><span className="mot-entier">{libelleAffectation(a)}</span>
    </span>
  );
}

const Libelle = ({ children, Icone }) => (
  <div className="flex items-center gap-1.5 text-xs font-black text-[#0B1E45] mb-1.5">
    {Icone && <Icone className="w-3.5 h-3.5 shrink-0" />}<span>{children}</span>
  </div>
);

/** Listes du choix : engins du registre, sites, personnes de la liste du personnel */
export function useListesAffectation(personnel, sites) {
  return useMemo(() => {
    const engins = ENGINS.map((e) => ({ valeur: e.id, libelle: `${e.id}${e.marque ? ` — ${e.marque}` : ""}` }))
      .sort((a, b) => a.valeur.localeCompare(b.valeur, "fr"));
    const personnes = [...new Map((personnel || []).filter((p) => p?.nom).map((p) => [p.nom, p])).values()]
      .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
    return { engins, personnes, sites: [...(sites || [])].filter((s) => s && s !== "Hors site") };
  }, [personnel, sites]);
}

/** Choix de l'affiliation (type puis valeur, toujours dans une liste). `value` = { type, engins, site, precision, personne } */
export function ChoixAffectation({ value, onChange, personnel, sites, avecAucune = false, precisions = [] }) {
  const l = useListesAffectation(personnel, sites);
  const v = value || { type: avecAucune ? "" : "engin" };
  const set = (k, x) => onChange({ ...v, [k]: x });
  const types = [
    ...(avecAucune ? [["", "Aucune", Boxes]] : []),
    ...Object.entries(TYPES_AFFECTATION).map(([k, t]) => [k, t.libelle, ICONES_AFFECTATION[k]]),
  ];
  return (
    <div className="space-y-3">
      <div>
        <Libelle Icone={Link2}>Affilier à</Libelle>
        <ChoixBoutons options={types} value={v.type || ""} onChange={(t) => onChange({ type: t })} colonnes={avecAucune ? 2 : 3} />
      </div>
      {v.type === "engin" && (
        <div>
          <Libelle Icone={Truck}>Camion(s) ou engin(s) <span className="text-red-600">*</span></Libelle>
          <ListeCoches options={l.engins} valeurs={v.engins || []} onChange={(x) => set("engins", x)} titre="Camions et engins"
            vide="Choisir dans la liste…" unite="camion(s) ou engin(s)" rechercheTexte="Rechercher (plaque, marque…)" className={classeChamp} />
          {(v.engins || []).length > 0 && <p className="mt-1.5 text-[11px] text-slate-600 mot-entier">{v.engins.join(" · ")}</p>}
          <p className="mt-1 text-[11px] text-slate-500">Un filtre qui va sur plusieurs camions : cochez-les tous.</p>
        </div>
      )}
      {v.type === "logement" && (
        <div className="space-y-2">
          <div>
            <Libelle Icone={Home}>Site du logement <span className="text-red-600">*</span></Libelle>
            <Select value={v.site || ""} onChange={(e) => set("site", e.target.value)} aria-label="Site du logement" className={classeChamp}>
              <option value="">— Choisir le site —</option>
              {l.sites.map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </div>
          <div>
            <Libelle>Logement précis <span className="font-normal text-slate-500">(facultatif : villa, chambre…)</span></Libelle>
            <input type="text" list="ls-logements" value={v.precision || ""} maxLength={60} onChange={(e) => set("precision", e.target.value)}
              placeholder="Ex : Villa 2" className={classeChamp} />
            <datalist id="ls-logements">{precisions.map((p) => <option key={p} value={p} />)}</datalist>
          </div>
        </div>
      )}
      {v.type === "personne" && (
        <div>
          <Libelle Icone={User}>Personne <span className="text-red-600">*</span></Libelle>
          <Select value={v.personne || ""} onChange={(e) => set("personne", e.target.value)} recherche aria-label="Personne" className={classeChamp}>
            <option value="">— Choisir la personne —</option>
            {l.personnes.map((p) => <option key={p.nom} value={p.nom}>{p.nom}{p.poste ? ` — ${p.poste}` : ""}</option>)}
          </Select>
          {l.personnes.length === 0 && <p className="mt-1 text-[11px] text-amber-700">La liste du personnel n'est pas encore chargée.</p>}
        </div>
      )}
    </div>
  );
}

/** Contrôle commun (écran) : la valeur doit venir des listes */
export function erreurAffectation(value, personnel, sites) {
  const engins = ENGINS.map((e) => e.id);
  const personnes = (personnel || []).map((p) => p.nom).filter(Boolean);
  return controlerAffectation(value, { engins, sites: (sites || []).filter((s) => s !== "Hors site"), personnes: personnes.length ? personnes : undefined });
}

/** Fenêtre « Affilier » pour un ou plusieurs articles */
export function FenetreAffectation({ articles, personnel, sites, me, onClose, onFait, onToast, precisions }) {
  const actuelle = articles.length === 1 ? affectationDe(articles[0]) : null;
  const [valeur, setValeur] = useState(actuelle || { type: "engin" });
  const [envoi, setEnvoi] = useState(false);
  const erreur = erreurAffectation(valeur, personnel, sites);
  const dejaAffilies = articles.filter((it) => affectationDe(it)).length;
  const enregistrer = async (retirer = false) => {
    if (!retirer && erreur) return;
    const a = retirer ? null : nettoyerAffectation(valeur);
    const at = new Date().toISOString();
    const lignes = Object.fromEntries(articles.map((it) => [it.id, ligneHistorique(it.affectation, a, me, at)]));
    setEnvoi(true);
    try {
      await affilierArticlesStock(articles.map((it) => it.id), a, lignes, me);
      onToast?.(retirer ? "Affiliation retirée." : `${articles.length} article${articles.length > 1 ? "s" : ""} affilié${articles.length > 1 ? "s" : ""} : ${libelleAffectation(a)}`, "ok");
      onFait?.();
      onClose();
    } catch (e) {
      onToast?.(e?.message || "L'affiliation n'a pas pu être enregistrée.", "err");
      setEnvoi(false);
    }
  };
  return (
    <Fenetre titre={articles.length > 1 ? `Affilier ${articles.length} articles` : "Affilier l'article"} Icone={Link2}
      sous={articles.length === 1 ? `${articles[0].part} · ${articles[0].site || ""}` : "Même affiliation pour tous les articles choisis"} onClose={onClose}>
      <div className="space-y-4">
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
          <div className="font-black text-[#0B1E45] mb-1">Article{articles.length > 1 ? "s" : ""} concerné{articles.length > 1 ? "s" : ""}</div>
          <ul className="space-y-0.5">
            {articles.slice(0, 6).map((it) => <li key={it.id} className="mot-entier">• <b>{it.part}</b> · {it.site}{it.emplacement ? ` · ${it.emplacement}` : ""} · qté <span className="font-chiffres">{Number(it.quantity) || 0}</span></li>)}
            {articles.length > 6 && <li>… et {articles.length - 6} autre{articles.length - 6 > 1 ? "s" : ""}</li>}
          </ul>
          {actuelle && <div className="mt-2">Affilié aujourd'hui à : <PastilleAffectation it={articles[0]} /></div>}
          {articles.length > 1 && dejaAffilies > 0 && <div className="mt-2 text-amber-800 font-bold">{dejaAffilies} de ces articles ont déjà une affiliation : elle sera remplacée.</div>}
        </div>
        <ChoixAffectation value={valeur} onChange={setValeur} personnel={personnel} sites={sites} precisions={precisions} />
        {erreur && valeur?.type && <p className="text-xs font-bold text-red-700">{erreur}</p>}
        <p className="text-[11px] text-slate-500">L'article reste dans son magasin : il est seulement réservé. Le changement est gardé dans l'historique de l'article.</p>
        <div className="flex flex-col sm:flex-row gap-2">
          {(actuelle || dejaAffilies > 0) && (
            <button type="button" disabled={envoi} onClick={() => enregistrer(true)}
              className="flex-1 py-3 rounded-xl bg-white border-2 border-red-200 text-red-700 font-bold flex items-center justify-center gap-2 disabled:opacity-50">
              <Unlink className="w-4 h-4" /> Retirer l'affiliation
            </button>
          )}
          <button type="button" disabled={envoi || !!erreur} onClick={() => enregistrer(false)}
            className="flex-[2] py-3 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black shadow-md flex items-center justify-center gap-2">
            <Save className="w-5 h-5" /> {envoi ? "Enregistrement…" : "Enregistrer l'affiliation"}
          </button>
        </div>
      </div>
    </Fenetre>
  );
}
