// =============================================================
// Confirmation de lecture des notifications (demande de Mme SOULAMA du 21/12/2026) :
// « Pour toutes notifications, émettre une case pour confirmation de lecture ; au bout de 24 h, m'informer si rien n'est fait. »
//
// Chaque notification (notifications/{id}) a une case « J'ai lu » par destinataire (`lus { uid: date }`).
// Au bout de 24 h, chaque destinataire qui n'a pas coché est relevé une seule fois (`nonLusA24h`) :
// rappel à la personne, alerte regroupée à la Direction. Les rappels et alertes de lecture eux-mêmes ne sont pas suivis.
// Logique pure (aucune dépendance Firebase).
// =============================================================

export const DELAI_LECTURE_H = 24;
export const FENETRE_LECTURE_JOURS = 3; // une notification plus ancienne que ça n'est plus relevée (rattrapage d'une panne)
export const MODULE_LECTURE = "lecture";
export const INTERVALLE_DIRECTION_H = 3; // au plus une alerte à la Direction toutes les 3 heures

const H = 3600e3;
const nomOuCompte = (noms, uid) => (noms && (noms.get ? noms.get(uid) : noms[uid])) || "Compte";

/**
 * Notifications à contrôler maintenant : envoyées il y a plus de 24 h (et moins de 3 jours), pas encore contrôlées,
 * qui ne sont pas elles-mêmes des rappels de lecture. Pour chacune : destinataires suivis qui n'ont pas coché.
 * `suivis(uid)` dit si ce compte est suivi (compte actif, pas la Direction).
 */
export function aControler(notifs, { now = Date.now(), delaiH = DELAI_LECTURE_H, fenetreJours = FENETRE_LECTURE_JOURS, suivis = () => true } = {}) {
  const limite = now - delaiH * H;
  const debut = now - (delaiH * H + fenetreJours * 86400e3);
  const out = [];
  for (const n of notifs || []) {
    if (!n || n.lectureControle || n.module === MODULE_LECTURE) continue;
    const at = Number(n.at) || 0;
    if (!at || at > limite || at < debut) continue;
    const nonLus = [...new Set(n.uids || [])].filter((u) => u && !n.lus?.[u] && suivis(u));
    out.push({ id: n.id, titre: n.titre || "", module: n.module || "", at, nonLus });
  }
  return out;
}

/** Retards par personne, le plus en retard d'abord */
export function parPersonne(controles, noms) {
  const m = new Map();
  for (const c of controles) for (const uid of c.nonLus) {
    const p = m.get(uid) || { uid, nom: nomOuCompte(noms, uid), n: 0, plusAncien: c.at, titres: [] };
    p.n++;
    p.plusAncien = Math.min(p.plusAncien, c.at);
    if (p.titres.length < 3 && c.titre) p.titres.push(c.titre);
    m.set(uid, p);
  }
  return [...m.values()].sort((a, b) => b.n - a.n || a.plusAncien - b.plusAncien || a.nom.localeCompare(b.nom));
}

const pluriel = (n, s, p = s + "s") => `${n} ${n > 1 ? p : s}`;

/** Rappel à la personne : ses notifications non cochées depuis plus de 24 h */
export function messageRappelLecture(p) {
  return {
    titre: `📭 ${pluriel(p.n, "notification")} pas encore lue${p.n > 1 ? "s" : ""}`,
    corps: `Depuis plus de 24 h : ${p.titres.join(" · ")}${p.n > p.titres.length ? "…" : ""}. Ouvrez « Mes notifications » et cochez « J'ai lu ». La Direction en est informée.`,
    url: "/?notifications=a_lire",
  };
}

/** Alerte regroupée à la Direction : qui n'a pas coché « J'ai lu » au bout de 24 h */
export function messageLectureDirection(personnes, total) {
  if (!personnes.length) return null;
  const top = personnes.slice(0, 6).map((p) => `${p.nom} (${p.n})`).join(", ");
  return {
    titre: `📭 ${pluriel(total, "notification")} non lue${total > 1 ? "s" : ""} au bout de 24 h`,
    corps: `${pluriel(personnes.length, "personne")} n'${personnes.length > 1 ? "ont" : "a"} pas coché « J'ai lu » : ${top}${personnes.length > 6 ? "…" : ""}. Voir le détail dans la synthèse des notifications.`,
    url: "/?notifications=retard",
  };
}

/** Écran : la notification a-t-elle dépassé 24 h sans être cochée par l'un de ses destinataires ? */
export function enRetardDeLecture(n, now = Date.now(), delaiH = DELAI_LECTURE_H) {
  if (!n || n.module === MODULE_LECTURE) return [];
  if ((Number(n.at) || 0) > now - delaiH * H) return [];
  return (n.uids || []).filter((u) => !n.lus?.[u]);
}
