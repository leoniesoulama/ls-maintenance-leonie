// =============================================================
// Numéros de téléphone connus, recopiés dans les dossiers RH (v421, Mme SOULAMA du 13/12/2026 : « ajouter les numéros de
// téléphone connus dans le fichier RH, pour chaque dossier de la personne concernée »). Logique pure.
//
// Sources, de la plus sûre à la moins sûre :
//   1. le téléphone enregistré dans les Paramètres (liste du personnel) ;
//   2. le téléphone déjà dans un dossier RH (contrats importés…) ;
//   3. le dernier numéro Wave payé à la personne dans la Caisse (lignes de ration, frais de route, paiements groupés).
// Une personne est reconnue par son nom, mots dans n'importe quel ordre. Un numéro Wave payé à deux personnes différentes
// n'est jamais recopié (on ne sait pas à qui il est). Rien n'est remplacé : seuls les dossiers sans numéro sont complétés.
// =============================================================

import { cleSansOrdre } from "../planning/index.js";

export const chiffres = (t) => String(t ?? "").replace(/\D/g, "");
export const telValide = (t) => { const c = chiffres(t); return c.length === 10 || (c.length === 13 && c.startsWith("225")); };

/** Derniers numéros Wave payés par personne : Map(cle sans ordre → { tel, at }) et numéros payés à plusieurs personnes */
export function wavesDesDemandes(demandes = []) {
  const parCle = new Map();
  const titulaires = new Map(); // numéro → Set(clés)
  const noter = (nom, wave, at) => {
    const t = chiffres(wave);
    const k = cleSansOrdre(nom);
    if (!k || !telValide(t)) return;
    if (!titulaires.has(t)) titulaires.set(t, new Set());
    titulaires.get(t).add(k);
    const deja = parCle.get(k);
    if (!deja || at >= deja.at) parCle.set(k, { tel: t, at });
  };
  for (const d of demandes || []) {
    if (["refuse", "annule"].includes(d?.statut)) continue;
    const at = Number(d?.createdAt) || 0;
    for (const l of d?.lignes || []) if (l?.wave) noter(l.benef, l.wave, at);
    for (const p of d?.groupe || []) if (p?.wave) noter(p.nom, p.wave, at);
  }
  const partages = new Set([...titulaires].filter(([, ks]) => ks.size > 1).map(([t]) => t));
  return { parCle, partages };
}

/**
 * Numéros à recopier.
 * @param {{ salaries: Array<{matricule, nom, autresNoms?, telephone?, statut?}>, personnel: Array<{nom, telephone?}>, demandes: Array }} p
 * @returns {{ salaries: Array<{matricule, nom, telephone, source}>, personnel: Array<{nom, telephone, source}>, partages: string[] }}
 */
export function telephonesConnus({ salaries = [], personnel = [], demandes = [] } = {}) {
  const connus = new Map(); // clé sans ordre → { tel, source }
  const poser = (nom, tel, source) => { const k = cleSansOrdre(nom); const t = chiffres(tel); if (k && telValide(t) && !connus.has(k)) connus.set(k, { tel: t, source }); };
  for (const p of personnel) poser(p?.nom, p?.telephone, "Paramètres (liste du personnel)");
  for (const s of salaries) for (const n of [s?.nom, ...(s?.autresNoms || [])]) poser(n, s?.telephone, "Dossier RH");
  const { parCle, partages } = wavesDesDemandes(demandes);
  for (const [k, v] of parCle) if (!connus.has(k) && !partages.has(v.tel)) connus.set(k, { tel: v.tel, source: "Numéro Wave payé dans la Caisse" });

  const trouver = (noms) => { for (const n of noms) { const x = connus.get(cleSansOrdre(n)); if (x) return x; } return null; };
  const sal = [];
  for (const s of salaries) {
    if (!s?.matricule || telValide(s.telephone) || s.statut === "sorti") continue;
    const x = trouver([s.nom, ...(s.autresNoms || [])]);
    if (x) sal.push({ matricule: s.matricule, nom: s.nom, telephone: x.tel, source: x.source });
  }
  const pers = [];
  for (const p of personnel) {
    if (!p?.nom || telValide(p.telephone)) continue;
    const x = trouver([p.nom]);
    if (x) pers.push({ nom: p.nom, telephone: x.tel, source: x.source });
  }
  return { salaries: sal, personnel: pers, partages: [...partages] };
}
