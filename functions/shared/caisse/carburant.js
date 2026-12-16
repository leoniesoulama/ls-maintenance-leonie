// =============================================================
// Demande de carburant : compteur et photo du compteur (Mme SOULAMA, 15/12/2026)
//
// « Pour les demandes de carburant, au moment de la demande la photo est obligatoire et impossible d'importer de la
//   galerie ; entrer le kilométrage manuellement et l'appli vérifie que c'est cohérent avant de valider ; prévenir qu'en
//   cas de photo non conforme il sera convoqué à la Direction. »
//
// Pour chaque camion ou engin de la demande : relevé du compteur saisi à la main (km, ou heures pour un engin à compteur
// horaire) et photo du compteur prise avec l'appareil photo de l'application (jamais la galerie). Cohérence : jamais
// sous le dernier relevé connu du véhicule (pointage, demandes de carburant précédentes), et pas plus que ce qu'un
// véhicule peut rouler depuis (MAX_PAR_JOUR du pointage).
// Logique pure, partagée par l'application et le serveur (functions/caisse.js).
// =============================================================
import { sautImpossible, MESSAGE_VERITE_COMPTEUR } from "../pointage/index.js";
import { listeCamions, nettoyerCamions, CAS_SANS_CAMION, POUR_STOCK, SANS_IMMAT } from "./controles.js";

export const estCarburant = (v) => v?.type === "carburant";

export const MESSAGE_CONVOCATION = "Une photo non conforme ou un kilométrage faux entraîne une convocation à la Direction.";
export const MESSAGE_PHOTO_NON_CONFORME = "La photo du compteur doit être prise maintenant, avec l'appareil photo de l'application, "
  + "sur le véhicule concerné, compteur lisible. Toute photo non conforme (ancienne, d'un autre véhicule, compteur illisible "
  + "ou kilométrage différent de la photo) entraîne une convocation à la Direction.";
export const MOTIF_COMPTEUR_HS = "Compteur du véhicule hors service";
/** Mention pour les valideurs quand le compteur ne fonctionne pas (Mme SOULAMA, 16/12/2026) */
export const MESSAGE_COMPTEUR_HS = "Compteur hors service : pas de kilométrage ; la photo du véhicule reste obligatoire. À faire réparer.";
export const MESSAGE_COMPTEUR_HS_RESERVE = "« Le compteur ne fonctionne pas » est réservé à une autorisation de la Direction. Saisissez le kilométrage du compteur.";
export const MESSAGE_CERTIFIER = "Cocher « Je certifie que la photo montre le compteur du véhicule, prise maintenant »";

/** Clé d'un véhicule : lettres et chiffres seulement (même clé que pointage_compteurs) */
export const cleVehicule = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "") || "X";

/** Camions et engins de la demande qui ont un compteur à relever */
export function vehiculesCarburant(v) {
  return nettoyerCamions(listeCamions(v)).filter((c) => ![...CAS_SANS_CAMION, POUR_STOCK, SANS_IMMAT].includes(c));
}

const nombre = (x) => {
  if (x === "" || x == null) return null;
  const n = Number(String(x).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : null;
};
const jjmm = (d) => (/^\d{4}-\d{2}-\d{2}/.test(String(d || "")) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");
const fr = (n) => Number(n).toLocaleString("fr-FR");

/**
 * Relevés propres, un par véhicule de la demande, dans l'ordre des véhicules.
 * `connus` (facultatif) : derniers relevés connus, gardés dans la demande pour les valideurs (`precedent`).
 */
export function nettoyerReleves(liste, vehicules, connus = {}) {
  const parCle = new Map((Array.isArray(liste) ? liste : []).filter((r) => r && r.engin).map((r) => [cleVehicule(r.engin), r]));
  return vehicules.map((engin) => {
    const r = parCle.get(cleVehicule(engin)) || {};
    const p = r.photo && typeof r.photo.url === "string" && r.photo.url ? {
      url: r.photo.url, ...(r.photo.path ? { path: r.photo.path } : {}), ...(r.photo.at ? { at: Number(r.photo.at) || null } : {}),
    } : null;
    const precedent = connus[cleVehicule(engin)] || null;
    const horsService = r.horsService === true;
    return {
      engin, valeur: horsService ? null : nombre(r.valeur), unite: r.unite === "h" ? "h" : "km", photo: p, enDirect: r.enDirect === true,
      ...(horsService ? { horsService: true } : {}),
      ...(precedent ? { precedent: { valeur: precedent.valeur, unite: precedent.unite, date: precedent.date || "", source: precedent.source || "" } } : {}),
    };
  });
}

/**
 * Derniers relevés connus par véhicule : relevés du pointage (`compteurs` : [{ vehicule, valeur, unite, date }]) et
 * relevés des demandes de carburant précédentes (ni refusées ni annulées, sauf `saufId`). Le plus récent l'emporte
 * (même jour : la plus grande valeur).
 */
export function relevesConnus({ compteurs = [], demandes = [], saufId = "" } = {}) {
  const out = {};
  const proposer = (cle, x) => {
    if (!cle || x.valeur == null || !Number.isFinite(Number(x.valeur))) return;
    const a = out[cle];
    if (!a || (x.date || "") > (a.date || "") || ((x.date || "") === (a.date || "") && Number(x.valeur) > Number(a.valeur))) out[cle] = x;
  };
  for (const c of compteurs) {
    if (!c) continue;
    proposer(cleVehicule(c.vehicule), { valeur: Number(c.valeur), unite: c.unite === "h" ? "h" : "km", date: String(c.date || ""), source: "Pointage" });
  }
  for (const d of demandes) {
    if (!d || d.id === saufId || !estCarburant(d) || ["refuse", "annule"].includes(d.statut)) continue;
    for (const r of Array.isArray(d.releves) ? d.releves : []) {
      if (!r?.engin || r.valeur == null || r.horsService) continue;
      proposer(cleVehicule(r.engin), { valeur: Number(r.valeur), unite: r.unite === "h" ? "h" : "km", date: String(d.date || ""), source: `Demande ${d.num || ""}`.trim() });
    }
  }
  return out;
}

/** Contrôle d'un relevé contre le dernier connu : texte d'erreur ou null */
export function incoherence(r, connu, date) {
  if (!connu || r?.valeur == null || (connu.unite || "km") !== (r.unite || "km")) return null;
  const u = r.unite === "h" ? "h" : "km";
  const quoi = u === "h" ? "Compteur horaire" : "Kilométrage";
  if (Number(r.valeur) < Number(connu.valeur)) {
    return `${r.engin} : ${quoi.toLowerCase()} ${fr(r.valeur)} ${u} inférieur au dernier relevé connu (${fr(connu.valeur)} ${u}${connu.date ? ` le ${jjmm(connu.date)}` : ""}${connu.source ? `, ${connu.source}` : ""}). Vérifiez le compteur. ${MESSAGE_CONVOCATION}`;
  }
  const saut = sautImpossible({ valeur: connu.valeur, date: connu.date }, { valeur: r.valeur, date }, u);
  return saut ? `${r.engin} : ${saut.replace(MESSAGE_VERITE_COMPTEUR, MESSAGE_CONVOCATION)}` : null;
}

/**
 * Contrôles d'une demande de carburant (appelés par controlerDemande).
 * `connus` : relevesConnus(...) ; `jour` : date du relevé (aujourd'hui).
 */
export function controlerReleves(v, connus, jour, { ok, ko, warn }) {
  if (!estCarburant(v)) return;
  const vehicules = vehiculesCarburant(v);
  if (!vehicules.length) { ko("Carburant : choisir le camion ou l'engin (compteur et photo du compteur obligatoires)"); return; }
  const releves = nettoyerReleves(v.releves, vehicules);
  for (const r of releves) {
    const u = r.unite === "h" ? "h" : "km";
    const quoi = u === "h" ? "compteur horaire" : "kilométrage";
    // Compteur en panne (16/12/2026) : pas de relevé, mais la photo du véhicule prise maintenant reste exigée
    if (r.horsService) {
      if (!r.photo) ko(`${r.engin} : photo du véhicule obligatoire (compteur hors service), prise maintenant avec l'appareil photo de l'application`);
      else if (!r.enDirect) ko(`${r.engin} : la photo doit être prise avec l'appareil photo de l'application (pas de galerie)`);
      else ok(`${r.engin} : compteur hors service, photo prise dans l'application`);
      if (warn) warn(`${r.engin} : ${MESSAGE_COMPTEUR_HS}`);
      continue;
    }
    if (r.valeur == null) ko(`${r.engin} : ${quoi} du compteur à saisir (ou cocher « Le compteur ne fonctionne pas »)`);
    if (!r.photo) ko(`${r.engin} : photo du compteur obligatoire, prise maintenant avec l'appareil photo de l'application`);
    else if (!r.enDirect) ko(`${r.engin} : la photo du compteur doit être prise avec l'appareil photo de l'application (pas de galerie)`);
    const e = incoherence(r, (connus || {})[cleVehicule(r.engin)], jour);
    if (e) ko(e);
    else if (r.valeur != null && r.photo && r.enDirect) {
      const c = (connus || {})[cleVehicule(r.engin)];
      ok(`${r.engin} : ${fr(r.valeur)} ${u}${c && c.unite === u ? ` (+${fr(Math.round((r.valeur - c.valeur) * 10) / 10)} ${u} depuis le ${jjmm(c.date)})` : ""}, photo prise dans l'application`);
    }
  }
  v.certifieCompteur === true ? ok("Photo du compteur certifiée par le demandeur") : ko(MESSAGE_CERTIFIER);
  if (warn) warn(MESSAGE_PHOTO_NON_CONFORME);
}
