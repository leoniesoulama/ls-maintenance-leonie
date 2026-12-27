// =============================================================
// Accueil par profil et espace chauffeur (v400, demande de Mme SOULAMA du 12/12/2026).
// À l'ouverture du site : « Je suis un chauffeur ou un opérateur », « Je suis un maintenancier », « Je suis un agent ».
// Chauffeurs, opérateurs d'engins et manutention (débâcheurs) : un compte est créé pour chacun à partir de la liste du
// personnel ; la personne se connecte en touchant son nom (réponse de Mme SOULAMA : photo, position et confirmation du
// superviseur suffisent). Après la connexion : « Ai-je pointé aujourd'hui ? » pour tous, sauf la Direction.
// Logique pure, sans Firebase.
// =============================================================
import { cleMotsTries } from "./caisse/personnel.js";
import { sensDe } from "./caisse/groupe.js";

/** Catégories de la liste du personnel qui ont un compte « terrain » créé d'office */
export const CATEGORIES_TERRAIN = ["CONDUITE POIDS LOURDS", "CONDUITE D'ENGINS", "MANUTENTION"];

const majuscules = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[’`]/g, "'").trim();
export const estCategorieTerrain = (categorie) => CATEGORIES_TERRAIN.includes(majuscules(categorie));

/** Les trois profils de l'écran d'accueil */
export const PROFILS_ACCUEIL = {
  chauffeur: { libelle: "Je suis un chauffeur ou un opérateur", court: "Chauffeur ou opérateur" },
  maintenancier: { libelle: "Je suis un maintenancier", court: "Maintenancier" },
  agent: { libelle: "Je suis un agent", court: "Agent" },
  // Benneurs (16/12/2026) : pointage, bennages effectués, dossier administratif
  benneur: { libelle: "Je suis un benneur", court: "Benneur" },
  // Candidats (v594, 27/12/2026) : personne qui vient postuler ; passe le test en ligne avec le code donné par la RH, sans compte
  candidat: { libelle: "Je suis candidat (je viens postuler)", court: "Candidat" },
};

/** Profil d'une personne de l'annuaire d'après sa catégorie (liste des noms de l'écran de connexion) */
export function profilDe(p) {
  if (p?.benneur === true || /BENN/.test(majuscules(p?.poste))) return "benneur";
  if (p?.terrain === true || estCategorieTerrain(p?.categorie)) return "chauffeur";
  if (majuscules(p?.categorie) === "MAINTENANCE") return "maintenancier";
  return "agent";
}

/** La personne apparaît-elle sous ce profil ? Benneur : poste « Benneur », ou personnel de manutention */
export const correspondProfil = (p, profil) => profilDe(p) === profil || (profil === "benneur" && majuscules(p?.categorie) === "MANUTENTION");

/**
 * Personnes de terrain de la liste du personnel sans compte (même nom, mots dans n'importe quel ordre).
 * Un compte désactivé compte comme existant : il n'est jamais recréé.
 */
export function terrainsACreer(personnel = [], comptes = []) {
  const existants = new Set(comptes.map((c) => cleMotsTries(c?.nom)).filter(Boolean));
  const vus = new Set();
  const out = [];
  for (const p of personnel) {
    const nom = String(p?.nom || "").trim();
    const k = cleMotsTries(nom);
    if (nom.length < 3 || !k || !estCategorieTerrain(p?.categorie) || existants.has(k) || vus.has(k)) continue;
    vus.add(k);
    out.push({ nom, categorie: majuscules(p.categorie), poste: String(p.poste || ""), site: String(p.site || "") });
  }
  return out;
}

/** « Ai-je pointé aujourd'hui ? » : tout le personnel, sauf la Direction (réponse du 12/12/2026) et le support technique */
export function doitConfirmerPointage(session, config) {
  if (!session || session.actif === false || !config?.actif) return false;
  if (session.support || session.roleCaisse === "DG") return false;
  return true;
}

/** Journée trouvée pour aujourd'hui : déclarée (ou gardée sur le téléphone hors connexion) ou confirmée ; retournée = à refaire */
export const aPointe = (jour) => !!jour && ["declaree", "validee"].includes(jour.etat);

export const MESSAGE_POINTAGE_INTROUVABLE = "Nous ne retrouvons pas votre pointage d'aujourd'hui. Votre journée risque de ne pas être comptée et vous risquez de ne pas avoir de ration. Pointez de nouveau maintenant.";

// ---------------------------------------------------------------- Demandes faites depuis l'espace chauffeur
const WAVE = /^0\d{9}$/;
const chiffres = (s) => String(s || "").replace(/\D/g, "");
const entier = (n) => { const x = Math.round(Number(n)); return Number.isFinite(x) ? x : NaN; };
export const MONTANT_MAX_TERRAIN = 500000;

/** Contrôle commun : montant, numéro Wave (10 chiffres commençant par 0) */
function controlerArgent(montant, wave) {
  if (!(montant > 0) || montant > MONTANT_MAX_TERRAIN) return `Indiquez un montant entre 1 et ${MONTANT_MAX_TERRAIN.toLocaleString("fr-FR")} F.`;
  if (!WAVE.test(wave)) return "Indiquez votre numéro Wave (10 chiffres, commençant par 0).";
  return null;
}

/** Demande de transport du chauffeur pour lui-même : demande de la Caisse de type « transport » (une ligne de trajet) */
export function demandeTransport(d = {}, { nom, date, executant }) {
  const trajet = String(d.trajet || "").trim().slice(0, 120);
  const site = String(d.site || "").trim().slice(0, 60);
  const montant = entier(d.montant);
  const wave = chiffres(d.wave);
  if (trajet.length < 5) return { erreur: "Indiquez le trajet (exemple : Tongon → Abidjan, repos)." };
  if (!sensDe(d.sens)) return { erreur: "Choisissez : départ en repos, remontée sur site ou autre trajet." };
  if (!site) return { erreur: "Choisissez le site concerné." };
  const e = controlerArgent(montant, wave);
  if (e) return { erreur: e };
  return {
    v: {
      type: "transport", service: "Opération", site, sites: [site], date, objet: `Transport du personnel : ${trajet}`.slice(0, 200),
      lignes: [], groupe: [{ lib: trajet, sens: d.sens, nom, wave, montant }], mode: "Mobile money (Wave)", benef: "", wave: "",
      fournisseur: nom, obs: String(d.motif || "").trim().slice(0, 300), demandeurNom: nom,
      executant: executant?.uid || "", executantNom: executant?.nom || "", origine: "espace_chauffeur",
    },
  };
}

export const SORTES_AVANCE = { avance: "Avance sur salaire", pret: "Prêt" };

/** Demande de prêt ou d'avance : demande de la Caisse de type « avance » (avance sur salaire) ou « pret » (prêt salarié, 15/12/2026) */
export function demandeAvance(d = {}, { nom, date, site, executant }) {
  const sorte = Object.hasOwn(SORTES_AVANCE, d.sorte) ? d.sorte : "";
  const motif = String(d.motif || "").trim().slice(0, 300);
  const montant = entier(d.montant);
  const wave = chiffres(d.wave);
  if (!sorte) return { erreur: "Choisissez : avance sur salaire ou prêt." };
  if (motif.length < 5) return { erreur: "Expliquez en quelques mots pourquoi vous en avez besoin." };
  const e = controlerArgent(montant, wave);
  if (e) return { erreur: e };
  const lieu = String(site || "").trim() || "Siège LS";
  return {
    v: {
      type: sorte === "pret" ? "pret" : "avance", service: "Administration", site: lieu, sites: [lieu], date, objet: `${SORTES_AVANCE[sorte]} : ${motif}`.slice(0, 200),
      lignes: [], groupe: [{ nom, wave, montant }], mode: "Mobile money (Wave)", benef: "", wave: "",
      fournisseur: nom, obs: motif, demandeurNom: nom,
      executant: executant?.uid || "", executantNom: executant?.nom || "", origine: "espace_chauffeur",
    },
  };
}

/** Exécutant proposé d'office pour une demande du terrain : une caisse habilitée à payer (CAISSE avant RAF), par ordre alphabétique */
export function executantParDefaut(utilisateurs = []) {
  const payeurs = utilisateurs.filter((x) => x && x.actif !== false && x.payeur === true && ["CAISSE", "RAF"].includes(x.roleCaisse));
  payeurs.sort((a, b) => (a.roleCaisse === "CAISSE" ? 0 : 1) - (b.roleCaisse === "CAISSE" ? 0 : 1) || String(a.nom).localeCompare(String(b.nom)));
  const p = payeurs[0];
  return p ? { uid: p.uid, nom: p.nom } : null;
}

// ---------------------------------------------------------------- ÉPI manquant
export const EPI_SIGNALABLES = ["Casque de chantier", "Chaussures de sécurité", "Gilet réfléchissant", "Lunettes de protection", "Gants", "Bouchons d'oreilles", "Masque", "Combinaison"];

export function signalementEpi(d = {}) {
  const articles = [...new Set((Array.isArray(d.articles) ? d.articles : []).map((a) => String(a || "").trim()).filter((a) => EPI_SIGNALABLES.includes(a)))];
  const autre = String(d.autre || "").trim().slice(0, 80);
  if (autre) articles.push(autre);
  if (!articles.length) return { erreur: "Cochez au moins un équipement manquant." };
  const site = String(d.site || "").trim().slice(0, 60);
  if (!site) return { erreur: "Choisissez votre site." };
  return { s: { articles, taille: String(d.taille || "").trim().slice(0, 30), site, note: String(d.note || "").trim().slice(0, 300) } };
}

/** Résumé du mois en cours pour « Mes jours et rations » */
export function resumeMois(pointages = [], versements = [], mois) {
  const duMois = (x) => String(x?.date || "").startsWith(mois);
  const p = pointages.filter(duMois);
  const rations = versements.filter((v) => duMois(v) && /ration/i.test(`${v.nature} ${v.libelle}`));
  return {
    jours: p.length,
    travail: p.filter((x) => x.travail).length,
    confirmes: p.filter((x) => x.etat === "validee").length,
    rations: rations.reduce((t, v) => t + (Number(v.montant) || 0), 0),
    nbRations: rations.length,
  };
}
