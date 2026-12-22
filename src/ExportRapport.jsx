// =============================================================
// Téléchargement d'un rapport en PDF ou en Excel (.xlsx) (21/12/2026, Mme SOULAMA : « le rapport d'exploitation doit être
// téléchargeable sous PDF ou sous Excel »). Les deux fichiers sont faits sur l'appareil à partir des mêmes lignes que
// le tableur : chacun n'exporte que ce qu'il voit.
// =============================================================
import React, { useState } from "react";
import { FileText, FileSpreadsheet } from "lucide-react";
import { IconeWhatsApp, partagerSurWhatsApp, LienWhatsApp } from "./PartageWhatsApp";
import { nouveauDocument } from "./caisse/pdf";
import { telechargerXlsx } from "./xlsx";
import { sectionsDesLignes, texteCellule, enPaysage, texteWhatsApp } from "../functions/shared/export-lignes.js";

const nomPropre = (n) => String(n || "Rapport").replace(/\.(csv|xlsx|pdf)$/i, "").replace(/[^\w.-]+/g, "_");

/** Excel : une feuille, nombres gardés en nombres */
export function exporterExcel(nom, lignes, feuille = "Rapport") {
  telechargerXlsx(`${nomPropre(nom)}.xlsx`, lignes.map((l) => (l || []).map((c) => (c === null || c === undefined ? "" : c))), { feuille });
}

/** PDF : en-tête LS, titre et période, puis un tableau par bloc */
export async function exporterPdf(nom, lignes, { auteur = "", rubrique = "RAPPORT D'EXPLOITATION", blob = false } = {}) {
  const { titre, sousTitre, sections } = sectionsDesLignes(lignes);
  const { tableau, section, enregistrer } = await nouveauDocument(titre || "Rapport", sousTitre, auteur, enPaysage(sections), rubrique);
  for (const s of sections) {
    const n = (s.head || s.body[0] || [""]).length;
    const chiffres = {};
    for (let i = 1; i < n; i++) if (s.body.some((l) => typeof l[i] === "number")) chiffres[i] = { halign: "right" };
    if (s.titre) section(s.titre);
    tableau({
      ...(s.head ? { head: [s.head.map(texteCellule)] } : {}),
      body: s.body.length ? s.body.map((l) => l.map(texteCellule)) : [[{ content: "Aucune ligne.", colSpan: n, styles: { textColor: [120, 120, 120], fontStyle: "italic" } }]],
      columnStyles: { 0: { fontStyle: "bold" }, ...chiffres },
      styles: { fontSize: n > 9 ? 7.5 : 8.5 },
    });
  }
  return enregistrer(`${nomPropre(nom)}.pdf`, { blob });
}

/** Envoi sur WhatsApp : le PDF du rapport et un résumé écrit (22/12/2026) */
export async function envoyerRapportWhatsApp(nom, lignes, { auteur = "", rubrique } = {}) {
  const pdf = await exporterPdf(nom, lignes, { auteur, rubrique, blob: true });
  return partagerSurWhatsApp({ texte: texteWhatsApp(lignes, { signature: "— LS Logistic & Transport" }), pdf });
}

/**
 * Deux boutons côte à côte : PDF et Excel. `lignes` est une fonction (les lignes au moment du clic) ou null (désactivé).
 * Placé dans `action` d'EnTetePage, les deux boutons prennent toute la largeur à parts égales.
 */
export default function BoutonsExport({ nom, lignes, obtenir, auteur = "", rubrique, onToast, compact = false, whatsapp = true }) {
  const [enCours, setEnCours] = useState("");
  const [lienBloque, setLienBloque] = useState("");
  // obtenir : () => { nom, lignes } | null, lu au moment du clic (rapport d'un onglet enfant)
  const pret = typeof lignes === "function" || typeof obtenir === "function";
  const lancer = async (format) => {
    if (!pret || enCours) return;
    setEnCours(format);
    try {
      const x = obtenir ? obtenir() : { nom, lignes };
      const l = typeof x?.lignes === "function" ? x.lignes() : x?.lignes;
      if (!l) { onToast?.("Le rapport n'est pas encore prêt : réessayez dans un instant.", "err"); return; }
      if (format === "whatsapp") {
        const r = await envoyerRapportWhatsApp(x.nom || nom, l, { auteur, rubrique });
        setLienBloque(r?.bloque ? r.lien : "");
        if (r?.message) onToast?.(r.message);
        return;
      }
      if (format === "pdf") await exporterPdf(x.nom || nom, l, { auteur, rubrique });
      else exporterExcel(x.nom || nom, l);
      onToast?.(format === "pdf" ? "PDF téléchargé" : "Fichier Excel téléchargé");
    } catch (e) {
      onToast?.(`Téléchargement impossible : ${e?.message || e}`, "err");
    } finally { setEnCours(""); }
  };
  const base = compact
    ? "flex-1 px-3 py-2 rounded-xl text-xs font-black text-white flex items-center justify-center gap-1.5 shadow-sm disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none"
    : "flex-1 px-3 py-3 rounded-2xl text-sm sm:text-base font-black text-white flex items-center justify-center gap-1.5 text-center leading-tight disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none";
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => lancer("pdf")} disabled={!pret || !!enCours} className={`${base} bg-gradient-to-r from-red-600 to-red-500`}>
        <FileText className="w-4 h-4 shrink-0" /> {enCours === "pdf" ? "PDF…" : "Télécharger en PDF"}
      </button>
      <button type="button" onClick={() => lancer("excel")} disabled={!pret || !!enCours} className={`${base} bg-gradient-to-r from-emerald-600 to-emerald-500`}>
        <FileSpreadsheet className="w-4 h-4 shrink-0" /> {enCours === "excel" ? "Excel…" : "Télécharger en Excel"}
      </button>
      {whatsapp && (
        <button type="button" onClick={() => lancer("whatsapp")} disabled={!pret || !!enCours} className={`${base} basis-full sm:basis-0 bg-gradient-to-r from-[#128C7E] to-[#25D366]`}>
          <IconeWhatsApp className="w-4 h-4" /> {enCours === "whatsapp" ? "Préparation…" : "Envoyer sur WhatsApp"}
        </button>
      )}
      {lienBloque && <div className="basis-full"><LienWhatsApp lien={lienBloque} onClose={() => setLienBloque("")} /></div>}
    </div>
  );
}
