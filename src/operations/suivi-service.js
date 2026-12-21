// =============================================================
// Suivi des convois (v509) : envoi des saisies avec file d'attente (réseau instable) et dépôt des pièces jointes.
// Chaque saisie porte un identifiant fabriqué sur le téléphone : renvoyée après une coupure, elle n'est enregistrée
// qu'une fois (le serveur répond « déjà enregistrée »). La file reste sur le téléphone, par compte, jusqu'à l'envoi.
// =============================================================
import { ref, uploadBytes } from "firebase/storage";
import { storage } from "../firebase";
import { appeler } from "../session";
import { demoActive } from "../demo/demo";
import { compresserImage } from "../caisse/caisse-service";
import { bloquerSiVoirComme, voirCommeActif } from "../voirComme";

const cle = (uid) => `ls-suivi-attente-${uid || "anonyme"}`;
export const nouvelId = (prefixe = "s") => `${prefixe}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

export function lireFile(uid) {
  try { const l = JSON.parse(localStorage.getItem(cle(uid)) || "[]"); return Array.isArray(l) ? l : []; } catch { return []; }
}
function ecrireFile(uid, l) {
  try { localStorage.setItem(cle(uid), JSON.stringify(l)); } catch { /* mémoire pleine */ }
  try { window.dispatchEvent(new Event("ls-suivi-file")); } catch { /* pas de fenêtre */ }
}
const reseauKo = (e) => !navigator.onLine || ["unavailable", "deadline-exceeded"].includes(e?.code);

/**
 * Envoie une saisie. Réseau coupé ou serveur lent : la saisie est gardée et renvoyée plus tard → { attente: true }.
 * Refus du serveur (champ manquant, droits) : l'erreur remonte telle quelle.
 */
export async function envoyerSuivi(uid, type, data, libelle = "") {
  try {
    const r = await appeler(type, data);
    ecrireFile(uid, lireFile(uid).filter((x) => x.data?.id !== data?.id));
    return { ok: true, ...r };
  } catch (e) {
    if (data?.id && reseauKo(e)) {
      ecrireFile(uid, [...lireFile(uid).filter((x) => x.data?.id !== data.id), { type, data, libelle, at: Date.now() }]);
      return { attente: true };
    }
    throw e;
  }
}

/** Renvoie la file : { envoyes, refus: [{ libelle, message }], reste } */
export async function viderFileSuivi(uid) {
  if (demoActive() || voirCommeActif()) return { envoyes: 0, refus: [], reste: lireFile(uid).length };
  const file = lireFile(uid);
  let envoyes = 0;
  const refus = [];
  const reste = [];
  for (let i = 0; i < file.length; i++) {
    const x = file[i];
    try { await appeler(x.type, x.data); envoyes++; } catch (e) {
      if (reseauKo(e)) { reste.push(...file.slice(i)); break; }
      refus.push({ libelle: x.libelle || x.type, message: e?.message || "Refusé" });
    }
  }
  ecrireFile(uid, reste);
  return { envoyes, refus, reste: reste.length };
}

/** Pièce jointe (photo ou PDF, 10 Mo) : suivi/pieces/{mission}/… ; jamais lue directement (lien signé) */
export async function deposerPieceSuivi(missionId, file) {
  if (!navigator.onLine) throw new Error("Pas de réseau : la pièce jointe s'ajoutera une fois le réseau revenu (corriger l'événement).");
  const pdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name || "");
  if (!pdf && !String(file.type).startsWith("image/")) throw new Error("Format accepté : photo (JPG, PNG) ou PDF.");
  if (pdf && file.size > 10 * 1024 * 1024) throw new Error("PDF trop lourd (10 Mo au plus).");
  const blob = pdf ? file : await compresserImage(file, 1600, 0.8);
  const path = `suivi/pieces/${String(missionId).replace(/[^A-Za-z0-9_-]/g, "")}/${nouvelId("p")}.${pdf ? "pdf" : "jpg"}`;
  bloquerSiVoirComme(); await uploadBytes(ref(storage, path), blob, { contentType: pdf ? "application/pdf" : "image/jpeg" });
  return { path, nom: String(file.name || (pdf ? "document.pdf" : "photo.jpg")).slice(0, 160), pdf };
}
export async function ouvrirPieceSuivi(piece) {
  const r = await appeler("ouvrirPieceSuivi", { path: piece.path });
  window.open(r.url, "_blank", "noopener");
}
