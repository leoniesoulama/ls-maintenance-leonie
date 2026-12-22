// Catégories détaillées des paiements du service financier (v561) : liste à choisir et répartition des dépenses.
import React from "react";
import Select from "../Select";
import { Tags } from "lucide-react";
import { groupesCategories, categorieFinance, libelleCharge, CATALOGUE_FINANCE } from "../../functions/shared/caisse/categories-finance.js";
import { TYPES_FINANCE } from "../../functions/shared/caisse/finance.js";

const nomNature = (k) => TYPES_FINANCE.find((t) => t.k === k)?.nom || "";

/** Liste « Catégorie » : groupes de la nature (toutes les natures si `type` vaut "tout") */
export function SelectCategorie({ type, value, onChange, className = "", vide = "— Choisir la catégorie —" }) {
  const toutes = type === "tout" || !CATALOGUE_FINANCE[type];
  const groupes = toutes
    ? Object.entries(CATALOGUE_FINANCE).flatMap(([t, gs]) => gs.map((g) => ({ ...g, label: `${nomNature(t).split(" :")[0]} · ${g.groupe}` })))
    : groupesCategories(type).map((g) => ({ ...g, label: g.groupe }));
  return (
    <Select value={value || ""} onChange={(e) => onChange(e.target.value)} recherche titre="Catégorie de la dépense" icone={Tags} className={className}>
      <option value="">{vide}</option>
      {groupes.map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.items.map((c) => <option key={c.k} value={c.k}>{c.nom}</option>)}
        </optgroup>
      ))}
    </Select>
  );
}

/** Ce que dit la catégorie choisie : service, charge du Pilotage, compte indicatif */
export function InfoCategorie({ cat, service }) {
  const c = categorieFinance(cat);
  if (!c) return null;
  return (
    <p className="text-[11px] text-slate-600 leading-snug">
      <b className="text-violet-700">{service || c.service}</b> · {libelleCharge(c.pilotage)} · compte {c.compte} (indicatif){c.note ? <><br /><span className="text-amber-700">{c.note}</span></> : null}
    </p>
  );
}
