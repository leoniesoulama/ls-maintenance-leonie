// =============================================================
// Démission et préavis (Mme SOULAMA, 31/12/2026, après le départ de décembre) : la RH enregistre la démission, l'option
// retenue (préavis complet ou dispense à la demande du salarié) et la date de fin, qui devient définitive.
//   - compte à rebours : la Direction et la RH sont prévenues à J-15, J-7, J-3, J-1 et le jour même ;
//   - la veille de la fin, les droits de validation du salarié sont retirés (contrôle central du serveur) ;
//   - le lendemain de la fin, la sortie de l'entreprise se fait d'office (liste du personnel, planning, Opérations, compte) ;
//   - liste de sortie : lettre signée, passation, matériel rendu, accès fermés.
// Logique pure, sans Firebase.
// =============================================================

export const OPTIONS_DEMISSION = {
  complet: "Préavis complet",
  dispense: "Dispense de préavis à la demande du salarié",
};
export const STATUTS_DEMISSION = { en_cours: "En cours", terminee: "Terminée (sortie faite)", annulee: "Annulée" };
export const PALIERS_DEMISSION = [15, 7, 3, 1, 0];

/** Liste de sortie : chaque point coché avec la date et l'auteur */
export const LISTE_SORTIE = [
  { k: "lettre", libelle: "Lettre de réponse signée « lu et approuvé » par le salarié" },
  { k: "passation", libelle: "Fiche de passation remise et signée par le repreneur" },
  { k: "vehicule", libelle: "Véhicule de fonction, clés et papiers rendus", facultatif: true },
  { k: "carburant", libelle: "Carte carburant rendue", facultatif: true },
  { k: "ordinateur", libelle: "Ordinateur et chargeur rendus", facultatif: true },
  { k: "telephone", libelle: "Téléphone et puce rendus", facultatif: true },
  { k: "cles", libelle: "Clés des bureaux et badges rendus", facultatif: true },
  { k: "documents", libelle: "Documents et dossiers rendus" },
  { k: "acces", libelle: "Accès fermés (application, messagerie, Drive)" },
  { k: "bon", libelle: "Bon de restitution signé par les deux parties" },
  { k: "solde", libelle: "Solde de tout compte, certificat de travail et attestation remis" },
];

const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const estDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const jours = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const ajouterJours = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** Fin du préavis : date de réception + N mois, la veille du même jour (16/11 + 3 mois → 15/02) */
export function finPreavis(recueLe, mois) {
  if (!estDate(recueLe) || !(Number(mois) > 0)) return "";
  const [a, m, j] = recueLe.split("-").map(Number);
  const cible = new Date(Date.UTC(a, m - 1 + Number(mois), 1));
  const dernier = new Date(Date.UTC(cible.getUTCFullYear(), cible.getUTCMonth() + 1, 0)).getUTCDate();
  cible.setUTCDate(Math.min(j, dernier));
  return ajouterJours(cible.toISOString().slice(0, 10), -1);
}
/** Préavis habituel par groupe (à confirmer dans le contrat) : cadre 3 mois */
export const preavisParDefaut = (groupe = "", poste = "") => (/CADRE|RESPONSABLE|DIRECT|CHEF|COORDINAT/.test(`${groupe} ${poste}`.toUpperCase()) ? 3 : 1);

export function nettoyerDemission(v = {}) {
  return {
    recueLe: texte(v.recueLe, 10), dateDemandee: texte(v.dateDemandee, 10), option: OPTIONS_DEMISSION[v.option] ? v.option : "",
    preavisMois: Math.max(0, Math.min(6, Number(v.preavisMois) || 0)), dateFin: texte(v.dateFin, 10), note: texte(v.note, 1000),
  };
}

export function controlerDemission(d, { aujourdhui } = {}) {
  if (!estDate(d.recueLe)) return "Indiquez la date de réception de la démission.";
  if (aujourdhui && d.recueLe > aujourdhui) return "La démission ne peut pas être reçue dans le futur.";
  if (!d.option) return "Choisissez l'option : préavis complet ou dispense de préavis.";
  if (!(d.preavisMois > 0)) return "Indiquez la durée du préavis prévue au contrat (en mois).";
  if (!estDate(d.dateFin)) return "Indiquez la date de fin du contrat.";
  if (d.dateFin < d.recueLe) return "La date de fin est avant la date de réception de la démission.";
  const fin = finPreavis(d.recueLe, d.preavisMois);
  if (d.option === "complet" && d.dateFin !== fin) return `Avec le préavis complet, la fin du contrat est le ${fin.split("-").reverse().join("/")}.`;
  if (d.option === "dispense" && d.dateFin > fin) return "Avec une dispense, la fin du contrat est avant la fin du préavis.";
  return null;
}

/** Où en est la démission ce jour-là */
export function etatDemission(d, aujourdhui) {
  if (!d || !estDate(d.dateFin)) return null;
  const restant = jours(aujourdhui, d.dateFin);
  return {
    joursRestants: restant,
    droitsRetires: aujourdhui >= ajouterJours(d.dateFin, -1),
    sortieDue: aujourdhui > d.dateFin,
    texte: restant > 1 ? `Fin du contrat dans ${restant} jours` : restant === 1 ? "Fin du contrat demain" : restant === 0 ? "Dernier jour aujourd'hui" : `Contrat terminé depuis ${-restant} jour(s)`,
  };
}
/** Palier du compte à rebours à annoncer aujourd'hui (une fois chacun), sinon null */
export function palierDu(d, aujourdhui, deja = {}) {
  const r = jours(aujourdhui, d.dateFin);
  if (r < 0 || r > PALIERS_DEMISSION[0]) return null;
  const p = Math.min(...PALIERS_DEMISSION.filter((x) => x >= r));
  return deja[p] ? null : p;
}
export function avancementSortie(liste = {}) {
  const obligatoires = LISTE_SORTIE.filter((x) => !x.facultatif);
  const faits = obligatoires.filter((x) => liste[x.k]?.fait).length;
  return { faits, total: obligatoires.length, manquants: obligatoires.filter((x) => !liste[x.k]?.fait).map((x) => x.libelle) };
}
export function messageCompteARebours(s, d, palier) {
  const date = d.dateFin.split("-").reverse().join("/");
  const av = avancementSortie(d.liste || {});
  return {
    titre: palier === 0 ? `Dernier jour : ${s.nom}` : `Départ de ${s.nom} : J-${palier}`,
    corps: `${s.nom} (${s.poste || "poste non renseigné"}) quitte l'entreprise le ${date}. Liste de sortie : ${av.faits}/${av.total}.${av.manquants.length ? ` Reste : ${av.manquants.slice(0, 3).join(", ")}${av.manquants.length > 3 ? "…" : ""}.` : ""}${palier <= 1 ? " Ses droits de validation sont retirés à partir de la veille." : ""}`,
  };
}
