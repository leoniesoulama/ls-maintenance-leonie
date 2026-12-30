// =============================================================
// Sensibilisations (demande de Mme SOULAMA du 30/12/2026) : un message important montré une fois à chaque membre de LS,
// qui confirme l'avoir compris. Premier sujet : « Consultez toujours la cloche » (notifications).
// La confirmation est gardée dans utilisateurs/{uid}.sensibilisations.{sujet} = { at } (écrite par le serveur).
// =============================================================

export const SUJETS_SENSIBILISATION = {
  cloche: { titre: "Consultez toujours la cloche", court: "La cloche des notifications" },
};

export const MESSAGE_CASE_CLOCHE = "Cochez « J'ai compris » avant de continuer.";

/** Le membre a-t-il déjà confirmé ce sujet ? */
export const aConfirme = (compte, sujet = "cloche") => !!compte?.sensibilisations?.[sujet]?.at;

/** La fenêtre doit-elle s'afficher ? Tout membre actif de LS, sauf le compte support */
export function doitVoirSensibilisation(session, compte, sujet = "cloche") {
  if (!session || session.support === true || session.actif === false) return false;
  if (!compte) return false;
  return !aConfirme(compte, sujet);
}

/** Pour la Direction : qui a confirmé, qui ne l'a pas encore fait (comptes actifs, dossiers sortis exclus) */
export function etatSensibilisation(utilisateurs = [], sujet = "cloche") {
  const actifs = utilisateurs.filter((u) => u && u.actif !== false && !u.sortieRH && u.nom);
  const confirmes = [];
  const restants = [];
  for (const u of actifs) {
    const at = u.sensibilisations?.[sujet]?.at;
    if (at) confirmes.push({ uid: u.uid || u.id, nom: u.nom, at });
    else restants.push({ uid: u.uid || u.id, nom: u.nom });
  }
  confirmes.sort((a, b) => b.at - a.at);
  restants.sort((a, b) => a.nom.localeCompare(b.nom));
  return { total: actifs.length, confirmes, restants, pourcent: actifs.length ? Math.round((confirmes.length / actifs.length) * 100) : 0 };
}
