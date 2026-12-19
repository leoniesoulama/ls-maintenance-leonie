// Sonnerie des notifications quand l'application est ouverte (v504, demande de Mme SOULAMA du 19/12/2026)
// Quand l'application est fermée, c'est le réglage du téléphone qui décide du son.

/** Notification urgente (paiement à faire…) : sonnerie plus longue et plus forte */
export function estUrgente(n) {
  return /^caisse-payer-/.test(String(n?.tag || "")) || /URGENT/i.test(String(n?.titre || ""));
}

/**
 * Notifications nouvellement arrivées qui doivent sonner : arrivées après l'ouverture de l'application,
 * pas encore prises en connaissance par la personne, jamais deux fois la même.
 * @returns {{ sonner: boolean, urgent: boolean, ids: string[] }}
 */
export function aSonner(ajoutees, { uid, depuis, deja = new Set() }) {
  const nouvelles = (ajoutees || []).filter((n) => n && n.id && !deja.has(n.id)
    && Number(n.at || 0) > Number(depuis || 0) && !n.lus?.[uid]);
  return { sonner: nouvelles.length > 0, urgent: nouvelles.some(estUrgente), ids: nouvelles.map((n) => n.id) };
}
