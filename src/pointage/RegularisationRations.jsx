// =====================================================================
// RATIONS À RÉTABLIR (Mme SOULAMA, 20/12/2026) : chaque chauffeur dont une journée « sans camion » a été payée 0 F coche,
// jour par jour, ce qu'il faisait (sept cases de la fiche de vérification) ; le superviseur valideur du site confirme,
// corrige ou refuse ; la journée confirmée revient au calcul des rations (Pointage > Rations) et part en Caisse.
// Logique : functions/shared/rations/regularisation.js ; serveur : functions/regularisation-rations.js.
// =====================================================================
import React, { useEffect, useMemo, useState } from "react";
import { Wallet, Send, Check, X, RefreshCw, Users, CalendarDays, BellRing, CheckCircle2, Clock, Undo2, MapPin } from "lucide-react";
import { EnTeteModule, EnTetePage, ChargementZone, BoutonRetour, nomAffiche, ValeurAjustee } from "../habillage";
import { Carte, classeChamp } from "../caisse/ui";
import Select from "../Select";
import { confirmer, demanderTexte } from "../Dialogues";
import { appeler, messageErreur } from "../session";
import { CHOIX_REGUL, choixRegul } from "../../functions/shared/rations/regularisation.js";

const F = (n) => (n == null ? "—" : `${Math.round(Number(n) || 0).toLocaleString("fr-FR")} F`);
const jourFr = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "2-digit", month: "long", timeZone: "UTC" }) : "");
const court = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "");
const BOUTON = "py-3 rounded-2xl font-black flex items-center justify-center gap-1.5 text-white disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none";

function Pastille({ r }) {
  if (r.etat === "validee") return <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-black whitespace-nowrap">Confirmée</span>;
  if (r.etat === "proposee") return <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-black whitespace-nowrap">Chez le superviseur</span>;
  return <span className="px-2 py-0.5 rounded-full bg-ls-blue-100 text-ls-blue-800 text-[11px] font-black whitespace-nowrap">À cocher</span>;
}

/** Les sept cases, chacune avec son montant à la date */
function Cases({ r, valeur, onChange, desactive }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
      {CHOIX_REGUL.map((c) => {
        const choisi = valeur === c.k;
        return (
          <button key={c.k} type="button" disabled={desactive} onClick={() => onChange(c.k)}
            className={`min-h-[48px] rounded-xl border-2 px-3 py-2 text-left flex items-center gap-2 ${choisi ? (c.montant === "zero" ? "bg-slate-700 border-slate-700 text-white" : "bg-emerald-600 border-emerald-600 text-white") : "bg-white border-slate-200 text-slate-800"} disabled:opacity-60`}>
            <span className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 ${choisi ? "bg-white border-white" : "border-slate-300"}`}>{choisi && <Check className="w-3.5 h-3.5 text-emerald-700" />}</span>
            <span className="flex-1 min-w-0">
              <span className="block text-[13px] font-black mot-entier">{c.libelle}</span>
              <span className={`block text-[11px] mot-entier ${choisi ? "text-white/85" : "text-slate-500"}`}>{c.sous}</span>
            </span>
            <span className="text-sm font-black font-chiffres tabular-nums whitespace-nowrap">{F(r.montants?.[c.k])}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Le chauffeur : ses journées, une par une */
function MesJournees({ mes, onEnvoye, onToast }) {
  const [rep, setRep] = useState({});
  const [notes, setNotes] = useState({});
  const [envoi, setEnvoi] = useState(false);
  const ouvertes = mes.filter((r) => r.etat !== "validee").sort((a, b) => a.date.localeCompare(b.date));
  const faites = mes.filter((r) => r.etat === "validee").sort((a, b) => a.date.localeCompare(b.date));
  const valeur = (r) => rep[r.id] ?? (r.etat === "proposee" ? r.choix : null);
  const pretes = ouvertes.filter((r) => rep[r.id] && rep[r.id] !== (r.etat === "proposee" ? r.choix : null));
  const sansReponse = ouvertes.filter((r) => !valeur(r));
  const total = faites.reduce((t, r) => t + (r.montants?.[r.choix] || 0), 0);
  const toutPareil = (k) => setRep((x) => ({ ...x, ...Object.fromEntries(sansReponse.map((r) => [r.id, k])) }));
  const envoyer = async () => {
    setEnvoi(true);
    try {
      await appeler("repondreRegularisation", { reponses: pretes.map((r) => ({ id: r.id, choix: rep[r.id], note: notes[r.id] || "" })) });
      onToast?.(`${pretes.length} journée(s) envoyée(s) à votre superviseur.`);
      setRep({}); setNotes({}); onEnvoye();
    } catch (e) { onToast?.(messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  return (
    <Carte titre="Mes journées à rétablir" Icone={CalendarDays}>
      <p className="text-sm text-slate-600">Pour chaque jour, touchez ce que vous faisiez sur le site. Votre superviseur confirmera ensuite, puis la ration sera payée dans la demande de ration du site.</p>
      {faites.length > 0 && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 flex items-center gap-3">
          <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
          <div className="flex-1 text-sm text-emerald-900"><b>{faites.length} journée(s) confirmée(s)</b> par le superviseur</div>
          <ValeurAjustee className="text-lg font-black text-emerald-800 font-chiffres">{F(total)}</ValeurAjustee>
        </div>
      )}
      {sansReponse.length > 1 && (
        <div className="rounded-2xl border border-ls-blue-200 bg-ls-blue-50 p-3 space-y-1.5">
          <div className="text-xs font-bold text-ls-blue-900">Même situation pour les {sansReponse.length} jours pas encore cochés :</div>
          <Select value="" onChange={(e) => e.target.value && toutPareil(e.target.value)} aria-label="Situation pour tous les jours">
            <option value="">— Choisir —</option>
            {CHOIX_REGUL.map((c) => <option key={c.k} value={c.k}>{c.libelle}</option>)}
          </Select>
        </div>
      )}
      <div className="space-y-3">
        {ouvertes.map((r) => (
          <div key={r.id} className={`rounded-2xl border-2 p-3 space-y-2 ${valeur(r) ? "border-emerald-200 bg-white" : "border-slate-200 bg-white"}`}>
            <div className="flex items-start gap-2">
              <span className="w-10 h-10 rounded-xl bg-ls-blue-100 text-ls-blue-700 flex flex-col items-center justify-center shrink-0 leading-none">
                <span className="text-sm font-black font-chiffres">{r.date.slice(8, 10)}</span><span className="text-[9px] font-bold">{court(r.date).slice(3)}</span>
              </span>
              <div className="flex-1 min-w-0">
                <div className="font-black text-[#0B1E45] first-letter:uppercase">{jourFr(r.date)}</div>
                <div className="text-[11.5px] text-slate-500 mot-entier"><MapPin className="w-3 h-3 inline -mt-0.5" /> {r.site}{r.motifInitial ? ` · pointé « ${r.motifInitial} »` : ""}</div>
              </div>
              <Pastille r={r} />
            </div>
            {r.refus && <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-[12.5px] text-red-800"><b>Refusé par {r.refus.par} :</b> {r.refus.motif}. Cochez de nouveau.</div>}
            <Cases r={r} valeur={valeur(r)} onChange={(k) => setRep((x) => ({ ...x, [r.id]: k }))} />
            {rep[r.id] && <input value={notes[r.id] || ""} onChange={(e) => setNotes((x) => ({ ...x, [r.id]: e.target.value }))} placeholder="Précision (facultatif)" className={classeChamp} maxLength={300} />}
          </div>
        ))}
        {!ouvertes.length && <div className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">Plus rien à cocher. Merci.</div>}
      </div>
      {ouvertes.length > 0 && (
        <button type="button" disabled={!pretes.length || sansReponse.length > 0 || envoi} onClick={envoyer} className={`${BOUTON} w-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600`}>
          <Send className="w-5 h-5" /> {envoi ? "Envoi…" : !sansReponse.length && pretes.length ? `Envoyer à mon superviseur (${pretes.length} jour${pretes.length > 1 ? "s" : ""})` : sansReponse.length ? `Cochez une situation pour chaque jour (${sansReponse.length} à cocher)` : "Rien de nouveau à envoyer"}
        </button>
      )}
    </Carte>
  );
}

/** Le superviseur : journées de ses sites, par personne */
function AConfirmer({ liste, onFait, onToast }) {
  const [corr, setCorr] = useState({});
  const [envoi, setEnvoi] = useState(false);
  const [pret, setPret] = useState(null);
  const parSite = useMemo(() => {
    const m = new Map();
    for (const r of [...liste].sort((a, b) => a.site.localeCompare(b.site) || a.nom.localeCompare(b.nom) || a.date.localeCompare(b.date))) {
      if (!m.has(r.site)) m.set(r.site, new Map());
      const p = m.get(r.site);
      if (!p.has(r.nom)) p.set(r.nom, []);
      p.get(r.nom).push(r);
    }
    return m;
  }, [liste]);
  const choixDe = (r) => corr[r.id] ?? r.choix ?? "";
  const peutValider = (r) => !!choixDe(r) && (r.etat === "proposee" || r.sansCompte);
  const envoyer = async (decisions) => {
    if (!decisions.length) return;
    setEnvoi(true);
    try {
      const res = await appeler("deciderRegularisation", { decisions });
      onToast?.(`${res.valides} confirmée(s)${res.refuses ? `, ${res.refuses} refusée(s)` : ""}.`);
      if (res.sites?.length) setPret(res);
      setCorr({}); onFait();
    } catch (e) { onToast?.(messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  const valider = (rs) => envoyer(rs.filter(peutValider).map((r) => ({ id: r.id, decision: "valider", choix: choixDe(r) })));
  const refuser = async (r) => {
    const motif = await demanderTexte(`Pourquoi refuser la journée du ${court(r.date)} de ${nomAffiche(r.nom)} ? Le chauffeur devra cocher de nouveau.`, { titre: "Refuser", ok: "Refuser", min: 4, placeholder: "Motif" });
    if (motif) envoyer([{ id: r.id, decision: "refuser", motif }]);
  };
  return (
    <Carte titre="À confirmer (superviseur)" Icone={Users}>
      <p className="text-sm text-slate-600">Vérifiez la case cochée par chaque chauffeur. Vous pouvez la corriger avant de confirmer. Pour une personne sans compte, cochez et confirmez directement.</p>
      {pret && (
        <div className="rounded-2xl bg-emerald-50 border-2 border-emerald-300 p-3 text-sm text-emerald-900 space-y-1">
          <div className="font-black flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> Rations prêtes à envoyer</div>
          {pret.sites.map((s) => <div key={s.site}>Pointage &gt; Rations : <b>{s.site}</b>, du {court(s.du)} au {court(s.au)}, puis « Calculer » et « Envoyer en Caisse ».</div>)}
          {pret.ajouts?.length > 0 && <div>{pret.ajouts.length} journée(s) ajoutée(s) directement à une demande de ration déjà ouverte.</div>}
        </div>
      )}
      {!liste.length && <div className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">Rien à confirmer pour vos sites.</div>}
      {[...parSite].map(([site, personnes]) => (
        <div key={site} className="space-y-2">
          <div className="text-sm font-black text-[#0B1E45] flex items-center gap-1.5 pt-1"><MapPin className="w-4 h-4 text-ls-orange-500" /> {site} · {[...personnes.values()].flat().length} journée(s)</div>
          {[...personnes].map(([nom, rs]) => {
            const prets = rs.filter(peutValider);
            return (
              <div key={nom} className="rounded-2xl border-2 border-slate-200 bg-white p-3 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="w-9 h-9 rounded-full bg-violet-100 text-violet-700 flex items-center justify-center text-xs font-black shrink-0">{nom.split(" ").map((x) => x[0]).slice(0, 2).join("")}</span>
                  <div className="flex-1 min-w-0">
                    <div className="font-black text-[#0B1E45] mot-entier">{nomAffiche(nom)}</div>
                    <div className="text-[11px] text-slate-500">{rs[0].sansCompte ? "Sans compte : cochez pour lui" : `${rs.filter((r) => r.etat === "proposee").length} cochée(s) sur ${rs.length}`}</div>
                  </div>
                  {prets.length > 1 && (
                    <button type="button" disabled={envoi} onClick={async () => { if (await confirmer(`Confirmer les ${prets.length} journées de ${nomAffiche(nom)} ?`, { titre: "Tout confirmer", ok: "Confirmer" })) valider(prets); }}
                      className="px-3 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-xs font-black whitespace-nowrap">Tout confirmer ({prets.length})</button>
                  )}
                </div>
                {rs.map((r) => {
                  const k = choixDe(r);
                  return (
                    <div key={r.id} className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 space-y-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-black text-[#0B1E45] first-letter:uppercase">{jourFr(r.date)}</span>
                        <Pastille r={r} />
                        {r.motifInitial && <span className="text-[11px] text-slate-500">pointé « {r.motifInitial} »</span>}
                      </div>
                      {r.etat === "a_remplir" && !r.sansCompte ? (
                        <div className="text-[12.5px] text-slate-600 flex items-center gap-1.5"><Clock className="w-4 h-4 text-slate-400" /> Le chauffeur n'a pas encore coché.{r.refus ? ` (refusé : ${r.refus.motif})` : ""}</div>
                      ) : (
                        <>
                          {r.note && <div className="text-[12.5px] text-slate-700">Précision du chauffeur : « {r.note} »</div>}
                          <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                            <div className="flex-1 min-w-0">
                              <Select value={k} onChange={(e) => setCorr((x) => ({ ...x, [r.id]: e.target.value }))} aria-label="Situation">
                                <option value="">— Situation —</option>
                                {CHOIX_REGUL.map((c) => <option key={c.k} value={c.k}>{`${c.libelle} · ${F(r.montants?.[c.k])}`}</option>)}
                              </Select>
                            </div>
                            <div className="flex gap-2">
                              <button type="button" disabled={envoi || !peutValider(r)} onClick={() => valider([r])} className="flex-1 sm:flex-none px-3 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-sm font-black flex items-center justify-center gap-1 disabled:from-slate-300 disabled:to-slate-300">
                                <Check className="w-4 h-4" /> Confirmer
                              </button>
                              {r.etat === "proposee" && (
                                <button type="button" disabled={envoi} onClick={() => refuser(r)} className="px-3 py-2.5 rounded-xl bg-white border-2 border-red-200 text-red-700 text-sm font-black flex items-center gap-1"><Undo2 className="w-4 h-4" /> Refuser</button>
                              )}
                            </div>
                          </div>
                          {r.choix && k && k !== r.choix && <div className="text-[11.5px] text-amber-800">Corrigé : le chauffeur avait coché « {choixRegul(r.choix)?.libelle} ».</div>}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      ))}
    </Carte>
  );
}

/** Direction : envoyer les notifications, suivre l'avancement */
function Lancement({ lance, avancement, onFait, onToast }) {
  const [apercu, setApercu] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const voir = async () => {
    setEnvoi(true);
    try { setApercu(await appeler("lancerRegularisationRations", {})); } catch (e) { onToast?.(messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  const lancer = async () => {
    if (!(await confirmer(`Envoyer la notification à ${apercu.personnes} personne(s) pour ${apercu.journees} journée(s) ? Les superviseurs des sites seront prévenus.`, { titre: "Envoyer maintenant", ok: "Envoyer" }))) return;
    setEnvoi(true);
    try {
      const r = await appeler("lancerRegularisationRations", { mode: "envoyer" });
      onToast?.(`Envoyé : ${r.ecrits} journée(s), ${r.notifiees} chauffeur(s) prévenu(s) sur leur téléphone.`);
      setApercu(null); onFait();
    } catch (e) { onToast?.(messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  return (
    <Carte titre="Direction : notifications" Icone={BellRing}>
      {avancement?.total > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {[["À cocher", avancement.aRemplir, "text-ls-blue-700"], ["Chez le superviseur", avancement.proposees, "text-amber-700"], ["Confirmées", avancement.validees, "text-emerald-700"]].map(([l, n, c]) => (
            <div key={l} className="rounded-2xl bg-white border border-slate-200 p-2.5 text-center">
              <div className={`text-2xl font-black font-chiffres ${c}`}>{n}</div><div className="text-[11px] text-slate-500 font-bold">{l}</div>
            </div>
          ))}
        </div>
      )}
      {lance && <p className="text-xs text-slate-500">Dernier envoi le {new Date(lance.lanceLe).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} par {lance.par} : {lance.journees} journée(s), {lance.personnes} personne(s).</p>}
      {!apercu ? (
        <button type="button" disabled={envoi} onClick={voir} className={`${BOUTON} w-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500`}><RefreshCw className="w-5 h-5" /> {envoi ? "Recherche…" : "Chercher les journées à 0 F"}</button>
      ) : (
        <div className="space-y-2">
          <div className="rounded-2xl bg-ls-blue-50 border border-ls-blue-200 p-3 text-sm text-ls-blue-900 space-y-1">
            <div><b>{apercu.journees}</b> journée(s) sans camion à 0 F, <b>{apercu.personnes}</b> personne(s) (dont {apercu.sansCompte} sans compte), du {court(apercu.du)} au {court(apercu.au)}.</div>
            {apercu.dejaPayees > 0 && <div>{apercu.dejaPayees} journée(s) laissée(s) de côté : déjà payée(s) par une demande de ration de la Caisse.</div>}
            <div className="text-xs">{apercu.sites.map((s) => `${s.site} : ${s.n}`).join(" · ")}</div>
          </div>
          <button type="button" disabled={envoi || !apercu.journees} onClick={lancer} className={`${BOUTON} w-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600`}><Send className="w-5 h-5" /> {envoi ? "Envoi…" : "Envoyer les notifications maintenant"}</button>
          <button type="button" onClick={() => setApercu(null)} className="w-full text-sm font-bold text-slate-500 flex items-center justify-center gap-1"><X className="w-4 h-4" /> Annuler</button>
        </div>
      )}
    </Carte>
  );
}

export default function RegularisationRations({ session, onMenu, onToast, onRetour = null, libelleRetour = "Retour" }) {
  const [d, setD] = useState(null);
  const [n, setN] = useState(0);
  const recharger = () => setN((x) => x + 1);
  useEffect(() => {
    let vivant = true;
    appeler("listerRegularisations", {}).then((r) => vivant && setD(r)).catch((e) => { if (vivant) { setD({ mes: [], aConfirmer: [], recentes: [] }); onToast?.(messageErreur(e), "err"); } });
    return () => { vivant = false; };
  }, [n]);
  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <EnTeteModule module="Rations à rétablir" session={session} onMenu={onMenu} recherche={false} />
      <main className="max-w-3xl mx-auto p-4 space-y-4">
        {onRetour && <BoutonRetour onClick={onRetour}>{libelleRetour}</BoutonRetour>}
        <EnTetePage Icone={Wallet} titre="Rations à rétablir" sousTitre="Toute personne sur le site a une ration : seul le montant change. Cochez, le superviseur confirme, la ration est payée." />
        {!d ? <ChargementZone texte="Chargement…" /> : (
          <>
            {d.direction && <Lancement lance={d.lance} avancement={d.avancement} onFait={recharger} onToast={onToast} />}
            {d.mes?.length > 0 && <MesJournees mes={d.mes} onEnvoye={recharger} onToast={onToast} />}
            {(d.aConfirmer?.length > 0 || (d.recentes?.length > 0)) && <AConfirmer liste={d.aConfirmer || []} onFait={recharger} onToast={onToast} />}
            {d.recentes?.length > 0 && (
              <Carte titre="Déjà confirmées" Icone={CheckCircle2}>
                <div className="divide-y divide-slate-100">
                  {d.recentes.map((r) => (
                    <div key={r.id} className="py-2 flex items-center gap-2 text-sm">
                      <span className="font-chiffres font-bold text-slate-500 w-12 shrink-0">{court(r.date)}</span>
                      <span className="flex-1 min-w-0 mot-entier"><b>{nomAffiche(r.nom)}</b> · {choixRegul(r.choix)?.libelle}</span>
                      <span className="font-black font-chiffres whitespace-nowrap">{F(r.montants?.[r.choix])}</span>
                    </div>
                  ))}
                </div>
              </Carte>
            )}
            {!d.direction && !d.mes?.length && !d.aConfirmer?.length && !d.recentes?.length && (
              <div className="rounded-2xl border-2 border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">Aucune ration à rétablir pour vous.</div>
            )}
            <button type="button" onClick={recharger} className="w-full text-sm font-bold text-ls-blue-700 flex items-center justify-center gap-1.5"><RefreshCw className="w-4 h-4" /> Actualiser</button>
          </>
        )}
      </main>
    </div>
  );
}
