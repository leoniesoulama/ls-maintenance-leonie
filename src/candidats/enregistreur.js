// =============================================================
// Enregistrement de la voix pour les questions orales des tests en ligne (v596).
// Le volume du micro est mesuré toutes les 100 ms (0 à 100) : le serveur en tire les hésitations (analyserFluidite).
// =============================================================
import { PAS_NIVEAUX_MS, TAILLE_MORCEAU } from "../../functions/shared/rh/tests-en-ligne.js";

const MIMES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

export const peutEnregistrer = () => typeof window !== "undefined" && !!window.MediaRecorder && !!navigator.mediaDevices?.getUserMedia;
const mimeChoisi = () => MIMES.find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || "";

async function ouvrirMicro() {
  return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
}

/** Mesure du volume : renvoie une fonction d'arrêt */
function mesurer(stream, surNiveau) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return () => {};
  const ctx = new Ctx();
  ctx.resume?.().catch(() => {});
  const source = ctx.createMediaStreamSource(stream);
  const an = ctx.createAnalyser();
  an.fftSize = 1024;
  source.connect(an);
  const buf = new Uint8Array(an.fftSize);
  const t = setInterval(() => {
    an.getByteTimeDomainData(buf);
    let s = 0;
    for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; s += v * v; }
    surNiveau(Math.min(100, Math.round(Math.sqrt(s / buf.length) * 400)));
  }, PAS_NIVEAUX_MS);
  return () => { clearInterval(t); try { source.disconnect(); } catch { /* déjà fermé */ } ctx.close?.().catch(() => {}); };
}

/** Essai du micro avant le test (autorisation donnée une fois pour toutes) */
export async function essaiMicro(surNiveau, dureeMs = 4000) {
  const stream = await ouvrirMicro();
  let max = 0;
  const stop = mesurer(stream, (n) => { max = Math.max(max, n); surNiveau(n); });
  await new Promise((r) => setTimeout(r, dureeMs));
  stop();
  stream.getTracks().forEach((x) => x.stop());
  return { max };
}

/** Commence l'enregistrement d'une réponse */
export async function demarrer(surNiveau) {
  const stream = await ouvrirMicro();
  const mime = mimeChoisi();
  let rec;
  try { rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 24000 }); }
  catch { rec = new MediaRecorder(stream); }
  const morceaux = [];
  rec.ondataavailable = (e) => { if (e.data?.size) morceaux.push(e.data); };
  const niveaux = [];
  const stopMesure = mesurer(stream, (n) => { niveaux.push(n); surNiveau?.(n, niveaux.length); });
  rec.start(1000);
  let fini = null;
  const arreter = () => {
    if (fini) return fini;
    fini = new Promise((res) => {
      const finir = () => {
        stopMesure();
        stream.getTracks().forEach((x) => x.stop());
        const type = rec.mimeType || mime || "audio/webm";
        res({ blob: new Blob(morceaux, { type }), mime: type, niveaux: [...niveaux] });
      };
      rec.onstop = finir;
      if (rec.state !== "inactive") rec.stop(); else finir();
    });
    return fini;
  };
  return { arreter };
}

export const enBase64 = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(",")[1] || "");
  r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});

export function morceaux(b64) {
  const l = [];
  for (let i = 0; i < b64.length; i += TAILLE_MORCEAU) l.push(b64.slice(i, i + TAILLE_MORCEAU));
  return l.length ? l : [""];
}
