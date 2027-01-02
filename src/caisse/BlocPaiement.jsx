// =============================================================
// Bloc de paiement (Mme SOULAMA, 14/12/2026) : les demandes validées à payer, assemblées en un seul tableau avec
// l'intitulé, le bénéficiaire et le numéro Wave de chaque envoi, pour faciliter le travail de la caisse.
// Copier (tableur, message), CSV (Excel), PDF. Un bloc = un type de paiement (Wave, espèces, chèque…) ; la caisse
// habilitée le paie en une fois avec son code personnel (n° BP-AAMM-NNN, 14/12/2026). Logique :
// functions/shared/caisse/bloc-paiement.js ; serveur : payerBlocDemandes, listerBlocsPaiement (caisse.js).
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { Layers, Copy, Download, CheckSquare, Square, AlertTriangle, Users, Wallet, Receipt, Info, Banknote, FileText, ArrowLeftRight, CircleDollarSign, CheckCircle2, History, ChevronDown, ChevronUp, Camera, Paperclip, Upload, X, Ban } from "lucide-react";
import Select from "../Select";
import ListeCoches from "../ListeCoches";
import Tableau from "../Tableau";
import { EnTetePage, BoutonRetour, Bandeau, ChiffreBandeau } from "../habillage";
import { useDetail } from "../DetailChiffre";
import { Carte, telechargerCsv, BoutonPdf, EtiquetteEtatDouce, Fenetre, Champ, classeChamp } from "./ui";
import { ChampCode } from "./CodeCaisse";
import { payeurDirection } from "../../functions/shared/caisse/permissions.js";
import { commandeCaisse, envoyerJustificatifPaiement } from "./caisse-service";
import { formatF, formatDate } from "../../functions/shared/caisse/index.js";
import { wavesNonConfirmesAuPaiement } from "../../functions/shared/caisse/waves.js";
import { BoutonConfirmerALaPlace } from "../wave/ConfirmerALaPlace";
import { blocPaiement, lignesPaiement, regrouperParNumero, totauxBloc, texteBloc, COLONNES_BLOC, ligneBloc, blocsParType, typePaiement, libelleType, MAX_BLOC, sortieDemande, fichierWave } from "../../functions/shared/caisse/bloc-paiement.js";
import { sansJustificatif } from "../../functions/shared/caisse/permissions.js";
import { exporterBlocPaiement } from "./pdf";
import { telechargerXlsx } from "../xlsx";
import IconeWave from "../IconeWave";

const TOUS = "";
const estWave = (m) => /mobile|wave/i.test(String(m || ""));
const ICONES_TYPE = { wave: IconeWave, especes: Banknote, cheque: FileText, virement: ArrowLeftRight };
const COULEURS_TYPE = { wave: "from-sky-500 to-sky-400", especes: "from-emerald-600 to-emerald-500", cheque: "from-purple-700 to-purple-500", virement: "from-ls-blue-700 to-ls-blue-500" };
const siteDans = (d, site) => site === TOUS || String(d.site || "").split(",").map((x) => x.trim()).includes(site);
// v640 : nature de la demande (ration, transport, carburant…), pour ne voir que les types choisis
const cleNature = (d) => String(d.type || d.typeNom || "autre");
const libelleNature = (d) => String(d.typeNom || d.type || "Autre");
const dateHeure = (t) => (t ? new Date(t).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");

export default function BlocPaiement({ toutes, utilisateur, personnelWave = null, typeDepart = "wave", onOuvrir, onRetour, onToast }) {
  const tout = useMemo(() => blocPaiement(toutes || []), [toutes]);
  const [type, setType] = useState(typeDepart || "wave");
  useEffect(() => { if (typeDepart) setType(typeDepart); }, [typeDepart]);
  const [site, setSite] = useState(TOUS);
  const [natures, setNatures] = useState([]); // vide = tous les types de paiement
  const [exclus, setExclus] = useState(() => new Set());
  const [regroupe, setRegroupe] = useState(false);
  const [payer, setPayer] = useState(false);
  const [resultat, setResultat] = useState(null);
  const [blocs, setBlocs] = useState(null);
  const chargerBlocs = () => commandeCaisse("listerBlocsPaiement", {}).then((r) => setBlocs(r.blocs || [])).catch(() => setBlocs([]));
  useEffect(() => { chargerBlocs(); }, []);

  const sites = useMemo(() => [...new Set(tout.demandes.flatMap((d) => String(d.site || "").split(",").map((s) => s.trim())).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [tout.demandes]);
  // Types de paiement (natures) présents sur le site choisi, avec leur nombre
  const optionsNatures = useMemo(() => {
    const m = new Map();
    for (const d of tout.demandes.filter((x) => siteDans(x, site))) {
      const k = cleNature(d); const o = m.get(k) || { valeur: k, nom: libelleNature(d), n: 0 }; o.n += 1; m.set(k, o);
    }
    return [...m.values()].sort((a, b) => a.nom.localeCompare(b.nom, "fr")).map((o) => ({ valeur: o.valeur, libelle: `${o.nom} (${o.n})` }));
  }, [tout.demandes, site]);
  const naturesActives = natures.filter((k) => optionsNatures.some((o) => o.valeur === k));
  const natureDans = (d) => !naturesActives.length || naturesActives.includes(cleNature(d));
  // Un bloc par type de paiement (sur le site et les natures choisis)
  const types = blocsParType(tout.demandes.filter((d) => siteDans(d, site) && natureDans(d)));
  const typeActif = types.some((t) => t.type === type) ? type : (types[0]?.type || type);
  const visibles = tout.demandes.filter((d) => typePaiement(d.mode) === typeActif && siteDans(d, site) && natureDans(d));
  // v647 : une demande Wave dont une personne n'a pas confirmé son numéro ne peut pas entrer dans le bloc
  const bloquees = useMemo(() => {
    const m = new Map();
    if (typeActif !== "wave" || !personnelWave) return m;
    for (const d of visibles) { const x = wavesNonConfirmesAuPaiement(d, personnelWave); if (x.length) m.set(d.id, x); }
    return m;
  }, [visibles.map((d) => d.id).join("|"), typeActif, personnelWave]); // eslint-disable-line react-hooks/exhaustive-deps
  const choisies = visibles.filter((d) => !exclus.has(d.id) && !bloquees.has(d.id));
  // v642 : bloc fait seulement de rations, transport du personnel… : ni reçu ni justificatif à joindre
  const sansPiece = choisies.length > 0 && choisies.every((d) => sansJustificatif(d));
  const bloc = useMemo(() => blocPaiement(choisies), [choisies.map((d) => d.id).join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  const lignes = regroupe ? regrouperParNumero(bloc.lignes) : bloc.lignes;
  const totaux = totauxBloc(lignes, bloc.frais);
  const dt = useDetail();
  const voirEnvois = (titre) => dt.ouvrir({ titre, vide: "Aucun envoi.", lignes: lignes.map((l) => ({ cle: l.cle, titre: l.nom || "Sans nom", groupe: regroupe ? undefined : l.num || undefined,
    sous: [l.intitule, l.wave ? `Wave ${l.wave}` : "Sans numéro Wave"].filter(Boolean).join(" · "), valeur: formatF(l.montant), alerte: !l.wave && typeActif === "wave", onClick: regroupe ? undefined : () => onOuvrir(l.id) })) });
  const basculer = (id) => setExclus((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toutCocher = (oui) => setExclus(oui ? new Set() : new Set(visibles.map((d) => d.id)));
  const nomsBloques = [...new Set([...bloquees.values()].flat().map((x) => x.nom))];
  const nomsNatures = naturesActives.map((k) => (optionsNatures.find((o) => o.valeur === k)?.libelle || k).replace(/ \(\d+\)$/, ""));
  const filtres = [libelleType(typeActif), site || "Tous les sites", nomsNatures.length ? nomsNatures.join(", ") : ""].filter(Boolean).join(" · ");

  const [fichierFait, setFichierFait] = useState(false);
  const peutPayerBloc = !!(utilisateur?.payeur || payeurDirection(utilisateur));
  const fichierWaveDuBloc = () => {
    const f = fichierWave(lignes);
    if (!f.envois) { onToast?.("Aucun envoi avec un numéro Wave valable dans ce bloc.", "err"); return; }
    const jour = new Date().toISOString().slice(0, 10);
    setFichierFait(true);
    telechargerXlsx(`Wave_paiement_groupe_${jour}${site ? `_${site.replace(/[^A-Za-z0-9]+/g, "_")}` : ""}.xlsx`, f.lignes, { feuille: "Paiements Wave" });
    onToast?.(f.ignores.length
      ? `Fichier Wave : ${f.envois} envoi(s). ${f.ignores.length} sans numéro Wave valable, non mis dans le fichier.`
      : `Fichier Wave : ${f.envois} envoi(s), ${formatF(f.montant)}`, f.ignores.length ? "err" : "ok");
  };

  const copier = async () => {
    try { await navigator.clipboard.writeText(texteBloc(lignes)); onToast?.(`Bloc copié : ${lignes.length} envoi(s), à coller dans un tableur ou un message`); }
    catch { onToast?.("Copie impossible sur ce téléphone : utilisez « Télécharger (Excel) ».", "err"); }
  };

  return (
    <div className="space-y-4">
      {dt.fenetre}
      <BoutonRetour onClick={onRetour}>Demandes</BoutonRetour>
      <EnTetePage Icone={Layers} titre="Bloc de paiement" sousTitre="Demandes entièrement validées (validation finale comprise), un bloc par type de paiement" />

      <Bandeau>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <ChiffreBandeau libelle="Demandes" valeur={bloc.demandes.length} sous={`sur ${visibles.length} à payer`} onClick={() => dt.ouvrir({ titre: "Demandes du bloc", vide: "Aucune demande.", lignes: bloc.demandes.map((d) => ({ cle: d.id, titre: `${d.num || "Demande"} · ${d.typeNom || d.type || ""}`, sous: [d.site, d.benef].filter(Boolean).join(" · "), valeur: formatF(d.total ?? d.montant ?? 0), onClick: () => onOuvrir(d.id) })) })} />
          <ChiffreBandeau libelle="Envois" valeur={totaux.lignes} sous={regroupe ? "un par numéro" : "un par personne"} onClick={() => voirEnvois("Envois du bloc")} />
          <ChiffreBandeau libelle="À envoyer" valeur={formatF(totaux.montant)} accent onClick={() => voirEnvois("Montants à envoyer")} />
          <ChiffreBandeau libelle="Total caisse" valeur={formatF(totaux.total)} sous={totaux.frais ? `dont frais ${formatF(totaux.frais)}` : "sans frais"} onClick={() => voirEnvois("Total caisse : envois du bloc")} />
        </div>
      </Bandeau>

      <Carte titre="Blocs par type de paiement" Icone={Wallet}>
        <Select value={site} onChange={(e) => { setSite(e.target.value); setExclus(new Set()); }} className="w-full" aria-label="Site">
          <option value={TOUS}>Tous les sites</option>
          {sites.map((x) => <option key={x} value={x}>{x}</option>)}
        </Select>
        <ListeCoches options={optionsNatures} valeurs={naturesActives} onChange={(v) => { setNatures(v); setExclus(new Set()); setFichierFait(false); }}
          vide="Tous les types de paiement" unite="type(s) de paiement choisi(s)" titre="Types de paiement" rechercheTexte="Rechercher (ration, transport…)" className={classeChamp} />
        {naturesActives.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {naturesActives.map((k, i) => (
              <button key={k} type="button" onClick={() => { setNatures(naturesActives.filter((x) => x !== k)); setExclus(new Set()); setFichierFait(false); }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-50 border border-sky-200 text-xs font-bold text-sky-800">{nomsNatures[i]} <X className="w-3 h-3" /></button>
            ))}
            <button type="button" onClick={() => { setNatures([]); setExclus(new Set()); setFichierFait(false); }} className="text-xs font-bold text-slate-600 underline">Tout afficher</button>
          </div>
        )}
        <p className="text-xs text-slate-600 flex items-start gap-1.5"><CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          Seules les demandes dont toutes les validations sont faites, validation finale comprise, entrent dans un bloc. Une demande encore dans le circuit n'y apparaît pas.</p>
        {!types.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 p-5 text-center text-sm text-slate-500">Aucune demande entièrement validée à payer.</p>}
        <div className="grid grid-cols-2 sm:grid-cols-4 auto-rows-fr gap-2">
          {types.map((t) => {
            const Ic = ICONES_TYPE[t.type] || CircleDollarSign;
            const actif = t.type === typeActif;
            return (
              <button key={t.type} onClick={() => { setType(t.type); setExclus(new Set()); }}
                className={`rounded-2xl p-3 text-center flex flex-col items-center justify-center gap-1 border-2 shadow-sm ${actif ? `bg-gradient-to-br ${COULEURS_TYPE[t.type] || "from-slate-600 to-slate-500"} text-white border-transparent` : "bg-white border-slate-200 text-[#0B1E45]"}`}>
                <Ic className="w-6 h-6" />
                <span className="text-sm font-black">{t.libelle}</span>
                <span className={`text-xs ${actif ? "text-white/90" : "text-slate-600"}`}>{t.demandes.length} demande(s)</span>
                <span className="font-chiffres text-sm font-extrabold whitespace-nowrap">{formatF(t.total)}</span>
              </button>
            );
          })}
        </div>
        {typeActif === "wave" && <label className={`flex items-start gap-3 rounded-2xl border-2 p-3 cursor-pointer ${regroupe ? "border-emerald-400 bg-emerald-50" : "border-slate-200 bg-white"}`}>
          <input type="checkbox" checked={regroupe} onChange={(e) => setRegroupe(e.target.checked)} className="mt-0.5 w-5 h-5" />
          <span className="text-sm">
            <b className="text-[#0B1E45]">Un seul envoi par numéro Wave</b>
            <span className="block text-xs text-slate-600">Une personne présente dans plusieurs demandes reçoit un seul transfert, avec la somme des montants.</span>
          </span>
        </label>}
        {visibles.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#0B1E45]">Bloc {libelleType(typeActif)} : {choisies.length} demande(s) cochée(s) sur {visibles.length}</span>
              <span className="flex gap-1.5">
                <button onClick={() => toutCocher(true)} className="px-3 py-1.5 rounded-full bg-ls-blue-50 text-ls-blue-800 text-xs font-bold">Tout cocher</button>
                <button onClick={() => toutCocher(false)} className="px-3 py-1.5 rounded-full bg-slate-100 text-slate-700 text-xs font-bold">Tout décocher</button>
              </span>
            </div>
            <ul className="space-y-1.5 max-h-72 overflow-auto pr-1">
              {visibles.map((d) => {
                const bloque = bloquees.get(d.id);
                const coche = !exclus.has(d.id) && !bloque;
                const n = lignesPaiement(d).length;
                return (
                  <li key={d.id} className={`flex flex-wrap items-center gap-2 rounded-2xl border p-2 ${bloque ? "border-red-300 bg-red-50" : coche ? "border-ls-blue-200 bg-white" : "border-slate-200 bg-slate-50 opacity-70"}`}>
                    {bloque
                      ? <span className="shrink-0 text-red-600" title="Numéro Wave non confirmé"><Ban className="w-5 h-5" /></span>
                      : <button onClick={() => basculer(d.id)} aria-label={coche ? `Retirer ${d.num} du bloc` : `Ajouter ${d.num} au bloc`} className="shrink-0 text-ls-blue-700">
                        {coche ? <CheckSquare className="w-5 h-5" /> : <Square className="w-5 h-5" />}
                      </button>}
                    <button onClick={() => onOuvrir(d.id)} className="min-w-0 flex-1 text-left">
                      <span className="block text-sm font-black text-[#0B1E45] mot-entier">{d.num} · {d.typeNom || d.type}</span>
                      <span className="block text-xs text-slate-600 mot-entier">{[d.site, formatDate(d.date), `${n} envoi(s)`, d.mode].filter(Boolean).join(" · ")}</span>
                      {bloque && <span className="block text-xs font-bold text-red-700 mot-entier">Numéro Wave non confirmé : {bloque.map((x) => x.nom).join(", ")}</span>}
                    </button>
                    {bloque && bloque.some((x) => x.raison === "non_confirme") && (
                      <span className="basis-full flex flex-wrap gap-1.5 pl-7">
                        {bloque.filter((x) => x.raison === "non_confirme").map((x) => <BoutonConfirmerALaPlace key={x.nom} nom={x.nom} wave={x.wave} onToast={onToast} petit />)}
                      </span>
                    )}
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

      {bloquees.size > 0 && (
        <div className="rounded-2xl border-2 border-red-400 bg-red-50 p-3 text-sm text-red-900 flex items-start gap-2">
          <Ban className="w-5 h-5 shrink-0" />
          <span><b>{bloquees.size} demande(s) hors du bloc : numéro Wave non confirmé</b> ({nomsBloques.length} personne(s) : {nomsBloques.slice(0, 8).join(", ")}{nomsBloques.length > 8 ? "…" : ""}).
            <span className="block text-xs mt-0.5">Aucun paiement Wave sans numéro confirmé par la personne. Elle confirme son numéro dans l'application (Mon dossier administratif &gt; Mon numéro Wave) ; la demande revient alors dans le bloc.</span></span>
        </div>
      )}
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
        {typeActif === "wave" && (
          <div className="rounded-2xl border-2 border-sky-200 bg-sky-50/60 p-3 space-y-2">
            {/* v639 (Mme SOULAMA, 01/01/2027) : fichier Wave, paiement et justificatif du paiement de masse sur la même page
                v642 : rations, transport du personnel… seuls dans le bloc = aucun justificatif demandé */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button disabled={!lignes.length} onClick={fichierWaveDuBloc}
                style={lignes.length ? { background: "linear-gradient(90deg, #0369a1, #0ea5e9)" } : undefined}
                className="flex items-center justify-center gap-2 px-4 py-3.5 rounded-2xl bg-slate-300 text-white font-black shadow hover:brightness-110 disabled:shadow-none">
                <span className="w-6 h-6 rounded-full bg-white/25 grid place-items-center text-xs shrink-0">1</span><IconeWave className="w-5 h-5 shrink-0" /> Fichier Wave
              </button>
              {peutPayerBloc && (
                <button disabled={!choisies.length || choisies.length > MAX_BLOC} onClick={() => setPayer(true)}
                  className={`flex items-center justify-center gap-2 px-4 py-3.5 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none ${fichierFait ? "ring-4 ring-ls-orange-200 animate-pulse" : ""}`}>
                  <span className="w-6 h-6 rounded-full bg-white/25 grid place-items-center text-xs shrink-0">2</span><CheckCircle2 className="w-5 h-5 shrink-0" /> {sansPiece ? "Payer le bloc" : "Payer et joindre le justificatif"}
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-600">{sansPiece
              ? (fichierFait ? "Fichier téléchargé : faites l'envoi groupé dans Wave Business, puis touchez « Payer le bloc ». Rations et transport : aucun reçu ni justificatif à joindre."
                : peutPayerBloc ? "1. Téléchargez le fichier et importez-le dans Wave Business. 2. Après l'envoi, payez le bloc ici. Rations et transport : aucun reçu ni justificatif à joindre." : "Téléchargez le fichier et importez-le dans Wave Business.")
              : fichierFait
              ? "Fichier téléchargé : faites l'envoi groupé dans Wave Business, puis touchez « Payer et joindre le justificatif » avec le rapport ou le reçu Wave (PDF ou capture)."
              : peutPayerBloc ? "1. Téléchargez le fichier et importez-le dans Wave Business. 2. Après l'envoi, payez le bloc ici en joignant le justificatif du paiement de masse." : "Téléchargez le fichier et importez-le dans Wave Business."}</p>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button disabled={!lignes.length} onClick={copier} className="flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 hover:from-ls-blue-800 text-white text-sm font-black disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none"><Copy className="w-4 h-4" /> Copier le bloc</button>
          <button disabled={!lignes.length} onClick={() => telechargerCsv(`Bloc_paiement_${new Date().toISOString().slice(0, 10)}.csv`, [COLONNES_BLOC, ...lignes.map(ligneBloc)])}
            className="flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700 text-white text-sm font-black disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none"><Download className="w-4 h-4" /> Télécharger (Excel)</button>
          <BoutonPdf disabled={!lignes.length} onToast={onToast} onExporter={() => exporterBlocPaiement(lignes, { totaux, regroupe, filtres, auteur: utilisateur?.nom })} />
        </div>
        {(utilisateur?.payeur || payeurDirection(utilisateur)) ? (
          <>
            {typeActif !== "wave" && <button disabled={!choisies.length || choisies.length > MAX_BLOC} onClick={() => setPayer(true)}
              className="w-full flex items-center justify-center gap-2 px-4 py-3.5 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 hover:from-ls-orange-600 text-white font-black shadow disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
              <CheckCircle2 className="w-5 h-5" /> {sansPiece ? "Payer le bloc" : "Payer et joindre le justificatif"} : {libelleType(typeActif)} ({choisies.length} demande{choisies.length > 1 ? "s" : ""} · {formatF(choisies.reduce((t, d) => t + sortieDemande(d), 0))})
            </button>}
            {choisies.length > MAX_BLOC && <p className="text-xs font-bold text-red-700 text-center">{MAX_BLOC} demandes au plus par bloc : décochez-en {choisies.length - MAX_BLOC}.</p>}
            {typeActif === "wave" && <p className="text-xs text-slate-600 flex items-start gap-1.5"><Info className="w-4 h-4 shrink-0 text-sky-600" />
              Le fichier Wave reprend le modèle de paiement groupé de Wave (nom, numéro +225, montant, XOF, motif, référence = n° de demande) : importez-le dans Wave Business pour faire tous les envois d'un coup.</p>}
            <p className="text-xs text-slate-600 flex items-start gap-1.5"><Info className="w-4 h-4 shrink-0 text-ls-blue-600" />
              Faites d'abord les envois, puis payez le bloc : toutes les demandes cochées passent « Payées » en une fois, avec votre code personnel, et portent le n° du bloc.</p>
            {payeurDirection(utilisateur) && !utilisateur?.payeur && (
              <p className="text-xs text-slate-600 flex items-start gap-1.5"><Info className="w-4 h-4 shrink-0 text-amber-600" />
                <span>Direction : vous payez à la place de la caisse quand elle n'est pas disponible.{!utilisateur?.codeCaisse && <b> Choisissez d'abord votre code dans Paramètres &gt; Mon code de caisse.</b>}</span></p>
            )}
          </>
        ) : (
          <p className="text-xs text-slate-600 flex items-start gap-1.5"><Info className="w-4 h-4 shrink-0 text-ls-blue-600" />
            Le bloc sert à préparer les envois. Le paiement du bloc est fait par la caisse habilitée à payer, avec son code personnel.</p>
        )}
      </Carte>

      {resultat && <ResultatBloc r={resultat} onOuvrir={onOuvrir} onFermer={() => setResultat(null)} />}
      <BlocsPayes blocs={blocs} onOuvrir={onOuvrir} onToast={onToast} onRecharger={chargerBlocs}
        peutJustifier={!!(utilisateur?.payeur || utilisateur?.support || (utilisateur?.roles || []).some((r) => ["RAF", "DG"].includes(r)))} />

      {payer && (
        <FenetrePayerBloc type={typeActif} demandes={choisies} totaux={totaux} utilisateur={utilisateur} onToast={onToast}
          onClose={() => setPayer(false)}
          onFait={(r) => { setPayer(false); setResultat(r); setExclus(new Set()); chargerBlocs(); onToast?.(`Bloc ${r.num} : ${r.payees.length} demande(s) payée(s)${r.erreurs.length ? `, ${r.erreurs.length} non payée(s)` : ""}`, r.payees.length ? "ok" : "err"); }} />
      )}
    </div>
  );
}

/** Fenêtre de paiement du bloc : référence et reçu facultatifs, code personnel */
function FenetrePayerBloc({ type, demandes, totaux, utilisateur, onClose, onFait, onToast }) {
  const [ref, setRef] = useState("");
  // v647 : bloc de chèques, un numéro de chèque par demande (repris dans le Financier)
  const [refs, setRefs] = useState({});
  const [fichiers, setFichiers] = useState([]);
  const [code, setCode] = useState("");
  const [enCours, setEnCours] = useState("");
  // Rations (16/12/2026) : « J'ai envoyé l'argent » suffit, sans justificatif ni reçu
  const avecRations = demandes.some((d) => sansJustificatif(d));
  // v642 : un bloc fait seulement de rations, transport du personnel… : ni reçu ni justificatif à joindre
  const sansPiece = demandes.length > 0 && demandes.every((d) => sansJustificatif(d));
  const [envoye, setEnvoye] = useState(false);
  const total = demandes.reduce((t, d) => t + sortieDemande(d), 0);
  const valider = async () => {
    if (code.length < 4) { onToast?.("Saisissez votre code personnel", "err"); return; }
    if (avecRations && !envoye) { onToast?.("Cochez « J'ai envoyé l'argent » pour confirmer l'envoi", "err"); return; }
    try {
      const photos = [];
      for (const [i, f] of fichiers.entries()) { setEnCours(`Envoi du justificatif ${i + 1}/${fichiers.length}…`); photos.push(await envoyerJustificatifPaiement(f, "Justificatif du paiement de masse")); }
      setEnCours("Paiement du bloc…");
      const r = await commandeCaisse("payerBlocDemandes", { ids: demandes.map((d) => d.id), type, ref, photos, code, ...(type === "cheque" ? { refs } : {}) });
      onFait(r);
    } catch (e) {
      onToast?.(e.message || "Paiement du bloc impossible", "err");
    } finally { setEnCours(""); }
  };
  return (
    <Fenetre titre={sansPiece ? `Payer le bloc ${libelleType(type)}` : `Payer le bloc ${libelleType(type)} et joindre le justificatif`} Icone={CheckCircle2} sous={`${demandes.length} demande(s)`} onClose={onClose}>
      <div className="space-y-3">
        <div className="rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white p-4 text-center">
          <p className="text-xs font-bold opacity-90">Sortie de la caisse ({libelleType(type)})</p>
          <p className="font-chiffres text-2xl font-black">{formatF(total)}</p>
          <p className="text-xs opacity-90">{totaux.lignes} envoi(s){totaux.frais ? ` · dont frais ${formatF(totaux.frais)}` : ""}</p>
        </div>
        <ul className={`${type === "cheque" ? "max-h-72" : "max-h-40"} overflow-auto space-y-1 text-sm`}>
          {demandes.map((d) => (
            <li key={d.id} className="rounded-xl bg-slate-50 px-3 py-1.5 space-y-1">
              <span className="flex justify-between gap-2">
                <span className="font-mono text-xs whitespace-nowrap">{d.num}</span>
                <span className="mot-entier text-slate-700 flex-1">{d.typeNom || d.type}{d.benef ? ` · ${d.benef}` : ""}</span>
                <span className="font-chiffres font-bold whitespace-nowrap">{formatF(sortieDemande(d))}</span>
              </span>
              {type === "cheque" && (
                <input value={refs[d.id] || ""} onChange={(e) => setRefs((r) => ({ ...r, [d.id]: e.target.value }))} maxLength={60} inputMode="numeric"
                  aria-label={`N° du chèque de ${d.num}`} placeholder="N° du chèque" className={`${classeChamp} !py-1.5 text-sm font-mono`} />
              )}
            </li>
          ))}
        </ul>
        {type === "cheque" && <p className="text-[11px] text-slate-600">N° de chaque chèque : il est repris dans le Financier (chèque émis). Laissé vide, il sera à compléter dans le Financier.</p>}
        <Champ label={type === "cheque" ? "Référence commune (facultatif)" : "Référence du paiement (facultatif)"}><input value={ref} onChange={(e) => setRef(e.target.value)} maxLength={120} className={classeChamp} placeholder={type === "wave" ? "Ex. : envoi Wave groupé du 14/12" : type === "cheque" ? "Ex. : chèque n° 1234567" : "Ex. : référence du paiement"} /></Champ>
        {!sansPiece && <ChoixJustificatifs fichiers={fichiers} setFichiers={setFichiers} type={type} />}
        {avecRations && (
          <label className={`flex items-start gap-2.5 rounded-xl border-2 p-3 text-sm cursor-pointer ${envoye ? "border-emerald-500 bg-emerald-50" : "border-slate-200 bg-white"}`}>
            <input type="checkbox" checked={envoye} onChange={(e) => setEnvoye(e.target.checked)} className="mt-0.5 w-5 h-5" />
            <span><b className="text-[#0B1E45]">J'ai envoyé l'argent</b> sur le numéro Wave de chaque personne.
              <span className="block text-xs text-slate-600 mt-0.5">Rations, transport du personnel, avances, prêts, salaires, santé : aucun reçu ni justificatif n'est demandé.</span></span>
          </label>
        )}
        {utilisateur?.codeCaisse === false
          ? <p className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Choisissez d'abord votre code personnel (Caisse &gt; Paramètres &gt; Mon code de caisse).</p>
          : <ChampCode label="Mon code personnel" valeur={code} onChange={setCode} />}
        <div className="grid grid-cols-2 gap-2">
          <button onClick={onClose} disabled={!!enCours} className="px-4 py-3 rounded-2xl border border-slate-300 bg-white font-bold text-slate-700">Annuler</button>
          <button onClick={valider} disabled={!!enCours || code.length < 4 || (avecRations && !envoye)}
            className="px-4 py-3 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
            {enCours || "Payer le bloc"}
          </button>
        </div>
        <p className="text-xs text-slate-600">Chaque demande est payée séparément, avec les mêmes contrôles qu'une à une : si l'une est refusée, les autres sont quand même payées.</p>
      </div>
    </Fenetre>
  );
}

/** Justificatif du paiement de masse (v639) : export ou reçu Wave, capture, relevé — photo ou PDF, 5 fichiers au plus */
function ChoixJustificatifs({ fichiers, setFichiers, type }) {
  return (
    <div className="rounded-2xl border-2 border-dashed border-sky-300 bg-sky-50/60 p-3 space-y-2">
      <div className="flex items-center gap-2 text-sm font-black text-[#0B1E45]"><Paperclip className="w-4 h-4 text-sky-700" /> Justificatif du paiement de masse</div>
      <p className="text-[11px] text-slate-600">{type === "wave" ? "Rapport ou reçu du paiement groupé Wave (PDF ou capture d'écran)." : "Reçu, relevé ou copie du paiement."} Il est joint à chaque demande du bloc comme reçu de paiement. 5 fichiers au plus, photo ou PDF.</p>
      <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white border border-sky-300 text-sm font-bold text-sky-800 cursor-pointer">
        <Upload className="w-4 h-4" /> Ajouter un fichier
        <input type="file" multiple accept="image/*,application/pdf" data-galerie className="hidden"
          onChange={(e) => { const l = [...(e.target.files || [])]; setFichiers((f) => [...f, ...l].slice(0, 5)); e.target.value = ""; }} />
      </label>
      {fichiers.length > 0 && (
        <ul className="space-y-1">
          {fichiers.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-xl bg-white border border-slate-200 px-2.5 py-1.5 text-xs">
              <FileText className="w-4 h-4 text-sky-700 shrink-0" /><span className="flex-1 min-w-0 truncate">{f.name || `Fichier ${i + 1}`}</span>
              <button type="button" onClick={() => setFichiers((l) => l.filter((_, k) => k !== i))} aria-label="Retirer" className="text-slate-500"><X className="w-4 h-4" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Justificatif ajouté après coup à un bloc déjà payé */
function FenetreJustifierBloc({ bloc, onClose, onFait, onToast }) {
  const [fichiers, setFichiers] = useState([]);
  const [enCours, setEnCours] = useState("");
  const envoyer = async () => {
    try {
      const photos = [];
      for (const [i, f] of fichiers.entries()) { setEnCours(`Envoi ${i + 1}/${fichiers.length}…`); photos.push(await envoyerJustificatifPaiement(f, "Justificatif du paiement de masse")); }
      setEnCours("Enregistrement…");
      const r = await commandeCaisse("joindreJustificatifBloc", { num: bloc.num, photos });
      onToast?.(`Justificatif joint au bloc ${r.num}${r.erreurs.length ? ` (${r.erreurs.length} demande(s) non mise(s) à jour)` : ""}`, r.erreurs.length ? "err" : "ok");
      onFait();
    } catch (e) { onToast?.(e.message || "Envoi impossible", "err"); setEnCours(""); }
  };
  return (
    <Fenetre titre={`Justificatif du bloc ${bloc.num}`} Icone={Paperclip} sous={`${(bloc.payees || []).length} demande(s) payée(s) · ${formatF(bloc.total || 0)}`} onClose={onClose}>
      <div className="space-y-3">
        <ChoixJustificatifs fichiers={fichiers} setFichiers={setFichiers} type={bloc.type} />
        <div className="grid grid-cols-2 gap-2">
          <button onClick={onClose} disabled={!!enCours} className="px-4 py-3 rounded-2xl border border-slate-300 bg-white font-bold text-slate-700">Annuler</button>
          <button onClick={envoyer} disabled={!!enCours || !fichiers.length || !navigator.onLine}
            className="px-4 py-3 rounded-2xl bg-gradient-to-r from-sky-600 to-sky-500 text-white font-black disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">{enCours || "Joindre"}</button>
        </div>
      </div>
    </Fenetre>
  );
}

/** Compte rendu du bloc qui vient d'être payé */
function ResultatBloc({ r, onOuvrir, onFermer }) {
  return (
    <div className={`rounded-3xl border-2 p-4 space-y-2 shadow-sm ${r.erreurs.length ? "border-amber-300 bg-amber-50" : "border-emerald-300 bg-emerald-50"}`}>
      <p className="font-black text-[#0B1E45] flex items-center gap-2"><CheckCircle2 className="w-5 h-5 text-emerald-600" /> Bloc {r.num} : {r.payees.length} demande(s) payée(s) · {formatF(r.total)}</p>
      {r.erreurs.length > 0 && (
        <ul className="text-sm text-amber-900 space-y-1">
          {r.erreurs.map((e) => <li key={e.id}><button onClick={() => onOuvrir(e.id)} className="font-mono font-bold underline">{e.num || e.id}</button> : {e.message}</li>)}
        </ul>
      )}
      <button onClick={onFermer} className="text-xs font-bold text-slate-600 underline">Fermer</button>
    </div>
  );
}

/** Blocs déjà payés (les 40 derniers) */
function BlocsPayes({ blocs, onOuvrir, onToast, peutJustifier, onRecharger }) {
  const [ouvert, setOuvert] = useState(null);
  const [justifier, setJustifier] = useState(null);
  if (!blocs?.length) return null;
  return (
    <Carte titre={`Blocs déjà payés (${blocs.length})`} Icone={History}>
      <ul className="space-y-2">
        {blocs.map((b) => {
          const Ic = ICONES_TYPE[b.type] || CircleDollarSign;
          const vu = ouvert === b.id;
          return (
            <li key={b.id} className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              <button onClick={() => setOuvert(vu ? null : b.id)} className="w-full flex items-center gap-3 p-3 text-left">
                <span className={`w-9 h-9 rounded-xl bg-gradient-to-br ${COULEURS_TYPE[b.type] || "from-slate-600 to-slate-500"} text-white flex items-center justify-center shrink-0`}><Ic className="w-5 h-5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-mono text-sm font-black text-[#0B1E45] whitespace-nowrap">{b.num}</span>
                  <span className="block text-xs text-slate-600 mot-entier">{[b.libelle, dateHeure(b.at), b.par?.nom, `${(b.payees || []).length} payée(s)`].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="text-right shrink-0">
                  <span className="block font-chiffres text-sm font-extrabold text-[#0B1E45] whitespace-nowrap">{formatF(b.total || 0)}</span>
                  {(b.erreurs || []).length > 0 && <span className="block text-[11px] font-bold text-amber-700">{b.erreurs.length} non payée(s)</span>}
                </span>
                {vu ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
              </button>
              {vu && (
                <div className="px-3 pb-3 space-y-1.5 text-sm">
                  {b.ref && <p className="text-xs text-slate-600">Référence : <b>{b.ref}</b></p>}
                  {(b.photos?.length ? b.photos : b.photo ? [b.photo] : []).length > 0 ? (
                    <div className="flex flex-wrap gap-2">{(b.photos?.length ? b.photos : [b.photo]).map((p, k) => (
                      <a key={p.path || k} href={p.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-bold text-ls-blue-700 underline"><FileText className="w-3.5 h-3.5" />{p.nom || `Justificatif ${k + 1}`}</a>))}</div>
                  ) : b.sansJustificatif ? <p className="text-xs font-bold text-emerald-700">Aucun justificatif demandé (rations, transport du personnel…).</p>
                    : <p className="text-xs font-bold text-amber-700">Pas encore de justificatif du paiement de masse.</p>}
                  {peutJustifier && !b.sansJustificatif && (b.payees || []).length > 0 && (
                    <button onClick={() => setJustifier(b)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-sky-50 border border-sky-300 text-xs font-bold text-sky-800"><Paperclip className="w-3.5 h-3.5" /> Joindre le justificatif</button>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    {(b.payees || []).map((p) => <button key={p.id} onClick={() => onOuvrir(p.id)} className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 font-mono text-xs font-bold">{p.num} · {formatF(p.total)}</button>)}
                  </div>
                  {(b.erreurs || []).map((e) => <p key={e.id} className="text-xs text-amber-800"><b className="font-mono">{e.num || e.id}</b> : {e.message}</p>)}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {justifier && <FenetreJustifierBloc bloc={justifier} onToast={onToast} onClose={() => setJustifier(null)} onFait={() => { setJustifier(null); onRecharger?.(); }} />}
    </Carte>
  );
}
