// Une personne, une demande (Mme SOULAMA, 25/12/2026) : lecture des demandes à comparer et des rotations préparées.
// Logique : shared/caisse/doublons.js. Utilisé par la Caisse (création, modification), les lots de rations du Pointage
// et les rotations préparées.
import { getFirestore } from "firebase-admin/firestore";
import { doublonsPersonnes, premiereDate, occurrences, TYPES_UNE_EN_COURS } from "./shared/caisse/doublons.js";
import { commeDemande, decaler } from "./shared/caisse/rotations-preparees.js";
import { nommeurEtapes } from "./shared/caisse/delais.js";
import { estDemandeEntrainement } from "./shared/caisse/entrainement.js";

const db = () => getFirestore();
const CHAMPS = ["type", "statut", "num", "date", "lignes", "groupe", "circuit", "etape", "entrainement", "paiement", "acomptes", "etat", "createdAt"];
const lire = async (q) => (await (typeof q.select === "function" ? q.select(...CHAMPS) : q).get()).docs.map((x) => ({ ...x.data(), id: x.id }));

/** Doublons des personnes de `v`, avec le nom de la personne chez qui la première demande attend */
// sansLots : lots de rations du Pointage (« rat-… ») ignorés : entre eux, une journée n'est engagée qu'une fois (rations_droits),
// et une journée non remise (libérée) peut repartir dans un nouveau lot
export async function doublonsDe(v, { id = "", rotationId = "", now = Date.now(), sansLots = false } = {}) {
  if (!occurrences(v).length || estDemandeEntrainement(v)) return [];
  const aujourdhui = new Date(now).toISOString().slice(0, 10);
  let autres;
  if (TYPES_UNE_EN_COURS.includes(v.type)) {
    autres = await lire(db().collection("demandes").where("type", "==", v.type));
  } else {
    autres = await lire(db().collection("demandes").where("date", ">=", decaler(premiereDate(v) || aujourdhui, -40)));
    if (v.type === "transport") {
      const rot = (await db().collection("rotations_preparees").where("statut", "in", ["a_valider", "validee"]).get()).docs
        .map((x) => ({ ...x.data(), id: x.id })).filter((r) => r.id !== rotationId);
      autres = [...autres, ...rot.map(commeDemande)];
    }
  }
  if (sansLots) autres = autres.filter((d) => !String(d.id || "").startsWith("rat-"));
  if (!doublonsPersonnes(v, autres, { id }).length) return [];
  const comptes = (await db().collection("utilisateurs").get()).docs.map((c) => c.data());
  return doublonsPersonnes(v, autres, { id, nommer: nommeurEtapes(comptes).etape });
}
