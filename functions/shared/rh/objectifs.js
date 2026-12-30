// =============================================================
// Objectifs du service RH (Mme SOULAMA, 30/12/2026) : chaque objectif se mesure tout seul dans l'application,
// en vert (atteint), orange (presque) ou rouge (loin), avec la liste de ce qui reste à faire.
// Une notification chaque jour ouvré à 18 h à Mme KOUMA OUMOU et Mme Soro (YTE FATIMAH KPILE), et un rapport
// d'activité à extraire (jour ou mois). Logique pure, sans Firebase : functions/rh-objectifs.js charge les données.
// =============================================================
import { completude } from "./dossiers.js";
import { etatContrat } from "./contrats.js";
import { delaisCircuit } from "../caisse/delais.js";
import { statutEntree } from "../planning/circuit-entrees.js";
import { periodePaie } from "../planning/paie.js";
import { cleSansOrdre } from "../planning/index.js";
import { libelleAction } from "../pilotage/activite.js";
import { couperAuMot } from "../texte.js";

export const SIEGE = "Siège LS";
/** Fiches de paie du mois précédent à déposer avant ce jour du mois (proposition, réglable ici) */
export const JOUR_FICHES_PAIE = 10;
/** Confirmation des pointages du siège et des coursiers : avant midi */
export const HEURE_SIEGE = "12:00";
const H = 3600 * 1000;

export const GROUPES_OBJECTIFS = {
  dossiers: { libelle: "Dossiers du personnel", teinte: "bleu" },
  pointage: { libelle: "Pointage et présence", teinte: "vert" },
  flux: { libelle: "Rations, entrées et rotations", teinte: "orange" },
  paie: { libelle: "Paie", teinte: "violet" },
  recrutement: { libelle: "Recrutement", teinte: "rose" },
};
export const ETATS_OBJECTIF = {
  ok: { libelle: "Atteint", couleur: "#00B050" },
  moyen: { libelle: "Presque", couleur: "#ED7D31" },
  ko: { libelle: "À corriger", couleur: "#C00000" },
  neutre: { libelle: "Pas encore à mesurer", couleur: "#808080" },
};
/** Les 3 objectifs prioritaires proposés pour janvier 2027 */
export const PRIORITAIRES = ["dossiers_complets", "rations_rh", "synthese_paie"];

const fr = (j) => (j ? String(j).slice(0, 10).split("-").reverse().join("/") : "");
const jourDe = (t) => new Date(t).toISOString().slice(0, 10);
const plus = (j, n) => new Date(Date.parse(`${j}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const moisPrecedent = (m) => { const [a, b] = m.split("-").map(Number); return b === 1 ? `${a - 1}-12` : `${a}-${String(b - 1).padStart(2, "0")}`; };
const nomMois = (m) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
const duree = (ms) => {
  const h = Math.floor(ms / H);
  return h >= 48 ? `${Math.floor(h / 24)} j ${h % 24} h` : `${h} h ${String(Math.floor((ms % H) / 60000)).padStart(2, "0")}`;
};
const pct = (n, d) => (d ? Math.round((n / d) * 100) : 100);
const actif = (s) => !s?.sortie && s?.statut !== "sorti" && !s?.fusionneDans;
const parNom = (a, b) => String(a.titre || "").localeCompare(String(b.titre || ""));

/** Niveau d'un pourcentage : cible atteinte = vert ; au-dessus du seuil orange = orange ; sinon rouge */
export const etatPourcent = (v, cible, orange) => (v >= cible ? "ok" : v >= orange ? "moyen" : "ko");
/** Niveau d'un nombre de choses en retard : 0 = vert ; 1 ou 2 = orange ; plus = rouge */
export const etatNombre = (n, orangeJusqua = 2) => (n <= 0 ? "ok" : n <= orangeJusqua ? "moyen" : "ko");

function objectif(cle, groupe, libelle, cible, valeur, etat, texte, lignes = [], { sens = "", faire = "", unite = "nb", sous = "" } = {}) {
  return { cle, groupe, libelle, cible, valeur, etat, texte, sous, unite, priorite: PRIORITAIRES.includes(cle), sens, faire, lignes };
}

/**
 * Calcule tous les objectifs d'un jour.
 * @param date        jour mesuré (AAAA-MM-JJ) ; aujourdhui : jour du serveur ; heure : "HH:MM" (23:59 pour un jour passé)
 * @param maintenant  ms (fin du jour pour un jour passé)
 */
export function objectifsRH({
  date, aujourdhui = date, heure = "23:59", maintenant = Date.parse(`${date}T23:59:00Z`),
  salaries = [], pieces = [], referentiel = { types: [] }, attendus = [], jours = [], absences = [], conges = [],
  demandes = [], entrees = [], arrivees = [], fins = [], synthese = null, entretiens = [], passages = [],
}) {
  const objectifs = [];
  const actifs = salaries.filter(actif);
  const libType = (t) => referentiel.types?.find((x) => x.id === t)?.libelle || t || "Pièce";

  // ------------------------------------------------ 1. Dossiers complets
  const evaluables = []; const incomplets = [];
  for (const s of actifs) {
    const c = completude(s, pieces, referentiel, date);
    if (!c.obligatoires) continue;
    evaluables.push(s);
    if (c.complet) continue;
    const morceaux = [
      c.manquantes.length ? `Manque : ${c.manquantes.map((t) => t.libelle).join(", ")}` : "",
      c.expirees.length ? `Expiré : ${c.expirees.map((t) => t.libelle).join(", ")}` : "",
      c.aVerifier.length ? `À vérifier : ${c.aVerifier.map((t) => t.libelle).join(", ")}` : "",
    ].filter(Boolean);
    incomplets.push({ titre: s.nom, sous: morceaux.join(" · "), site: s.site || "", valeur: `${c.pourcent} %`, matricule: s.matricule, alerte: c.manquantes.length > 0 || c.expirees.length > 0 });
  }
  const vDos = pct(evaluables.length - incomplets.length, evaluables.length);
  objectifs.push(objectif("dossiers_complets", "dossiers", "Dossiers complets (CNI, permis…)", "100 %", vDos, etatPourcent(vDos, 100, 90),
    `${vDos} %`, incomplets.sort(parNom), { unite: "%", sous: `${evaluables.length - incomplets.length} sur ${evaluables.length} dossiers`,
      sens: "Part des salariés qui ont toutes leurs pièces obligatoires valides (CNI, permis pour les conducteurs…).",
      faire: "Réclamer la pièce qui manque, ou vérifier celle qui est déposée." }));

  // ------------------------------------------------ 2. Pièces vérifiées en 48 h
  const mats = new Set(actifs.map((s) => s.matricule));
  const nomDe = new Map(actifs.map((s) => [s.matricule, s.nom]));
  const enAttente = pieces.filter((p) => p.statut === "a_verifier" && mats.has(p.matricule)).map((p) => {
    const depuis = Number(p.depot?.at || p.at) || maintenant;
    return { titre: nomDe.get(p.matricule) || p.matricule, sous: `${libType(p.type)} déposée le ${fr(jourDe(depuis))}`, valeur: duree(Math.max(0, maintenant - depuis)), ms: maintenant - depuis, alerte: maintenant - depuis > 48 * H, matricule: p.matricule };
  }).sort((a, b) => b.ms - a.ms);
  const piecesRetard = enAttente.filter((x) => x.alerte).length;
  objectifs.push(objectif("pieces_verifiees", "dossiers", "Pièces vérifiées en moins de 48 h", "0 en retard", piecesRetard, etatNombre(piecesRetard),
    piecesRetard ? `${piecesRetard} en retard` : "À jour", enAttente, { sous: `${enAttente.length} pièce(s) à vérifier`,
      sens: "Pièces déposées (au pointage ou par la RH) qui attendent d'être validées ou rejetées depuis plus de 48 h.",
      faire: "Ouvrir la pièce dans le dossier, puis Valider ou Rejeter avec un motif." }));

  // ------------------------------------------------ 3. Contrats suivis
  const contrats = [];
  for (const s of actifs) {
    if (s.communautaire || !s.contrat) continue;
    const e = etatContrat(s.contrat, date);
    if (e === "echu") contrats.push({ titre: s.nom, sous: `Contrat échu le ${fr(s.contrat.fin)} : renouveler ou faire la sortie`, valeur: "Échu", alerte: true, matricule: s.matricule, rang: 0 });
    else if (e === "alerte") contrats.push({ titre: s.nom, sous: `Fin du contrat le ${fr(s.contrat.fin)}`, valeur: "Fin proche", matricule: s.matricule, rang: 1 });
  }
  contrats.sort((a, b) => a.rang - b.rang || parNom(a, b));
  const echus = contrats.filter((c) => c.rang === 0).length;
  objectifs.push(objectif("contrats", "dossiers", "Aucun contrat échu sans suite", "0 échu", echus, echus ? "ko" : contrats.length ? "moyen" : "ok",
    echus ? `${echus} échu(s)` : contrats.length ? `${contrats.length} fin(s) dans 5 jours` : "À jour", contrats, {
      sens: "Contrats arrivés à leur fin sans renouvellement ni sortie, et contrats qui finissent dans 5 jours.",
      faire: "Renouveler le contrat dans la fiche du salarié, ou faire la sortie de l'entreprise." }));

  // ------------------------------------------------ 4. Fiches de paie déposées
  const moisFiche = moisPrecedent(date.slice(0, 7));
  const limite = `${date.slice(0, 7)}-${String(JOUR_FICHES_PAIE).padStart(2, "0")}`;
  const payes = actifs.filter((s) => !s.communautaire);
  const avecFiche = new Set(pieces.filter((p) => p.type === "fiche_paie" && p.mois === moisFiche && !["remplace", "archive", "rejete"].includes(p.statut)).map((p) => p.matricule));
  const sansFiche = payes.filter((s) => !avecFiche.has(s.matricule)).map((s) => ({ titre: s.nom, sous: `Pas de fiche de paie de ${nomMois(moisFiche)}`, matricule: s.matricule }));
  const vFiche = pct(payes.length - sansFiche.length, payes.length);
  const avantLimite = date < limite;
  objectifs.push(objectif("fiches_paie", "dossiers", `Fiches de paie de ${nomMois(moisFiche)} déposées`, `100 % avant le ${fr(limite)}`, vFiche,
    avantLimite && vFiche < 100 ? "neutre" : etatPourcent(vFiche, 100, 90), `${vFiche} %`, sansFiche.sort(parNom), {
      unite: "%", sous: `${payes.length - sansFiche.length} sur ${payes.length}${avantLimite ? ` · à faire avant le ${fr(limite)}` : ""}`,
      sens: "Fiches de paie du mois dernier déposées dans le dossier de chaque salarié (il les voit dans « Mon dossier administratif »).",
      faire: "RH > Dossiers > « Déposer les fiches de paie du mois »." }));

  // ------------------------------------------------ 5. Taux de pointage
  const pointes = attendus.filter((l) => l.statut && l.statut !== "sans_pointage");
  const nonPointes = attendus.filter((l) => !l.statut || l.statut === "sans_pointage")
    .map((l) => ({ titre: l.nom, sous: [l.fonction, l.site].filter(Boolean).join(" · "), site: l.site || "", valeur: "Pas pointé" })).sort(parNom);
  const vPoint = pct(pointes.length, attendus.length);
  objectifs.push(objectif("taux_pointage", "pointage", "Personnel attendu qui a pointé", "95 %", vPoint, attendus.length ? etatPourcent(vPoint, 95, 85) : "neutre",
    `${vPoint} %`, nonPointes, { unite: "%", sous: `${pointes.length} sur ${attendus.length} attendus`,
      sens: "Personnes attendues au travail à cette heure qui ont pointé (« pas de pointage, pas de salaire »). Pas pointé ne veut pas dire absent.",
      faire: "Appeler les personnes qui n'ont pas pointé, ou leur superviseur." }));

  // ------------------------------------------------ 6. Siège et coursiers confirmés avant midi
  const coursier = (j) => /coursier/i.test(String(j.fonction || ""));
  const aConfirmer = jours.filter((j) => j && j.situation && j.etat === "declaree" && (j.site === SIEGE || coursier(j))
    && (j.date < date || (j.date === date && (date < aujourdhui || heure >= HEURE_SIEGE))))
    .map((j) => ({ titre: j.nom, sous: `${coursier(j) ? "Coursier" : "Siège"} · pointé le ${fr(j.date)}`, valeur: "À confirmer", alerte: j.date < date }))
    .sort(parNom);
  const avantMidi = date === aujourdhui && heure < HEURE_SIEGE;
  objectifs.push(objectif("siege_coursiers", "pointage", "Siège et coursiers confirmés avant midi", "0 en attente", aConfirmer.length,
    avantMidi && !aConfirmer.length ? "neutre" : aConfirmer.length ? "ko" : "ok",
    aConfirmer.length ? `${aConfirmer.length} en attente` : avantMidi ? "Avant midi" : "À jour", aConfirmer, {
      sens: "Journées du siège et des coursiers pointées mais pas encore confirmées par la RH (après midi pour le jour même, et celles de la veille).",
      faire: "Pointage > Équipe du jour (site Siège LS) : Confirmer ou Retourner." }));

  // ------------------------------------------------ 7. Absences saisies le jour même
  const recentes = absences.filter((a) => a?.date && a.date >= plus(date, -6) && a.date <= date);
  const tardives = recentes.filter((a) => a.at && jourDe(a.at) > plus(a.date, 1))
    .map((a) => ({ titre: a.agent || a.nom || "", sous: `Absence du ${fr(a.date)} saisie le ${fr(jourDe(a.at))}`, valeur: "En retard" })).sort(parNom);
  const vAbs = pct(recentes.length - tardives.length, recentes.length);
  objectifs.push(objectif("absences_jour", "pointage", "Absences saisies le jour même", "100 %", vAbs, recentes.length ? etatPourcent(vAbs, 100, 80) : "neutre",
    recentes.length ? `${vAbs} %` : "Aucune absence", tardives, { unite: "%", sous: `${recentes.length} absence(s) sur 7 jours`,
      sens: "Absences des 7 derniers jours saisies au plus tard le lendemain.", faire: "Saisir chaque absence le jour même (RH > Absences)." }));

  // ------------------------------------------------ 8. Certificats médicaux reçus en 48 h
  const certificats = conges.filter((c) => c?.nature === "maladie" && c.statut === "justificatif_attente" && c.at && maintenant - c.at > 48 * H)
    .map((c) => ({ titre: c.agent || c.nom || "", sous: `Congé maladie du ${fr(c.debut)} au ${fr(c.fin)} · certificat attendu`, valeur: duree(maintenant - c.at), alerte: true })).sort(parNom);
  objectifs.push(objectif("certificats", "pointage", "Certificats médicaux reçus en 48 h", "0 en attente", certificats.length, etatNombre(certificats.length),
    certificats.length ? `${certificats.length} en attente` : "À jour", certificats, {
      sens: "Congés maladie enregistrés depuis plus de 48 h sans certificat médical joint.", faire: "Réclamer le certificat, puis le joindre (RH > Congés)." }));

  // ------------------------------------------------ 9. Rations et transport validés en 24 h (étape RH)
  const aValider = []; const faites = [];
  for (const d of demandes) {
    if (!d || d.entrainement || !["ration", "repas", "transport"].includes(d.type)) continue;
    const circuit = Array.isArray(d.circuit) ? d.circuit : [];
    const iRh = circuit.findIndex((e) => e?.niveau === "RH");
    if (iRh < 0) continue;
    const etapes = delaisCircuit(d, maintenant).etapes;
    const e = etapes[iRh];
    if (d.statut === "attente" && d.etape === iRh && e?.ms != null) {
      aValider.push({ titre: d.num || d.id, sous: `${d.type === "transport" ? "Transport" : "Rations"} · ${d.site || ""} · ${Number(d.total || 0).toLocaleString("fr-FR")} F`, valeur: duree(e.ms), ms: e.ms, alerte: e.ms >= 24 * H, demande: d.id, site: d.site || "" });
    } else if (circuit[iRh]?.fait && e?.ms != null && Number(circuit[iRh].fait.at) >= maintenant - 7 * 24 * H) faites.push(e.ms);
  }
  aValider.sort((a, b) => b.ms - a.ms);
  const rationsRetard = aValider.filter((x) => x.alerte).length;
  const moyenne = faites.length ? duree(faites.reduce((s, x) => s + x, 0) / faites.length) : "";
  objectifs.push(objectif("rations_rh", "flux", "Rations et transport validés en moins de 24 h", "0 en retard", rationsRetard, etatNombre(rationsRetard, 0),
    rationsRetard ? `${rationsRetard} en retard` : "À jour", aValider, {
      sous: `${aValider.length} à valider${moyenne ? ` · temps moyen sur 7 jours : ${moyenne}` : ""}`,
      sens: "Demandes de rations et de transport arrivées à l'étape RH : au-delà de 24 h, la Direction est alertée.",
      faire: "Ouvrir la demande dans la Caisse, vérifier la feuille de présence, puis Valider (ou demander des informations)." }));

  // ------------------------------------------------ 10. Entrées sur site validées en 24 h
  const entreesRh = entrees.filter((e) => statutEntree(e) === "attente_rh").map((e) => {
    const vals = Array.isArray(e.validations) ? e.validations : [];
    const depuis = Number(vals.length ? vals[vals.length - 1].at : e.at) || maintenant;
    return { titre: e.nom || "", sous: `Entrée sur ${e.site || "?"}`, site: e.site || "", valeur: duree(Math.max(0, maintenant - depuis)), ms: maintenant - depuis, alerte: maintenant - depuis > 24 * H };
  }).sort((a, b) => b.ms - a.ms);
  const entreesRetard = entreesRh.filter((x) => x.alerte).length;
  objectifs.push(objectif("entrees_rh", "flux", "Entrées sur site validées en moins de 24 h", "0 en retard", entreesRetard, etatNombre(entreesRetard),
    entreesRetard ? `${entreesRetard} en retard` : "À jour", entreesRh, { sous: `${entreesRh.length} entrée(s) chez la RH`,
      sens: "Entrées sur site déjà vues par le coordinateur, qui attendent la validation de la RH.", faire: "RH > Arrivées : Valider ou Refuser." }));

  // ------------------------------------------------ 11. Rotations à jour
  const rot = [
    ...arrivees.filter((a) => Number(a.at) && maintenant - a.at > 24 * H).map((a) => ({ titre: a.nom, sous: `Transport « Départ sur site » payé le ${fr(a.date)} vers ${a.site} : rotation à faire`, site: a.site || "", valeur: `${a.jours || 1} j`, alerte: true })),
    ...fins.filter((f) => f.depasse && !f.prolongation).map((f) => ({ titre: f.nom, sous: `Rotation dépassée : ${f.jours} jours sur ${f.max}, sans prolongation`, site: f.site || "", valeur: `${f.jours} j`, alerte: true })),
  ];
  objectifs.push(objectif("rotations", "flux", "Rotations à jour", "0 en retard", rot.length, etatNombre(rot.length),
    rot.length ? `${rot.length} à traiter` : "À jour", rot, {
      sens: "Chauffeurs arrivés (transport payé) sans rotation depuis plus de 24 h, et chauffeurs au-delà de leur rotation sans prolongation décidée.",
      faire: "RH > Rotation : « Faire la rotation », ou prolonger / organiser le remplacement." }));

  // ------------------------------------------------ 12. Synthèse de paie arrêtée à la date
  const mois = date.slice(0, 7);
  const per = periodePaie(mois);
  const arretee = !!synthese?.arreteLe || !!synthese?.at;
  const quand = synthese?.arreteLe || (synthese?.at ? jourDe(synthese.at) : "");
  const etatPaie = arretee ? (quand && quand > per.arret ? "moyen" : "ok") : date >= per.arret ? "ko" : "neutre";
  objectifs.push(objectif("synthese_paie", "paie", `Synthèse de paie de ${nomMois(mois)} arrêtée`, `le ${fr(per.arret)}`, arretee ? 1 : 0, etatPaie,
    arretee ? `Arrêtée le ${fr(quand)}` : date >= per.arret ? "Pas arrêtée" : `À faire le ${fr(per.arret)}`,
    arretee ? [] : [{ titre: `Période du ${fr(per.debut)} au ${fr(per.fin)}`, sous: `Paie le ${fr(per.paie)} · arrêt le ${fr(per.arret)}`, valeur: date >= per.arret ? "En retard" : "À venir", alerte: date >= per.arret }], {
      sens: "La synthèse des jours de présence doit être arrêtée la veille de la paie.", faire: "Planning > Présence & repos > « Arrêter la synthèse »." }));

  // ------------------------------------------------ 13. Entretiens avec une suite
  const sansSuite = entretiens.filter((e) => e?.statut === "prevu" && e.date && e.date < date)
    .map((e) => ({ titre: e.nom || e.candidat || "", sous: `Entretien prévu le ${fr(e.date)}${e.heure ? ` à ${e.heure}` : ""}${e.poste ? ` · ${e.poste}` : ""}`, valeur: "Sans suite", alerte: true })).sort(parNom);
  objectifs.push(objectif("entretiens", "recrutement", "Entretiens passés avec une suite", "0 sans suite", sansSuite.length, etatNombre(sansSuite.length),
    sansSuite.length ? `${sansSuite.length} sans suite` : "À jour", sansSuite, {
      sens: "Entretiens dont la date est passée, toujours marqués « prévu » (ni faits, ni annulés).", faire: "RH > Recrutement : marquer l'entretien fait (avec la note) ou annulé." }));

  // ------------------------------------------------ 14. Tests en ligne notés en 48 h
  const aCorriger = passages.filter((p) => p?.statut === "envoye" && Number(p.fin) && maintenant - p.fin > 48 * H)
    .map((p) => ({ titre: p.candidat?.nom || "Candidat", sous: `Test « ${p.titre || p.test?.titre || ""} » envoyé le ${fr(jourDe(p.fin))}`, valeur: duree(maintenant - p.fin), alerte: true })).sort(parNom);
  objectifs.push(objectif("tests_corriges", "recrutement", "Tests en ligne notés en moins de 48 h", "0 en retard", aCorriger.length, etatNombre(aCorriger.length),
    aCorriger.length ? `${aCorriger.length} à noter` : "À jour", aCorriger, {
      sens: "Tests envoyés par des candidats dont une réponse écrite ou orale attend sa note depuis plus de 48 h.", faire: "RH > Tests en ligne > Résultats : mettre les points." }));

  return { date, heure, objectifs, ...scoreObjectifs(objectifs) };
}

/** Objectifs atteints sur ceux qu'on peut mesurer ce jour-là */
export function scoreObjectifs(objectifs = []) {
  const mesures = objectifs.filter((o) => o.etat !== "neutre");
  const atteints = mesures.filter((o) => o.etat === "ok").length;
  return { atteints, mesures: mesures.length, pourcent: pct(atteints, mesures.length), aCorriger: mesures.filter((o) => o.etat === "ko").length };
}

/** Activité de l'équipe RH ce jour-là, d'après le journal des actions (une ligne par personne) */
export function activiteEquipe(actions = [], equipe = []) {
  const cles = new Map(equipe.map((e) => [cleSansOrdre(e.nom), e.nom]));
  const uids = new Set(equipe.map((e) => e.uid).filter(Boolean));
  const par = new Map(equipe.map((e) => [e.nom, { nom: e.nom, total: 0, types: new Map() }]));
  for (const a of actions) {
    const nom = (a.uid && equipe.find((e) => e.uid === a.uid)?.nom) || cles.get(cleSansOrdre(a.nom || ""));
    if (!nom || (!uids.has(a.uid) && !cles.has(cleSansOrdre(a.nom || "")))) continue;
    const p = par.get(nom) || { nom, total: 0, types: new Map() };
    p.total++;
    const l = libelleAction(a.type);
    p.types.set(l, (p.types.get(l) || 0) + 1);
    par.set(nom, p);
  }
  return [...par.values()].map((p) => ({ nom: p.nom, total: p.total,
    detail: [...p.types.entries()].sort((a, b) => b[1] - a[1]).map(([l, n]) => `${l} (${n})`) })).sort((a, b) => b.total - a.total || a.nom.localeCompare(b.nom));
}

/** Notification du soir : niveau de leurs objectifs */
export function messageObjectifs(r) {
  const ko = r.objectifs.filter((o) => o.etat === "ko");
  const moyen = r.objectifs.filter((o) => o.etat === "moyen");
  const icone = r.pourcent >= 80 ? "🟢" : r.pourcent >= 50 ? "🟠" : "🔴";
  const liste = [...ko, ...moyen].map((o) => `${o.libelle} (${o.texte})`).join(" ; ");
  return {
    titre: `🎯 Objectifs RH du ${fr(r.date)} : ${r.atteints} sur ${r.mesures} atteints ${icone}`,
    corps: couperAuMot(liste ? `À corriger : ${liste}. Ouvrez « Objectifs » dans le module RH pour voir la liste.` : "Tous vos objectifs mesurés sont atteints. Bravo !", 400),
  };
}

const niveau = (e) => ETATS_OBJECTIF[e]?.libelle || "";
/** Rapport d'activité d'un jour (PDF, Excel, WhatsApp) */
export function lignesRapportJour(r, { activite = [], titre = "Objectifs du service RH" } = {}) {
  const l = [[`${titre} — ${fr(r.date)}`], [`Situation à ${r.heure} · ${r.atteints} objectif(s) atteint(s) sur ${r.mesures} mesuré(s) (${r.pourcent} %)`], []];
  l.push(["Objectif", "Cible", "Résultat", "Niveau", "Détail"]);
  for (const o of r.objectifs) l.push([`${o.priorite ? "★ " : ""}${o.libelle}`, o.cible, o.texte, niveau(o.etat), o.sous || ""]);
  for (const o of r.objectifs.filter((x) => x.lignes?.length && x.etat !== "ok")) {
    l.push([], [`${o.libelle} : ${o.texte}`]);
    for (const x of o.lignes.slice(0, 60)) l.push([x.titre, x.sous || "", x.site || "", x.valeur || ""]);
    if (o.lignes.length > 60) l.push([`… et ${o.lignes.length - 60} autre(s)`, "", "", ""]);
  }
  if (activite.length) {
    l.push([], ["Personne", "Actions dans l'application", "Principales actions"]);
    for (const a of activite) l.push([a.nom, a.total, a.detail.slice(0, 6).join(" · ") || "Aucune action enregistrée"]);
  }
  return l;
}

/** Rapport d'un mois : un jour par ligne (relevés de 18 h), puis le nombre de jours où chaque objectif est atteint */
export function lignesRapportMois(releves = [], mois = "") {
  const jours = [...releves].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const cles = []; const noms = new Map();
  for (const r of jours) for (const o of r.objectifs || []) if (!noms.has(o.cle)) { noms.set(o.cle, o.libelle); cles.push(o.cle); }
  const l = [[`Objectifs du service RH — ${mois ? nomMois(mois) : "mois"}`], [`${jours.length} relevé(s) de 18 h`], []];
  l.push(["Objectif", "Jours atteints", "Jours à corriger", "Jours mesurés"]);
  for (const k of cles) {
    const etats = jours.map((r) => (r.objectifs || []).find((o) => o.cle === k)?.etat).filter((e) => e && e !== "neutre");
    l.push([noms.get(k), etats.filter((e) => e === "ok").length, etats.filter((e) => e === "ko").length, etats.length]);
  }
  l.push([], ["Jour", "Atteints", "Score", "À corriger", "Actions de l'équipe"]);
  for (const r of jours) {
    const ko = (r.objectifs || []).filter((o) => o.etat === "ko").map((o) => `${o.libelle} (${o.texte})`).join(" ; ");
    l.push([fr(r.date), `${r.atteints} / ${r.mesures}`, `${r.pourcent} %`, ko || "—", (r.activite || []).map((a) => `${a.nom} : ${a.total}`).join(" · ")]);
  }
  return l;
}

/** Copie allégée gardée chaque soir (rh_objectifs/{date}) */
export const releveAllege = (r, activite = []) => ({
  date: r.date, heure: r.heure, atteints: r.atteints, mesures: r.mesures, pourcent: r.pourcent, aCorriger: r.aCorriger, activite,
  objectifs: r.objectifs.map(({ lignes, ...o }) => ({ ...o, nombre: lignes.length, lignes: lignes.slice(0, 40).map(({ ms, ...x }) => x) })),
});
