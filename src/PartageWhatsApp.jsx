// =============================================================
// Envoi d'un rapport sur WhatsApp (22/12/2026, Mme SOULAMA : « un bouton pour envoyer directement sur le groupe WhatsApp de
// LS… possibilité de générer directement sur WhatsApp »).
// Une page web ne peut pas publier seule dans un groupe WhatsApp : sur un téléphone, le partage du téléphone s'ouvre avec le
// PDF et le résumé, la personne touche WhatsApp puis le groupe LS. Sur un ordinateur (ou un téléphone qui ne partage pas les
// fichiers), WhatsApp s'ouvre avec le résumé écrit et le PDF est téléchargé, à joindre dans la conversation.
// =============================================================
import React from "react";

/** Logo simplifié (bulle et combiné), même interface que les icônes lucide */
export function IconeWhatsApp({ className = "w-4 h-4", ...props }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true" {...props}>
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Z" />
      <path d="M16.6 14.1c-.3-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.4.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" />
    </svg>
  );
}

export const lienWhatsApp = (texte) => `https://wa.me/?text=${encodeURIComponent(texte || "")}`;

/** Lien de secours quand le navigateur a bloqué l'ouverture de WhatsApp */
export function LienWhatsApp({ lien, onClose }) {
  if (!lien) return null;
  return (
    <a href={lien} target="_blank" rel="noopener noreferrer" onClick={onClose}
      className="w-full py-2.5 rounded-2xl bg-[#E7F8EE] border border-[#25D366] text-[#075E54] font-black text-sm flex items-center justify-center gap-2">
      <IconeWhatsApp className="w-4 h-4" /> Ouvrir WhatsApp
    </a>
  );
}

const telecharger = (blob, nom) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nom;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
};

/**
 * pdf : { blob, nom } (facultatif), texte : le résumé. Renvoie { mode: "partage" | "lien" | "annule", message }.
 */
export async function partagerSurWhatsApp({ texte = "", pdf = null }) {
  const fichier = pdf?.blob && typeof File !== "undefined" ? new File([pdf.blob], pdf.nom || "Rapport.pdf", { type: "application/pdf" }) : null;
  const tactile = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)")?.matches;
  if (fichier && tactile && navigator.canShare?.({ files: [fichier] })) {
    try {
      await navigator.share({ files: [fichier], text: texte, title: pdf.nom });
      return { mode: "partage", message: "Choisissez WhatsApp puis le groupe LS." };
    } catch (e) {
      if (e?.name === "AbortError") return { mode: "annule", message: "" };
      // sinon : on passe au lien WhatsApp
    }
  }
  if (fichier) telecharger(pdf.blob, pdf.nom || "Rapport.pdf");
  const lien = lienWhatsApp(texte);
  // Le navigateur peut bloquer la fenêtre (préparation du PDF trop longue après le clic) : le lien est alors rendu
  const ouvert = window.open(lien, "_blank", "noopener");
  const suite = fichier ? "PDF téléchargé : joignez-le dans la conversation WhatsApp du groupe LS." : "Choisissez le groupe LS dans WhatsApp.";
  return { mode: "lien", lien, bloque: !ouvert, message: suite };
}
