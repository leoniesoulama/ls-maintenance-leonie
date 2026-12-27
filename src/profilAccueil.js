// Accueil par profil (v400, demande de Mme SOULAMA du 12/12/2026) : le profil choisi sur l'écran d'accueil (photo des Lions de LS)
// filtre la liste des noms et décide de l'écran d'arrivée ; « Ai-je pointé aujourd'hui ? » n'est reposé qu'une fois par jour.
const lire = (st, k) => { try { return st.getItem(k); } catch { return null; } };
const ecrire = (st, k, v) => { try { v == null ? st.removeItem(k) : st.setItem(k, v); } catch { /* stockage indisponible */ } };

/** Profil choisi pendant cette visite (l'accueil revient à chaque nouvelle ouverture du site) */
export const profilDeLaVisite = () => lire(sessionStorage, "ls-profil-visite");
export function choisirProfil(p) {
  ecrire(sessionStorage, "ls-profil-visite", p);
  // Le choix « candidat » (v594) ne décide jamais de l'écran d'arrivée d'un compte
  if (p && p !== "candidat") ecrire(localStorage, "ls-profil", p);
}
/** Dernier profil choisi sur ce téléphone (écran d'arrivée après la connexion) */
export const dernierProfil = () => lire(localStorage, "ls-profil") || "";

/** Écran d'arrivée appliqué une fois par connexion */
export const arriveeFaite = () => lire(sessionStorage, "ls-arrivee") === "1";
export const marquerArrivee = () => ecrire(sessionStorage, "ls-arrivee", "1");

/** « Ai-je pointé aujourd'hui ? » : réponse retenue pour la journée sur ce téléphone */
export const pointageConfirme = (uid, date) => !!uid && lire(localStorage, `ls-pointe-${uid}`) === date;
export const marquerPointageConfirme = (uid, date) => uid && ecrire(localStorage, `ls-pointe-${uid}`, date);

export function oublierVisite() {
  ecrire(sessionStorage, "ls-profil-visite", null);
  ecrire(sessionStorage, "ls-arrivee", null);
}
