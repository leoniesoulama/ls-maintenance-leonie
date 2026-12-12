// Liste mensuelle des non-pointés (réorganisation validée par Mme SOULAMA le 12/12/2026) :
// « pas de pointage, pas de salaire ». Le 18 du mois, veille de l'arrêt des salaires, la liste des personnes qui n'ont
// pas pointé sur la période de paie part aux RH, à Mme TANO (RAF), au coordinateur des Opérations et à la Direction.
import { periodePaie } from "../planning/paie.js";

export const JOUR_LISTE_NON_POINTES = 18;
/** États d'une journée qui comptent comme pointée (une journée retournée ou non renseignée reste à régulariser) */
export const ETATS_POINTES = ["declaree", "validee"];

const jourSuivant = (d) => new Date(Date.parse(`${d}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
export const joursEntre = (a, b) => { const r = []; for (let d = a; d <= b; d = jourSuivant(d)) r.push(d); return r; };

/**
 * Mois de paie et jours couverts par la liste envoyée le `date` (AAAA-MM-JJ) : du début de la période de paie jusqu'à la
 * veille. Avant le 18, ou un autre jour, rien. Décembre 2026 : du 1er au 17 ; à partir de janvier 2027 : du 20 au 17.
 */
export function periodeListe(date) {
  if (Number(String(date).slice(8, 10)) !== JOUR_LISTE_NON_POINTES) return null;
  const mois = String(date).slice(0, 7);
  const p = periodePaie(mois);
  const veille = new Date(Date.parse(`${date}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);
  const fin = veille < p.fin ? veille : p.fin;
  return { mois, debut: p.debut, fin, dates: joursEntre(p.debut, fin) };
}

/**
 * Personnes attendues et jours sans pointage sur les `dates`. `jours` = journées du Pointage ({ cle, date, etat }) ;
 * `excuses(m, date)` → vrai pour un jour à ne pas compter (congé validé par les RH, sanction en cours).
 * @returns [{ cle, nom, fonction, nb, dates }] du plus au moins concerné, puis par nom
 */
export function nonPointes(participants = [], jours = [], dates = [], excuses = () => false) {
  const pointe = new Set(jours.filter((j) => ETATS_POINTES.includes(j?.etat)).map((j) => `${j.cle}|${j.date}`));
  return participants
    .map((m) => {
      const manque = dates.filter((d) => !pointe.has(`${m.cle}|${d}`) && !excuses(m, d));
      return { cle: m.cle, nom: m.nom, fonction: m.fonction || "", nb: manque.length, dates: manque };
    })
    .filter((x) => x.nb > 0)
    .sort((a, b) => b.nb - a.nb || String(a.nom).localeCompare(String(b.nom)));
}

/** Texte de la notification (sans montant ni motif) */
export function messageListe(liste, periode) {
  const fr = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  return {
    titre: `📋 Non-pointés du ${fr(periode.debut)} au ${fr(periode.fin)} : ${liste.length} personne(s)`,
    corps: liste.length
      ? liste.slice(0, 12).map((x) => `${x.nom} (${x.nb} j)`).join(", ") + (liste.length > 12 ? ` et ${liste.length - 12} autre(s)` : "") + ". Pas de pointage, pas de salaire : à régulariser avant l'arrêt des salaires."
      : "Tout le personnel attendu a pointé sur la période.",
  };
}
