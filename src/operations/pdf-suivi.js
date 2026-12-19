// Rapport de mission du suivi des convois (v509) : PDF portrait lisible sur téléphone et imprimable, dans l'ordre demandé :
// identification, bilan par destination, détail par immatriculation, incidents et suites, conclusion et relève.
import { nouveauDocument, t } from "../caisse/pdf";
import { dateHeure, LIBELLES_ETAPE, STATUTS_VEHICULE, APPRECIATIONS } from "../../functions/shared/suivi-convois/index.js";

const h = (ms) => (Number.isFinite(ms) ? dateHeure(ms) : "—");

export async function exporterRapportMission(r, { auteur }) {
  const id = r.identification;
  const titre = r.intermediaire ? "Rapport intermédiaire – mission ouverte" : "Rapport final de mission";
  const { doc, tableau, section, enregistrer, y } = await nouveauDocument(titre, `${id.ref} · ${id.client} · ${id.objet}`, auteur, false, "OPÉRATIONS · SUIVI DES CONVOIS");
  if (r.intermediaire && r.ouvertes.length) {
    const largeur = doc.internal.pageSize.getWidth();
    const lignes = doc.splitTextToSize(t(`Livraisons encore à effectuer ou à confirmer : ${r.ouvertes.map((o) => `${o.plaque} — ${o.destination} (${LIBELLES_ETAPE[o.statut] || o.statut})`).join(" ; ")}`), largeur - 30);
    doc.setFillColor(234, 88, 12);
    doc.roundedRect(12, y + 2, largeur - 24, 5 + lignes.length * 4, 1.5, 1.5, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text(lignes, 15, y + 6);
    doc.lastAutoTable = { finalY: y + 6 + lignes.length * 4 };
  }
  section("1. Identification de la mission");
  tableau({ body: [
    ["Référence", id.ref], ["Client", id.client], ["Objet", id.objet],
    ["Dates", `Départ prévu ${h(id.departPrevu)} · premier fait ${h(id.debut)} · ${r.intermediaire ? "dernière mise à jour" : "clôture"} ${h(id.fin)}`],
    ["Itinéraire", String(id.itineraire || "").replace(/→/g, ">")], ["Chef de convoi", id.chefConvoi || "—"], ["Agent rédacteur", id.redacteur || "—"],
  ], columnStyles: { 0: { fontStyle: "bold", cellWidth: 38 } } });
  section("2. Bilan par destination");
  tableau({ head: [["Destination", "Véhicules arrivés", "Livré", "Encore attendu"]], body: r.bilan.map((b) => [
    b.destination, `${b.arrives} / ${b.vehicules} (${b.plaques.map((p) => p.plaque).join(", ")})`, b.livre, b.attendu,
  ]) });
  section("3. Détail par immatriculation");
  for (const v of r.detail) {
    tableau({ body: [[{ content: t(`${v.plaque}${v.remorque ? ` + ${v.remorque}` : ""} — ${STATUTS_VEHICULE[v.statut]?.libelle || v.statut}`), colSpan: 2, styles: { fontStyle: "bold", fillColor: [226, 236, 250] } }],
      ["Chauffeur", v.chauffeur || "—"], ["Équipage", v.equipage?.join(", ") || "—"], ["Chargement", v.chargement || "—"],
      ...v.corrections.map((c) => ["Correction", `${h(c.at)} ${c.par?.nom || ""} : ${c.champ} ${c.avant} → ${c.apres} (motif : ${c.motif})`]),
    ], columnStyles: { 0: { fontStyle: "bold", cellWidth: 30 } } });
    tableau({ head: [["Destination", "Départ", "Entrée sur site", "Fin de déchargement", "Réception", "Réceptionnaire", "Livré / reste"]], body: v.etapes.map((e) => [
      `${e.destination}\n${LIBELLES_ETAPE[e.statut] || e.statut}${e.annulee ? ` (motif : ${e.annulee})` : ""}`, h(e.depart), h(e.entree), h(e.finDechargement), h(e.reception),
      `${e.receptionnaire || "—"}${e.bon ? `\nBon ${e.bon}` : ""}`, `${e.livre}${e.reste ? `\nReste : ${e.reste}` : ""}`,
    ]), styles: { fontSize: 7.5 } });
  }
  section("4. Incidents, alertes et suites données");
  tableau({ head: [["Heure", "Plaque", "Fait", "Prévenu", "Décisions et suites", "État"]], body: r.incidents.length ? r.incidents.map((x) => [
    h(x.at), x.plaque, `${x.titre}${x.faits ? ` : ${x.faits}` : ""}`, `${x.prevenu || "—"}${x.transmisLe ? `\n(transmis ${h(x.transmisLe)})` : ""}`,
    x.decisions.join("\n") || "—", `${x.statut}${x.responsable ? `\nResponsable : ${x.responsable}` : ""}${x.resolution ? `\n${x.resolution}` : ""}`,
  ]) : [["—", "—", "Aucun incident", "", "", ""]], styles: { fontSize: 7.5 } });
  section("Comportement des chauffeurs (caméras intérieures)");
  tableau({ head: [["Chauffeur", "Bilan", "Comportements relevés et ÉPI non portés", "Observations à risque"]], body: r.comportement?.length ? r.comportement.map((b) => [
    `${b.conducteur}\n${b.plaques.join(", ")}`,
    `${APPRECIATIONS[b.pire]?.libelle || ""}\n${b.total} obs. : ${b.bon} bon, ${b.ameliorer} à améliorer, ${b.risque} à risque, ${b.danger} danger`,
    [...Object.entries(b.risques).map(([k, n]) => `${k} (x${n})`), ...Object.entries(b.epi).map(([k, n]) => `${k} : non (x${n})`)].join("\n") || "—",
    b.observations.filter((o) => o.appreciation !== "bon").map((o) => `${h(o.at)} : ${o.resume}${o.mesures?.length ? ` (mesure : ${o.mesures.join(", ")})` : ""}`).join("\n") || "—",
  ]) : [["—", "Aucune observation", "", ""]], styles: { fontSize: 7.5 } });
  section("5. Conclusion et relève");
  const c = r.conclusion || {};
  tableau({ body: [
    ["Conclusion", c.conclusion || "—"], ["Observations", c.observations || "—"], ["Consignes", c.consignes || "—"],
    ["Dernière mise à jour", h(r.derniereMaj)],
    ...(r.derniereReleve ? [["Dernière relève", `${h(r.derniereReleve.at)} : ${r.derniereReleve.sortant?.nom || ""} → ${r.derniereReleve.entrant?.nom || ""}`]] : []),
  ], columnStyles: { 0: { fontStyle: "bold", cellWidth: 38 } } });
  if (r.suivis.length) {
    tableau({ head: [["Véhicule encore suivi", "Dernière information", "Prochain point"]], body: r.suivis.map((s) => [`${s.plaque}\n${s.statut}${s.destination ? ` · ${s.destination}` : ""}`, s.derniere, h(s.prochainPoint)]) });
  }
  enregistrer(`Rapport_${id.ref}${r.intermediaire ? "_intermediaire" : ""}.pdf`);
}
