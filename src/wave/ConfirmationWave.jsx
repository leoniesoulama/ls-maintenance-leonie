// Confirmation du numéro Wave par la personne elle-même (v582, Mme SOULAMA, 25/12/2026).
// Trois confirmations : 1) « Est-ce bien votre numéro Wave ? » (corriger possible) ; 2) « Confirmez-vous bien que c'est
// votre numéro ? » ; 3) « Êtes-vous bien sûr ? Après ça, vous ne pourrez plus changer le numéro. »
// Le numéro confirmé est gardé dans la liste du personnel ; il passe avant tout (rations, Caisse, paiement).
import React, { useEffect, useState } from "react";
import { CheckCircle2, XCircle, PenLine, AlertTriangle, ShieldCheck, Clock, LogOut } from "lucide-react";
import { FondPhoto } from "../AccueilProfils";
import { ChargementZone } from "../habillage";
import IconeWave from "../IconeWave";
import { appeler, messageErreur } from "../session";
import { remettreAPlusTard } from "./plusTard";

const chiffres = (t) => String(t || "").replace(/\D/g, "");
const lisible = (t) => chiffres(t).replace(/(\d{2})(?=\d)/g, "$1 ");
const valable = (t) => /^0\d{9}$/.test(chiffres(t));
const prenom = (nom) => String(nom || "").split(/\s+/).slice(-1)[0] || "";
const SOURCES = {
  retenu: "Numéro retenu par la caisse",
  paye: "Dernier numéro sur lequel vous avez été payé(e)",
  telephone: "Téléphone de votre dossier (pas forcément votre numéro Wave)",
};


function GrandNumero({ wave }) {
  return (
    <div className="rounded-2xl bg-sky-50 border-2 border-sky-200 px-4 py-4 flex items-center justify-center gap-3">
      <IconeWave className="w-8 h-8 text-sky-600 shrink-0" />
      <span className="font-chiffres tabular-nums text-3xl font-black text-[#0B1E45] tracking-wide">{lisible(wave)}</span>
    </div>
  );
}

function Etape({ n }) {
  return (
    <div className="flex items-center gap-1.5" aria-label={`Confirmation ${n} sur 3`}>
      {[1, 2, 3].map((k) => <span key={k} className={`h-2 flex-1 rounded-full ${k <= n ? "bg-ls-orange-500" : "bg-slate-200"}`} />)}
      <span className="text-[11px] font-black text-slate-500 shrink-0 ml-1">{n} / 3</span>
    </div>
  );
}

const BoutonOui = ({ children, onClick, disabled }) => (
  <button disabled={disabled} onClick={onClick} className="w-full py-4 rounded-2xl bg-gradient-to-br from-emerald-600 to-emerald-500 text-white font-black text-lg shadow-lg flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300">
    <CheckCircle2 className="w-6 h-6" />{children}
  </button>
);
const BoutonNon = ({ children, onClick }) => (
  <button onClick={onClick} className="w-full py-3.5 rounded-2xl bg-white border-2 border-slate-200 text-slate-700 font-black flex items-center justify-center gap-2">
    {children}
  </button>
);

export default function ConfirmationWave({ session, onFini, onDeconnexion }) {
  const [info, setInfo] = useState(null);
  const [erreur, setErreur] = useState("");
  const [etape, setEtape] = useState("numero"); // numero | corriger | deux | trois | fini
  const [wave, setWave] = useState("");
  const [saisie, setSaisie] = useState("");
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    appeler("monNumeroWave", {}).then((r) => {
      setInfo(r);
      setWave(chiffres(r.wave));
      if (!r.confirme && !valable(r.wave)) setEtape("corriger");
    }).catch((e) => setErreur(messageErreur(e)));
  }, []);

  const plusTard = () => { remettreAPlusTard(session.uid); onFini(); };
  const corriger = () => { setSaisie(""); setEtape("corriger"); };
  const confirmerDefinitivement = async () => {
    setEnvoi(true); setErreur("");
    try { await appeler("confirmerMonNumeroWave", { wave, confirmations: 3 }); setEtape("fini"); }
    catch (e) { setErreur(messageErreur(e)); }
    setEnvoi(false);
  };

  let contenu;
  if (!info && !erreur) contenu = <ChargementZone texte="Lecture de votre numéro Wave…" />;
  else if (info?.confirme) {
    contenu = (
      <>
        <p className="text-sm text-slate-600 flex items-center gap-1.5"><ShieldCheck className="w-4 h-4 text-emerald-600" />Votre numéro Wave est confirmé :</p>
        <GrandNumero wave={info.wave} />
        <p className="text-xs text-slate-500">Il ne peut plus être changé. En cas de changement de numéro (téléphone perdu…), voyez la RAF ou la Direction.</p>
        <BoutonOui onClick={onFini}>Continuer</BoutonOui>
      </>
    );
  } else if (info && !info.enListe) {
    contenu = (
      <>
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-900 flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />Votre nom n'est pas dans la liste du personnel. Prévenez les RH, qui vous ajouteront ; vous pourrez ensuite confirmer votre numéro Wave.</div>
        <BoutonNon onClick={plusTard}><Clock className="w-5 h-5" />Plus tard</BoutonNon>
      </>
    );
  } else if (etape === "numero") {
    contenu = (
      <>
        <Etape n={1} />
        <p className="text-lg font-black text-[#0B1E45]">Est-ce bien votre numéro Wave ?</p>
        <GrandNumero wave={wave} />
        {SOURCES[info?.source] && <p className="text-[11px] text-slate-500">{SOURCES[info.source]}</p>}
        <BoutonOui onClick={() => setEtape("deux")}>Oui, c'est mon numéro</BoutonOui>
        <BoutonNon onClick={corriger}><PenLine className="w-5 h-5" />Non, je corrige</BoutonNon>
      </>
    );
  } else if (etape === "corriger") {
    const ok = valable(saisie);
    contenu = (
      <>
        <Etape n={1} />
        <p className="text-lg font-black text-[#0B1E45]">Tapez votre numéro Wave</p>
        <p className="text-xs text-slate-500">Le numéro sur lequel vous recevez l'argent avec Wave : 10 chiffres, il commence par 0.</p>
        <input inputMode="numeric" autoFocus value={lisible(saisie)} onChange={(e) => setSaisie(chiffres(e.target.value).slice(0, 10))} placeholder="07 00 00 00 00"
          className="w-full text-center font-chiffres tabular-nums text-3xl font-black tracking-wide px-3 py-3 rounded-2xl border-2 border-slate-200 focus:outline-none focus:ring-2 focus:ring-ls-blue-300" />
        {saisie && !ok && <p className="text-xs font-bold text-red-600">10 chiffres, en commençant par 0.</p>}
        <BoutonOui disabled={!ok} onClick={() => { setWave(saisie); setEtape("deux"); }}>Continuer</BoutonOui>
        {valable(info?.wave) && <BoutonNon onClick={() => { setWave(chiffres(info.wave)); setEtape("numero"); }}>Retour</BoutonNon>}
      </>
    );
  } else if (etape === "deux") {
    contenu = (
      <>
        <Etape n={2} />
        <p className="text-lg font-black text-[#0B1E45]">Confirmez-vous bien que c'est votre numéro Wave ?</p>
        <GrandNumero wave={wave} />
        <p className="text-xs text-slate-500">Vos rations et vos paiements seront envoyés sur ce numéro.</p>
        <BoutonOui onClick={() => setEtape("trois")}>Oui, je confirme</BoutonOui>
        <BoutonNon onClick={corriger}><XCircle className="w-5 h-5" />Non, je corrige</BoutonNon>
      </>
    );
  } else if (etape === "trois") {
    contenu = (
      <>
        <Etape n={3} />
        <p className="text-lg font-black text-[#0B1E45]">Êtes-vous bien sûr(e) que c'est votre numéro de téléphone Wave ?</p>
        <GrandNumero wave={wave} />
        <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-sm font-bold text-red-800 flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />Après cette confirmation, vous ne pourrez plus changer ce numéro.</div>
        <BoutonOui disabled={envoi} onClick={confirmerDefinitivement}>{envoi ? "Enregistrement…" : "Oui, j'en suis sûr(e)"}</BoutonOui>
        <BoutonNon onClick={corriger}><XCircle className="w-5 h-5" />Non, je corrige</BoutonNon>
      </>
    );
  } else {
    contenu = (
      <>
        <p className="text-lg font-black text-emerald-700 flex items-center gap-2"><ShieldCheck className="w-6 h-6" />Numéro Wave confirmé</p>
        <GrandNumero wave={wave} />
        <p className="text-sm text-slate-600">Vos rations et vos paiements seront envoyés sur ce numéro. Merci !</p>
        <BoutonOui onClick={onFini}>Continuer</BoutonOui>
      </>
    );
  }

  return (
    <FondPhoto>
      <div className="w-full max-w-md rounded-3xl bg-white/95 shadow-2xl p-5 space-y-4">
        <div>
          <p className="text-xs font-black text-ls-orange-600">Bonjour {prenom(session?.nom)}</p>
          <h1 className="text-2xl font-black text-[#0B1E45] leading-tight">Votre numéro Wave</h1>
        </div>
        {erreur && <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-800">{erreur}</div>}
        {contenu}
        {info && !info.confirme && info.enListe && etape !== "fini" && (
          <button onClick={plusTard} className="w-full text-xs font-bold text-slate-500 flex items-center justify-center gap-1.5"><Clock className="w-3.5 h-3.5" />Plus tard (je confirmerai aujourd'hui)</button>
        )}
        {erreur && !info && <BoutonNon onClick={plusTard}><Clock className="w-5 h-5" />Plus tard</BoutonNon>}
        {onDeconnexion && <button onClick={onDeconnexion} className="w-full text-xs font-bold text-slate-500 flex items-center justify-center gap-1.5"><LogOut className="w-3.5 h-3.5" />Ce n'est pas moi : se déconnecter</button>}
      </div>
    </FondPhoto>
  );
}
