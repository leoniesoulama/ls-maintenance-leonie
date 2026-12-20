// =============================================================
// Tableau de bord de la Maintenance « compréhensible » (maquette validée par Mme SOULAMA le 20/12/2026) :
// pour chaque chiffre, ce que ça veut dire et ce qu'il faut faire, en mots simples ; l'état général en une phrase.
// =============================================================

export const EXPLICATIONS_MAINTENANCE = {
  sans_affectation: { court: "Pannes sans maintenancier", sens: "Personne n'a encore été chargé de la réparation.", faire: "Affectez un maintenancier avant demain matin." },
  immo_48h: { court: "Arrêtés depuis plus de 48 h", sens: "Le camion ne travaille plus depuis plus de 2 jours : il coûte sans rapporter.", faire: "Vérifiez ce qui bloque : pièce, diagnostic ou main-d'œuvre." },
  contestees: { court: "Réparation contestée", sens: "Le maintenancier a dit « réparé », le chauffeur ou le superviseur dit que non.", faire: "Renvoyez un maintenancier sur place." },
  roulantes: { court: "Roulent avec une panne", sens: "Le camion travaille, mais une panne n'est pas réglée (7 jours au plus).", faire: "Prévoyez la réparation avant le 7e jour." },
  hse_refus: { court: "Bloqués par le HSE", sens: "L'inspection de sécurité a refusé le camion.", faire: "Réparez le point signalé, puis demandez une nouvelle inspection." },
  a_mettre_a_jour: { court: "En panne mais au travail", sens: "La Maintenance le dit en panne alors qu'il travaille.", faire: "Mettez son état à jour (« Réparé ») ou arrêtez-le." },
  disponibilite: { court: "Ne peuvent pas travailler", sens: "En panne, en attente de pièce, refusés par le HSE ou arrêtés.", faire: "Chaque ligne dit pourquoi ; touchez-la pour ouvrir le dossier du camion." },
  ouvertes: { court: "Pannes ouvertes", sens: "Pannes déclarées et pas encore réparées.", faire: "Les plus anciennes sont en haut : ce sont les premières à régler." },
  declarees: { court: "Pannes déclarées", sens: "Camions arrêtés ou signalés pendant la journée.", faire: "Vérifiez qu'un maintenancier est affecté à chacune." },
  cloturees: { court: "Pannes réparées", sens: "Camions remis au travail pendant la journée.", faire: "Le chauffeur confirme la réparation à son prochain pointage." },
  mttr: { court: "Temps pour réparer", sens: "Temps moyen entre la déclaration de la panne et la remise au travail, sur 30 jours.", faire: "Les plus longues sont en haut : regardez ce qui les a retardées." },
  repetitives: { court: "Pannes à répétition", sens: "Le même camion est tombé en panne 3 fois ou plus en 30 jours.", faire: "Faites une révision complète plutôt que des réparations au coup par coup." },
  visa_technique: { court: "Visa de M. Boris", sens: "La demande d'achat attend l'accord technique de M. Boris.", faire: "Visez ou renvoyez avec un motif." },
  chez_raf: { court: "Chez la RAF", sens: "La demande attend la validation de la RAF.", faire: "Relancez si un camion attend la pièce." },
  chez_direction: { court: "Chez la Direction", sens: "La demande attend l'accord final de la Direction.", faire: "Accord à donner par M. ou Mme SOULAMA." },
  chez_caisse: { court: "À payer par la Caisse", sens: "La demande est validée, il reste à payer.", faire: "La Caisse doit payer." },
  bloquees_circuit: { court: "Bloquées plus loin", sens: "La demande attend la RAF, la Direction ou le paiement.", faire: "Relancez la personne qui doit agir." },
  payees_non_recues: { court: "Payées, pas reçues", sens: "La pièce est payée mais le site ne l'a pas encore reçue.", faire: "Demandez au coursier où elle en est." },
  recues_non_posees: { court: "Reçues, pas posées", sens: "La pièce est arrivée sur le site mais n'est pas encore montée.", faire: "Faites poser la pièce et prendre la photo." },
  attente_piece: { court: "En attente de pièce", sens: "Le camion est arrêté tant que la pièce n'est pas là.", faire: "Suivez la demande d'achat de la pièce." },
  ecarts: { court: "Écarts de réception", sens: "La pièce reçue ne correspond pas à la commande (quantité ou état).", faire: "Choisissez : remplacement, avoir ou abandon." },
  ruptures: { court: "Ruptures de stock", sens: "L'article n'est plus en stock sur le site.", faire: "Commandez avant qu'un camion en ait besoin." },
  troisieme_achat: { court: "3e achat", sens: "La même pièce est achetée une 3e fois pour le même camion.", faire: "Cherchez la vraie cause de la panne." },
  vidanges_retard: { court: "Vidanges en retard", sens: "La vidange aurait déjà dû être faite.", faire: "Programmez-la dès demain." },
  vidanges_semaine: { court: "Vidanges dans 7 jours", sens: "La vidange arrive bientôt.", faire: "Vérifiez que l'huile et les filtres sont en stock." },
  papiers: { court: "Papiers à renouveler", sens: "Visite technique, assurance ou carte de transport expirée ou à moins de 30 jours.", faire: "Lancez le renouvellement." },
  pneus_uses: { court: "Pneus usés", sens: "Le pneu a moins de 3 mm : il est presque lisse.", faire: "Prévoyez le changement." },
  lots_sans_series: { court: "Lots sans n° de série", sens: "Des pneus sont reçus mais pas encore enregistrés un par un.", faire: "Saisissez les numéros de série." },
  sites_silencieux: { court: "Sites sans saisie", sens: "Le site n'a rien envoyé à la Maintenance (ni information ni « RAS »).", faire: "Appelez le maintenancier du site." },
  photos: { court: "Pannes sans photo", sens: "La panne a été déclarée sans photo depuis 7 jours ou plus.", faire: "Demandez la photo au site." },
  diagnostics: { court: "Diagnostics à compléter", sens: "On ne sait pas encore pourquoi le camion est tombé en panne.", faire: "Complétez la fiche panne." },
  a_confirmer: { court: "Réparations à confirmer", sens: "La réparation n'a pas encore été confirmée par le chauffeur ou le superviseur.", faire: "Le chauffeur confirme à son prochain pointage." },
  cout_jour: { court: "Pièces payées", sens: "Pièces payées pendant la journée (demandes d'achat et sorties du stock).", faire: "Vérifiez qu'elles partent vers le bon site." },
  cout_mois: { court: "Pièces payées ce mois", sens: "Pièces payées depuis le 1er du mois, par camion.", faire: "Un camion qui coûte trop cher en pièces : faut-il le réviser complètement ?" },
  top_couts: { court: "Camions qui coûtent le plus", sens: "Les 5 camions pour lesquels on a payé le plus de pièces ce mois.", faire: "Regardez si ce sont toujours les mêmes pannes." },
};

export const explication = (k) => EXPLICATIONS_MAINTENANCE[k] || null;

export const ETATS_MAINTENANCE = {
  vert: { mot: "Bonne situation", fond: "#E6F5EC", texte: "#1F8A4C", jauge: "#34C17B" },
  orange: { mot: "À surveiller", fond: "#FFF4E5", texte: "#A84C06", jauge: "#F2A33A" },
  rouge: { mot: "Situation difficile", fond: "#FDECEA", texte: "#B42318", jauge: "#F0645A" },
};

/** État général : disponibilité et urgences (80 % et plus sans urgence rouge = vert, moins de 70 % = rouge) */
export function etatMaintenance(pct, urgences = 0) {
  if (pct == null) return urgences ? "orange" : "vert";
  if (pct < 70) return "rouge";
  if (pct < 80 || urgences > 0) return "orange";
  return "vert";
}

const pl = (n, s, p) => `${n} ${n > 1 ? p : s}`;

/** La phrase du haut, en mots simples */
export function phraseMaintenance({ dispo, flotte, moment, direct, urgences = 0, ouvertes = 0 }) {
  const quand = direct ? "en ce moment" : moment === "matin" ? "ce matin" : "ce soir";
  const phrase = flotte ? `${dispo} camions et engins sur ${flotte} peuvent travailler ${quand}.` : "Aucun camion ni engin compté sur ce site.";
  const sous = [ouvertes ? `${pl(ouvertes, "panne est encore ouverte", "pannes sont encore ouvertes")}` : "Aucune panne ouverte",
    urgences ? `${pl(urgences, "point demande", "points demandent")} d'agir tout de suite` : "rien d'urgent"].join(", ") + ".";
  return { phrase, sous };
}

/** Texte du bouton d'une tuile d'urgence */
export const voirCamions = (n) => (n === 0 ? "Rien à faire" : n === 1 ? "Voir le camion" : `Voir les ${n} camions`);

/** Le graphique des 7 derniers jours : pannes déclarées par jour (filtrées par site) */
export function serieDuSite(serie = [], s = "") {
  return serie.map((j) => {
    const lignes = s ? (j.lignes || []).filter((l) => l.site === s) : (j.lignes || []);
    return { date: j.date, n: lignes.length, lignes };
  });
}

/** Tableau des sites : flotte, disponibles, pannes ouvertes, pannes du jour */
export function tableauSites(r) {
  const ind = r?.indicateurs || {};
  const parSite = ind.disponibilite?.parSite || {};
  const compte = (k, s) => (ind[k]?.lignes || []).filter((l) => l.site === s).length;
  const noms = new Set(Object.keys(parSite));
  for (const k of ["ouvertes", "declarees"]) for (const l of ind[k]?.lignes || []) if (l.site) noms.add(l.site);
  return [...noms].map((s) => {
    const v = parSite[s] || { total: 0, dispo: 0 };
    const pct = v.total ? Math.round((v.dispo / v.total) * 100) : null;
    return { site: s, total: v.total, dispo: v.dispo, indispo: v.total - v.dispo, pct, ouvertes: compte("ouvertes", s), declarees: compte("declarees", s),
      urgences: Object.values(ind).filter((x) => x.section === "urgences").reduce((t, x) => t + x.lignes.filter((l) => l.site === s).length, 0) };
  }).sort((a, b) => (a.pct ?? 101) - (b.pct ?? 101) || b.ouvertes - a.ouvertes || a.site.localeCompare(b.site, "fr"));
}
