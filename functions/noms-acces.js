// Noms des personnes autorisées nommément par Mme SOULAMA (côté serveur seulement : jamais dans le code de l'application)
/** Rapport d'activité du jour et chiffre d'affaires des camions et engins : responsable des opérations, coordinateur */
export const NOMS_RAPPORT_QUOTIDIEN = ["KAMARA JAMES IBRAHIM", "TRAORE IBRAHIMA"];
/** Module Pilotage (20/12/2026) : en plus de la Direction et de Mme Tano, deux personnes de la comptabilité */
export const NOMS_PILOTAGE = ["ZIGRE SAHIE", "OUATTARA MAGA KOFFI PATRICK"];

/** Rapport du soir (26/12/2026) : « envoie-moi chaque jour un PDF » — Mme SOULAMA seule */
export const NOMS_RAPPORT_SOIR = ["SOULAMA LEONIE"];

/**
 * Toujours ses droits habituels (Mme SOULAMA, 31/12/2026 : « Mme TANO doit toujours pouvoir faire ses validations et
 * ses accès, les mêmes qu'elle a quand elle est sur place, même en cas d'arrêt maladie ») : ni le blocage des
 * validations un jour déclaré malade, ni l'obligation d'avoir pointé pour créer une demande de paiement.
 */
export const NOMS_TOUJOURS_AUTORISES = ["TANO AXELLE MARIE-ANDREE"];
const motsNom = (n) => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean).sort().join(" ");
export const toujoursAutorise = (nom) => !!motsNom(nom) && NOMS_TOUJOURS_AUTORISES.some((n) => motsNom(n) === motsNom(nom));

/** Numéros Wave (02/01/2027 : « Miss Kone peut confirmer à la place ») : confirme le numéro d'une personne à sa place */
export const NOMS_CONFIRMATION_WAVE = ["KONE TILOKENI"];
export const peutConfirmerWaveALaPlace = (nom) => !!motsNom(nom) && NOMS_CONFIRMATION_WAVE.some((n) => motsNom(n) === motsNom(nom));
