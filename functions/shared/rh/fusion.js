// =============================================================
// Fusion de deux dossiers RH de la même personne (v622, Mme SOULAMA, 30/12/2026 : M. KOUASSI Ange Pascal avait
// deux dossiers, « c'est bien la même personne »).
// La RH garde un dossier ; l'autre lui donne tout ce qu'il a :
//   - ses pièces (rh_documents) et leurs numéros (rh_secrets) passent au dossier gardé ;
//   - ce qui manque au dossier gardé est repris (poste, catégorie, groupe, site, date d'entrée, téléphone, compte,
//     contrat) ; ce que le dossier gardé a déjà ne change pas ;
//   - le nom de l'autre dossier devient un « autre nom » du dossier gardé (la RH choisit le nom affiché).
// Le dossier en double est fermé (statut « sorti », sortie.fusionneDans) SANS les effets d'une sortie : la personne
// reste dans la liste du personnel, au planning, aux Opérations, et son compte reste ouvert. Rien ne s'efface.
// =============================================================
export const MOTIF_FUSION = "doublon";
export const CHAMPS_REPRIS = ["poste", "categorie", "groupe", "site", "dateEntree", "telephone", "uid", "contrat"];
export const LIBELLES_CHAMPS = {
  poste: "Poste", categorie: "Catégorie", groupe: "Groupe", site: "Site", dateEntree: "Date d'entrée",
  telephone: "Téléphone", uid: "Compte de l'application", contrat: "Contrat de travail",
};

const vide = (x) => x == null || x === "" || (typeof x === "object" && !Array.isArray(x) && !Object.keys(x).length);
const plat = (n) => String(n ?? "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9]+/g, " ").trim();

/** Refus d'une fusion, ou null */
export function controlerFusion(garder, absorber) {
  if (!garder || !absorber) return "Dossier introuvable.";
  if (garder.matricule === absorber.matricule) return "Choisissez deux dossiers différents.";
  if (garder.statut === "sorti" || absorber.statut === "sorti") return "Un des deux dossiers est fermé (sortie de l'entreprise ou dossier déjà fusionné). Réintégrez-le d'abord.";
  if (garder.uid && absorber.uid && garder.uid !== absorber.uid) return "Les deux dossiers sont rattachés à deux comptes différents de l'application : ce ne sont sans doute pas la même personne. Vérifiez les comptes d'abord.";
  return null;
}

/**
 * Ce que la fusion change.
 * @param nom nom à afficher sur le dossier gardé (l'un des deux noms) ; par défaut celui du dossier gardé
 * @returns {{ maj, repris: string[], autresNoms: string[], nom: string }}
 */
export function planFusion(garder, absorber, { nom } = {}) {
  const noms = [garder.nom, absorber.nom].filter(Boolean);
  const choisi = noms.find((n) => plat(n) === plat(nom)) || garder.nom;
  const autres = [garder.nom, ...(garder.autresNoms || []), absorber.nom, ...(absorber.autresNoms || [])]
    .filter((n) => n && plat(n) !== plat(choisi));
  const autresNoms = [...new Map(autres.map((n) => [plat(n), n])).values()];
  const maj = {};
  const repris = [];
  for (const k of CHAMPS_REPRIS) {
    if (vide(garder[k]) && !vide(absorber[k])) { maj[k] = absorber[k]; repris.push(k); }
  }
  if (garder.communautaire !== true && absorber.communautaire === true && vide(garder.contrat) && vide(absorber.contrat)) { maj.communautaire = true; repris.push("communautaire"); }
  if (choisi !== garder.nom) maj.nom = choisi;
  maj.autresNoms = autresNoms;
  return { maj, repris, autresNoms, nom: choisi };
}

export const estFusionne = (s) => !!s?.sortie?.fusionneDans || !!s?.fusionneDans;
export const texteFusion = (s) => (estFusionne(s) ? `Dossier en double, fusionné dans ${s.sortie?.fusionneDans || s.fusionneDans}` : "");

/** Dossier gardé proposé : celui qui a un compte, puis un contrat, puis le plus de pièces, puis le plus ancien */
export function dossierAGarder(a, b, pieces = {}) {
  const score = (s) => (s.uid ? 4 : 0) + (s.contrat ? 2 : 0) + ((pieces[s.matricule] || 0) > (pieces[(s === a ? b : a).matricule] || 0) ? 1 : 0);
  const sa = score(a); const sb = score(b);
  if (sa !== sb) return sa > sb ? a : b;
  return String(a.matricule) <= String(b.matricule) ? a : b;
}
