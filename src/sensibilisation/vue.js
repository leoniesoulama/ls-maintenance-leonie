// Sensibilisation « cloche » (v627) : déjà confirmée sur ce téléphone (évite de la remontrer avant que le compte soit relu).
const cle = (uid) => `ls-sensibilisation-cloche-${uid}`;
export const clocheVueSurCeTelephone = (uid) => { try { return localStorage.getItem(cle(uid)) === "1"; } catch { return false; } };
export const retenirClocheVue = (uid) => { try { localStorage.setItem(cle(uid), "1"); } catch { /* rien */ } };
