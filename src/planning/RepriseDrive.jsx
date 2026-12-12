// =============================================================
// Reprise des plannings superviseur du Drive (Mme SOULAMA, 12/12/2026) — Direction et support. Le fichier de reprise
// (.json, préparé à partir des classeurs du Drive) est lu sur le téléphone puis envoyé au serveur : d'abord un aperçu
// (rien n'est écrit), puis l'import. Aucun nom de personne n'est dans le code de l'application.
// =============================================================
import React, { useState } from "react";
import { FileUp, CalendarCheck, UserPlus, Truck, MapPin, Link2, AlertTriangle, CheckCircle2 } from "lucide-react";
import { Fenetre } from "../caisse/ui";
import Tableau from "../Tableau";
import { messageErreur } from "../session";
import { commandePlanning } from "./planning-service";

const jour = (d) => (d ? d.split("-").reverse().join("/") : "—");

function Chiffre({ Icone, valeur, libelle, teinte }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-3 flex flex-col items-center text-center">
      <span className={`w-9 h-9 rounded-xl flex items-center justify-center mb-1 ${teinte}`}><Icone className="w-5 h-5" /></span>
      <span className="text-xl font-black text-ls-blue-900 font-chiffres tabular-nums">{valeur}</span>
      <span className="text-[11px] font-bold text-slate-600 leading-tight">{libelle}</span>
    </div>
  );
}

function CompteRendu({ r }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Chiffre Icone={CalendarCheck} valeur={r.cases} libelle="Jours mis à jour" teinte="bg-emerald-100 text-emerald-700" />
        <Chiffre Icone={UserPlus} valeur={r.inscrits.length} libelle="Inscrits d'office" teinte="bg-ls-orange-100 text-ls-orange-600" />
        <Chiffre Icone={Truck} valeur={r.affectations.posees.length} libelle="Sites mis à jour" teinte="bg-ls-blue-100 text-ls-blue-700" />
        <Chiffre Icone={CheckCircle2} valeur={r.affectations.gardees} libelle="Déjà au bon site" teinte="bg-slate-100 text-slate-600" />
      </div>
      {r.fichiers?.length > 0 && (
        <div className="rounded-2xl border border-slate-200 p-2.5 text-xs text-slate-700">
          <b className="text-ls-blue-900">Plannings lus</b>
          <ul className="mt-1 space-y-0.5">{r.fichiers.map((f) => <li key={f.fichier} className="mot-entier"><MapPin className="inline w-3 h-3 mr-1 text-ls-blue-600" />{f.site} : {jour(f.du)} → {jour(f.au)} ({f.jours} j)</li>)}</ul>
        </div>
      )}
      {r.sitesAjoutes.length > 0 && <div className="rounded-2xl border-l-4 border-ls-blue-500 bg-ls-blue-50 p-2.5 text-xs"><b>Site(s) ajouté(s) à la liste :</b> {r.sitesAjoutes.join(", ")}</div>}
      {r.affectations.posees.length > 0 && (
        <div>
          <div className="text-xs font-black text-ls-blue-900 mb-1">Site actuel d'après le dernier jour relevé</div>
          <Tableau lignes={r.affectations.posees} cle={(x) => `${x.type}${x.nom}`} largeurMin={300}
            colonnes={[
              { titre: "Camion, engin ou personne", rendu: (x) => <span className="mot-entier"><b>{x.nom}</b></span> },
              { titre: "Avant", rendu: (x) => x.avant || "—" },
              { titre: "Maintenant", rendu: (x) => <b>{x.site}</b> },
              { titre: "Relevé le", rendu: (x) => jour(x.date) },
            ]} />
        </div>
      )}
      {r.affectations.ignorees.length > 0 && (
        <div className="rounded-2xl border-l-4 border-amber-400 bg-amber-50 p-2.5 text-xs">
          <b>Gardés tels quels (information plus récente dans l'application)</b>
          <ul className="mt-1">{r.affectations.ignorees.map((x) => <li key={x.nom} className="mot-entier">{x.nom} : {x.raison}</li>)}</ul>
        </div>
      )}
      {r.inscrits.length > 0 && (
        <div className="rounded-2xl border border-slate-200 p-2.5 text-xs">
          <b className="text-ls-blue-900">Inscrits d'office au planning</b> (inconnus du planning : à vérifier par la RH)
          <ul className="mt-1">{r.inscrits.map((x) => <li key={x.nom} className="mot-entier">{x.nom} · {x.poste} · {x.site}</li>)}</ul>
        </div>
      )}
      {r.rapprochements.length > 0 && (
        <div className="rounded-2xl border border-slate-200 p-2.5 text-xs">
          <b className="text-ls-blue-900"><Link2 className="inline w-3.5 h-3.5 mr-1" />Noms du Drive rattachés à une personne de l'application</b>
          <ul className="mt-1">{r.rapprochements.map((x) => <li key={x.drive} className="mot-entier">{x.drive} → <b>{x.nom}</b>{x.via === "proche" ? " (orthographe proche)" : ""}</li>)}</ul>
        </div>
      )}
      {r.aVerifier?.length > 0 && (
        <div className="rounded-2xl border-l-4 border-amber-400 bg-amber-50 p-2.5 text-xs">
          <b>Noms à vérifier par la RH</b> (proches d'une personne connue : rien n'est écrit pour eux, pour éviter un doublon)
          <ul className="mt-1">{r.aVerifier.map((x) => <li key={x.drive} className="mot-entier">{x.drive} : peut-être {x.proches.join(" ou ")}</li>)}</ul>
        </div>
      )}
      {(r.ignores.length > 0 || r.retires.length > 0) && (
        <div className="rounded-2xl border-l-4 border-red-400 bg-red-50 p-2.5 text-xs">
          <b><AlertTriangle className="inline w-3.5 h-3.5 mr-1" />Laissés de côté</b>
          {r.ignores.length > 0 && <div className="mt-1 mot-entier">Nom incomplet (un seul mot) : {r.ignores.join(", ")}</div>}
          {r.retires.length > 0 && <div className="mt-1 mot-entier">Retiré(e)s du planning par la RH : {r.retires.join(", ")}</div>}
        </div>
      )}
    </div>
  );
}

export default function FenetreRepriseDrive({ onToast, onClose }) {
  const [reprise, setReprise] = useState(null);
  const [nomFichier, setNomFichier] = useState("");
  const [apercu, setApercu] = useState(null);
  const [resultat, setResultat] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");

  const lire = async (f) => {
    setErreur(""); setApercu(null); setResultat(null);
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      setReprise(d); setNomFichier(f.name); setEnvoi(true);
      setApercu(await commandePlanning("importerPlanningsDrive", { reprise: d, mode: "apercu" }));
    } catch (e) { setErreur(e instanceof SyntaxError ? "Ce fichier n'est pas un fichier de reprise (.json)." : messageErreur(e)); }
    setEnvoi(false);
  };
  const importer = async () => {
    setEnvoi(true); setErreur("");
    try {
      const r = await commandePlanning("importerPlanningsDrive", { reprise, mode: "importer" });
      setResultat(r); onToast(`✅ Reprise du Drive : ${r.cases} jour(s), ${r.affectations.posees.length} site(s) mis à jour`);
    } catch (e) { setErreur(messageErreur(e)); }
    setEnvoi(false);
  };

  return (
    <Fenetre titre="Reprise des plannings du Drive" sous="Les plannings superviseur décrivent ce qui s'est passé sur site" Icone={FileUp} onClose={onClose}>
      <div className="rounded-2xl border-l-4 border-ls-blue-500 bg-ls-blue-50 p-3 text-xs text-ls-blue-900 space-y-1">
        <p>Pour chaque jour relevé dans un planning superviseur du Drive : la case du planning prend ce qui s'est passé sur site (ce que la RH avait prévu reste visible) ; le pointage ne la remplace plus.</p>
        <p>Le dernier jour relevé donne le site actuel de chaque camion, engin et personne (Opérations, Maintenance, Flotte). Les autres jours restent ceux de la RH.</p>
      </div>
      {!resultat && (
        <label className="block rounded-2xl border-2 border-dashed border-ls-blue-300 bg-white p-4 text-center cursor-pointer">
          <FileUp className="w-7 h-7 mx-auto text-ls-blue-600" />
          <span className="block text-sm font-bold text-ls-blue-900 mt-1">{nomFichier || "Choisir le fichier de reprise (.json)"}</span>
          <input type="file" accept=".json,application/json" className="hidden" onChange={(e) => lire(e.target.files?.[0])} />
        </label>
      )}
      {envoi && <div className="text-sm text-slate-600 text-center">Calcul en cours…</div>}
      {erreur && <div className="rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm p-2.5">{erreur}</div>}
      {apercu && !resultat && (
        <>
          <div className="text-xs font-bold text-slate-500">Aperçu : rien n'est encore enregistré</div>
          <CompteRendu r={apercu} />
          <button disabled={envoi} onClick={importer} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">Importer dans le planning et les sites</button>
        </>
      )}
      {resultat && (
        <>
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm p-2.5 font-bold">Reprise enregistrée.</div>
          <CompteRendu r={resultat} />
          <button onClick={onClose} className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black text-sm">Fermer</button>
        </>
      )}
    </Fenetre>
  );
}
