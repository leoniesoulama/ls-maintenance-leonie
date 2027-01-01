// =============================================================
// Rations du Pointage (cahier V1.1, §15 à §17) : calcul d'un site sur une période, exceptions « sans camion », envoi du lot en Caisse.
// Logique : functions/shared/rations/index.js ; commandes : functions/rations.js. L'argent reste à la Caisse.
// =============================================================
import { useVuePersistante } from "../vuePersistante";
import Select from "../Select";
import React, { useEffect, useState } from "react";
import { Calculator, Loader2, Send, Check, X, FilePlus2, Layers, PenLine, RotateCcw, ShieldCheck, FileDown } from "lucide-react";
import { exporterVerificationSansCamion } from "./pdf-verification";
import { messageErreur } from "../session";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import { commandePointage } from "./pointage-service";
import Tableau from "../Tableau";
import RemiseRations from "./RemiseRations";
import Bareme from "./Bareme";
import { suivreAttente } from "./attente-service";
import { ETATS_EXCEPTION, baremeDu, estChauffeur } from "../../functions/shared/rations/index.js";
import { waveValide } from "../../functions/shared/caisse/groupe.js";
import { cleSansOrdre } from "../../functions/shared/planning/index.js";
import IconeWave from "../IconeWave";

const jourFr = (d) => String(d || "").split("-").reverse().join("/");
const f = (n) => `${Number(n || 0).toLocaleString("fr-FR")} F`;
const LIBELLES = { justifier: "Justifier", transmettre: "Transmettre à la Direction", valider: "Valider", refuser: "Refuser" };

function Lignes({ titre, lignes, montant, baremes, onAction }) {
  if (!lignes.length) return null;
  const colonnes = [
    { titre: "Date", rendu: (l) => jourFr(l.date) }, { titre: "Nom", rendu: (l) => l.nom }, { titre: "Camion", rendu: (l) => l.engin },
    { titre: montant ? "Montant" : "Raison", rendu: (l) => (montant ? (
      <span className="whitespace-nowrap">
        {l.montantCalcule != null && <span className="block text-[11px] text-slate-400 line-through font-chiffres">{f(l.montantCalcule)}</span>}
        <b className={`font-chiffres ${l.montantCalcule != null ? "text-ls-orange-700" : ""}`}>{f(l.montant)}</b>
      </span>
    ) : l.raison) },
    ...(lignes.some((l) => l.demandeNum) ? [{ titre: "Demande", rendu: (l) => l.demandeNum || "" }] : []),
  ];
  return (
    <Carte titre={`${titre} (${lignes.length})`}>
      <Tableau colonnes={colonnes} lignes={lignes} cle={(l) => l.id} />
      {lignes.filter((l) => l.exception || l.actions?.length).map((l) => (
        <div key={l.id} className="py-2 border-t border-slate-100">
          <div className="text-sm font-bold">{l.nom} · {jourFr(l.date)}</div>
          {l.exception && <div className="text-xs text-slate-600">{ETATS_EXCEPTION[l.exception.etat]} : {l.exception.motif}</div>}
          <div className="flex flex-wrap gap-2 mt-1">
            {(l.actions || []).map((a) => <button key={a} onClick={() => onAction(l, a)} className="px-3 py-1.5 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-xs font-bold shadow-sm">{a === "valider" ? `Valider (${f(baremeDu(l.date, baremes)?.reduit)})` : LIBELLES[a]}</button>)}
          </div>
        </div>
      ))}
    </Carte>
  );
}

/**
 * Rations du jour par oui / non (réorganisation du 12/12/2026) : seules les personnes pointées et confirmées sur le site
 * sont proposées ; le superviseur répond « Oui » ou « Non » (ex. nourri par le client) ; seules les « Oui » partent en Caisse.
 */
const chiffres = (x) => String(x ?? "").replace(/\D/g, "");
/** Numéro Wave d'une personne : saisi par le superviseur, sinon celui déjà connu dans l'application */
// v582 : numéro confirmé par la personne elle-même : il ne se change pas dans le lot
export const waveDe = (l, waves) => { if (l.waveConfirme) return chiffres(l.wave); const c = cleSansOrdre(l.nom); return c in waves ? chiffres(waves[c]) : chiffres(l.wave); };

// Une personne, une ration par jour (25/12/2026) : déjà demandée ailleurs → « Non » d'office, « Oui » impossible
const dejaNon = (x) => new Set((x?.droits || []).filter((l) => l.dejaDemande || l.exclu).map((l) => String(l.id)));

function ChoixOuiNon({ lignes, non, basculer, toutOui, montants, changerMontant, waves, changerWave }) {
  const [ouvert, setOuvert] = useState("");
  if (!lignes.length) return null;
  return (
    <Carte titre={`Ration pour chaque personne ? (${lignes.length - non.size} oui sur ${lignes.length})`}>
      <div className="flex items-center justify-between gap-2 -mt-1 mb-1">
        <span className="text-[11px] text-slate-500">Vérifiez chaque montant ; touchez le crayon pour le modifier.</span>
        <button onClick={toutOui} className="text-xs font-bold text-ls-blue-700 shrink-0">Tout « Oui »</button>
      </div>
      <ul className="divide-y divide-slate-100">
        {lignes.map((l) => {
          const id = String(l.id);
          const oui = !non.has(id);
          const m = montants[id];
          const saisi = m && String(m.montant ?? "").trim() !== "" ? Math.round(Number(String(m.montant).replace(/[\s\u00a0\u202f]/g, "").replace(",", "."))) : null;
          const modifie = saisi != null && saisi !== Number(l.montant);
          const motifManquant = modifie && String(m?.motif || "").trim().length < 4;
          return (
            <li key={l.id} className="py-2">
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold mot-entier">{l.nom}</div>
                  <div className="text-xs text-slate-500">{jourFr(l.date)}{l.poste ? ` · ${l.poste}` : ""}{l.engin ? ` · ${l.engin}` : ""}</div>
                  {l.exclu && !l.dejaDemande && <div className="text-[11px] font-bold text-amber-700">Vous avez répondu « Non » pour cette journée{typeof l.exclu === "string" && l.exclu ? ` (envoi ${l.exclu})` : ""}. Elle reste à « Non » : touchez « Oui » seulement si vous changez d'avis.</div>}
                  {l.dejaDemande && <div className="text-[11px] font-bold text-red-700">Déjà une ration ce jour-là : {l.dejaDemande}. Une seule par personne et par jour.</div>}
                </div>
                <div className="text-right shrink-0">
                  {modifie && oui && <div className="text-[11px] text-slate-400 line-through font-chiffres tabular-nums">{f(l.montant)}</div>}
                  <span className={`text-sm font-black font-chiffres tabular-nums ${!oui ? "text-slate-300 line-through" : modifie ? "text-ls-orange-600" : "text-slate-800"}`}>{f(modifie ? saisi : l.montant)}</span>
                </div>
                {oui && <button onClick={() => setOuvert(ouvert === id ? "" : id)} aria-label={`Modifier le montant de ${l.nom}`} title="Modifier le montant"
                  className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${ouvert === id || modifie ? "bg-ls-orange-100 text-ls-orange-700" : "bg-slate-100 text-slate-500"}`}><PenLine className="w-4 h-4" /></button>}
                <div className="grid grid-cols-2 gap-1 bg-slate-100 rounded-full p-1 shrink-0" role="group" aria-label={`Ration pour ${l.nom}`}>
                  <button onClick={() => basculer(l.id, true)} disabled={!!l.dejaDemande} aria-pressed={oui} className={`px-2.5 py-1.5 rounded-full text-xs font-black flex items-center gap-1 ${oui ? "bg-gradient-to-r from-emerald-600 to-emerald-500 text-white shadow" : "text-slate-500"}`}><Check className="w-3.5 h-3.5" />Oui</button>
                  <button onClick={() => basculer(l.id, false)} aria-pressed={!oui} className={`px-2.5 py-1.5 rounded-full text-xs font-black flex items-center gap-1 ${!oui ? "bg-gradient-to-r from-red-600 to-red-500 text-white shadow" : "text-slate-500"}`}><X className="w-3.5 h-3.5" />Non</button>
                </div>
              </div>
              {oui && (() => {
                const w = waveDe(l, waves);
                const ok = waveValide(w);
                const connu = !(cleSansOrdre(l.nom) in waves) && ok;
                return (
                  <label className={`mt-1.5 flex items-center gap-2 rounded-xl border px-2.5 py-1.5 ${ok ? "border-sky-200 bg-sky-50/60" : "border-red-300 bg-red-50"}`}>
                    <IconeWave className="w-4 h-4 text-sky-600 shrink-0" />
                    <span className="text-[11px] font-bold text-slate-600 shrink-0">N° Wave</span>
                    <input value={w} inputMode="numeric" maxLength={14} placeholder="07 00 00 00 00" aria-label={`Numéro Wave de ${l.nom}`}
                      readOnly={!!l.waveConfirme} onChange={(e) => { if (!l.waveConfirme) changerWave(l.nom, e.target.value); }}
                      className={`flex-1 min-w-0 bg-transparent text-sm font-bold font-chiffres tabular-nums outline-none ${ok ? "text-slate-900" : "text-red-700"}`} />
                    <span className={`text-[10px] font-bold shrink-0 ${ok ? "text-emerald-700" : "text-red-600"}`}>{l.waveConfirme ? "confirmé par la personne" : ok ? (connu ? "connu" : "✓") : "à saisir"}</span>
                  </label>
                );
              })()}
              {oui && (ouvert === id || motifManquant) && (
                <div className="mt-2 rounded-2xl border border-ls-orange-200 bg-ls-orange-50/60 p-2.5 space-y-2">
                  <div className="text-[11px] text-slate-600">Montant calculé d'après le pointage : <b>{f(l.montant)}</b>{l.raison ? ` (${l.raison})` : ""}</div>
                  <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] gap-2">
                    <Champ label="Montant à demander (F)">
                      <input value={m?.montant ?? ""} inputMode="numeric" placeholder={String(l.montant)} onChange={(e) => changerMontant(id, { montant: e.target.value })} className={classeChamp} />
                    </Champ>
                    <Champ label={modifie ? "Motif du changement (obligatoire)" : "Motif du changement"}>
                      <input value={m?.motif ?? ""} maxLength={200} placeholder="ex. travail de nuit, demi-journée…" onChange={(e) => changerMontant(id, { motif: e.target.value })} className={`${classeChamp} ${motifManquant ? "border-red-400 ring-1 ring-red-300" : ""}`} />
                    </Champ>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    {motifManquant ? <span className="text-[11px] font-bold text-red-600">Indiquez le motif du changement.</span> : <span className="text-[11px] text-slate-500">Le changement et son motif seront visibles des valideurs de la Caisse.</span>}
                    <button onClick={() => { changerMontant(id, null); setOuvert(""); }} className="text-xs font-bold text-ls-blue-700 shrink-0 flex items-center gap-1"><RotateCcw className="w-3.5 h-3.5" />Rétablir</button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Carte>
  );
}

export default function Rations({ session, sites, sitesPilotes, preset = null, onToast }) {
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const [site, setSite] = useState(sitesPilotes?.[0] || "");
  const [du, setDu] = useState(aujourdhui);
  const [au, setAu] = useState(aujourdhui);
  const [r, setR] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const [mode, setMode] = useState("");
  // Une personne = un numéro Wave = une ration (13/12/2026) : clé = nom sans ordre des mots
  const [waves, setWaves] = useState({});
  const changerWave = (nom, v) => { setConfirme(false); setWaves((x) => ({ ...x, [cleSansOrdre(nom)]: chiffres(v) })); };
  const [fenetre, setFenetre] = useState(null);
  const [motif, setMotif] = useState("");
  const [non, setNon] = useState(() => new Set());
  const basculer = (id, oui) => { setConfirme(false); setNon((x) => { const y = new Set(x); if (oui) y.delete(String(id)); else y.add(String(id)); return y; }); };
  // Montants confirmés ou modifiés par le superviseur avant l'envoi (13/12/2026)
  const [montants, setMontants] = useState({});
  const [confirme, setConfirme] = useState(false);
  const changerMontant = (id, v) => { setConfirme(false); setMontants((x) => { const y = { ...x }; if (v === null) delete y[id]; else y[id] = { ...(y[id] || {}), ...v }; return y; }); };
  const remettre = () => { setNon(new Set()); setMontants({}); setWaves({}); setConfirme(false); };
  const [onglet, setOnglet] = useVuePersistante("pointage-rations", "calcul");
  const [attente, setAttente] = useState([]);
  useEffect(() => suivreAttente(session.uid, setAttente), [session.uid]);
  const enAttente = attente.filter((e) => e.remise).length;

  // Regroupement (13/12/2026) : « » = nouvelle demande, sinon l'identifiant de la demande du site à compléter
  const [cible, setCible] = useState("");
  const calculer = async (p = { site, du, au }) => {
    setEnCours(true);
    try { const x = await commandePointage("apercuRations", p); setR(x); remettre(); setNon(dejaNon(x)); setCible(x?.regroupables?.[0]?.id || ""); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnCours(false); }
  };
  // Venu de « J'ai terminé le pointage » : site et jour pointés, calcul lancé tout de suite
  useEffect(() => {
    if (!preset?.n || !preset.site) return;
    setOnglet("calcul"); setSite(preset.site); setDu(preset.date); setAu(preset.date);
    calculer({ site: preset.site, du: preset.date, au: preset.date });
  }, [preset?.n]);
  const agir = async (l, action, m = "") => {
    try { await commandePointage("exceptionRation", { id: l.id, action, motif: m }); setFenetre(null); setMotif(""); onToast("Exception enregistrée"); await calculer(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };
  const envoyer = async () => {
    setEnCours(true);
    try {
      const envoyes = Object.fromEntries(Object.entries(montants).filter(([id, m]) => !non.has(id) && String(m?.montant ?? "").trim() !== ""));
      const x = await commandePointage("soumettreLotRations", { site, du, au, exclus: [...non], montants: envoyes, montantsConfirmes: confirme, waves, ...(cible ? { ajouterA: cible } : { mode: mode || r?.modes?.[0] || "" }) });
      onToast(x.regroupe ? `✅ ${x.ajoutees} ration(s) ajoutée(s) à la demande ${x.num} : ${x.lignes} rations, ${f(x.total)}` : `✅ Demande envoyée en Caisse : ${x.num}, ${f(x.total)}`);
      const y = await commandePointage("apercuRations", { site, du, au }); setR(y); remettre(); setNon(dejaNon(y)); setCible(y?.regroupables?.[0]?.id || "");
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnCours(false); }
  };
  const avecMotif = (l, a) => (["justifier", "refuser"].includes(a) ? setFenetre({ l, a }) : agir(l, a));

  const onglets = (
    <div className="grid grid-cols-3 gap-1 bg-white border border-slate-200 shadow-sm p-1 rounded-full">
      {[["calcul", "Calcul"], ["remise", `Remise sur site${enAttente ? ` (${enAttente} à envoyer)` : ""}`], ["bareme", "Barème"]].map(([k, l]) => (
        <button key={k} onClick={() => setOnglet(k)} className={`py-2 rounded-full text-sm font-bold transition ${onglet === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-slate-600"}`}>{l}</button>
      ))}
    </div>
  );
  if (onglet === "bareme") return <div className="space-y-4">{onglets}<Bareme onToast={onToast} /></div>;
  if (onglet === "remise") return <div className="space-y-4">{onglets}<RemiseRations session={session} enLigne sites={sites} sitesPilotes={sitesPilotes} onToast={onToast} /></div>;

  return (
    <div className="space-y-4">
      {onglets}
      <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("ls-ouvrir-module", { detail: "regularisation" }))}
        className="w-full rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-3 text-left flex items-center gap-3">
        <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-600 to-emerald-500 text-white flex items-center justify-center shrink-0"><FileDown className="w-5 h-5" /></span>
        <span className="flex-1 text-sm text-emerald-900"><b>Rations à rétablir</b> : journées sans camion cochées par les chauffeurs, à confirmer avant l'envoi.</span>
      </button>
      <Carte titre="Calcul des rations">
        <Champ label="Site" requis>
          <Select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp}>
            <option value="">Choisir…</option>
            {sites.map((s) => <option key={s}>{s}</option>)}
          </Select>
        </Champ>
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Du"><input type="date" value={du} onChange={(e) => setDu(e.target.value)} className={classeChamp} /></Champ>
          <Champ label="Au"><input type="date" value={au} onChange={(e) => setAu(e.target.value)} className={classeChamp} /></Champ>
        </div>
        <button onClick={() => calculer()} disabled={!site || enCours} className="w-full flex items-center justify-center gap-2 py-3 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
          {enCours ? <Loader2 className="w-5 h-5 animate-spin" /> : <Calculator className="w-5 h-5" />} Calculer
        </button>
      </Carte>
      {r && (() => {
        const gardees = r.droits.filter((l) => !non.has(String(l.id)));
        const montantDe = (l) => { const m = montants[String(l.id)]; const v = m && String(m.montant ?? "").trim() !== "" ? Math.round(Number(String(m.montant).replace(/[\s\u00a0\u202f]/g, "").replace(",", "."))) : NaN; return Number.isFinite(v) ? v : Number(l.montant) || 0; };
        const totalOui = gardees.reduce((t, l) => t + montantDe(l), 0);
        const modifiees = gardees.filter((l) => montantDe(l) !== Number(l.montant));
        const incompletes = modifiees.filter((l) => montantDe(l) <= 0 || String(montants[String(l.id)]?.motif || "").trim().length < 4);
        // Numéros Wave : un par personne, valable, jamais le même pour deux personnes
        const sansWave = [...new Set(gardees.filter((l) => !waveValide(waveDe(l, waves))).map((l) => l.nom))];
        const parNumero = new Map(); const doublonsWave = [];
        for (const l of gardees) { const w = waveDe(l, waves); if (!waveValide(w)) continue; const c = cleSansOrdre(l.nom); const d = parNumero.get(w); if (d && d.c !== c) doublonsWave.push(`${w} (${d.nom} et ${l.nom})`); else parNumero.set(w, { c, nom: l.nom }); }
        const wavesOk = !sansWave.length && !doublonsWave.length;
        return (
        <>
          <div className="rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 text-white shadow-md px-4 py-3 flex items-center justify-between gap-2">
            <span className="text-sm text-white/90"><b className="text-white">{gardees.length}</b> ration{gardees.length > 1 ? "s" : ""} à demander sur {r.droits.length} pointée{r.droits.length > 1 ? "s" : ""} et confirmée{r.droits.length > 1 ? "s" : ""}</span>
            <b className="text-xl font-black whitespace-nowrap font-chiffres tabular-nums">{f(totalOui)}</b>
          </div>
          <ChoixOuiNon lignes={r.droits} non={non} basculer={basculer} toutOui={() => { setConfirme(false); setNon(dejaNon(r)); }} montants={montants} changerMontant={changerMontant} waves={waves} changerWave={changerWave} />
          {r.droits.some((l) => l.exception || l.actions?.length) && <Lignes titre="Exceptions à traiter" lignes={r.droits.filter((l) => l.exception || l.actions?.length)} montant baremes={r.baremes} onAction={avecMotif} />}
          <p className="text-xs text-slate-600 px-1">Seules les personnes <b>pointées et confirmées</b> sur le site ont droit à une ration. Celles qui ne sont pas encore pointées sont listées dessous : pointez-les d'abord (le transport reste possible sans pointage).</p>
          <Lignes titre="Pas encore pointées ou confirmées (pas de ration)" lignes={r.aConfirmer} baremes={r.baremes} onAction={avecMotif} />
          <Lignes titre="Sans droit" lignes={r.sansDroit} baremes={r.baremes} onAction={avecMotif} />
          {(() => {
            // Fiche à cocher des journées « sans camion » des chauffeurs (20/12/2026)
            const sc = [...r.droits, ...(r.dejaEngages || []), ...r.aConfirmer, ...r.sansDroit].filter((l) => l.situation === "sans_camion" && estChauffeur(l.poste));
            if (!sc.length) return null;
            return (
              <button onClick={() => exporterVerificationSansCamion({ site, du, au, lignes: sc, auteur: session.nom }).catch((e) => onToast("❌ " + messageErreur(e), "err"))}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl bg-white border-2 border-ls-blue-200 text-ls-blue-800 font-bold shadow-sm">
                <FileDown className="w-5 h-5" /> Fiche de vérification « sans camion » (PDF, {sc.length} journée{sc.length > 1 ? "s" : ""})
              </button>
            );
          })()}
          <Lignes titre="Déjà dans un lot (montant envoyé)" lignes={r.dejaEngages} montant baremes={r.baremes} onAction={avecMotif} />
          {(r.dejaEngages || []).length > 0 && <p className="-mt-1 text-[11.5px] text-slate-500 px-1">Ces journées sont déjà parties en Caisse avec le montant affiché. Un montant modifié (barré = montant calculé) reste celui envoyé : inutile d'annuler et de renvoyer.</p>}
          {!r.peutEnvoyer && (r.valideurs || []).length > 0 && gardees.length > 0 && (
            <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">À <b>{site}</b>, les rations sont envoyées en Caisse par <b>{r.valideurs.join(" ou ")}</b>, valideur du site (la Direction peut le suppléer).</p>
          )}
          {r.peutEnvoyer && gardees.length > 0 && (
            <Carte titre="Envoyer en Caisse">
              {(r.regroupables || []).length > 0 && (
                <div className="space-y-1.5">
                  <span className="block text-xs font-bold text-[#0B1E45]">Nouvelle demande, ou ajout à une demande de {site} pas encore validée</span>
                  <div className="space-y-1.5" role="radiogroup" aria-label="Où envoyer les rations">
                    {[{ id: "", titre: "Nouvelle demande", detail: "Une demande séparée, à votre nom", Icone: FilePlus2 },
                      ...r.regroupables.map((d) => ({ id: d.id, titre: `Ajouter à la demande ${d.num}`, detail: `${d.nb} ration(s), ${f(d.total)} · fonds remis à ${d.benef || d.demandeur}${d.demandeur && d.demandeur !== d.benef ? ` (demandée par ${d.demandeur})` : ""}`, Icone: Layers }))].map((o) => {
                      const pris = cible === o.id;
                      return (
                        <button key={o.id || "nouvelle"} type="button" role="radio" aria-checked={pris} onClick={() => setCible(o.id)}
                          className={`w-full text-left px-3 py-2.5 rounded-2xl border-2 flex items-center gap-3 transition ${pris ? "border-ls-orange-500 bg-ls-orange-50 shadow-sm" : "border-slate-200 bg-white"}`}>
                          <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${pris ? "bg-gradient-to-br from-ls-orange-500 to-ls-orange-600 text-white" : "bg-slate-100 text-slate-500"}`}><o.Icone className="w-4 h-4" /></span>
                          <span className="min-w-0 flex-1"><span className="block text-sm font-black text-slate-900">{o.titre}</span><span className="block text-xs text-slate-500 mot-entier">{o.detail}</span></span>
                          {pris && <Check className="w-5 h-5 text-ls-orange-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-slate-500">Possible seulement tant que la demande n'a reçu aucune validation. Après une validation, faites une nouvelle demande.</p>
                </div>
              )}
              {!cible && <>
              <Champ label="Mode de paiement" requis>
                {/* Rations : Wave seulement (décision de David du 10/11/2026) */}
                <Select value={mode || r.modes[0] || ""} onChange={(e) => setMode(e.target.value)} className={classeChamp}>
                  {r.modes.map((m) => <option key={m}>{m}</option>)}
                </Select>
              </Champ>
              <p className="text-xs text-slate-600">La demande de ration part à votre nom : validation N1 (M. TRAORE), RH (Mme SORO), RAF, puis Direction. <b>Chaque personne est payée directement sur son numéro Wave</b> : une personne, un numéro, une ration.</p>
              </>}
              <div className={`rounded-2xl border-2 p-3 space-y-2 ${confirme ? "border-emerald-300 bg-emerald-50" : "border-amber-300 bg-amber-50"}`}>
                <div className="flex items-center gap-2 text-sm font-black text-[#0B1E45]"><ShieldCheck className="w-4 h-4 text-emerald-600" />Montants à confirmer</div>
                <div className="text-xs text-slate-700">{gardees.length} ration{gardees.length > 1 ? "s" : ""} · total <b className="font-chiffres">{f(totalOui)}</b>{modifiees.length ? ` · ${modifiees.length} montant${modifiees.length > 1 ? "s" : ""} modifié${modifiees.length > 1 ? "s" : ""}` : " · montants du barème"}</div>
                {modifiees.length > 0 && (
                  <ul className="text-[11px] text-slate-600 space-y-0.5">
                    {modifiees.map((l) => <li key={l.id} className="mot-entier"><b>{l.nom}</b> ({jourFr(l.date)}) : {f(l.montant)} → <b className="text-ls-orange-700">{f(montantDe(l))}</b>{montants[String(l.id)]?.motif ? ` · ${montants[String(l.id)].motif}` : ""}</li>)}
                  </ul>
                )}
                {incompletes.length > 0 && <p className="text-[11px] font-bold text-red-600">Motif manquant ou montant invalide pour {incompletes.map((l) => l.nom).join(", ")}.</p>}
                {sansWave.length > 0 && <p className="text-[11px] font-bold text-red-600 mot-entier">Numéro Wave à saisir (10 chiffres commençant par 0) pour : {sansWave.join(", ")}.</p>}
                {doublonsWave.length > 0 && <p className="text-[11px] font-bold text-red-600 mot-entier">Même numéro pour deux personnes : {doublonsWave.join(" ; ")}. Une personne = un numéro.</p>}
                <label className="flex items-start gap-2 text-sm font-bold text-slate-800 cursor-pointer">
                  <input type="checkbox" checked={confirme} disabled={incompletes.length > 0 || !wavesOk} onChange={(e) => setConfirme(e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0" />
                  <span>Je confirme les montants et le numéro Wave de chaque personne</span>
                </label>
              </div>
              <button onClick={envoyer} disabled={(!cible && !(mode || r.modes[0])) || enCours || !confirme || incompletes.length > 0 || !wavesOk} className="w-full flex items-center justify-center gap-2 py-3 rounded-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
                {enCours ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />} {cible ? `Ajouter à la demande ${r.regroupables.find((d) => d.id === cible)?.num || ""} : ${f(totalOui)}` : `Envoyer la demande à la Caisse : ${f(totalOui)}`}
              </button>
            </Carte>
          )}
        </>
        );
      })()}
      {fenetre && (
        <Fenetre titre={`${LIBELLES[fenetre.a]} — ${fenetre.l.nom}`} onClose={() => setFenetre(null)}>
          <Champ label="Motif" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
          <button disabled={motif.trim().length < 4} onClick={() => agir(fenetre.l, fenetre.a, motif)} className="w-full py-3 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{LIBELLES[fenetre.a]}</button>
        </Fenetre>
      )}
    </div>
  );
}
