// =============================================================
// Vision d'un collaborateur (v543, demande de Mme SOULAMA du 21/12/2026) :
// la Direction voit l'application exactement comme un collaborateur la voit
// (accueil, modules, première page, ses listes), en consultation seulement.
// Partagé par l'application (session.js) et le serveur (comptes.js).
// =============================================================

/** Commandes de lecture permises pendant la vision d'un collaborateur : elles sont exécutées
 *  au nom du collaborateur (ce qu'il verrait), sans rien enregistrer. Toute autre commande est refusée. */
export const LECTURES_VOIR_COMME = new Set([
  "mesReparationsAConfirmer",
  "camionsSuiviCamera", "objectifsRH", "historiqueObjectifsRH",
  "programmeSurSite",
  "confirmationsSuiviCamions", "gestionChauffeurs", "chauffeursRepos", "monPosteChauffeur", "suiviChauffeursRH", "arriveesParTransport",
  "accesPilotage", "numerosWaveAVerifier", "monNumeroWave", "droitsWaveCaisse", "recouvrementFin", "syntheseTresorerie", "depensesFinanceParCategorie", "aidesActivites", "apercuAnnonce", "apercuCloture", "apercuRations", "bonsDuJour",
  "caPeriodes", "candidatsRemontee", "candidatsRemplacement", "chiffreAffairesSalarie", "comparatifControleSites",
  "comportementSalarieRH", "congesDuJourPointage", "controleSites", "controlesAvantDepart", "demandeSuperviseur",
  "demandesSuperviseur", "dernierCompteurPointage", "derniersCompteursEngins", "dossierEngin", "epiPointage", "etatCamionsJour", "ficheRemise",
  "ficheRepertoire", "fichiersDeLaFlotte", "galeriePhotosHse", "historiqueSalarieRH", "joursTravaillesPeriodeRH",
  "joursTravaillesPersonne", "lireAide", "lireBaremesRations", "listeRemises", "monDossierAdministratif",
  "monEspaceTerrain", "objectifsPilotage", "personnesSitePiece", "piecesPointage", "pilotageActivite",
  "pilotageRentabilite", "planPreventifMaintenance", "planEnginsPreventif", "historiquePreventif", "planificationMaintenance", "relevesCompteurs", "pointEpi", "presenceCoursiers",
  "presencesNourriture", "rapportActivite", "rapportHseJour", "rapportMaintenance", "rapportMensuelActivite",
  "rapportMensuelMaintenance", "rapportQuotidien", "rapportsHseJour", "rechercherRepertoire", "referentielsSuivi",
  "relevesCarburant", "reparationsPourPointage", "repertoire", "rhAujourdhui", "rotationsAProlonger",
  "saisiePilotage", "securitePointage", "syntheseJourRH", "tableauHse", "vehiculesSurSites", "verifierDeplacement",
  "zonesPointage",
]);

/** Une commande peut-elle être exécutée pendant la vision d'un collaborateur ? (« lister… » = lecture) */
export const estLectureVoirComme = (type) =>
  LECTURES_VOIR_COMME.has(String(type || "")) || /^lister[A-Z]/.test(String(type || ""));

export const MESSAGE_VOIR_COMME = "Vision d'un collaborateur : consultation seulement. Rien n'est enregistré ni envoyé. Quittez la vision pour agir en votre nom.";

/** Qui peut voir l'application comme un collaborateur : la Direction générale et le support technique.
 *  `u` = session de l'application ({ roleCaisse, support }) ou jeton du serveur ({ c, t }). */
export const peutVoirComme = (u) => !!u && (u.roleCaisse === "DG" || u.support === true || u.c === "DG" || u.t === true);

/** Session de l'application telle que la verrait le collaborateur, à partir de sa fiche `utilisateurs/{uid}` */
export function sessionDuCompte(uid, compte = {}) {
  return {
    uid,
    nom: compte.nom || "",
    roleMaintenance: compte.roleMaintenance || null,
    roleCaisse: compte.roleCaisse || null,
    support: false,
    terrain: compte.terrain === true,
    actif: compte.actif !== false,
  };
}

/** Comptes qu'on peut regarder : actifs, sauf soi-même, rangés par nom ; recherche sans accents, mots dans le désordre */
export function comptesVisibles(comptes = [], moi = "", recherche = "") {
  const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const mots = norm(recherche).split(/\s+/).filter(Boolean);
  return comptes
    .filter((c) => c && c.uid && c.uid !== moi && c.actif !== false)
    .filter((c) => {
      const texte = norm([c.nom, c.poste, c.categorie, c.site, c.roleCaisse, c.roleMaintenance].filter(Boolean).join(" "));
      return mots.every((m) => texte.includes(m));
    })
    .sort((a, b) => String(a.nom || "").localeCompare(String(b.nom || ""), "fr"));
}
