// =============================================================
// Module Paramètres (demande de Mme SOULAMA du 12/12/2026 : « un module paramètres pour permettre à mes collaborateurs
// de faire des modifications eux-mêmes ; les paramètres seront gérés par une seule personne ; ajouter des véhicules,
// modifier des noms »). Une seule personne responsable des paramètres, désignée par la Direction (`parametres_config/config`
// { gestionnaire: { uid, nom } }) ; la Direction et le support y ont toujours accès. Logique pure.
// =============================================================

export function fusionnerConfigParametres(d) {
  const g = d?.gestionnaire;
  return { gestionnaire: g?.uid ? { uid: String(g.uid), nom: String(g.nom || "") } : null };
}
const estDirection = (u) => !!u && (u.support === true || u.roleCaisse === "DG" || u.c === "DG" || (Array.isArray(u.roles) && u.roles.includes("DG")));
/** Responsable des paramètres désigné, la Direction ou le support */
export const estGestionnaireParametres = (u, cfg) => !!u && (estDirection(u) || (!!cfg?.gestionnaire?.uid && cfg.gestionnaire.uid === u.uid));
/** Désigner le responsable : Direction et support seulement */
export const peutDesignerParametres = (u) => estDirection(u);

/** Remplace partout une valeur texte exacte (et une clé d'objet) dans une configuration : sites des superviseurs, tarifs… */
export function remplacerValeur(x, ancien, nouveau) {
  let n = 0;
  const go = (v) => {
    if (typeof v === "string") { if (v === ancien) { n++; return nouveau; } return v; }
    if (Array.isArray(v)) return v.map(go);
    if (v && typeof v === "object" && !(v instanceof Date) && typeof v.toDate !== "function") {
      const r = {};
      for (const [k, val] of Object.entries(v)) {
        const k2 = k === ancien ? (n++, nouveau) : k;
        r[k2] = go(val);
      }
      return r;
    }
    return v;
  };
  const resultat = go(x);
  return { resultat, changements: n };
}

/** Cases du planning dont le site est l'ancien nom : { j, changees } */
export function renommerSiteCases(j = {}, ancien, nouveau) {
  let changees = 0;
  const r = {};
  for (const [d, c] of Object.entries(j || {})) {
    if (c && c.s === ancien) { r[d] = { ...c, s: nouveau, ...(c.prevu?.s === ancien ? { prevu: { ...c.prevu, s: nouveau } } : {}) }; changees++; }
    else if (c?.prevu?.s === ancien) { r[d] = { ...c, prevu: { ...c.prevu, s: nouveau } }; changees++; }
    else r[d] = c;
  }
  return { j: r, changees };
}
