// =============================================================
// Accueil des Opérations, liste du site (Mme SOULAMA, 29/12/2026) : chaque personne avec sa photo, son nom, son poste et
// son camion, rangée par poste ; une case « Pointage confirmé » et une case « Camion effectif » ; tous les camions, même
// sans chauffeur (en panne : croix rouge). Toucher la photo ou le nom ouvre son programme depuis son arrivée sur le site.
// Les rations se valident d'ici : une personne qui a demandé sa ration est surlignée ; le superviseur en coche plusieurs
// et valide : la demande part en Caisse (même envoi que Pointage › Rations, avec le numéro Wave de chacun).
// =============================================================
import React, { useMemo, useState } from "react";
import { Check, X, Minus, Loader2, Utensils, CalendarDays, Truck, AlertTriangle, MapPin, Gauge, Wallet, Radar } from "lucide-react";
import { indexSuiviCamions, QUESTION_SUIVI_CAMION, MOMENTS_CONVOI, PROBLEMES_CONVOI, estProblemeSuivi, problemeDe, libelleSuivi } from "../../functions/shared/operations/suivi-camions.js";
import { cleMateriel } from "../../functions/shared/maintenance/etats.js";
import { listeSiteOps, GROUPES_AVEC_CAMION } from "../../functions/shared/operations/liste-site.js";
import { situationDe } from "../../functions/shared/pointage/index.js";
import { cleSansOrdre } from "../../functions/shared/planning/index.js";
import { cleMotsTries } from "../../functions/shared/caisse/personnel.js";
import { appeler, messageErreur } from "../session";
import { Fenetre } from "../caisse/ui";
import Select from "../Select";
import VerrouModule from "../VerrouModule";
import { ouvrirPanne } from "../ouvrirPanne";
import { ouvrirModule } from "./AccueilOps";
import { formatF } from "../../functions/shared/caisse/outils.js";
import ProgrammeSite from "./ProgrammeSite";
import ArriveesTransport from "./ArriveesTransport";

const TEINTES = {
  bleu: "bg-ls-blue-50 text-ls-blue-800", gris: "bg-slate-100 text-slate-700", orange: "bg-orange-50 text-orange-800", violet: "bg-purple-50 text-purple-800",
  turquoise: "bg-teal-50 text-teal-800", vert: "bg-emerald-50 text-emerald-800", ambre: "bg-amber-50 text-amber-900", rose: "bg-pink-50 text-pink-800", indigo: "bg-indigo-50 text-indigo-800",
};
const initiales = (nom) => String(nom || "").replace(/'/g, "").split(/[\s-]+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("") || "?";
const jj = (d) => String(d || "").split("-").reverse().join("/");
const CODE = /Code personnel demandé/;

/** Photo ronde (photo du pointage du jour), sinon les initiales */
function Photo({ ligne, teinte, onClick, taille = 48 }) {
  const style = { width: taille, height: taille };
  const corps = ligne.vehicule ? <Truck className="w-5 h-5" /> : ligne.photo
    ? <img src={ligne.photo} alt={`Photo de ${ligne.nom}`} className="w-full h-full object-cover" loading="lazy" />
    : <span className="font-black text-[15px]">{initiales(ligne.nom)}</span>;
  if (!onClick) return <span style={style} className={`rounded-full overflow-hidden flex items-center justify-center shrink-0 ring-2 ring-white shadow ${TEINTES[teinte]}`}>{corps}</span>;
  return <button type="button" onClick={onClick} style={style} aria-label={`Programme de ${ligne.nom} sur le site`} className={`rounded-full overflow-hidden flex items-center justify-center shrink-0 ring-2 ring-white shadow ${TEINTES[teinte]}`}>{corps}</button>;
}

/** Case « Pointage confirmé » : verte cochée, blanche à confirmer (touchable par le valideur), rouge si retournée */
function CasePointage({ ligne, onConfirmer, enCours }) {
  if (ligne.vehicule) return <span className="w-11 flex justify-center text-slate-300"><Minus className="w-5 h-5" /></span>;
  if (ligne.pointage === "confirme") return <span role="img" aria-label="Pointage confirmé" className="w-11 h-11 rounded-xl bg-emerald-500 text-white flex items-center justify-center"><Check className="w-6 h-6" strokeWidth={3} /></span>;
  if (ligne.pointage === "retourne") return <span role="img" aria-label="Pointage retourné : à refaire" title="Retourné : à refaire" className="w-11 h-11 rounded-xl border-2 border-red-400 text-red-500 flex items-center justify-center"><X className="w-5 h-5" strokeWidth={3} /></span>;
  return (
    <button type="button" disabled={!onConfirmer || enCours} onClick={onConfirmer} aria-label={`Confirmer le pointage de ${ligne.nom}`} title={onConfirmer ? "Confirmer le pointage" : "À confirmer par le valideur du site"}
      className="w-11 h-11 rounded-xl border-2 border-slate-300 bg-white hover:border-emerald-400 flex items-center justify-center disabled:hover:border-slate-300">
      {enCours ? <Loader2 className="w-5 h-5 animate-spin text-slate-400" /> : null}
    </button>
  );
}

/** Case « Camion effectif » : au travail (vert), en panne (croix rouge), à l'arrêt (pointillés), pas de camion (tiret) */
function CaseCamion({ ligne }) {
  if (ligne.etatCamion === "travail") return <span role="img" aria-label="Camion au travail" className="w-11 h-11 rounded-xl bg-emerald-500 text-white flex items-center justify-center"><Check className="w-6 h-6" strokeWidth={3} /></span>;
  if (ligne.etatCamion === "panne") return <span role="img" aria-label="Camion en panne" className="w-11 h-11 rounded-xl bg-red-600 text-white flex items-center justify-center"><X className="w-6 h-6" strokeWidth={3} /></span>;
  if (ligne.etatCamion === "arret") return <span role="img" aria-label="Camion à l'arrêt" className="w-11 h-11 rounded-xl border-2 border-dashed border-slate-300 text-slate-500 flex items-center justify-center text-[10px] font-black">Arrêt</span>;
  return <span className="w-11 flex justify-center text-slate-300"><Minus className="w-5 h-5" /></span>;
}

/** Case « Convoi » (v623) : l'agent de suivi confirme que le camion a fait son convoi du début à la fin (vert) ou signale un problème (rouge) */
function CaseSuivi({ ligne, conf, onCocher }) {
  if (!ligne.camion) return <span className="w-11 flex justify-center text-slate-300"><Minus className="w-5 h-5" /></span>;
  const pb = estProblemeSuivi(conf);
  const titre = conf ? `${libelleSuivi(conf)}${conf.par?.nom ? ` · confirmé par ${conf.par.nom}` : ""}` : (onCocher ? "Confirmer le convoi" : "Convoi pas encore confirmé par le suivi des convois");
  const corps = conf && !pb ? <span className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex flex-col items-center justify-center leading-none"><Check className="w-5 h-5" strokeWidth={3} /><span className="text-[9px] font-black">Fait</span></span>
    : pb ? <span className="w-11 h-11 rounded-xl bg-red-600 text-white flex flex-col items-center justify-center leading-none"><X className="w-5 h-5" strokeWidth={3} /><span className="text-[8.5px] font-black">Problème</span></span>
    : <span className={`block w-11 h-11 rounded-xl border-2 ${onCocher ? "border-sky-400 bg-white" : "border-dashed border-slate-300 bg-white"}`} />;
  if (!onCocher) return <span role="img" aria-label={titre} title={titre} className="shrink-0">{corps}</span>;
  return <button type="button" onClick={onCocher} aria-label={`${titre} : ${ligne.camion}`} title={titre} className="shrink-0">{corps}</button>;
}

export default function ListeSiteOps({ ctx, ind, site, date, parc, onToast, sansCamion = {}, sansArrivees = false }) {
  const r = useMemo(() => listeSiteOps({ ind, jours: ctx.joursPointage || [], personnes: ctx.personnes || [], actives: ctx.actives || [], parc: parc || [], site, agentsSuivi: ctx.cfg?.agentsSuivi || [] }),
    [ind, ctx.cfg, ctx.joursPointage, ctx.personnes, ctx.actives, parc, site]);
  const [choix, setChoix] = useState(() => new Set());
  const [programme, setProgramme] = useState(null);
  const [valider, setValider] = useState(null);
  const [enCours, setEnCours] = useState("");
  const [verrou, setVerrou] = useState(null); // action à relancer après le code personnel
  // Confirmations de l'agent de suivi des convois (relues toutes les 2 minutes et après chaque coche)
  const [suivi, setSuivi] = useState({ index: new Map(), peut: false });
  const [suiviOuvert, setSuiviOuvert] = useState(null);
  const lireSuivi = React.useCallback(() => {
    if (!date) return;
    appeler("confirmationsSuiviCamions", { date }).then((x) => setSuivi({ index: indexSuiviCamions(x.confirmations || []), peut: !!x.peut })).catch(() => {});
  }, [date]);
  React.useEffect(() => { lireSuivi(); const t = setInterval(lireSuivi, 120000); return () => clearInterval(t); }, [lireSuivi]);
  const confDe = (l) => (l.camion ? suivi.index.get(cleMateriel(l.camion)) : null);
  const peutAgir = (l) => !!ctx.u && (ctx.u.roleCaisse === "DG" || ctx.u.support || (ctx.ecriture || []).includes(l.site));
  const basculerChoix = (id) => setChoix((x) => { const y = new Set(x); if (y.has(id)) y.delete(id); else y.add(id); return y; });
  const avecCode = async (action) => {
    try { return await action(); } catch (e) {
      if (CODE.test(messageErreur(e))) { setVerrou(() => action); return null; }
      throw e;
    }
  };
  const confirmer = async (l) => {
    setEnCours(l.id);
    try { await avecCode(() => appeler("decisionPointage", { id: l.id, decision: "valider" })); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnCours(""); }
  };
  const demandes = r.groupes.flatMap((g) => g.lignes).filter((l) => l.demande?.statut === "attente" && l.id && peutAgir(l));
  const choisies = demandes.filter((l) => choix.has(l.id));
  const sitesChoisis = [...new Set(choisies.map((l) => l.site))];
  const t = r.totaux;
  const ouvrirCamion = (l) => {
    if (l.etatCamion === "panne") { ouvrirPanne({ id: l.panne?.id || undefined, immat: l.camion, info: { site: l.site, cause: l.panne?.cause, depuis: l.panne?.depuis, jours: l.panne?.jours, chauffeur: l.nom } }); return; }
    try { sessionStorage.setItem("ls-vue-flotte-engin", JSON.stringify(l.camion)); } catch { /* rien */ }
    ouvrirModule("flotte");
  };
  return (
    <section className="space-y-3">
      <div className="px-1 text-[13.5px] text-slate-600 mot-entier">
        <b className="text-[#0B1E45]">{t.personnes}</b> personne{t.personnes > 1 ? "s" : ""} · <b className="text-emerald-700">{t.confirmes}</b> pointage{t.confirmes > 1 ? "s" : ""} confirmé{t.confirmes > 1 ? "s" : ""} ·{" "}
        <b className="text-[#0B1E45]">{t.camions}</b> camion{t.camions > 1 ? "s" : ""} et engin{t.camions > 1 ? "s" : ""}, dont <b className="text-emerald-700">{t.travail}</b> au travail et <b className="text-red-600">{t.panne}</b> en panne
        {(() => {
          const cams = [...new Set(r.groupes.flatMap((g) => g.lignes).filter((l) => l.camion).map((l) => cleMateriel(l.camion)))];
          const vus = cams.map((k) => suivi.index.get(k)).filter(Boolean);
          return cams.length ? <> · Convois : <b className="text-emerald-700">{vus.filter((c) => c.statut === "complet").length}</b> faits du début à la fin, <b className="text-red-600">{vus.filter((c) => estProblemeSuivi(c)).length}</b> avec un problème, <b className="text-slate-700">{cams.length - vus.length}</b> à confirmer</> : null;
        })()}
      </div>
      {demandes.length > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 px-3 py-2.5 flex flex-wrap items-center gap-2">
          <Utensils className="w-5 h-5 text-amber-700 shrink-0" />
          <span className="flex-1 min-w-[180px] text-[13px] font-bold text-amber-900">{demandes.length} demande{demandes.length > 1 ? "s" : ""} de ration à valider (lignes surlignées)</span>
          <button type="button" onClick={() => setChoix(new Set(demandes.map((l) => l.id)))} className="px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-xs font-black text-amber-900">Tout cocher</button>
        </div>
      )}
      {!sansArrivees && <ArriveesTransport site={site} onToast={onToast} />}
      {ind?.surplace?.chargement && <p className="text-center text-xs text-slate-500 py-2 flex items-center justify-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />Lecture du pointage…</p>}
      {!r.groupes.length && !ind?.surplace?.chargement && (
        <div className="rounded-2xl border-2 border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Personne n'a pointé et aucun camion n'est sur ce site à cette date.</div>
      )}
      {r.groupes.map((g) => (
        <div key={g.k} className="rounded-3xl bg-white border border-slate-200 shadow-sm overflow-hidden">
          <div className={`flex items-center gap-2 px-3.5 py-2.5 ${TEINTES[g.teinte]}`}>
            <span className="min-w-0"><span className="text-[15px] font-black">{g.titre}</span>{g.sous && <span className="block text-[11px] font-semibold opacity-80">{g.sous}</span>}</span>
            <span className="px-2 py-0.5 rounded-full bg-white text-[12px] font-black font-chiffres">{g.lignes.length}</span>
            <span className="flex-1" />
            <span className="w-11 text-center text-[10px] font-black leading-tight text-slate-600">Pointage confirmé</span>
            <span className="w-11 text-center text-[10px] font-black leading-tight text-slate-600">Camion effectif</span>
            <span className="w-11 text-center text-[10px] font-black leading-tight text-sky-800">Convoi</span>
          </div>
          {g.lignes.map((l) => {
            const demande = l.demande?.statut === "attente";
            const coche = demande && choix.has(l.id);
            const ouvrir = l.vehicule ? undefined : () => setProgramme(l);
            return (
              <div key={l.cle} className={`flex items-center gap-2.5 px-3 py-2 border-t border-slate-100 ${demande ? "bg-amber-50" : ""}`}>
                {demande && peutAgir(l) ? (
                  <input type="checkbox" checked={coche} onChange={() => basculerChoix(l.id)} aria-label={`Choisir la ration de ${l.nom}`} className="w-5 h-5 shrink-0 accent-amber-600" />
                ) : null}
                <Photo ligne={l} teinte={g.teinte} onClick={ouvrir} />
                <div className="flex-1 min-w-0">
                  {l.vehicule ? (
                    <span className="block text-[14px] font-bold text-slate-500 italic">Aucun chauffeur</span>
                  ) : (
                    <button type="button" onClick={ouvrir} className="block text-left text-[14px] font-black text-[#0B1E45] leading-tight mot-entier hover:underline">{l.nom}</button>
                  )}
                  <span className="block text-[12px] text-slate-500 mot-entier">
                    {l.fonction}
                    {l.camion ? <> · <button type="button" onClick={() => ouvrirCamion(l)} className="font-mono font-bold text-slate-800 hover:underline">{l.camion}</button></> : !l.vehicule && GROUPES_AVEC_CAMION.includes(l.groupe) ? (l.groupe === "dechargement" ? " · Au déchargement (pas de camion)" : l.groupe === "operateurs" ? " · Sans engin" : " · Sans camion") : ""}
                    {!site && l.site ? <> · <MapPin className="inline w-3 h-3 -mt-0.5" />{l.site}</> : null}
                  </span>
                  {(() => {
                    const sc = !l.vehicule && !l.camion && GROUPES_AVEC_CAMION.includes(l.groupe) ? sansCamion[cleMotsTries(l.nom)] : null;
                    return sc ? (
                      <span className={`inline-flex mt-0.5 mr-1 items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black ${sc.jours >= 2 ? "bg-red-100 text-red-800" : "bg-slate-100 text-slate-700"}`}>
                        <CalendarDays className="w-3 h-3" />Sans camion depuis {sc.jours} jour{sc.jours > 1 ? "s" : ""}{sc.jours > 1 ? ` (${jj(sc.depuis)})` : ""}
                      </span>
                    ) : null;
                  })()}
                  {estProblemeSuivi(confDe(l)) && <span className="block text-[11.5px] text-red-700 mot-entier">Convoi : {libelleSuivi(confDe(l))}</span>}
                  {l.etatCamion === "panne" && l.panne?.cause && <span className="block text-[11.5px] text-red-700 mot-entier">En panne : {l.panne.cause}{l.panne.jours ? ` · ${l.panne.jours} j` : ""}</span>}
                  {demande && <span className="inline-flex mt-0.5 items-center gap-1 px-2 py-0.5 rounded-full bg-amber-200 text-amber-900 text-[11px] font-black"><Utensils className="w-3 h-3" />Ration demandée</span>}
                  {l.demande?.statut === "envoyee" && <span className="inline-flex mt-0.5 items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-black"><Check className="w-3 h-3" />Ration envoyée{l.demande.num ? ` · ${l.demande.num}` : ""}</span>}
                </div>
                <CasePointage ligne={l} enCours={enCours === l.id} onConfirmer={l.id && peutAgir(l) && l.pointage === "attente" ? () => confirmer(l) : undefined} />
                <CaseCamion ligne={l} />
                <CaseSuivi ligne={l} conf={confDe(l)} onCocher={suivi.peut && l.camion ? () => setSuiviOuvert(l) : undefined} />
              </div>
            );
          })}
        </div>
      ))}
      {choisies.length > 0 && (
        <div className="sticky bottom-20 z-20 rounded-2xl bg-[#0B1E45] text-white px-3 py-2.5 flex flex-wrap items-center gap-2 shadow-xl">
          <span className="flex-1 min-w-[160px] text-sm font-bold">{choisies.length} ration{choisies.length > 1 ? "s" : ""} choisie{choisies.length > 1 ? "s" : ""}</span>
          <button type="button" onClick={() => setChoix(new Set())} className="px-3 py-2 rounded-xl bg-white/15 text-xs font-bold">Annuler</button>
          <button type="button" disabled={sitesChoisis.length !== 1} onClick={() => setValider({ site: sitesChoisis[0], date, lignes: choisies })}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-sm font-black disabled:from-slate-400 disabled:to-slate-400">
            {sitesChoisis.length > 1 ? "Un seul site à la fois" : `Valider les rations (${choisies.length})`}
          </button>
        </div>
      )}
      {suiviOuvert && <FenetreSuivi ligne={suiviOuvert} date={date} conf={confDe(suiviOuvert)} onClose={() => setSuiviOuvert(null)}
        onFait={(msg) => { setSuiviOuvert(null); lireSuivi(); onToast(msg); }} onToast={onToast} />}
      {programme && <ProgrammeSite ligne={programme} onClose={() => setProgramme(null)} />}
      {valider && <ValiderRations {...valider} avecCode={avecCode} onClose={() => setValider(null)} onFait={() => { setValider(null); setChoix(new Set()); }} onToast={onToast} />}
      {verrou && (
        <Fenetre titre="Code personnel" onClose={() => setVerrou(null)} z="z-[1200]">
          <VerrouModule session={ctx.u} module="pointage" titre="Confirmer avec votre code personnel"
            onOuvert={async () => { const a = verrou; setVerrou(null); try { await a(); onToast("C'est fait."); } catch (e) { onToast("❌ " + messageErreur(e), "err"); } }} onToast={onToast} />
        </Fenetre>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- Confirmation par l'agent de suivi des convois
export function FenetreSuivi({ ligne, date, conf, onClose, onFait, onToast }) {
  const [statut, setStatut] = useState(conf ? (estProblemeSuivi(conf) ? "probleme" : "complet") : "");
  const [probleme, setProbleme] = useState(conf ? problemeDe(conf) : "");
  const [motif, setMotif] = useState(conf?.motif || "");
  const [moment, setMoment] = useState(MOMENTS_CONVOI.includes(conf?.moment) ? conf.moment : "");
  const [lieu, setLieu] = useState(conf?.lieu || "");
  const [envoi, setEnvoi] = useState(false);
  const precision = !!PROBLEMES_CONVOI[probleme]?.precision;
  const manque = statut === "probleme" ? (!probleme ? "Choisissez ce qui s'est passé." : !moment ? "Choisissez à quel moment." : precision && motif.trim().length < 3 ? "Dites en quelques mots ce qui s'est passé." : "") : "";
  const pret = statut === "complet" || (statut === "probleme" && !manque);
  const envoyer = async () => {
    setEnvoi(true);
    try {
      const r = await appeler("confirmerSuiviCamion", { date, immat: ligne.camion, site: ligne.site, service: ligne.service || "jour", statut, probleme, motif, moment, lieu });
      onFait(statut === "probleme" ? `${ligne.camion} : problème enregistré. La Maintenance, le superviseur du site et le coordinateur sont prévenus.`
        : `${ligne.camion} : convoi confirmé.${r?.bon ? ` Bon attendu : ${r.bon.libelle}, à ${r.bon.heure}.` : ""}`);
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  const bouton = (actif, rouge) => `rounded-2xl border-2 px-3 py-4 flex flex-col items-center gap-1 font-black text-[14px] text-center ${actif ? (rouge ? "border-red-600 bg-red-600 text-white" : "border-emerald-600 bg-emerald-600 text-white") : "border-slate-200 bg-white text-slate-800"}`;
  const puce = (actif) => `px-3 py-2 rounded-full text-[12.5px] font-bold border ${actif ? "bg-red-600 border-red-600 text-white" : "bg-white border-slate-300 text-slate-700"}`;
  return (
    <Fenetre titre={`Convoi : ${ligne.camion}`} sous={`${ligne.site || ""} · ${jj(date)}${ligne.nom ? ` · ${ligne.nom}` : ""}`} Icone={Radar} onClose={onClose}>
      {conf && <p className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-[12.5px] text-slate-600">Déjà confirmé : <b>{libelleSuivi(conf)}</b>{conf.par?.nom ? ` par ${conf.par.nom}` : ""}. Vous pouvez changer : l'ancienne réponse reste dans l'historique.</p>}
      <p className="text-[15px] font-black text-[#0B1E45]">{QUESTION_SUIVI_CAMION}</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setStatut("complet")} className={bouton(statut === "complet")}><Check className="w-7 h-7" strokeWidth={3} />Oui, du début à la fin</button>
        <button type="button" onClick={() => setStatut("probleme")} className={bouton(statut === "probleme", true)}><AlertTriangle className="w-7 h-7" />Non, il y a eu un problème</button>
      </div>
      {statut === "complet" && <p className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-[12.5px] text-emerald-800">Un <b>bon attendu</b> est créé tout de suite : {ligne.camion}, {jj(date)}, heure de votre confirmation.</p>}
      {statut === "probleme" && (
        <div className="space-y-3 rounded-2xl bg-red-50/60 border border-red-100 p-3">
          <div>
            <span className="block text-[13px] font-black text-[#0B1E45] mb-1.5">Qu'est-ce qui s'est passé ?</span>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(PROBLEMES_CONVOI).map(([k, p]) => <button key={k} type="button" onClick={() => setProbleme(k)} className={puce(probleme === k)}>{p.libelle}</button>)}
            </div>
          </div>
          <div>
            <span className="block text-[13px] font-black text-[#0B1E45] mb-1.5">À quel moment ?</span>
            <div className="flex flex-wrap gap-1.5">
              {MOMENTS_CONVOI.map((m) => <button key={m} type="button" onClick={() => setMoment(m)} className={puce(moment === m)}>{m}</button>)}
            </div>
          </div>
          <label className="block text-[13px] font-black text-[#0B1E45]">Ce qui s'est passé, en quelques mots{precision ? " (obligatoire)" : " (facultatif)"}
            <textarea value={motif} onChange={(e) => setMotif(e.target.value)} rows={2} maxLength={300} placeholder="Ex. : crevaison pneu arrière, fuite d'huile…"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-ls-blue-500" />
          </label>
          <label className="block text-[13px] font-black text-[#0B1E45]">Où ? (facultatif)
            <input value={lieu} onChange={(e) => setLieu(e.target.value)} maxLength={120} placeholder="Ex. : 12 km après Korhogo"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-ls-blue-500" />
          </label>
          {manque ? <p className="text-[12px] font-bold text-red-700">{manque}</p> : <p className="text-[12px] text-slate-600">La Maintenance, le superviseur du site et le coordinateur seront prévenus tout de suite.</p>}
        </div>
      )}
      <div className="flex gap-2 pt-1">
        <button type="button" onClick={onClose} className="flex-1 px-3 py-3 rounded-xl border border-slate-300 bg-white font-bold text-sm">Annuler</button>
        <button type="button" disabled={!pret || envoi} onClick={envoyer}
          className="flex-[2] px-3 py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black text-sm disabled:from-slate-300 disabled:to-slate-300">
          {envoi ? "Enregistrement…" : "Je confirme"}
        </button>
      </div>
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Programme depuis l'arrivée sur le site
// ---------------------------------------------------------------- Validation des rations choisies
function ValiderRations({ site, date, lignes, avecCode, onClose, onFait, onToast }) {
  const [etape, setEtape] = useState("preparation");
  const [ap, setAp] = useState(null);
  const [erreur, setErreur] = useState("");
  const [waves, setWaves] = useState({});
  const [confirme, setConfirme] = useState(false);
  const [cible, setCible] = useState("");
  const ids = new Set(lignes.map((l) => l.id));
  const preparer = async () => {
    setErreur(""); setEtape("preparation");
    try {
      // 1. Les pointages pas encore confirmés le sont d'abord (le valideur du site seulement)
      for (const l of lignes.filter((x) => x.pointage === "attente")) {
        const ok = await avecCode(() => appeler("decisionPointage", { id: l.id, decision: "valider" }));
        if (ok === null) { setEtape("code"); return; }
      }
      // 2. Le calcul du Pointage pour ce site et ce jour (montant au barème, numéro Wave connu)
      const x = await avecCode(() => appeler("apercuRations", { site, du: date, au: date }));
      if (x === null) { setEtape("code"); return; }
      setAp(x); setCible(x?.regroupables?.[0]?.id || ""); setEtape("choix");
    } catch (e) { setErreur(messageErreur(e)); setEtape("erreur"); }
  };
  React.useEffect(() => { preparer(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const droits = (ap?.droits || []);
  const partent = droits.filter((l) => ids.has(l.id) && !l.dejaDemande);
  const pas = lignes.filter((l) => !partent.some((d) => d.id === l.id)).map((l) => {
    const d = droits.find((x) => x.id === l.id);
    const autre = [...(ap?.aConfirmer || []), ...(ap?.sansDroit || [])].find((x) => x.id === l.id);
    return { nom: l.nom, raison: d?.dejaDemande ? `déjà demandée (${d.dejaDemande})` : autre?.raison || "pas de droit à ration ce jour-là" };
  });
  const waveDe = (l) => waves[cleSansOrdre(l.nom)] ?? l.wave ?? "";
  const manqueWave = partent.filter((l) => !/^0\d{9}$/.test(String(waveDe(l))));
  const total = partent.reduce((s, l) => s + (Number(l.montant) || 0), 0);
  const envoyer = async () => {
    setEtape("envoi");
    try {
      const exclus = droits.filter((l) => !partent.some((d) => d.id === l.id)).map((l) => String(l.id));
      const w = Object.fromEntries(partent.map((l) => [cleSansOrdre(l.nom), String(waveDe(l))]));
      const x = await avecCode(() => appeler("soumettreLotRations", { site, du: date, au: date, exclus, montants: {}, montantsConfirmes: true, waves: w, ...(cible ? { ajouterA: cible } : { mode: ap?.modes?.[0] || "" }) }));
      if (x === null) { setEtape("choix"); return; }
      onToast(x.regroupe ? `✅ ${x.ajoutees} ration(s) ajoutée(s) à la demande ${x.num}` : `✅ Rations envoyées en Caisse : ${x.num}, ${formatF(x.total)}`);
      onFait();
    } catch (e) { setErreur(messageErreur(e)); setEtape("choix"); }
  };
  return (
    <Fenetre titre="Valider les rations" sous={`${site} · ${jj(date)}`} Icone={Utensils} onClose={onClose}>
      {["preparation", "envoi"].includes(etape) && <p className="py-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />{etape === "envoi" ? "Envoi en Caisse…" : "Confirmation des pointages et calcul…"}</p>}
      {etape === "code" && <p className="text-sm text-slate-600">Saisissez votre code personnel, puis touchez « Recommencer ».<button onClick={preparer} className="ml-2 font-bold text-ls-blue-700">Recommencer</button></p>}
      {erreur && <div className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-sm text-red-800 flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />{erreur}</div>}
      {etape === "choix" && ap && (<>
        {!ap.peutEnvoyer && <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[12.5px] text-amber-900">Les rations de {site} sont envoyées par {(ap.valideurs || []).join(", ") || "le valideur du site"}.</div>}
        <div className="space-y-1.5">
          {partent.map((l) => (
            <div key={l.id} className="rounded-xl border border-slate-200 px-2.5 py-2 flex flex-wrap items-center gap-2">
              <span className="flex-1 min-w-[150px] text-[13px] font-black text-[#0B1E45] mot-entier">{l.nom}</span>
              <span className="text-[13px] font-black font-chiffres">{formatF(l.montant)}</span>
              <input value={waveDe(l)} inputMode="numeric" placeholder="N° Wave (10 chiffres)" aria-label={`Numéro Wave de ${l.nom}`}
                onChange={(e) => { setConfirme(false); setWaves((x) => ({ ...x, [cleSansOrdre(l.nom)]: e.target.value.replace(/\D/g, "").slice(0, 10) })); }}
                className={`w-40 rounded-lg border px-2 py-1.5 text-sm font-mono ${/^0\d{9}$/.test(String(waveDe(l))) ? "border-slate-300" : "border-red-400 bg-red-50"}`} />
              <span className="basis-full text-[11px] text-slate-500 mot-entier">{l.raison || l.libelle || ""}</span>
            </div>
          ))}
        </div>
        {pas.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[12px] text-slate-700 space-y-0.5">
            <div className="font-black">Pas envoyées ({pas.length})</div>
            {pas.map((x) => <div key={x.nom} className="mot-entier">{x.nom} : {x.raison}</div>)}
          </div>
        )}
        {partent.length > 0 && (<>
          {(ap.regroupables || []).length > 0 && (
            <label className="block text-[12.5px] text-slate-700">Ajouter à une demande du site encore sans validation
              <Select value={cible} onChange={(e) => setCible(e.target.value)} aria-label="Demande à compléter" className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
                <option value="">Nouvelle demande</option>
                {ap.regroupables.map((d) => <option key={d.id} value={d.id}>{d.num} · {d.nb} ration(s) · {formatF(d.total)}</option>)}
              </Select>
            </label>
          )}
          <label className="flex items-start gap-2 text-[13px] font-bold text-slate-800">
            <input type="checkbox" checked={confirme} onChange={(e) => setConfirme(e.target.checked)} className="mt-0.5 w-5 h-5 accent-emerald-600" />
            Je confirme les montants : {partent.length} ration{partent.length > 1 ? "s" : ""}, total {formatF(total)}
          </label>
          {manqueWave.length > 0 && <p className="text-[12px] font-bold text-red-700">Numéro Wave à saisir pour : {manqueWave.map((l) => l.nom).join(", ")}.</p>}
          <button type="button" disabled={!confirme || manqueWave.length > 0 || !ap.peutEnvoyer} onClick={envoyer}
            className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black disabled:from-slate-300 disabled:to-slate-300">
            Envoyer en Caisse ({formatF(total)})
          </button>
        </>)}
      </>)}
    </Fenetre>
  );
}
