// =============================================================
// Pannes du site et « Réparé » (Mme SOULAMA, 16/12/2026) : toutes les pannes en cours du site, déclarées par les
// chauffeurs (Pointage), le journal du jour, les Opérations ou la Maintenance, et les camions vus en panne au pointage
// sans ticket. Un maintenancier touche « Réparé », dit ce qui a été fait : la panne est close, le camion redevient
// opérationnel et le chauffeur est prévenu qu'il peut reprendre le travail.
// Logique : functions/shared/maintenance/reparation.js ; serveur : functions/reparations.js (declarerRepare).
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Truck, Wrench, CheckCircle2, XCircle, User, Clock, FileText, Siren, Inbox, Loader2, Smartphone, ShieldCheck } from "lucide-react";
import { Carte, Fenetre, classeChamp } from "../caisse/ui";
import { Champ } from "../hse/habillageHse";
import { appeler, messageErreur } from "../session";
import { ouvrirPanne } from "../ouvrirPanne";
import { pannesDuSite, peutDeclarerRepare, etatReponse, STATUTS_REPARATION } from "../../functions/shared/maintenance/reparation.js";
import { libelleRoulante, delaiDepasse } from "../../functions/shared/maintenance/panne-roulante.js";
import { libellePoints, pointsDuTicket } from "../../functions/shared/pointage/securite.js";

const jjh = (ms) => { if (!ms) return "—"; const d = new Date(ms); return `${d.toLocaleDateString("fr-FR")} ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`; };

export function useImmobilisationsPointage(demo) {
  const [liste, setListe] = useState(demo !== undefined ? demo : null);
  const [aVerifier, setAVerifier] = useState([]);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (demo !== undefined) return undefined;
    let vivant = true;
    appeler("listerImmobilisations", {}).then((r) => { if (vivant) { setListe(r.liste || []); setAVerifier(r.aVerifier || []); } }).catch(() => vivant && setListe([]));
    return () => { vivant = false; };
  }, [n]); // eslint-disable-line react-hooks/exhaustive-deps
  return { liste: liste || [], aVerifier, relire: () => setN((x) => x + 1) };
}

/** Camions en panne à la Maintenance mais vus au travail (pointage, convoi, clôture, bennage, Drive ; 16 et 18/12/2026) : remise en service */
function EnPanneAuTravail({ liste, site, peut, onToast, onFait }) {
  const [envoi, setEnvoi] = useState(false);
  const ici = liste.filter((x) => ["panne", "attente_piece", "arret"].includes(x.etat) && (!site || x.site === site));
  if (!ici.length) return null;
  const regulariser = async () => {
    setEnvoi(true);
    try {
      const r = await appeler("regulariserCamionsTravail", { mode: "appliquer" });
      const n = (r.faits || []).filter((x) => x.fait).length;
      onToast(`✅ ${n} camion${n > 1 ? "s" : ""} remis en service : vu${n > 1 ? "s" : ""} au travail.`);
      onFait?.();
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  const jj = (d) => String(d || "").split("-").reverse().join("/");
  return (
    <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-3 space-y-2">
      <div className="flex items-start gap-2 text-[13px] font-black text-amber-950"><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
        {ici.length} camion{ici.length > 1 ? "s" : ""} en panne à la Maintenance mais vu{ici.length > 1 ? "s" : ""} au travail depuis</div>
      <ul className="space-y-1 text-[12px] text-amber-950">
        {ici.map((x) => <li key={x.immat} className="mot-entier cursor-pointer underline decoration-dotted" title="Voir la panne"
          onClick={() => ouvrirPanne({ id: x.panne, immat: x.immat, info: { site: x.site, cause: x.cause, depuis: x.depuis, jours: x.jours, chauffeur: x.chauffeur, source: `Maintenance (vu au travail : ${x.preuve || "pointage"})` } })}><b className="font-mono">{x.immat}</b>{!site && x.site ? ` (${x.site})` : ""} : en panne depuis le {jj(x.depuis)}, au travail le {jj(x.dernierTravail)} ({(x.preuve || "pointage").toLowerCase()}){x.chauffeur ? ` · ${x.chauffeur}` : ""}</li>)}
      </ul>
      {peut ? (
        <button onClick={regulariser} disabled={envoi} className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 disabled:from-slate-300 disabled:to-slate-300 text-white text-sm font-black inline-flex items-center justify-center gap-1.5">
          {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}Les remettre en service (tous les sites)
        </button>
      ) : <p className="text-[11px] text-amber-900">La Direction, M. Boris ou le responsable de la Maintenance peuvent les remettre en service.</p>}
    </div>
  );
}

function FenetreRepare({ ligne, onToast, onClose, onFait }) {
  const [note, setNote] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const chauffeurs = ligne.chauffeurs || [];
  const valider = async () => {
    setEnvoi(true);
    try {
      const r = await appeler("declarerRepare", ligne.sorte === "ticket" ? { entreeId: ligne.id, note } : { immat: ligne.immat, chauffeurs, note });
      onToast(r.autrePanne
        ? `✅ Panne fermée. ${ligne.immat} a encore une autre panne ouverte : il reste immobilisé.`
        : `✅ ${ligne.immat} réparé et de nouveau opérationnel${r.chauffeurs?.length ? ` : ${r.chauffeurs.join(", ")} prévenu(s), il(s) peu${r.chauffeurs.length > 1 ? "vent" : "t"} reprendre le travail` : ""}.`);
      onFait?.();
      onClose();
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); setEnvoi(false); }
  };
  return (
    <Fenetre titre={`${ligne.immat} réparé`} Icone={CheckCircle2} sous={ligne.numero || ligne.origine} onClose={onClose}>
      <div className="space-y-3">
        {ligne.description && <div className="rounded-xl bg-red-50 border border-red-100 px-3 py-2 text-sm text-red-900 mot-entier"><b>Panne : </b>{ligne.description}</div>}
        <Champ label="Ce qui a été réparé" requis Icone={Wrench} teinte="vert">
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={250} className={classeChamp} placeholder="Ex. démarreur changé, essai fait sur 5 km" />
        </Champ>
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-[12.5px] text-emerald-900 flex gap-2">
          <Smartphone className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Le camion redevient opérationnel tout de suite.{chauffeurs.length ? ` ${chauffeurs.join(", ")} ${chauffeurs.length > 1 ? "sont prévenus qu'ils peuvent" : "est prévenu qu'il peut"} reprendre le travail ; il confirmera la réparation à son pointage (ou le chauffeur qui pointera sur ce camion).` : " Le chauffeur n'est pas connu : celui qui pointera sur ce camion confirmera la réparation."} Le superviseur et le responsable des opérations confirment aussi. Si l'un d'eux répond non, le camion repasse en panne et la Direction est prévenue.</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={onClose} className="py-3 rounded-xl bg-white border border-slate-200 font-bold text-sm text-slate-700">Annuler</button>
          <button onClick={valider} disabled={envoi || note.trim().length < 3}
            className="py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md inline-flex items-center justify-center gap-1.5">
            {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}Réparé
          </button>
        </div>
      </div>
    </Fenetre>
  );
}

/** Réparations déclarées : confirmation du superviseur ou du responsable des opérations (16/12/2026) */
// ---------------------------------------------------------------- Freinage signalé au contrôle avant départ (20/12/2026)
const jjf = (ms) => (ms ? new Date(ms).toLocaleDateString("fr-FR") : "");
function SuiviFreinage({ f }) {
  const dernier = (f.suivi || []).slice(-1)[0];
  return (
    <div className="mt-1.5 rounded-xl bg-red-50 border border-red-200 px-2.5 py-1.5 text-[11.5px] text-red-900 mot-entier">
      <b>{libellePoints(pointsDuTicket(f))} signalé{pointsDuTicket(f).length > 1 ? "s" : ""} le {jjf(f.depuis)}</b>{f.chauffeur ? ` par ${f.chauffeur}` : ""}. Le camion n'est pas bloqué ; la Maintenance du site, M. Boris et Loïc sont relancés chaque matin jusqu'à « Réparé ».
      {dernier && <div className="mt-0.5 text-red-800">Dernière réponse ({jjf(dernier.at)}, {dernier.par?.nom || "?"}) : {dernier.reponse === "conteste" ? "réparation contestée" : "pas encore réparé"}{dernier.note ? ` — ${dernier.note}` : ""}</div>}
    </div>
  );
}
function FenetrePasEncore({ ligne, onToast, onClose, onFait }) {
  const [note, setNote] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const valider = async () => {
    setEnvoi(true);
    try {
      await appeler("freinagePasRepare", { entreeId: ligne.id, note });
      onToast?.(`${ligne.immat} : réponse enregistrée. La question reviendra demain matin.`);
      onFait?.(); onClose();
    } catch (e) { onToast?.(messageErreur(e), "err"); setEnvoi(false); }
  };
  return (
    <Fenetre titre={`${libellePoints(pointsDuTicket(ligne.freinage))} de ${ligne.immat} : pas encore réparé`} Icone={Clock} sous="La question sera reposée demain matin" onClose={onClose}>
      <div className="space-y-3">
        <Champ label="Où en êtes-vous ? (facultatif)"><textarea rows={3} value={note} maxLength={250} onChange={(e) => setNote(e.target.value)} placeholder="Ex. : pièce commandée, intervention prévue demain" className={classeChamp} /></Champ>
        <div className="flex gap-2">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-sm font-bold">Annuler</button>
          <button onClick={valider} disabled={envoi} className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 disabled:from-slate-300 disabled:to-slate-300 text-white text-sm font-black inline-flex items-center justify-center gap-1.5">{envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Clock className="w-4 h-4" />}Enregistrer</button>
        </div>
      </div>
    </Fenetre>
  );
}

export function useReparations(site, demo) {
  const [etat, setEtat] = useState(demo !== undefined ? demo : { reparations: [], peutConfirmer: false });
  const [n, setN] = useState(0);
  useEffect(() => {
    if (demo !== undefined) return undefined;
    let vivant = true;
    appeler("listerReparations", site ? { site } : {}).then((r) => vivant && setEtat({ reparations: r.reparations || [], peutConfirmer: !!r.peutConfirmer })).catch(() => {});
    return () => { vivant = false; };
  }, [site, n]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...etat, relire: () => setN((x) => x + 1) };
}

function FenetreConfirmer({ rep, reponse, onToast, onClose, onFait }) {
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const non = reponse === "non";
  const valider = async () => {
    setEnvoi(true);
    try {
      const r = await appeler("confirmerReparation", { id: rep.id, reponse, motif });
      onToast(non ? `❌ Réparation de ${rep.immat} contestée : le camion repasse en panne, la Direction et la Maintenance sont prévenues.`
        : r.statut === "confirmee" ? `✅ Réparation de ${rep.immat} confirmée.` : `✅ Votre confirmation est enregistrée ; le chauffeur confirmera à son pointage.`);
      onFait?.(); onClose();
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); setEnvoi(false); }
  };
  return (
    <Fenetre titre={non ? `${rep.immat} n'est pas réparé` : `${rep.immat} est bien réparé`} Icone={non ? XCircle : CheckCircle2} sous={`Réparé par ${rep.par?.nom || "?"} : ${rep.note}`} onClose={onClose}>
      <div className="space-y-3">
        {non ? (
          <Champ label="Ce qui ne va pas" requis Icone={AlertTriangle} teinte="rose">
            <textarea value={motif} onChange={(e) => setMotif(e.target.value)} rows={3} maxLength={250} className={classeChamp} placeholder="Ex. le moteur chauffe encore" />
          </Champ>
        ) : <p className="text-sm text-slate-700">Vous confirmez que le camion a été vérifié et qu'il peut travailler.</p>}
        {non && <p className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-[12.5px] text-red-900">Le camion repasse en panne, la panne est rouverte. La Direction, le responsable de la Maintenance, le superviseur et le maintenancier sont prévenus.</p>}
        <div className="grid grid-cols-2 gap-2">
          <button onClick={onClose} className="py-3 rounded-xl bg-white border border-slate-200 font-bold text-sm text-slate-700">Annuler</button>
          <button onClick={valider} disabled={envoi || (non && motif.trim().length < 3)}
            className={`py-3 rounded-xl bg-gradient-to-r ${non ? "from-red-600 to-red-500 hover:from-red-700" : "from-emerald-600 to-emerald-500 hover:from-emerald-700"} disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md inline-flex items-center justify-center gap-1.5`}>
            {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : non ? <XCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}{non ? "Pas réparé" : "Bien réparé"}
          </button>
        </div>
      </div>
    </Fenetre>
  );
}

function ReparationsAConfirmer({ site, onToast, demo, cle }) {
  const { reparations, peutConfirmer, relire } = useReparations(site, demo);
  useEffect(() => { if (cle) relire(); }, [cle]); // eslint-disable-line react-hooks/exhaustive-deps
  const [conf, setConf] = useState(null);
  if (!reparations.length) return null;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5 text-[13px] font-black text-[#0B1E45]"><ShieldCheck className="w-4 h-4 text-emerald-600" />Réparations déclarées ({reparations.length})</div>
      {reparations.map((r) => {
        const conteste = r.statut === "contestee";
        return (
          <div key={r.id} className={`rounded-2xl border border-l-4 bg-white shadow-sm p-3 space-y-2 ${conteste ? "border-red-200 border-l-red-600" : "border-slate-200 border-l-emerald-500"}`}>
            <div className="flex flex-wrap items-center gap-1.5">
              <b className="font-mono text-[#0B1E45]">{r.immat}</b>
              {r.numero && <span className="font-mono text-[11px] font-bold text-ls-blue-700">{r.numero}</span>}
              <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${conteste ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>{STATUTS_REPARATION[r.statut]}</span>
              {!site && r.site && <span className="rounded-full bg-slate-100 text-slate-700 px-2 py-0.5 text-[10.5px] font-bold">{r.site}</span>}
            </div>
            <div className="text-[12.5px] text-slate-800 mot-entier"><b>Réparé par {r.par?.nom}</b> le {new Date(r.at).toLocaleDateString("fr-FR")} : {r.note}</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11.5px]">
              <div className={`rounded-lg px-2 py-1.5 ${r.superviseur ? (r.superviseur.reponse === "oui" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800") : "bg-slate-50 text-slate-600"}`}><b>Superviseur : </b>{etatReponse(r.superviseur)}</div>
              <div className={`rounded-lg px-2 py-1.5 ${r.chauffeur ? (r.chauffeur.reponse === "oui" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800") : "bg-slate-50 text-slate-600"}`}><b>Chauffeur : </b>{r.chauffeur ? etatReponse(r.chauffeur) : `à son pointage${r.chauffeurs?.length ? ` (${r.chauffeurs.join(", ")})` : ""}`}</div>
            </div>
            {peutConfirmer && r.statut === "a_confirmer" && !r.superviseur && (
              <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100">
                <button onClick={() => setConf({ rep: r, reponse: "oui" })} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-xs font-black"><CheckCircle2 className="w-3.5 h-3.5" />Bien réparé</button>
                <button onClick={() => setConf({ rep: r, reponse: "non" })} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white text-xs font-black"><XCircle className="w-3.5 h-3.5" />Pas réparé</button>
              </div>
            )}
          </div>
        );
      })}
      {conf && <FenetreConfirmer rep={conf.rep} reponse={conf.reponse} onToast={onToast} onClose={() => setConf(null)} onFait={relire} />}
    </div>
  );
}

/**
 * @param site     site affiché ("" = tous les sites)
 * @param entries  saisies de la Maintenance (au moins les pannes ouvertes)
 * @param presences Map clé matériel → { site } (camions du jour), facultatif
 */
export default function PannesSite({ site = "", entries = [], presences = null, session, cfgOps, onToast, onOuvrirEntree, immobilisations: immoDemo, reparations: repDemo }) {
  const { liste: immobilisations, aVerifier, relire: relireImmo } = useImmobilisationsPointage(immoDemo);
  const peutRegul = !!session && (session.support || ["DG", "TECH"].includes(session.roleCaisse) || session.roleMaintenance === "responsable" || (cfgOps?.maintenance || []).some((x) => x.uid === session.uid));
  const [repare, setRepare] = useState(null);
  const [pasEncore, setPasEncore] = useState(null);
  const [tour, setTour] = useState(0);
  const relire = () => { relireImmo(); setTour((x) => x + 1); };
  const lignes = useMemo(() => pannesDuSite({ entries, immobilisations, presences, site }), [entries, immobilisations, presences, site]);
  // v535 : toucher une panne montre la panne (ticket, ou ce que le pointage en dit)
  const voir = (l) => {
    if (l.sorte === "ticket" && l.entree && onOuvrirEntree) { onOuvrirEntree(l.entree); return; }
    ouvrirPanne({ id: l.entree?.id, immat: l.immat, info: { site: l.site, cause: l.description, depuis: l.depuis, jours: l.jours, chauffeur: (l.chauffeurs || []).join(", "), source: l.origine } });
  };
  const peut = peutDeclarerRepare(session, cfgOps || {});
  return (
    <Carte titre={`Pannes en cours${site ? ` à ${site}` : ""} (${lignes.length})`} Icone={Siren} classe="bg-red-100 text-red-700">
      <p className="text-[11.5px] text-slate-500 -mt-1">Déclarées par les chauffeurs au pointage, le journal du jour, les Opérations ou la Maintenance.{peut ? " Touchez « Réparé » quand le camion peut repartir : le superviseur et le chauffeur confirment ensuite." : ""}</p>
      <EnPanneAuTravail liste={aVerifier} site={site} peut={peutRegul} onToast={onToast} onFait={relire} />
      <ReparationsAConfirmer site={site} onToast={onToast} demo={repDemo} cle={tour} />
      {!lignes.length ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox className="w-4 h-4 text-slate-400" />Aucune panne en cours{site ? " sur ce site" : ""}.</div>
      ) : (
        <div className="space-y-2">
          {lignes.map((l) => (
            <div key={l.id} className={`rounded-2xl border border-slate-200 border-l-4 ${l.roule ? "border-l-amber-500" : "border-l-red-600"} bg-white shadow-sm p-3 space-y-2`}>
              <div role="button" tabIndex={0} onClick={() => voir(l)} onKeyDown={(ev) => { if (ev.key === "Enter") voir(l); }} className="flex items-start gap-2.5 cursor-pointer" title="Voir la panne">
                <span className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">{l.type === "accident" ? <AlertTriangle className="w-5 h-5" /> : <Truck className="w-5 h-5" />}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <b className="font-mono text-[#0B1E45]">{l.immat}</b>
                    {l.numero && <span className="font-mono text-[11px] font-bold text-ls-blue-700">{l.numero}</span>}
                    {l.jours != null && <span className="inline-flex items-center gap-1 rounded-full bg-red-100 text-red-700 px-2 py-0.5 text-[10.5px] font-bold"><Clock className="w-3 h-3" />J{l.jours}</span>}
                    {l.freinage && <span className="inline-flex items-center gap-1 rounded-full bg-red-600 text-white px-2 py-0.5 text-[10.5px] font-black"><Siren className="w-3 h-3" />{libellePoints(pointsDuTicket(l.freinage))}</span>}
                    {l.roule && l.entree && !l.freinage && <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${delaiDepasse(l.entree) ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-900"}`}>{libelleRoulante(l.entree)}</span>}
                    {!site && l.site && <span className="rounded-full bg-slate-100 text-slate-700 px-2 py-0.5 text-[10.5px] font-bold">{l.site}</span>}
                  </div>
                  {l.description && <div className="text-sm font-bold text-slate-900 mot-entier mt-0.5">{l.description}</div>}
                  <div className="text-[11px] text-slate-500 mt-0.5 mot-entier">{l.origine}{l.declarant ? ` · ${l.declarant}` : ""} · {jjh(l.depuis)}{l.signalements ? ` · ${l.signalements} signalement(s)` : ""}{l.sorte === "pointage" ? " · pas encore de ticket" : ""}</div>
                  {l.chauffeurs.length > 0 && <div className="text-[11px] text-slate-600 mt-0.5 inline-flex items-center gap-1"><User className="w-3 h-3" />Chauffeur : {l.chauffeurs.join(", ")}</div>}
                  {l.freinage && <SuiviFreinage f={l.freinage} />}
                </div>
              </div>
              {(
                <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100">
                  {<button onClick={() => voir(l)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold hover:bg-slate-200"><FileText className="w-3.5 h-3.5" />Voir la fiche</button>}
                  {peut && l.freinage && <button onClick={() => setPasEncore(l)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-600 text-white text-xs font-black shadow-sm"><Clock className="w-3.5 h-3.5" />Pas encore réparé</button>}
                  {peut && <button onClick={() => setRepare(l)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700 text-white text-xs font-black shadow-sm"><CheckCircle2 className="w-3.5 h-3.5" />Réparé</button>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {pasEncore && <FenetrePasEncore ligne={pasEncore} onToast={onToast} onClose={() => setPasEncore(null)} onFait={relire} />}
      {repare && <FenetreRepare ligne={repare} onToast={onToast} onClose={() => setRepare(null)} onFait={relire} />}
    </Carte>
  );
}
