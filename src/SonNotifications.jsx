// Sonnerie des notifications quand l'application est ouverte (v504, demande de Mme SOULAMA du 19/12/2026).
// Le son est fabriqué dans le téléphone (aucun fichier à télécharger) ; il est permis par le navigateur
// dès que la personne a touché l'écran une fois. Application fermée : c'est le réglage du téléphone qui décide.
import { useEffect } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { collection, query, where, orderBy, limit, onSnapshot } from "firebase/firestore";
import { auth, db } from "./firebase";
import { aSonner } from "../functions/shared/son-notification.js";

const CLE = "ls-son-notifications";
export const sonActive = () => { try { return localStorage.getItem(CLE) !== "non"; } catch { return true; } };
export const changerSon = (oui) => { try { localStorage.setItem(CLE, oui ? "oui" : "non"); } catch { /* rien */ } };

let contexte = null;
function audio() {
  if (contexte) return contexte;
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return null;
  try { contexte = new C(); } catch { contexte = null; }
  return contexte;
}

// Le navigateur n'autorise le son qu'après un premier toucher : on prépare le son à ce moment-là
function debloquer() {
  const c = audio();
  if (c && c.state === "suspended") c.resume().catch(() => {});
}
if (typeof window !== "undefined") {
  ["pointerdown", "keydown", "touchstart"].forEach((e) => window.addEventListener(e, debloquer, { passive: true }));
}

function note(c, freq, debut, duree, volume) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = "sine";
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, debut);
  g.gain.exponentialRampToValueAtTime(volume, debut + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, debut + duree);
  o.connect(g).connect(c.destination);
  o.start(debut);
  o.stop(debut + duree + 0.05);
}

/** Joue la sonnerie : deux notes (notification), trois fois trois notes plus fortes (urgent) */
export function jouerSon(urgent = false) {
  const c = audio();
  if (c) {
    if (c.state === "suspended") c.resume().catch(() => {});
    const t = c.currentTime + 0.05;
    if (urgent) {
      for (let r = 0; r < 3; r++) [988, 1319, 1568].forEach((f, i) => note(c, f, t + r * 0.75 + i * 0.16, 0.22, 0.5));
    } else {
      note(c, 880, t, 0.25, 0.3);
      note(c, 1319, t + 0.2, 0.35, 0.3);
    }
  }
  try { navigator.vibrate?.(urgent ? [400, 150, 400, 150, 400] : [200]); } catch { /* rien */ }
}

/** Écoute « Mes notifications » de la personne connectée et sonne à chaque nouvelle arrivée */
export default function SonNotifications() {
  useEffect(() => {
    let arreterNotif = () => {};
    const deja = new Set();
    let dernier = 0;
    const arreterAuth = onAuthStateChanged(auth, (user) => {
      arreterNotif();
      arreterNotif = () => {};
      if (!user) return;
      // Première lecture : ce qui est déjà là ne sonne pas (l'horloge du téléphone n'est pas fiable)
      let premiere = true;
      const q = query(collection(db, "notifications"), where("uids", "array-contains", user.uid), orderBy("at", "desc"), limit(20));
      arreterNotif = onSnapshot(q, (s) => {
        const ajoutees = s.docChanges().filter((ch) => ch.type === "added").map((ch) => ({ id: ch.doc.id, ...ch.doc.data() }));
        if (premiere) { premiere = false; ajoutees.forEach((n) => deja.add(n.id)); return; }
        const r = aSonner(ajoutees, { uid: user.uid, depuis: 0, deja });
        r.ids.forEach((id) => deja.add(id));
        if (!r.sonner || !sonActive() || document.visibilityState !== "visible") return;
        if (Date.now() - dernier < 3000) return; // plusieurs notifications d'un coup : un seul son
        dernier = Date.now();
        jouerSon(r.urgent);
      }, () => {});
    });
    return () => { arreterAuth(); arreterNotif(); };
  }, []);
  return null;
}
