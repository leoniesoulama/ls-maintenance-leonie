// =============================================================
// Registre des entretiens et des tests (Mme SOULAMA, 30/12/2026) : « la totalité des entretiens effectués et des tests
// effectués, avec les noms et prénoms, la CNI et les dates ; Oumou et Fatima vont remplir ».
// Une ligne par entretien ou test effectué, tirée de ce qui est déjà enregistré :
//  - les notes de chaque candidature (tests écrits, pratiques, entretiens, autres ; les notes annulées ne comptent pas) ;
//  - les entretiens « faits » qui n'ont pas de note sur la fiche ;
//  - les tests en ligne envoyés mais pas encore corrigés.
// Aucune dépendance Firebase.
// =============================================================
import { TYPES_EVALUATION, APPRECIATIONS_EVAL, noteSur100, normaliserCni, evaluationsValables } from "./recrutement.js";

export const SORTES_REGISTRE = { entretien: "Entretien", test: "Test" };
/** Filtres de la liste */
export const FILTRES_REGISTRE = {
  tous: "Tous les entretiens et tests",
  entretien: "Entretiens",
  test: "Tests",
  a_noter: "Note à mettre ou test à corriger",
};

const plat = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const fr = (d) => (d ? String(d).split("-").reverse().join("/") : "");

/**
 * @param candidatures rh_candidatures (avec evaluations)
 * @param entretiens   rh_entretiens
 * @param passages     tests en ligne envoyés, pas encore corrigés : { id, candidatureId, nom, cni, telephone, date, titre }
 */
export function registreRecrutement({ candidatures = [], entretiens = [], passages = [] } = {}) {
  const parId = new Map(candidatures.map((c) => [c.id, c]));
  const lignes = [];
  const notesEntretien = new Set();
  for (const c of candidatures) {
    for (const e of evaluationsValables(c)) {
      if (e.entretienId) notesEntretien.add(e.entretienId);
      const sorte = e.type === "entretien" ? "entretien" : "test";
      const note = noteSur100(e);
      lignes.push({
        id: `${c.id}|${e.id}`, candidatureId: c.id, evaluationId: e.id, date: e.date || "", nom: c.nom || "", cni: c.cni || "", telephone: c.telephone || "",
        sorte, type: TYPES_EVALUATION[e.type] || "Test", intitule: e.intitule || "", note, appreciation: APPRECIATIONS_EVAL[e.appreciation] || "",
        commentaire: e.commentaire || "", poste: c.poste || "", site: c.site || "", par: e.par?.nom || "",
        etat: note === null ? "a_noter" : "note",
      });
    }
  }
  for (const e of entretiens) {
    if (e.statut !== "fait" || notesEntretien.has(e.id)) continue;
    const c = parId.get(e.candidatureId) || {};
    lignes.push({
      id: `ent|${e.id}`, candidatureId: e.candidatureId || "", entretienId: e.id, date: e.date || "", nom: c.nom || e.candidat || "", cni: c.cni || "",
      telephone: c.telephone || "", sorte: "entretien", type: "Entretien", intitule: e.interlocuteur ? `Avec ${e.interlocuteur}` : "",
      note: e.note ? noteSur100(e.note) : null, appreciation: APPRECIATIONS_EVAL[e.note?.appreciation] || "", commentaire: e.compteRendu || "",
      poste: c.poste || e.poste || "", site: c.site || e.site || "", par: "", etat: "sans_note",
    });
  }
  for (const p of passages) {
    const c = parId.get(p.candidatureId) || {};
    lignes.push({
      id: `pas|${p.id}`, candidatureId: p.candidatureId || "", passageId: p.id, date: p.date || "", nom: c.nom || p.nom || "", cni: c.cni || normaliserCni(p.cni),
      telephone: c.telephone || p.telephone || "", sorte: "test", type: "Test en ligne", intitule: p.titre || "", note: null, appreciation: "",
      commentaire: "", poste: c.poste || "", site: c.site || "", par: "Test en ligne", etat: "a_corriger",
    });
  }
  return lignes.sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.nom).localeCompare(String(b.nom), "fr"));
}

/** Recherche par nom (mots dans n'importe quel ordre), n° de CNI (en entier ou en partie) ou téléphone ; type ; période */
export function filtrerRegistre(lignes = [], { q = "", filtre = "tous", du = "", au = "" } = {}) {
  const mots = plat(q).split(/\s+/).filter(Boolean);
  const cniQ = normaliserCni(q);
  return lignes.filter((l) => {
    if (filtre === "entretien" && l.sorte !== "entretien") return false;
    if (filtre === "test" && l.sorte !== "test") return false;
    if (filtre === "a_noter" && l.etat === "note") return false;
    if (du && l.date < du) return false;
    if (au && l.date > au) return false;
    if (!mots.length) return true;
    const texte = plat(`${l.nom} ${l.poste} ${l.site} ${l.type} ${l.intitule}`);
    if (mots.every((m) => texte.includes(m))) return true;
    if (cniQ.length >= 3 && normaliserCni(l.cni).includes(cniQ)) return true;
    const tel = String(q).replace(/\D/g, "");
    return tel.length >= 4 && String(l.telephone).includes(tel);
  });
}

/** Chiffres de la liste affichée */
export function chiffresRegistre(lignes = []) {
  const personnes = new Set(lignes.map((l) => normaliserCni(l.cni) || plat(l.nom)));
  return {
    total: lignes.length,
    personnes: personnes.size,
    entretiens: lignes.filter((l) => l.sorte === "entretien").length,
    tests: lignes.filter((l) => l.sorte === "test").length,
    aNoter: lignes.filter((l) => l.etat !== "note").length,
  };
}

export const texteEtatRegistre = (l) => (l.note !== null && l.note !== undefined ? `${String(l.note).replace(".", ",")}/100`
  : l.etat === "a_corriger" ? "À corriger" : l.etat === "sans_note" ? "Sans note" : "Note à mettre");

/** Lignes de l'export (PDF, Excel) : titre, période, puis le tableau */
export function lignesExportRegistre(lignes = [], { du = "", au = "", filtre = "tous" } = {}) {
  const ch = chiffresRegistre(lignes);
  const periode = du || au ? `Du ${fr(du) || "début"} au ${fr(au) || "aujourd'hui"}` : "Toutes les dates";
  return [
    ["Registre des entretiens et des tests"],
    [`${periode} · ${FILTRES_REGISTRE[filtre] || FILTRES_REGISTRE.tous} · ${ch.total} ligne(s), ${ch.personnes} personne(s)`],
    [],
    ["Date", "Nom et prénoms", "N° de CNI", "Téléphone", "Entretien / test", "Intitulé", "Poste", "Note", "Appréciation", "Saisi par"],
    ...lignes.map((l) => [fr(l.date), l.nom, l.cni, l.telephone, l.type, l.intitule, [l.poste, l.site].filter(Boolean).join(" · "), texteEtatRegistre(l), l.appreciation, l.par]),
  ];
}
