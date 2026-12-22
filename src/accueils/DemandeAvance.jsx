// =====================================================================
// Demande de prêt ou d'avance sur salaire (espace chauffeur, et « Mon dossier administratif » de tout le personnel :
// Mme SOULAMA, 22/12/2026 : « tous les salariés… même s'ils sont en repos, en congé… doivent pouvoir faire des demandes de
// prêt ou d'avance, même s'ils ne sont pas là, selon les règles posées »). La demande part dans la Caisse à son nom ;
// les règles (prêt : 1 an d'ancienneté ; avance : 100 000 F payés au plus sur 3 mois) sont contrôlées par le serveur.
// =====================================================================
import React, { useState } from "react";
import { HandCoins, Send } from "lucide-react";
import { Carte, Champ, classeChamp } from "../caisse/ui";
import { appeler, messageErreur } from "../session";
import { SORTES_AVANCE, MONTANT_MAX_TERRAIN } from "../../functions/shared/terrain.js";

const F = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR")} F`;
const CLE_WAVE = (uid) => `ls-wave-${uid}`;
export const waveConnu = (uid) => { try { return localStorage.getItem(CLE_WAVE(uid)) || ""; } catch { return ""; } };
export const garderWave = (uid, w) => { try { localStorage.setItem(CLE_WAVE(uid), String(w || "").replace(/\D/g, "")); } catch { /* sans effet */ } };

export default function DemandeAvance({ session, site = "", onToast, onFini, sansCarte = false }) {
  const [sorte, setSorte] = useState("avance");
  const [motif, setMotif] = useState("");
  const [montant, setMontant] = useState("");
  const [wave, setWave] = useState(() => waveConnu(session.uid));
  const [enCours, setEnCours] = useState(false);
  const envoyer = async () => {
    if (enCours) return;
    setEnCours(true);
    try {
      await appeler("demanderAvanceTerrain", { sorte, motif, montant, wave, site });
      garderWave(session.uid, wave);
      onToast("✅ Demande envoyée : la RAF puis la Direction l'étudient.");
      setMotif(""); setMontant("");
      onFini?.();
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnCours(false); }
  };
  const contenu = (<>
    <div className="grid grid-cols-2 gap-2">
      {Object.entries(SORTES_AVANCE).map(([k, l]) => (
        <button key={k} type="button" onClick={() => setSorte(k)}
          className={`rounded-2xl border-2 py-3 text-sm font-black ${sorte === k ? "border-purple-500 bg-purple-50 text-purple-900" : "border-slate-200 bg-white text-slate-700"}`}>{l}</button>
      ))}
    </div>
    <Champ label="Pourquoi en avez-vous besoin ?" requis><textarea value={motif} onChange={(e) => setMotif(e.target.value)} rows={2} className={classeChamp} /></Champ>
    <Champ label="Montant (F CFA)" requis>
      <input inputMode="numeric" value={montant} onChange={(e) => setMontant(e.target.value.replace(/\D/g, ""))} placeholder="15000" className={`${classeChamp} font-chiffres`} />
      <span className="text-[11px] text-slate-500">Au plus {F(MONTANT_MAX_TERRAIN)}.</span>
    </Champ>
    <Champ label="Mon numéro Wave" requis>
      <input inputMode="numeric" value={wave} onChange={(e) => setWave(e.target.value)} placeholder="07 00 00 00 00" className={classeChamp} />
    </Champ>
    <p className="text-xs text-slate-500">Vous pouvez faire la demande à tout moment, même en repos ou en congé. Elle est étudiée par la RAF puis par la Direction.</p>
    <p className="text-xs font-bold text-purple-800">{sorte === "pret" ? "Prêt : au moins 1 an d’ancienneté (date d’embauche du dossier RH)." : "Avance : 100 000 F au plus d’avances payées sur 3 mois ; une fois ce plafond atteint, plus de demande pendant 3 mois."}</p>
    <button onClick={envoyer} disabled={enCours}
      className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black flex items-center justify-center gap-2">
      <Send className="w-5 h-5" /> {enCours ? "Envoi…" : "Envoyer ma demande"}
    </button>
  </>);
  if (sansCarte) return <div className="space-y-3">{contenu}</div>;
  return <Carte titre="Demander un prêt ou une avance" Icone={HandCoins}>{contenu}</Carte>;
}
