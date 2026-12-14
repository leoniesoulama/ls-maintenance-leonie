// =============================================================
// Fin de service des coursiers (Mme SOULAMA, 14/12/2026) :
//  - à partir de 18 h, le coursier peut dire qu'il est en fin de service ; tout le monde le voit ;
//  - une notification lui demande s'il a fini de travailler ; s'il répond non, elle revient chaque heure ;
//  - une course demandée après 18 h pour le jour même : « le coursier est hors service, cette course ne peut-elle pas
//    attendre demain ? » ; si non, elle part chez le coursier, qui accepte ou refuse (refus = reportée à demain) ;
//  - après une course faite le soir, on lui demande s'il peut clôturer sa journée.
// Heure d'Abidjan = UTC. Journal : coursiers_service/{date}_{uid}.
// =============================================================
export const HEURE_FIN_SERVICE = 18;
export const MINUTES_FIN_SERVICE = HEURE_FIN_SERVICE * 60;
export const INTERVALLE_QUESTION_MS = 60 * 60000;

const minutesDe = (ms) => { const d = new Date(ms); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
export const jourDe = (ms) => new Date(ms).toISOString().slice(0, 10);
export const apresHeureFin = (ms = Date.now()) => minutesDe(ms) >= MINUTES_FIN_SERVICE;
export const idService = (date, uid) => `${date}_${uid}`;
export function lendemain(date) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
export const heureLisible = (ms) => (ms ? new Date(ms).toISOString().slice(11, 16).replace(":", " h ") : "");

/** Le coursier a déclaré sa fin de service aujourd'hui */
export const enFinDeService = (doc) => !!doc?.fin?.at;

/** Une course du jour même demandée après 18 h tombe hors service */
export const courseHorsService = (date, ms = Date.now()) => apresHeureFin(ms) && String(date || "") === jourDe(ms);

export const MESSAGE_HORS_SERVICE = "Après 18 h, les coursiers sont hors service. Cette course ne peut-elle pas attendre demain ?";
export const MESSAGE_CONFIRMER_SOIR = "Après 18 h, les coursiers sont hors service : reportez la course à demain, ou confirmez qu'elle ne peut pas attendre.";

/** Fin de service possible ? @returns texte d'erreur ou "" */
export function refusFinService(doc, ms = Date.now()) {
  if (!apresHeureFin(ms)) return `La fin de service se déclare à partir de ${HEURE_FIN_SERVICE} h.`;
  if (enFinDeService(doc)) return "Votre fin de service est déjà enregistrée aujourd'hui.";
  return "";
}

/**
 * La question « Avez-vous fini de travailler ? » est-elle due ? Après 18 h, sans fin de service, et pas posée (ou pas
 * répondue « non ») depuis moins d'une heure. `champ` : "derniereQuestion" (notification) ou seulement la réponse (écran).
 */
export function questionDue(doc, ms = Date.now(), { notification = false } = {}) {
  if (!apresHeureFin(ms) || enFinDeService(doc)) return false;
  const non = Number(doc?.derniereReponse?.at) || 0;
  if (non && ms - non < INTERVALLE_QUESTION_MS) return false;
  if (notification) {
    const posee = Number(doc?.derniereQuestion) || 0;
    if (posee && ms - posee < INTERVALLE_QUESTION_MS) return false;
  }
  return true;
}

/** Réponse du coursier : oui = fin de service ; non = reposée dans une heure. @returns champs à écrire */
export function reponseService(doc, oui, u, ms = Date.now(), origine = "question") {
  const par = { uid: u.uid, nom: u.nom };
  if (oui) {
    const err = refusFinService(doc, ms);
    if (err) throw new Error(err);
    return { fin: { at: ms, par, origine }, reponses: [...(doc?.reponses || []), { at: ms, reponse: "oui", origine }] };
  }
  return { derniereReponse: { at: ms, reponse: "non" }, reponses: [...(doc?.reponses || []), { at: ms, reponse: "non", origine }] };
}

/** État de service des coursiers pour l'affichage : { uid: { fin, heure } } */
export function etatsService(docs = []) {
  const r = {};
  for (const d of docs) if (d?.uid) r[d.uid] = { fin: enFinDeService(d), heure: heureLisible(d.fin?.at), at: Number(d.fin?.at) || 0 };
  return r;
}

/** Coursier conseillé le soir : d'abord ceux qui n'ont pas déclaré leur fin de service (charges déjà triées) */
export function conseilleSoir(charges = [], etats = {}) {
  return charges.find((x) => !etats[x.uid]?.fin) || charges[0] || null;
}
