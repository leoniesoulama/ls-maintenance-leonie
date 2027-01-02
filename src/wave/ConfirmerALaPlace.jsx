// v648 (Mme SOULAMA, 02/01/2027 : « Miss Kone peut confirmer à la place ») : la personne désignée par la Direction
// confirme le numéro Wave d'une personne à sa place, après l'avoir vérifié avec elle. Le serveur décide qui peut le faire.
import React, { useEffect, useState } from "react";
import { BadgeCheck, Loader2 } from "lucide-react";
import { Fenetre, Champ, classeChamp } from "../caisse/ui";
import { commandeCaisse } from "../caisse/caisse-service";
import { messageErreur } from "../session";
import { confirmer } from "../Dialogues";
import IconeWave from "../IconeWave";

let droit = null; // promesse partagée : une seule lecture par session
export function useDroitConfirmerWave() {
  const [peut, setPeut] = useState(false);
  useEffect(() => {
    let actif = true;
    droit = droit || commandeCaisse("droitsWaveCaisse", {}).then((r) => !!r?.confirmerALaPlace).catch(() => { droit = null; return false; });
    droit.then((v) => { if (actif) setPeut(v); });
    return () => { actif = false; };
  }, []);
  return peut;
}

const chiffres = (w) => String(w || "").replace(/\D/g, "");

/** Bouton « Confirmer à sa place » : visible seulement pour la personne désignée */
export function BoutonConfirmerALaPlace({ nom, wave = "", onFait, onToast, petit = false }) {
  const peut = useDroitConfirmerWave();
  const [ouvert, setOuvert] = useState(false);
  if (!peut || !nom) return null;
  return (
    <>
      <button type="button" onClick={(e) => { e.stopPropagation(); setOuvert(true); }}
        className={`inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-bold ${petit ? "px-2 py-1 text-[11px]" : "px-3 py-1.5 text-xs"}`}>
        <BadgeCheck className="w-3.5 h-3.5" /> Confirmer à sa place
      </button>
      {ouvert && <FenetreConfirmerALaPlace nom={nom} wave={wave} onToast={onToast} onClose={() => setOuvert(false)} onFait={(r) => { setOuvert(false); onFait?.(r); }} />}
    </>
  );
}

export function FenetreConfirmerALaPlace({ nom, wave = "", onClose, onFait, onToast }) {
  const [numero, setNumero] = useState(chiffres(wave));
  const [verifie, setVerifie] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const valide = chiffres(numero).length === 10;
  const envoyer = async () => {
    if (!valide || !verifie) return;
    const ok = await confirmer(`Confirmer le numéro Wave ${chiffres(numero)} pour ${nom} ? Ensuite il ne pourra plus être changé (sauf déblocage par la RAF ou la Direction).`, { titre: "Êtes-vous sûre ?", ok: "Oui, confirmer" });
    if (!ok) return;
    setEnCours(true);
    try {
      const r = await commandeCaisse("confirmerWaveALaPlace", { nom, wave: chiffres(numero), verifie: true });
      onToast?.(`Numéro Wave de ${r.nom} confirmé : ${r.wave}`);
      onFait?.(r);
    } catch (e) { onToast?.(messageErreur(e), "err"); }
    finally { setEnCours(false); }
  };
  return (
    <Fenetre titre="Confirmer le numéro Wave à sa place" Icone={IconeWave} sous={nom} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm text-slate-700">Vérifiez le numéro avec <b>{nom}</b> (appel, ou en face) avant de le confirmer. C'est sur ce numéro que ses rations et paiements seront envoyés.</p>
        <Champ label="Numéro Wave (10 chiffres)" requis>
          <input value={numero} onChange={(e) => setNumero(e.target.value)} inputMode="numeric" maxLength={14} placeholder="07 07 00 00 00" className={`${classeChamp} font-mono text-lg`} />
        </Champ>
        <label className={`flex items-start gap-2.5 rounded-xl border-2 p-3 text-sm cursor-pointer ${verifie ? "border-emerald-500 bg-emerald-50" : "border-slate-200 bg-white"}`}>
          <input type="checkbox" checked={verifie} onChange={(e) => setVerifie(e.target.checked)} className="mt-0.5 w-5 h-5" />
          <span><b className="text-[#0B1E45]">J'ai vérifié ce numéro avec la personne</b><span className="block text-xs text-slate-600">La personne est prévenue que vous avez confirmé son numéro.</span></span>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={onClose} disabled={enCours} className="px-4 py-3 rounded-2xl border border-slate-300 bg-white font-bold text-slate-700">Annuler</button>
          <button onClick={envoyer} disabled={enCours || !valide || !verifie}
            className="px-4 py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black inline-flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
            {enCours ? <Loader2 className="w-5 h-5 animate-spin" /> : <BadgeCheck className="w-5 h-5" />} Confirmer
          </button>
        </div>
      </div>
    </Fenetre>
  );
}
