// =============================================================
// Données reprises du Drive (21/12/2026) : lues dans functions/donnees-drive/*.json, préparés par
// outils/drive/extraire_drive.py (copies des classeurs, le Drive n'est jamais modifié). Serveur seulement : ces fichiers
// ne sont jamais importés par l'application du téléphone. Pour les mettre à jour : relancer l'extraction, puis déployer
// les fonctions.
// =============================================================
import { readFileSync } from "node:fs";

const VIDE = { ca: { lignes: [], couverture: {} }, factures: { mois: {}, recap: {} }, caisse: { lignes: [], couverture: {} }, recouvrement: { factures: [], encaissements: [], engagements: [] } };
const lire = (nom, defaut) => {
  try { return JSON.parse(readFileSync(new URL(`./donnees-drive/${nom}`, import.meta.url), "utf8")); }
  catch (e) { console.error(`Données du Drive illisibles (${nom}) :`, e.message); return defaut; }
};
let cache = null;
/** { ca, factures, caisse, recouvrement } (lus une fois par instance) */
export function donneesDrive() {
  if (!cache) cache = { ca: lire("ca-jours.json", VIDE.ca), factures: lire("ca-factures.json", VIDE.factures), caisse: lire("caisse.json", VIDE.caisse), recouvrement: lire("recouvrement.json", VIDE.recouvrement) };
  return cache;
}
/** Tests : données imposées (null = relire les fichiers) */
export const definirDonneesDrive = (d) => { cache = d ? { ...VIDE, ...d } : null; };
