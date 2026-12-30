// =============================================================
// Voix à chaque toucher (v589, demande de Mme SOULAMA du 26/12/2026) : pour les chauffeurs, opérateurs, benneurs,
// maintenanciers et coursiers, le téléphone dit à voix haute ce qu'ils viennent de toucher (« Vous avez touché :
// Pointage »), puis « C'est fait… » ou « Attention, cela n'a pas été fait… ». Voix française du téléphone
// (speechSynthesis) : sans internet, sans frais. Activée par défaut pour ces espaces, coupée ou remise par le bouton
// haut-parleur de l'en-tête (réglage gardé sur le téléphone).
// =============================================================
import { useEffect, useState } from "react";
import { phraseClic, phraseReussite, phraseRefus } from "../functions/shared/voix-clic.js";

const CLE = "ls-voix-clics";
let profil = false; // l'espace de la personne connectée propose la voix
let installe = false;
let voixFr = null;

export const voixDisponible = () => typeof window !== "undefined" && "speechSynthesis" in window && typeof window.SpeechSynthesisUtterance === "function";
const reglage = () => { try { return localStorage.getItem(CLE) !== "0"; } catch { return true; } };
export const voixActive = () => profil && voixDisponible() && reglage();
const prevenir = () => { setTimeout(() => { try { window.dispatchEvent(new Event("ls-voix")); } catch { /* sans effet */ } }, 0); };

/** Appelé par App selon l'espace de la personne connectée */
export function definirProfilVoix(oui) {
  if (profil === !!oui) return;
  profil = !!oui;
  if (!profil && voixDisponible()) window.speechSynthesis.cancel();
  prevenir();
}
export function basculerVoix() {
  const v = !reglage();
  try { localStorage.setItem(CLE, v ? "1" : "0"); } catch { /* sans effet */ }
  if (!v && voixDisponible()) window.speechSynthesis.cancel();
  prevenir();
  if (v) dire("La voix est activée.", true);
}

function choisirVoix() {
  const vs = window.speechSynthesis.getVoices() || [];
  voixFr = vs.find((v) => /^fr[-_]FR/i.test(v.lang) && v.localService) || vs.find((v) => /^fr[-_]FR/i.test(v.lang)) || vs.find((v) => /^fr/i.test(v.lang)) || null;
}

/** Dit une phrase (la précédente est coupée) ; `force` : même si la voix est coupée par le réglage (test) */
export function dire(phrase, force = false, toutProfil = false) {
  if (!phrase || !voixDisponible() || (!profil && !toutProfil) || (!force && !reglage())) return;
  try {
    const s = window.speechSynthesis;
    if (!voixFr) choisirVoix();
    s.cancel();
    const u = new SpeechSynthesisUtterance(phrase);
    u.lang = voixFr?.lang || "fr-FR";
    if (voixFr) u.voice = voixFr;
    u.rate = 1; u.pitch = 1; u.volume = 1;
    s.speak(u);
  } catch { /* jamais bloquant */ }
}
export const direReussite = (msg) => { if (voixActive()) dire(phraseReussite(msg)); };
export const direRefus = (titre, raison) => { if (voixActive()) dire(phraseRefus(titre, raison)); };

const CIBLES = "button, a[href], [role=button], [role=option], [role=tab], [role=menuitem], [role=radio], [role=checkbox], label, summary, input[type=checkbox], input[type=radio]";

function libelle(el) {
  if (el.matches("input[type=checkbox], input[type=radio]")) {
    const lab = el.closest("label") || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`));
    return lab ? lab.innerText : el.getAttribute("aria-label") || "";
  }
  return el.getAttribute("aria-label") || el.innerText || el.getAttribute("title") || "";
}

/** Une seule fois (main.jsx) : écoute tous les touchers de l'application */
export function installerVoixClics() {
  if (installe || typeof document === "undefined") return;
  installe = true;
  if (voixDisponible()) {
    choisirVoix();
    try { window.speechSynthesis.addEventListener("voiceschanged", choisirVoix); } catch { /* anciens navigateurs */ }
  }
  document.addEventListener("click", (e) => {
    if (!voixActive()) return;
    const el = e.target?.closest?.(CIBLES);
    if (!el || el.disabled || el.getAttribute("aria-disabled") === "true" || el.closest("[data-sans-voix]")) return;
    // Un champ fichier caché dans un bouton « Photo » : le libellé du bouton suffit
    const texte = libelle(el);
    const retour = /^\s*[‹←]/.test(texte) || el.getAttribute("aria-label") === "Retour";
    dire(phraseClic(texte, { retour }));
  }, true);
}

/** Pour le bouton haut-parleur : { proposee, active } */
export function useVoix() {
  const lire = () => ({ proposee: profil && voixDisponible(), active: voixActive() });
  const [etat, setEtat] = useState(lire);
  useEffect(() => {
    const maj = () => setEtat(lire());
    window.addEventListener("ls-voix", maj);
    maj();
    return () => window.removeEventListener("ls-voix", maj);
  }, []);
  return etat;
}
