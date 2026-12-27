import { useEffect, useState } from "react";
import { RefreshCw, Sparkles } from "lucide-react";

// Fenêtre « Nouvelle version disponible » (v438, demande de Mme SOULAMA du 14/12/2026 :
// « fenêtre pour demander la mise à jour quand il y a une mise à jour, et pouvoir faire
// la mise à jour en un clic »). Montée dans main.jsx : visible sur tous les écrans,
// connexion et portail compris.
//
// Deux façons de savoir qu'une version est sortie :
//  1. le service worker a changé (événement « ls-maj-disponible » posé par main.jsx) ;
//  2. le fichier principal de l'application servi par le site n'est plus celui qui tourne
//     (vérifié au retour sur l'application et toutes les 10 minutes) : marche même si le
//     service worker est lent à se mettre à jour.
// Un seul bouton : il installe la nouvelle version puis recharge. Si le téléphone garde
// l'ancienne en mémoire, la mémoire de l'application est vidée avant de recharger
// (les saisies en attente d'envoi sont dans une autre mémoire : elles ne sont pas touchées).

const INTERVALLE = 10 * 60 * 1000;
const RAPPEL = 15 * 60 * 1000;

function scriptActuel() {
  const s = document.querySelector('script[type="module"][src*="/assets/index-"]');
  return s ? new URL(s.getAttribute("src"), location.origin).pathname : null;
}

export async function scriptEnLigne() {
  const r = await fetch(`/?maj=${Date.now()}`, { cache: "no-store" });
  if (!r.ok) return null;
  const html = await r.text();
  const m = html.match(/\/assets\/index-[\w-]+\.js/);
  return m ? m[0] : null;
}

async function attendre(ms) { return new Promise((r) => setTimeout(r, ms)); }

// Installe la nouvelle version du service worker et attend qu'elle prenne la main (8 s au plus)
async function installerNouvelleVersion() {
  if (!("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return;
  await reg.update().catch(() => {});
  const sw = reg.installing || reg.waiting;
  if (!sw) return;
  sw.postMessage?.({ type: "SKIP_WAITING" });
  await Promise.race([
    new Promise((ok) => {
      if (sw.state === "activated") return ok();
      sw.addEventListener("statechange", () => { if (sw.state === "activated") ok(); });
    }),
    attendre(8000),
  ]);
}

// Dernier recours : l'ancienne version reste servie → on vide la mémoire de l'application
async function viderMemoireApplication() {
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations?.()) || [];
    await Promise.all(regs.map((r) => r.unregister()));
  } catch { /* rien */ }
  try {
    const noms = (await caches?.keys?.()) || [];
    // On garde le cache des photos : ce n'est pas du code de l'application
    await Promise.all(noms.filter((n) => !n.startsWith("firebase-storage")).map((n) => caches.delete(n)));
  } catch { /* rien */ }
}

export default function MiseAJour() {
  const [dispo, setDispo] = useState(() => !!window.__lsMajDisponible);
  const [reporteJusqua, setReporteJusqua] = useState(0);
  const [enCours, setEnCours] = useState(false);
  const [, forcer] = useState(0);

  useEffect(() => {
    const actuel = scriptActuel();
    let fini = false;
    const verifier = async () => {
      if (!actuel || !navigator.onLine) return;
      try {
        const enLigne = await scriptEnLigne();
        if (!fini && enLigne && enLigne !== actuel) setDispo(true);
      } catch { /* pas de réseau : on réessaiera */ }
    };
    const onMaj = () => setDispo(true);
    const onVisible = () => { if (document.visibilityState === "visible") verifier(); };
    window.addEventListener("ls-maj-disponible", onMaj);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", verifier);
    const t0 = setTimeout(verifier, 20 * 1000);
    const t = setInterval(verifier, INTERVALLE);
    // Rappel après « Plus tard »
    const r = setInterval(() => forcer((n) => n + 1), 60 * 1000);
    return () => {
      fini = true;
      window.removeEventListener("ls-maj-disponible", onMaj);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", verifier);
      clearTimeout(t0); clearInterval(t); clearInterval(r);
    };
  }, []);

  const mettreAJour = async () => {
    setEnCours(true);
    try {
      await installerNouvelleVersion();
      const actuel = scriptActuel();
      const enLigne = await scriptEnLigne().catch(() => null);
      // Le service worker répond-il déjà avec la nouvelle version ?
      const servi = await fetch("/", { cache: "no-cache" }).then((x) => x.text()).catch(() => "");
      const nouveauServi = enLigne && servi.includes(enLigne);
      if (enLigne && enLigne !== actuel && !nouveauServi) await viderMemoireApplication();
    } catch { /* on recharge quand même */ }
    try { sessionStorage.setItem("ls-maj-faite", "1"); } catch { /* rien */ }
    location.reload();
  };

  // Pendant le test en ligne d'un candidat (v595) : jamais de mise à jour, le test se terminerait
  if (!dispo || Date.now() < reporteJusqua || window.__lsTestCandidatEnCours) return null;

  return (
    <div className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center bg-slate-900/50 p-3"
      role="dialog" aria-modal="true" aria-labelledby="maj-titre">
      <div className="w-full max-w-sm rounded-3xl bg-white shadow-2xl overflow-hidden">
        <div className="bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 px-5 pt-5 pb-4 text-white text-center">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-white/15 flex items-center justify-center mb-2">
            <Sparkles className="w-7 h-7" />
          </div>
          <h2 id="maj-titre" className="text-lg font-black">Nouvelle version disponible</h2>
          <p className="text-sm text-white/90 mt-1">Une mise à jour de l'application LS est prête.</p>
        </div>
        <div className="p-5 space-y-3">
          <p className="text-sm text-slate-700 text-center">
            Touchez <b>Mettre à jour</b> : l'application se recharge en quelques secondes.
          </p>
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
            Si vous êtes en train de remplir un formulaire, enregistrez-le d'abord ou touchez « Plus tard ».
          </p>
          <button onClick={mettreAJour} disabled={enCours}
            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 hover:from-ls-orange-600 hover:to-ls-orange-600 text-white font-black flex items-center justify-center gap-2 shadow disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
            <RefreshCw className={`w-5 h-5 ${enCours ? "animate-spin" : ""}`} />
            {enCours ? "Mise à jour…" : "Mettre à jour"}
          </button>
          {!enCours && (
            <button onClick={() => setReporteJusqua(Date.now() + RAPPEL)}
              className="w-full py-2.5 rounded-xl text-slate-600 font-bold text-sm hover:bg-slate-50">
              Plus tard (rappel dans 15 minutes)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// Petit message après la mise à jour
export function MessageMiseAJourFaite() {
  const [voir, setVoir] = useState(() => {
    try { const v = sessionStorage.getItem("ls-maj-faite"); sessionStorage.removeItem("ls-maj-faite"); return !!v; }
    catch { return false; }
  });
  useEffect(() => { if (voir) { const t = setTimeout(() => setVoir(false), 4000); return () => clearTimeout(t); } }, [voir]);
  if (!voir) return null;
  return (
    <div className="fixed top-3 inset-x-0 z-[1100] flex justify-center pointer-events-none px-3">
      <div className="rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-sm font-bold px-4 py-2.5 shadow-lg">
        Application mise à jour
      </div>
    </div>
  );
}
