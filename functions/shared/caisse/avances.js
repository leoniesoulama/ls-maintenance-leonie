// =============================================================
// Prêts et avances sur salaire (propositions d'amélioration du 15/12/2026, réponses de Mme SOULAMA) :
// - deux types séparés : « Prêt salarié » (pret) et « Avance sur salaire » (avance) ; la règle des 2 mois entre deux
//   demandes (12/12/2026) est remplacée par les deux règles ci-dessous ;
// - prêt : un an d'ancienneté au moins, calculée sur la date d'embauche du dossier RH (date d'entrée, sinon début du
//   contrat) ; possible à partir du premier anniversaire de l'embauche ;
// - avance : plafond de 100 000 F par salarié, en comptant seulement les avances PAYÉES des 3 derniers mois ; une
//   demande qui ferait dépasser le plafond est bloquée ; une fois le plafond atteint, plus de demande pendant 3 mois à
//   compter de la date de la demande qui l'a atteint.
// Logique pure (aucune dépendance Firebase).
// =============================================================
import { cleMotsTries } from "./personnel.js";

export const PLAFOND_AVANCE = 100000;
export const MOIS_BLOCAGE_AVANCE = 3;
export const ANCIENNETE_PRET_ANS = 1;
export const TYPES_PRET_AVANCE = ["avance", "pret"];
const EXCLUS = ["refuse", "annule"];

/** Personnes qui recevraient l'avance ou le prêt (paiement groupé), sinon le bénéficiaire */
export const personnesAvance = (d) => (Array.isArray(d?.groupe) && d.groupe.length ? d.groupe.map((p) => p?.nom) : [d?.benef]).filter(Boolean);
/** Montant reçu par chaque personne : [{ nom, montant }] */
export function montantsParPersonne(d) {
  if (Array.isArray(d?.groupe) && d.groupe.length) return d.groupe.filter((p) => p?.nom).map((p) => ({ nom: p.nom, montant: Math.round(Number(p.montant) || 0) }));
  const total = Math.round(Number(d?.total ?? d?.montant) || 0);
  return d?.benef ? [{ nom: d.benef, montant: total }] : [];
}
const dateDe = (d) => (Number(d?.createdAt) || Date.parse(`${d?.date}T12:00:00Z`) || 0);
/** Avance réellement payée (paiement complet enregistré par la caisse) */
export const avancePayee = (d) => !!d && d.type === "avance" && !EXCLUS.includes(d.statut) && Number(d.paiement?.at) > 0;

/** Même jour, n mois plus tard (fin de mois ramenée au dernier jour du mois) */
export function ajouterMois(ms, n = MOIS_BLOCAGE_AVANCE) {
  const x = new Date(ms);
  const fin = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + n + 1, 0)).getUTCDate();
  return Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + n, Math.min(x.getUTCDate(), fin), x.getUTCHours(), x.getUTCMinutes());
}

/**
 * Plafond des avances pour chaque personne de la demande `v` (type « avance »), d'après les autres demandes.
 * Renvoie les personnes bloquées : [{ nom, cumul, bloqueJusquau?, num?, reste?, demande }] (vide = tout va bien).
 */
export function plafondAvance(v, autres = [], maintenant = Date.now()) {
  if (v?.type !== "avance") return [];
  const r = [];
  for (const { nom, montant } of montantsParPersonne(v)) {
    const k = cleMotsTries(nom);
    const payees = autres
      .filter((d) => avancePayee(d) && d.id !== v.id && ajouterMois(dateDe(d)) > maintenant)
      .map((d) => ({ d, m: montantsParPersonne(d).filter((p) => cleMotsTries(p.nom) === k).reduce((s, p) => s + p.montant, 0) }))
      .filter((x) => x.m > 0)
      .sort((a, b) => dateDe(a.d) - dateDe(b.d));
    const cumul = payees.reduce((s, x) => s + x.m, 0);
    const n = String(nom).toUpperCase().trim();
    if (cumul >= PLAFOND_AVANCE) {
      // Demande qui a atteint le plafond : blocage 3 mois à compter de sa date
      let s = 0; let atteinte = payees[payees.length - 1];
      for (const x of payees) { s += x.m; if (s >= PLAFOND_AVANCE) { atteinte = x; break; } }
      r.push({ nom: n, cumul, demande: montant, num: atteinte.d.num || "", bloqueJusquau: ajouterMois(dateDe(atteinte.d)) });
    } else if (cumul + montant > PLAFOND_AVANCE) {
      r.push({ nom: n, cumul, demande: montant, reste: PLAFOND_AVANCE - cumul });
    }
  }
  return r;
}

const jour = (ms) => new Date(ms).toISOString().slice(0, 10).split("-").reverse().join("/");
const f = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR").replace(/[\u00a0\u202f]/g, " ")} F`;
export const textePlafondAvance = (l) =>
  `Avance sur salaire impossible : ${l.map((x) => (x.bloqueJusquau
    ? `${x.nom} a atteint le plafond de ${f(PLAFOND_AVANCE)}${x.num ? ` (demande ${x.num})` : ""}, nouvelle demande possible à partir du ${jour(x.bloqueJusquau)}`
    : `${x.nom} a déjà reçu ${f(x.cumul)} d'avances payées ces 3 derniers mois, il reste ${f(x.reste)} possible (demandé : ${f(x.demande)})`)).join(" ; ")}. Le plafond des avances est de ${f(PLAFOND_AVANCE)} par salarié.`;

// ---------------------------------------------------------------- Prêt : un an d'ancienneté
/** Date d'embauche d'un dossier RH (AAAA-MM-JJ) : date d'entrée, sinon début du contrat */
export const dateEmbauche = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s?.dateEntree || "")) ? s.dateEntree
  : /^\d{4}-\d{2}-\d{2}$/.test(String(s?.contrat?.debut || "")) ? s.contrat.debut : "");
/** Premier anniversaire de l'embauche (AAAA-MM-JJ) ; le 29 février passe au 28 */
export function anniversaire(debut, ans = ANCIENNETE_PRET_ANS) {
  const [a, m, j] = debut.split("-").map(Number);
  const fin = new Date(Date.UTC(a + ans, m, 0)).getUTCDate();
  return `${a + ans}-${String(m).padStart(2, "0")}-${String(Math.min(j, fin)).padStart(2, "0")}`;
}
/** Dossier RH d'une personne : nom ou autre nom, mots dans n'importe quel ordre ; une seule fiche, sinon rien */
export function dossierDe(nom, salaries = []) {
  const k = cleMotsTries(nom);
  const l = salaries.filter((s) => s && s.statut !== "sorti" && [s.nom, ...(s.autresNoms || [])].some((x) => cleMotsTries(x) === k));
  return l.length === 1 ? l[0] : null;
}
/**
 * Ancienneté exigée pour un prêt : [{ nom, raison, possibleLe? }] (vide = tout va bien).
 * `aujourdhui` = AAAA-MM-JJ.
 */
export function ancienneteInsuffisante(v, salaries = [], aujourdhui = new Date().toISOString().slice(0, 10)) {
  if (v?.type !== "pret") return [];
  const r = [];
  for (const nom of personnesAvance(v)) {
    const n = String(nom).toUpperCase().trim();
    const s = dossierDe(nom, salaries);
    const debut = dateEmbauche(s);
    if (!debut) { r.push({ nom: n, raison: s ? "date d'embauche non renseignée dans son dossier RH" : "dossier RH introuvable" }); continue; }
    const possible = anniversaire(debut);
    if (possible > aujourdhui) r.push({ nom: n, raison: `embauché(e) le ${debut.split("-").reverse().join("/")}`, possibleLe: possible });
  }
  return r;
}
export const texteAnciennete = (l) =>
  `Prêt impossible : il faut au moins ${ANCIENNETE_PRET_ANS} an d'ancienneté. ${l.map((x) => (x.possibleLe
    ? `${x.nom} : ${x.raison}, prêt possible à partir du ${x.possibleLe.split("-").reverse().join("/")}`
    : `${x.nom} : ${x.raison} (à faire compléter par la RH)`)).join(" ; ")}.`;
