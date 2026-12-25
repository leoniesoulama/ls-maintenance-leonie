// « Plus tard » de la confirmation du numéro Wave (v582) : redemandé le lendemain, sur ce téléphone.
const cle = (uid) => `ls-wave-plus-tard-${uid}`;
const aujourdhui = () => new Date().toISOString().slice(0, 10);
export const waveRemiseAPlusTard = (uid) => { try { return localStorage.getItem(cle(uid)) === aujourdhui(); } catch { return false; } };
export const remettreAPlusTard = (uid) => { try { localStorage.setItem(cle(uid), aujourdhui()); } catch { /* rien */ } };
/** Ouvre l'écran de confirmation (dossier administratif, lien d'une notification) */
export const ouvrirConfirmationWave = () => window.dispatchEvent(new CustomEvent("ls-confirmer-wave"));
