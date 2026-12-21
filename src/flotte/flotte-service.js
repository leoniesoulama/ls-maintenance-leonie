// Module Flotte : dépôt d'un document d'engin dans Storage (flotte/documents/{clé de l'engin}/…), puis fiche par le serveur.
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { storage } from "../firebase";
import { appeler } from "../session";
import { compresserImage } from "../caisse/caisse-service";
import { bloquerSiVoirComme } from "../voirComme";

const cleEngin = (id) => String(id || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Envoie la photo ou le PDF ; renvoie { path, url, nom, pdf } */
export async function envoyerDocumentEngin(enginId, file) {
  const pdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name || "");
  if (!pdf && !String(file.type).startsWith("image/")) throw new Error("Format accepté : photo (JPG, PNG) ou PDF.");
  if (file.size > 10 * 1024 * 1024 && pdf) throw new Error("PDF trop lourd (10 Mo au plus).");
  const blob = pdf ? file : await compresserImage(file, 1800, 0.82);
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const path = `flotte/documents/${cleEngin(enginId)}/${id}.${pdf ? "pdf" : "jpg"}`;
  const r = ref(storage, path);
  bloquerSiVoirComme(); await uploadBytes(r, blob, { contentType: pdf ? "application/pdf" : "image/jpeg" });
  return { path, url: await getDownloadURL(r), nom: String(file.name || "").slice(0, 160), pdf };
}

export const ajouterDocumentEngin = (data) => appeler("ajouterDocumentFlotte", data);
export const retirerDocumentEngin = (id, motif) => appeler("retirerDocumentFlotte", { id, motif });
