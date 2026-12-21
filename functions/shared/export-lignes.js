// =============================================================
// Lignes d'un rapport (tableur) → document PDF (21/12/2026, Mme SOULAMA : « le rapport d'exploitation doit être
// téléchargeable sous PDF ou sous Excel »). Les rapports produisent déjà des lignes pour le tableur : des blocs séparés
// par une ligne vide, chaque bloc = une ligne d'en-tête puis ses lignes. Le premier bloc (titre, période) devient
// l'en-tête du PDF. Aucune dépendance.
// =============================================================
const vide = (l) => !l || !l.length || l.every((c) => c === "" || c === null || c === undefined);

/** → { titre, sousTitre, sections: [{ titre?, head (null = sans en-tête), body }] } */
export function sectionsDesLignes(lignes = []) {
  const blocs = [];
  let bloc = [];
  for (const l of lignes) {
    if (vide(l)) { if (bloc.length) blocs.push(bloc); bloc = []; } else bloc.push(l);
  }
  if (bloc.length) blocs.push(bloc);
  let titre = ""; let sousTitre = "";
  // En-tête : premier bloc fait d'une seule ligne, ou de lignes d'une seule cellule
  if (blocs.length && (blocs[0].length === 1 || blocs[0].every((l) => l.filter((c) => c !== "" && c != null).length <= 1))) {
    const textes = blocs.shift().map((l) => l.filter((c) => c !== "" && c != null).join(" — "));
    titre = textes[0] || "";
    sousTitre = textes.slice(1).join(" · ");
  }
  const remplis = (l) => l.filter((c) => c !== "" && c != null).length;
  const sections = [];
  const ajouter = (titreSection, head, body) => {
    const n = Math.max(head?.length || 0, ...body.map((l) => l.length), 1);
    const pad = (l) => [...l, ...Array(Math.max(0, n - l.length)).fill("")];
    sections.push({ ...(titreSection ? { titre: titreSection } : {}), head: head ? pad(head) : null, body: body.map(pad) });
  };
  for (const b of blocs) {
    // Une ligne d'une seule cellule suivie d'autres lignes = titre de rubrique (rapport de la Maintenance)
    if (remplis(b[0]) === 1 && b.length > 1) {
      let cour = null;
      for (const l of b) {
        if (remplis(l) === 1 && String(l[0] ?? "") !== "") { if (cour) ajouter(cour.t, null, cour.rows); cour = { t: String(l[0]), rows: [] }; } else (cour ||= { t: "", rows: [] }).rows.push(l);
      }
      if (cour) ajouter(cour.t, null, cour.rows);
    } else ajouter("", b[0], b.slice(1));
  }
  return { titre, sousTitre, sections };
}

/** Cellule lisible dans le PDF : nombres avec espaces des milliers, décimales à la virgule */
export function texteCellule(v) {
  if (typeof v === "number" && Number.isFinite(v)) {
    const ent = Number.isInteger(v) ? v : Math.round(v * 10) / 10;
    return ent.toLocaleString("fr-FR").replace(/[\u202F\u00A0]/g, " ");
  }
  return v == null ? "" : String(v);
}

/** Le PDF est en paysage si un tableau a plus de 7 colonnes */
export const enPaysage = (sections) => sections.some((s) => (s.head || s.body[0] || []).length > 7);
