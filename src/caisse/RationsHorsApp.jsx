// Rations payées en dehors de l'application (v605, 28/12/2026) : RAF, caisse, Direction, support.
// Cas des rations de Tongon du 14 au 20/12/2026 payées par Wave hors application : on choisit le site et la période, on coche
// les personnes payées, on joint le justificatif (fichier ou photo, obligatoire) et le motif. Les journées marquées ne peuvent
// plus être envoyées en Caisse, ni par un superviseur, ni par l'application. Une erreur s'annule (RAF, Direction) avec un motif.
import React, { useEffect, useMemo, useState } from "react";
import { RefreshCw, Loader2, Check, Search, Paperclip, Ban, FileText, Image as ImageIcon, X, CircleCheck, AlertTriangle } from "lucide-react";
import { EnTetePage, BoutonRetour, Bandeau, ChiffreBandeau } from "../habillage";
import { Carte, Champ, classeChamp } from "./ui";
import Select from "../Select";
import { commandeCaisse, envoyerProforma } from "./caisse-service";
import { formatF, correspondRecherche } from "../../functions/shared/caisse/index.js";
import { MAX_JOURS_HORS, MAX_JUSTIFICATIFS_HORS, MESSAGE_JUSTIFICATIF_HORS } from "../../functions/shared/rations/hors-application.js";
import { messageErreur } from "../session";
import { confirmer, demanderTexte } from "../Dialogues";

const fr = (d) => (d ? String(d).split("-").reverse().join("/") : "");
const fmtAt = (ms) => (ms ? new Date(Number(ms)).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const aujourdhui = () => new Date().toISOString().slice(0, 10);

export default function RationsHorsApp({ sites = [], onRetour, onToast }) {
  const [liste, setListe] = useState(null);
  const [nouveau, setNouveau] = useState(false);
  const charger = () => { setListe(null); commandeCaisse("listerRationsHorsApp", {}).then(setListe).catch((e) => setListe({ marquages: [], erreur: messageErreur(e) })); };
  useEffect(charger, []);

  const annuler = async (m) => {
    const motif = await demanderTexte(`Annuler le marquage de ${m.lignes.length} journée(s) à ${m.site} ? Ces journées pourront de nouveau être envoyées en Caisse. Indiquez pourquoi.`, { titre: "Annuler le marquage", ok: "Annuler le marquage", min: 4, placeholder: "Motif" });
    if (!motif) return;
    try { await commandeCaisse("annulerRationsHorsApp", { id: m.id, motif }); onToast("✅ Marquage annulé"); charger(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };

  if (nouveau) return <NouveauMarquage sites={sites} onToast={onToast} onFini={() => { setNouveau(false); charger(); }} />;
  const actifs = (liste?.marquages || []).filter((m) => !m.annule);
  return (
    <div className="space-y-3">
      <BoutonRetour onClick={onRetour}>Demandes</BoutonRetour>
      <EnTetePage Icone={CircleCheck} titre="Rations payées hors application"
        sousTitre="Rations déjà payées en dehors de l'application (Wave direct…). Les journées marquées ne peuvent plus être envoyées en Caisse : pas de double paiement."
        action={<button onClick={() => setNouveau(true)} className="px-4 py-3 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-bold">Marquer des rations payées</button>} />
      {!liste ? (
        <div className="flex items-center justify-center gap-2 py-10 text-slate-500"><Loader2 className="w-5 h-5 animate-spin" /> Chargement…</div>
      ) : (
        <>
          {liste.erreur && <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{liste.erreur}</div>}
          <Bandeau>
            <div className="grid grid-cols-2 gap-2">
              <ChiffreBandeau libelle="Marquages" valeur={actifs.length} sous="en vigueur" />
              <ChiffreBandeau libelle="Journées" valeur={actifs.reduce((t, m) => t + m.lignes.length, 0)} sous={formatF(actifs.reduce((t, m) => t + (m.total || 0), 0))} />
            </div>
          </Bandeau>
          <div className="flex justify-end">
            <button onClick={charger} className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-bold text-ls-blue-700"><RefreshCw className="w-4 h-4" />Actualiser</button>
          </div>
          {!(liste.marquages || []).length ? (
            <div className="rounded-xl border-2 border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">Aucune ration marquée payée en dehors de l'application.</div>
          ) : liste.marquages.map((m) => (
            <Carte key={m.id} titre={`${m.site} · ${m.du === m.au ? fr(m.du) : `${fr(m.du)} au ${fr(m.au)}`}`} Icone={m.annule ? Ban : Check} classe={m.annule ? "bg-slate-100 text-slate-500" : "bg-emerald-50 text-emerald-700"}>
              <div className={`space-y-2 text-sm ${m.annule ? "opacity-70" : ""}`}>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 font-bold">{m.lignes.length} journée(s)</span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-bold font-chiffres">{formatF(m.total || 0)}</span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100">par {m.par?.nom} · {fmtAt(m.at)}</span>
                  {m.reference && <span className="px-2 py-0.5 rounded-full bg-slate-100">Réf. {m.reference}</span>}
                  {m.annule && <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 font-bold">Annulé par {m.annule.par?.nom} : {m.annule.motif}</span>}
                </div>
                <p className="rounded-xl bg-slate-50 border-l-4 border-ls-blue-400 px-3 py-2 text-slate-700">{m.motif}</p>
                <div className="flex flex-wrap gap-2">
                  {(m.justificatifs || []).map((j, i) => (
                    <a key={i} href={j.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-slate-200 bg-white text-xs font-bold text-ls-blue-700">
                      {j.pdf ? <FileText className="w-3.5 h-3.5" /> : <ImageIcon className="w-3.5 h-3.5" />}{j.nom || `Justificatif ${i + 1}`}
                    </a>
                  ))}
                </div>
                <details>
                  <summary className="cursor-pointer text-xs font-bold text-ls-blue-700">Voir les personnes</summary>
                  <ul className="mt-2 divide-y divide-slate-100 text-xs">
                    {m.lignes.map((l) => (
                      <li key={`${l.date}_${l.cle}`} className="py-1.5 flex items-center gap-2">
                        <span className="font-mono text-slate-500">{fr(l.date)}</span>
                        <span className="mot-entier font-bold">{l.nom}</span>
                        <span className="ml-auto font-chiffres">{l.montant != null ? formatF(l.montant) : "à confirmer"}</span>
                      </li>
                    ))}
                  </ul>
                </details>
                {!m.annule && liste.peutAnnuler && (
                  <button onClick={() => annuler(m)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-red-200 bg-white text-xs font-bold text-red-700"><Ban className="w-3.5 h-3.5" />Annuler (erreur)</button>
                )}
              </div>
            </Carte>
          ))}
        </>
      )}
    </div>
  );
}

function NouveauMarquage({ sites, onToast, onFini }) {
  const [site, setSite] = useState("");
  const [du, setDu] = useState("");
  const [au, setAu] = useState("");
  const [res, setRes] = useState(null);
  const [cherche, setCherche] = useState(false);
  const [exclus, setExclus] = useState(() => new Set());
  const [q, setQ] = useState("");
  const [justifs, setJustifs] = useState([]);
  const [envoiFichier, setEnvoiFichier] = useState(false);
  const [motif, setMotif] = useState("");
  const [reference, setReference] = useState("");
  const [enCours, setEnCours] = useState(false);

  const chercher = async () => {
    setCherche(true); setRes(null); setExclus(new Set());
    try { setRes(await commandeCaisse("apercuRationsHorsApp", { site, du, au: au || du })); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
    setCherche(false);
  };
  const lignes = res?.lignes || [];
  const visibles = useMemo(() => lignes.filter((l) => !q.trim() || correspondRecherche({ libelle: l.nom, detail: l.poste }, q)), [lignes, q]);
  const gardees = lignes.filter((l) => !exclus.has(l.id));
  const total = gardees.reduce((t, l) => t + (Number(l.montant) || 0), 0);
  const basculer = (id) => setExclus((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const parDate = useMemo(() => {
    const m = new Map();
    for (const l of visibles) { if (!m.has(l.date)) m.set(l.date, []); m.get(l.date).push(l); }
    return [...m.entries()];
  }, [visibles]);

  const ajouterFichiers = async (files) => {
    setEnvoiFichier(true);
    try {
      for (const f of [...files].slice(0, MAX_JUSTIFICATIFS_HORS - justifs.length)) {
        const p = await envoyerProforma(f);
        setJustifs((l) => [...l, { ...p, label: "Justificatif" }]);
      }
    } catch (e) { onToast("❌ " + (e?.message || messageErreur(e)), "err"); }
    setEnvoiFichier(false);
  };

  const pret = gardees.length > 0 && justifs.length > 0 && motif.trim().length >= 4 && !enCours && !envoiFichier;
  const valider = async () => {
    if (!(await confirmer(`Marquer ${gardees.length} journée(s) de rations à ${site} comme payées en dehors de l'application (${formatF(total)}) ? Elles ne pourront plus être envoyées en Caisse.`, { titre: "Rations payées hors application", ok: "Marquer comme payées" }))) return;
    setEnCours(true);
    try {
      const r = await commandeCaisse("marquerRationsHorsApp", { site, du, au: au || du, exclus: [...exclus], justificatifs: justifs, motif: motif.trim(), reference: reference.trim() });
      onToast(`✅ ${r.journees} journée(s) marquées payées${r.ignorees ? ` (${r.ignorees} déjà engagée(s), laissée(s) de côté)` : ""}`);
      onFini();
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); }
    setEnCours(false);
  };

  return (
    <div className="space-y-3">
      <BoutonRetour onClick={onFini}>Rations payées hors application</BoutonRetour>
      <EnTetePage Icone={CircleCheck} titre="Marquer des rations payées" sousTitre="Choisissez le site et les jours, cochez les personnes payées, joignez le justificatif du paiement." />
      <Carte titre="1. Site et jours">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Champ label="Site" requis>
            <Select value={site} onChange={(e) => { setSite(e.target.value); setRes(null); }} className={classeChamp} aria-label="Site">
              <option value="">— Choisir —</option>
              {sites.map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </Champ>
          <Champ label="Du" requis><input type="date" max={aujourdhui()} value={du} onChange={(e) => { setDu(e.target.value); setRes(null); }} className={classeChamp} /></Champ>
          <Champ label="Au"><input type="date" max={aujourdhui()} value={au} onChange={(e) => { setAu(e.target.value); setRes(null); }} className={classeChamp} /></Champ>
        </div>
        <p className="text-xs text-slate-500 mt-2">{MAX_JOURS_HORS} jours au plus à la fois.</p>
        <button disabled={!site || !du || cherche} onClick={chercher}
          className="mt-3 w-full py-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold disabled:from-slate-300 disabled:to-slate-300 inline-flex items-center justify-center gap-2">
          {cherche ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}Chercher les journées pointées
        </button>
      </Carte>

      {res && (
        <>
          <Carte titre={`2. Personnes payées (${gardees.length} sur ${lignes.length})`}>
            {!lignes.length ? (
              <div className="rounded-xl border-2 border-dashed border-slate-200 p-5 text-center text-sm text-slate-500">Aucune journée à marquer sur cette période.</div>
            ) : (
              <>
                <div className="flex items-center gap-2 mb-2">
                  <label className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un nom…" className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 shadow-sm text-sm focus:outline-none focus:ring-2 focus:ring-ls-blue-300" />
                  </label>
                  <button onClick={() => setExclus(new Set())} className="shrink-0 px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-ls-blue-700">Tout cocher</button>
                  <button onClick={() => setExclus(new Set(lignes.map((l) => l.id)))} className="shrink-0 px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-600">Aucun</button>
                </div>
                <div className="space-y-3">
                  {parDate.map(([date, ls]) => (
                    <div key={date}>
                      <div className="text-xs font-bold text-slate-500 mb-1">{fr(date)} · {ls.filter((l) => !exclus.has(l.id)).length} cochée(s)</div>
                      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                        {ls.map((l) => (
                          <li key={l.id}>
                            <label className="flex items-center gap-3 px-3 py-2 cursor-pointer">
                              <input type="checkbox" checked={!exclus.has(l.id)} onChange={() => basculer(l.id)} />
                              <span className="min-w-0 flex-1">
                                <span className="block text-sm font-bold mot-entier">{l.nom}</span>
                                <span className="block text-[11px] text-slate-500 mot-entier">{[l.poste, l.engin, l.raison].filter(Boolean).join(" · ")}</span>
                              </span>
                              <span className="text-sm font-chiffres font-bold">{l.montant != null ? formatF(l.montant) : <span className="text-amber-700 text-xs">à confirmer</span>}</span>
                            </label>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </>
            )}
            {(res.deja || []).length > 0 && (
              <details className="mt-3">
                <summary className="cursor-pointer text-xs font-bold text-slate-600">{res.deja.length} journée(s) déjà engagée(s) (non proposées)</summary>
                <ul className="mt-2 text-xs divide-y divide-slate-100">
                  {res.deja.map((d) => <li key={d.id} className="py-1 flex gap-2"><span className="font-mono text-slate-500">{fr(d.date)}</span><span className="mot-entier">{d.nom}</span><span className="ml-auto text-slate-500 mot-entier">{d.ou}</span></li>)}
                </ul>
              </details>
            )}
          </Carte>

          <Carte titre="3. Justificatif et motif">
            <div className="space-y-3">
              <div>
                <div className="flex flex-wrap gap-2 mb-2">
                  {justifs.map((j, i) => (
                    <span key={j.id} className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-xl border border-emerald-200 bg-emerald-50 text-xs font-bold text-emerald-800">
                      {j.pdf ? <FileText className="w-3.5 h-3.5" /> : <ImageIcon className="w-3.5 h-3.5" />}
                      <a href={j.url} target="_blank" rel="noreferrer" className="mot-entier">{j.nom || `Justificatif ${i + 1}`}</a>
                      <button onClick={() => setJustifs((l) => l.filter((x) => x.id !== j.id))} className="p-0.5 rounded-lg hover:bg-emerald-100" aria-label="Retirer"><X className="w-3.5 h-3.5" /></button>
                    </span>
                  ))}
                </div>
                {justifs.length < MAX_JUSTIFICATIFS_HORS && (
                  <label className={`flex items-center justify-center gap-2 w-full py-4 rounded-2xl border-2 border-dashed text-sm font-bold cursor-pointer ${justifs.length ? "border-slate-200 text-slate-600" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
                    {envoiFichier ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
                    {envoiFichier ? "Envoi…" : "Joindre un fichier ou prendre une photo (PDF, JPG, PNG)"}
                    <input type="file" accept="image/*,application/pdf" multiple className="hidden" disabled={envoiFichier} onChange={(e) => { const f = e.target.files; if (f?.length) ajouterFichiers(f); e.target.value = ""; }} />
                  </label>
                )}
                {!justifs.length && <p className="text-xs text-amber-800 mt-1 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" />{MESSAGE_JUSTIFICATIF_HORS}</p>}
              </div>
              <Champ label="Motif : comment et quand ont-elles été payées ?" requis>
                <textarea rows={3} value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Ex. : payées par Wave (paiement groupé) le 18/12 et le 21/12, en dehors de l'application" className={classeChamp} />
              </Champ>
              <Champ label="Référence du paiement (facultatif)">
                <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Ex. : n° de transaction Wave" className={classeChamp} />
              </Champ>
            </div>
          </Carte>

          <button disabled={!pret} onClick={valider}
            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-bold disabled:from-slate-300 disabled:to-slate-300 inline-flex items-center justify-center gap-2">
            {enCours ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            Marquer {gardees.length} journée(s) comme payées ({formatF(total)})
          </button>
        </>
      )}
    </div>
  );
}
