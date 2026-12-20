// =============================================================
// Fiche de vérification des journées « sans camion » (Mme SOULAMA, 20/12/2026 : « un PDF avec les différents trucs à
// cocher pour éclaircir la situation pour chaque chauffeur et chaque jour, afin de pouvoir rétablir les rations ; toute
// personne sur site a une ration, c'est le montant qui diffère »). Le superviseur coche la vraie situation de chaque
// journée et retient le montant ; il corrige ensuite le pointage ou le montant dans l'application.
// =============================================================
import { nouveauDocument } from "../caisse/pdf.js";

export const CASES_VERIFICATION = [
  ["Bennage", "5 000"],
  ["Courses superviseur", "5 000"],
  ["Travail sur site sans camion", "2 500"],
  ["Repos villa", "2 500"],
  ["Camion en panne", "2 500"],
  ["2e chauffeur", "2 500"],
  ["Pas sur le site", "0"],
];

const dateFr = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "");
const motifDe = (l) => { const m = /\(([^)]*)\)\s*$/.exec(l.raison || ""); return m ? m[1] : l.raison || ""; };
const f = (n) => (n == null ? "à confirmer" : `${Number(n).toLocaleString("fr-FR")} F`);

/** `lignes` = lignes du calcul des rations (situation « sans_camion ») ; une page paysage, triée par nom puis date */
export async function exporterVerificationSansCamion({ site, du, au, lignes, auteur }) {
  const tri = [...lignes].sort((a, b) => a.nom.localeCompare(b.nom) || a.date.localeCompare(b.date));
  const periode = du === au ? `le ${dateFr(du)}` : `du ${dateFr(du)} au ${dateFr(au)}`;
  const { doc, tableau, enregistrer } = await nouveauDocument(
    `Vérification des journées sans camion — ${site}`,
    `${tri.length} journée(s) ${periode}. Pour chaque ligne, cochez UNE case : la vraie situation du chauffeur ce jour-là. Toute personne sur le site a une ration ; seul le montant change. Écrivez le montant retenu et signez. Ensuite, dans l'application : Pointage > Équipe du jour > « Modifier le pointage » (raison), ou Rations > montant de la personne avant l'envoi.`,
    auteur, true, "POINTAGE · RATIONS");
  const nCases = CASES_VERIFICATION.length;
  tableau({
    head: [["Date", "Chauffeur", "Déclaré au pointage", ...CASES_VERIFICATION.map(([l, m]) => `${l}\n${m} F`), "Montant retenu", "Visa"]],
    body: tri.map((l) => [dateFr(l.date), `${l.nom}${l.poste ? `\n${l.poste}` : ""}`, `${motifDe(l)}\nCalcul : ${f(l.montant)}${l.etat === "a_confirmer" || l.sorte === "a_confirmer" ? " (à confirmer)" : ""}`, ...Array(nCases).fill(""), "", ""]),
    styles: { fontSize: 7.5, valign: "middle", minCellHeight: 10 },
    headStyles: { fontSize: 7, halign: "center", valign: "middle" },
    columnStyles: Object.fromEntries([...Array(nCases).keys()].map((i) => [i + 3, { cellWidth: 17, halign: "center" }]).concat([[nCases + 3, { cellWidth: 22 }], [nCases + 4, { cellWidth: 18 }]])),
    didDrawCell: (d) => {
      if (d.section !== "body" || d.column.index < 3 || d.column.index >= 3 + nCases) return;
      const c = 4;
      doc.setDrawColor(40, 40, 40); doc.setLineWidth(0.3);
      doc.rect(d.cell.x + d.cell.width / 2 - c / 2, d.cell.y + d.cell.height / 2 - c / 2, c, c);
    },
  });
  const y = (doc.lastAutoTable?.finalY || 40) + 10;
  const h = doc.internal.pageSize.getHeight();
  const yy = y > h - 25 ? (doc.addPage(), 25) : y;
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(30, 30, 30);
  doc.text("Superviseur du site : ______________________________   Date : ____ / ____ / ________   Signature :", 12, yy);
  enregistrer(`Verification_sans_camion_${site}_${du}_${au}.pdf`);
}
