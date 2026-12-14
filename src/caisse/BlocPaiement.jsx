// =============================================================
// Bloc de paiement (Mme SOULAMA, 14/12/2026) : les demandes validées à payer, assemblées en un seul tableau avec
// l'intitulé, le bénéficiaire et le numéro Wave de chaque envoi, pour faciliter le travail de la caisse.
// Copier (tableur, message), CSV (Excel), PDF. Rien n'est payé d'ici : chaque demande se marque payée dans sa fiche,
// avec le code personnel, comme avant. Logique : functions/shared/caisse/bloc-paiement.js.
// =============================================================
import React, { useMemo, useState } from "react";
import { Layers, Copy, Download, CheckSquare, Square, AlertTriangle, Users, Wallet, Receipt, Info } from "lucide-react";
import Select from "../Select";
import Tableau from "../Tableau";
import { EnTetePage, BoutonRetour, Bandeau, ChiffreBandeau } from "../habillage";
import { Carte, telechargerCsv, BoutonPdf, EtiquetteEtatDouce } from "./ui";
import { formatF, formatDate } from "../../functions/shared/caisse/index.js";
import { blocPaiement, lignesPaiement, regrouperParNumero, totauxBloc, texteBloc, COLONNES_BLOC, ligneBloc } from "../../functions/shared/caisse/bloc-paiement.js";
import { exporterBlocPaiement } from "./pdf";
import IconeWave from "../IconeWave";

const TOUS = "";
const estWave = (m) => /mobile|wave/i.test(String(m || ""));

export default function BlocPaiement({ toutes, utilisateur, onOuvrir, onRetour, onToast }) {
  const tout = useMemo(() => blocPaiement(toutes || []), [toutes]);
  const [mode, setMode] = useState("wave");
  const [site, setSite] = useState(TOUS);
  const [exclus, setExclus] = useState(() => new Set());
  const [regroupe, setRegroupe] = useState(false);

  const modes = useMemo(() => [...new Set(tout.demandes.map((d) => d.mode).filter(Boolean))].sort(), [tout.demandes]);
  const sites = useMemo(() => [...new Set(tout.demandes.flatMap((d) => String(d.site || "").split(",").map((s) => s.trim())).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [tout.demandes]);
  const visibles = tout.demandes.filter((d) => (mode === "wave" ? estWave(d.mode) : mode === TOUS || d.mode === mode)
    && (site === TOUS || String(d.site || "").split(",").map((s) => s.trim()).includes(site)));
  const choisies = visibles.filter((d) => !exclus.has(d.id));
  const bloc = useMemo(() => blocPaiement(choisies), [choisies.map((d) => d.id).join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  const lignes = regroupe ? regrouperParNumero(bloc.lignes) : bloc.lignes;
  const totaux = totauxBloc(lignes, bloc.frais);
  const basculer = (id) => setExclus((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toutCocher = (oui) => setExclus(oui ? new Set() : new Set(visibles.map((d) => d.id)));
  const filtres = [mode === "wave" ? "Wave" : mode || "Tous les modes", site || "Tous les sites"].join(" · ");

  const copier = async () => {
    try { await navigator.clipboard.writeText(texteBloc(lignes)); onToast?.(`Bloc copié : ${lignes.length} envoi(s), à coller dans un tableur ou un message`); }
    catch { onToast?.("Copie impossible sur ce téléphone : utilisez « Télécharger (Excel) ».", "err"); }
  };

  return (
    <div className="space-y-4">
      <BoutonRetour onClick={onRetour}>Demandes</BoutonRetour>
      <EnTetePage Icone={Layers} titre="Bloc de paiement" sousTitre="Les demandes validées à payer, en un seul tableau : intitulés et numéros Wave" />

      <Bandeau>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <ChiffreBandeau libelle="Demandes" valeur={bloc.demandes.length} sous={`sur ${visibles.length} à payer`} />
          <ChiffreBandeau libelle="Envois" valeur={totaux.lignes} sous={regroupe ? "un par numéro" : "un par personne"} />
          <ChiffreBandeau libelle="À envoyer" valeur={formatF(totaux.montant)} accent />
          <ChiffreBandeau libelle="Total caisse" valeur={formatF(totaux.total)} sous={totaux.frais ? `dont frais ${formatF(totaux.frais)}` : "sans frais"} />
        </div>
      </Bandeau>

      <Carte titre="Ce que contient le bloc" Icone={Wallet}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Select value={mode} onChange={(e) => setMode(e.target.value)} className="w-full" aria-label="Mode de paiement" icone={Wallet}>
            <option value="wave">Wave (mobile money)</option>
            <option value={TOUS}>Tous les modes</option>
            {modes.filter((m) => !estWave(m)).map((m) => <option key={m} value={m}>{m}</option>)}
          </Select>
          <Select value={site} onChange={(e) => setSite(e.target.value)} className="w-full" aria-label="Site">
            <option value={TOUS}>Tous les sites</option>
            {sites.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        </div>
        <label className={`flex items-start gap-3 rounded-2xl border-2 p-3 cursor-pointer ${regroupe ? "border-emerald-400 bg-emerald-50" : "border-slate-200 bg-white"}`}>
          <input type="checkbox" checked={regroupe} onChange={(e) => setRegroupe(e.target.checked)} className="mt-0.5 w-5 h-5" />
          <span className="text-sm">
            <b className="text-[#0B1E45]">Un seul envoi par numéro Wave</b>
            <span className="block text-xs text-slate-600">Une personne présente dans plusieurs demandes reçoit un seul transfert, avec la somme des montants.</span>
          </span>
        </label>
        {visibles.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#0B1E45]">{choisies.length} demande(s) cochée(s) sur {visibles.length}</span>
              <span className="flex gap-1.5">
                <button onClick={() => toutCocher(true)} className="px-3 py-1.5 rounded-full bg-ls-blue-50 text-ls-blue-800 text-xs font-bold">Tout cocher</button>
                <button onClick={() => toutCocher(false)} className="px-3 py-1.5 rounded-full bg-slate-100 text-slate-700 text-xs font-bold">Tout décocher</button>
              </span>
            </div>
            <ul className="space-y-1.5 max-h-72 overflow-auto pr-1">
              {visibles.map((d) => {
                const coche = !exclus.has(d.id);
                const n = lignesPaiement(d).length;
                return (
                  <li key={d.id} className={`flex items-center gap-2 rounded-2xl border p-2 ${coche ? "border-ls-blue-200 bg-white" : "border-slate-200 bg-slate-50 opacity-70"}`}>
                    <button onClick={() => basculer(d.id)} aria-label={coche ? `Retirer ${d.num} du bloc` : `Ajouter ${d.num} au bloc`} className="shrink-0 text-ls-blue-700">
                      {coche ? <CheckSquare className="w-5 h-5" /> : <Square className="w-5 h-5" />}
                    </button>
                    <button onClick={() => onOuvrir(d.id)} className="min-w-0 flex-1 text-left">
                      <span className="block text-sm font-black text-[#0B1E45] mot-entier">{d.num} · {d.typeNom || d.type}</span>
                      <span className="block text-xs text-slate-600 mot-entier">{[d.site, formatDate(d.date), `${n} envoi(s)`, d.mode].filter(Boolean).join(" · ")}</span>
                    </button>
                    <span className="shrink-0 text-right">
                      <span className="block font-chiffres text-sm font-extrabold text-[#0B1E45]">{formatF(d.total)}</span>
                      <EtiquetteEtatDouce d={d} complet={false} />
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </Carte>

      {totaux.sansNumero > 0 && (
        <p className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-5 h-5 shrink-0" /><span><b>{totaux.sansNumero} envoi(s) Wave sans numéro</b> : ouvrez la demande pour le compléter avant de payer.</span>
        </p>
      )}
      {totaux.nomsDifferents > 0 && (
        <p className="rounded-2xl border border-red-300 bg-red-50 p-3 text-sm text-red-900 flex items-start gap-2">
          <Users className="w-5 h-5 shrink-0" /><span><b>{totaux.nomsDifferents} numéro(s) Wave donné(s) à plusieurs noms</b> : vérifiez avant d'envoyer (lignes en rouge).</span>
        </p>
      )}

      <Carte titre={`Envois (${lignes.length})`} Icone={Receipt}>
        {/* Téléphone : une carte par envoi (nom, numéro Wave et montant toujours visibles) ; ordinateur : le tableau */}
        <ul className="sm:hidden space-y-2">
          {!lignes.length && <li className="rounded-2xl border-2 border-dashed border-slate-200 p-5 text-center text-sm text-slate-500">Aucune demande validée à payer pour ces choix.</li>}
          {lignes.map((l) => {
            const manque = estWave(l.mode) && !l.wave;
            return (
              <li key={l.cle}>
                <button onClick={() => (regroupe ? null : onOuvrir(l.id))}
                  className={`w-full text-left rounded-2xl border p-3 space-y-1 shadow-sm ${l.nomsDifferents ? "border-red-300 bg-red-50" : manque ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white"}`}>
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-black text-[#0B1E45] mot-entier">{l.nom || "—"}</span>
                    <span className="font-chiffres font-extrabold text-[#0B1E45] whitespace-nowrap">{formatF(l.montant)}</span>
                  </span>
                  <span className="flex items-center gap-1.5 text-sm">
                    <IconeWave className="w-4 h-4 text-sky-600 shrink-0" />
                    {l.wave ? <span className="font-mono font-bold text-ls-blue-800">{l.wave}</span> : manque ? <span className="text-amber-700 font-bold">N° Wave à compléter</span> : <span className="text-slate-500">{l.mode || "—"}</span>}
                  </span>
                  <span className="block text-xs text-slate-600 mot-entier">{l.intitule}</span>
                  <span className="block text-[11px] font-mono text-slate-500 whitespace-nowrap">{l.num}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="hidden sm:block">
        <Tableau lignes={lignes} cle={(l) => l.cle} vide="Aucune demande validée à payer pour ces choix." largeurMin={600}
          classeLigne={(l) => (l.nomsDifferents ? "!bg-red-50" : (estWave(l.mode) && !l.wave) ? "!bg-amber-50" : "")}
          onLigne={(l) => (regroupe ? null : onOuvrir(l.id))}
          colonnes={[
            { titre: "N° demande", rendu: (l) => <span className="font-mono text-xs whitespace-nowrap">{l.num}</span> },
            { titre: "Intitulé", rendu: (l) => <span className="mot-entier">{l.intitule}</span> },
            { titre: "Bénéficiaire", rendu: (l) => <span className="font-bold mot-entier">{l.nom || "—"}</span> },
            { titre: "N° Wave", rendu: (l) => (l.wave ? <span className="font-mono whitespace-nowrap">{l.wave}</span> : estWave(l.mode) ? <span className="text-amber-700 font-bold">à compléter</span> : "—") },
            { titre: "Montant", classe: "text-right whitespace-nowrap", rendu: (l) => formatF(l.montant) },
          ]} />
        </div>
        {lignes.length > 0 && (
          <div className="rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-sm font-bold">Montant à envoyer{totaux.frais ? ` (+ ${formatF(totaux.frais)} de frais)` : ""}</span>
            <span className="font-chiffres text-lg font-black whitespace-nowrap">{formatF(totaux.montant)}</span>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button disabled={!lignes.length} onClick={copier} className="flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 hover:from-ls-blue-800 text-white text-sm font-black disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none"><Copy className="w-4 h-4" /> Copier le bloc</button>
          <button disabled={!lignes.length} onClick={() => telechargerCsv(`Bloc_paiement_${new Date().toISOString().slice(0, 10)}.csv`, [COLONNES_BLOC, ...lignes.map(ligneBloc)])}
            className="flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700 text-white text-sm font-black disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none"><Download className="w-4 h-4" /> Télécharger (Excel)</button>
          <BoutonPdf disabled={!lignes.length} onToast={onToast} onExporter={() => exporterBlocPaiement(lignes, { totaux, regroupe, filtres, auteur: utilisateur?.nom })} />
        </div>
        <p className="text-xs text-slate-600 flex items-start gap-1.5"><Info className="w-4 h-4 shrink-0 text-ls-blue-600" />
          Le bloc sert à préparer les envois. Après chaque envoi, ouvrez la demande et marquez-la payée (avec votre code personnel) : rien n'est payé automatiquement.</p>
      </Carte>
    </div>
  );
}
