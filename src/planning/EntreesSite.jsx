// Entrées sur site (décision de Mme SOULAMA du 13/12/2026) : un superviseur fait l'entrée d'une personne sur un site,
// le coordinateur la valide, puis la RH. Présentation de la Caisse : tuiles d'état, cartes à liseré de couleur, frise de
// validation, fiche avec les boutons Valider / Refuser. L'entrée compte tout de suite ; un refus remet le site d'avant.
// Logique : functions/shared/planning/circuit-entrees.js ; commandes : functions/planning-entrees.js.
import React, { useEffect, useMemo, useState } from "react";
import { DoorOpen, Clock, CheckCircle2, XCircle, UserPlus, MapPin, User, Search, Check, X, Loader2, Hourglass, Ban, CalendarDays, MessageSquareText, History, Send, ListChecks, RefreshCw } from "lucide-react";
import { appeler, messageErreur, suivreSitesAjoutes } from "../session";
import { suivrePersonnel } from "../caisse/caisse-service";
import { tousLesSites } from "../../functions/shared/sites.js";
import { STATUTS_ENTREE, friseEntree, enCours } from "../../functions/shared/planning/circuit-entrees.js";
import { cleSansOrdre } from "../../functions/shared/planning/index.js";
import { EnTetePage, BoutonRetour, ChargementZone } from "../habillage";
import { TuileEtat, FriseCompacte, Fenetre, Champ, classeChamp, formatDateHeure } from "../caisse/ui";
import Select from "../Select";
import { demanderTexte } from "../Dialogues";

const initiales = (nom) => String(nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
const ICONES_STATUT = { demandee: Clock, attente_coordinateur: Hourglass, attente_rh: Hourglass, validee: CheckCircle2, refusee: XCircle, annulee: Ban };
const sansAccent = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function EtiquetteStatut({ d, grand = false }) {
  const s = STATUTS_ENTREE[d.statut] || STATUTS_ENTREE.demandee;
  const I = ICONES_STATUT[d.statut] || Clock;
  const jaune = d.statut === "attente_coordinateur";
  return (
    <span style={{ backgroundColor: s.couleur, color: jaune ? "#3D2E00" : "#FFFFFF" }} className={`inline-flex items-center gap-1.5 rounded-full font-black leading-snug max-w-full ${grand ? "px-3 py-1 text-xs" : "px-2 py-0.5 text-[11px]"}`}>
      <I className={`${grand ? "w-4 h-4" : "w-3.5 h-3.5"} shrink-0`} /><span className="mot-entier">{s.libelle}</span>
    </span>
  );
}

function CarteEntree({ d, ctx, onOuvrir }) {
  const s = STATUTS_ENTREE[d.statut] || STATUTS_ENTREE.demandee;
  const frise = d.statut === "demandee" ? [] : friseEntree(d, ctx);
  return (
    <button onClick={() => onOuvrir(d)} style={{ borderLeftColor: s.couleur }} className="w-full text-left bg-white rounded-2xl border border-slate-200 border-l-[6px] shadow-sm overflow-hidden hover:shadow-md transition-shadow">
      <div className="p-3 flex gap-3">
        <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-ls-blue-50 to-ls-blue-100 text-ls-blue-800 text-xs font-black flex items-center justify-center shrink-0">{initiales(d.nom)}</span>
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1 whitespace-nowrap"><CalendarDays className="w-3 h-3" />{formatDateHeure(d.entreeAt || d.at)}</span>
            {d.poste && <span className="mot-entier">{d.poste}</span>}
          </div>
          <div className="font-bold text-slate-900 text-sm leading-snug mot-entier">{d.nom}</div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1 font-bold text-ls-blue-800"><MapPin className="w-3.5 h-3.5 shrink-0" /><span className="mot-entier">Entrée sur {d.site}</span></span>
            <span className="text-slate-500 mot-entier">{d.actuel ? `venant de ${d.actuel}` : "sans site avant"}</span>
          </div>
          <div className="text-[11px] text-slate-500 inline-flex items-center gap-1"><User className="w-3 h-3" />{d.entreePar ? `Entrée par ${d.entreePar.nom}` : `Demandée par ${d.par?.nom || "?"} (${d.origine || "pointage"})`}</div>
          <div className="flex flex-wrap items-center gap-1.5"><EtiquetteStatut d={d} />{d.aMoi && <span className="px-2 py-0.5 rounded-full bg-ls-orange-100 text-ls-orange-800 text-[11px] font-black">À faire par vous</span>}</div>
          {d.statut === "refusee" && d.refus && <div className="text-xs text-slate-700">Motif du refus : {d.refus.motif}</div>}
        </div>
      </div>
      {frise.length > 0 && <div className="px-3 pb-3 -mt-1"><FriseCompacte etapes={frise} /></div>}
    </button>
  );
}

function FicheEntree({ d, ctx, droits, onClose, onFait, onToast, onFaireEntree }) {
  const [envoi, setEnvoi] = useState("");
  const decider = async (decision) => {
    let motif = "";
    if (decision === "refuser") {
      motif = await demanderTexte(`Pourquoi refuser l'entrée de ${d.nom} sur ${d.site} ?${d.actuel ? ` Il ou elle reviendra sur ${d.actuel}.` : ""}`, { titre: "Refuser l'entrée", ok: "Refuser", min: 4, placeholder: "Motif (le superviseur le verra)" });
      if (!motif) return;
    }
    setEnvoi(decision);
    try {
      const r = await appeler("deciderEntreeSite", { id: d.id, decision, motif });
      onToast(decision === "refuser" ? `Entrée refusée${r?.retour ? ` : retour sur ${r.retour}` : ""}` : r?.statut === "validee" ? `✅ Entrée de ${d.nom} validée` : "✅ Validée : la RH est prévenue");
      onFait();
    } catch (e) { onToast(messageErreur(e), "err"); setEnvoi(""); }
  };
  const frise = d.statut === "demandee" ? [] : friseEntree(d, ctx);
  return (
    <Fenetre titre={d.nom} sous={`Entrée sur ${d.site}`} Icone={DoorOpen} onClose={onClose}>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5"><EtiquetteStatut d={d} grand /></div>
        <div className="grid grid-cols-2 gap-2 text-xs">
          {[[MapPin, "Site d'entrée", d.site], [MapPin, "Venant de", d.actuel || "Aucun site"], [User, "Entrée par", d.entreePar?.nom || "Pas encore faite"], [CalendarDays, "Le", formatDateHeure(d.entreeAt || d.at)]].map(([I, l, v]) => (
            <div key={l} className="rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm">
              <div className="flex items-center gap-1.5 text-slate-500 font-bold"><I className="w-3.5 h-3.5 text-ls-blue-600" />{l}</div>
              <div className="font-black text-[#0B1E45] mot-entier mt-0.5">{v}</div>
            </div>
          ))}
        </div>
        {d.note && <p className="rounded-2xl border-l-4 border-ls-blue-400 bg-ls-blue-50 px-3 py-2 text-sm text-slate-800 flex gap-2"><MessageSquareText className="w-4 h-4 text-ls-blue-600 shrink-0 mt-0.5" />{d.note}</p>}
        {d.statut === "refusee" && d.refus && (
          <p className="rounded-2xl border-2 border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900"><b>Refusée par {d.refus.par?.nom}</b> le {formatDateHeure(d.refus.at)} : {d.refus.motif}</p>
        )}
        {frise.length > 0 && <FriseCompacte etapes={frise} />}
        {d.aMoi && d.etape === "superviseur" && (
          <button onClick={() => onFaireEntree(d)} className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black text-sm shadow-md flex items-center justify-center gap-2"><DoorOpen className="w-4 h-4" />Faire l'entrée sur {d.site}</button>
        )}
        {d.aMoi && d.etape !== "superviseur" && (
          <div className="grid grid-cols-2 gap-2">
            <button disabled={!!envoi} onClick={() => decider("valider")} className="py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black text-sm shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none flex items-center justify-center gap-1.5">{envoi === "valider" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}Valider</button>
            <button disabled={!!envoi} onClick={() => decider("refuser")} className="py-3 rounded-xl bg-white border-2 border-red-200 text-red-700 font-black text-sm disabled:opacity-50 flex items-center justify-center gap-1.5">{envoi === "refuser" ? <Loader2 className="w-4 h-4 animate-spin" /> : <X className="w-4 h-4" />}Refuser</button>
          </div>
        )}
        {!d.aMoi && enCours(d) && d.entreePar?.uid && droits.uid === d.entreePar.uid && (
          <p className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-600">Vous avez fait cette entrée : elle attend {d.statut === "attente_rh" ? "la RH" : "le coordinateur"}. La personne peut déjà être pointée sur {d.site}.</p>
        )}
        {(d.histo || []).length > 0 && (
          <div>
            <div className="flex items-center gap-2 text-sm font-black text-[#0B1E45] mb-2"><History className="w-4 h-4 text-ls-blue-600" />Historique</div>
            <ol className="space-y-1.5">
              {[...d.histo].reverse().map((h, i) => (
                <li key={i} className="flex gap-2 text-xs"><span className="w-2 h-2 rounded-full bg-ls-blue-400 mt-1.5 shrink-0" /><span><b className="text-slate-800">{h.action}</b> · {h.par?.nom || "?"} · {formatDateHeure(h.at)}{h.note ? ` — ${h.note}` : ""}</span></li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </Fenetre>
  );
}

/** Nouvelle entrée (ou reprise d'une demande venue du pointage) */
function FenetreNouvelle({ depart, siteDefaut, onClose, onFait, onToast }) {
  const [personnel, setPersonnel] = useState(null);
  const [ajouts, setAjouts] = useState([]);
  const [v, setV] = useState({ nom: depart?.nom || "", site: depart?.site || siteDefaut || "", note: "" });
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => suivrePersonnel((p) => setPersonnel(p?.personnel || [])), []);
  useEffect(() => suivreSitesAjoutes(setAjouts), []);
  const sites = useMemo(() => tousLesSites(ajouts).filter((s) => s !== "Hors site"), [ajouts]);
  const personnes = useMemo(() => [...(personnel || [])].sort((a, b) => a.nom.localeCompare(b.nom)), [personnel]);
  const envoyer = async () => {
    setEnvoi(true);
    try {
      const r = await appeler("faireEntreeSite", { nom: v.nom, site: v.site, note: v.note, id: depart?.id || "" });
      onToast(r?.statut === "validee" ? `✅ ${v.nom} entré(e) sur ${v.site}` : `✅ ${v.nom} entré(e) sur ${v.site} : le coordinateur va valider`);
      onFait();
    } catch (e) { onToast(messageErreur(e), "err"); setEnvoi(false); }
  };
  return (
    <Fenetre titre="Faire une entrée sur site" Icone={UserPlus} onClose={onClose}>
      <div className="space-y-3">
        <p className="rounded-2xl border-l-4 border-ls-blue-400 bg-ls-blue-50 px-3 py-2 text-xs text-slate-700">L'entrée compte tout de suite : la personne peut être pointée sur ce site. Le coordinateur, puis la RH, la valident. S'ils la refusent, elle revient sur son site d'avant.</p>
        <Champ label="Personne" requis Icone={User}>
          {personnel === null ? <ChargementZone texte="Liste du personnel…" /> : (
            <Select value={v.nom} onChange={(e) => setV({ ...v, nom: e.target.value })} className={classeChamp} recherche aria-label="personne" disabled={!!depart?.nom}>
              <option value="">Choisir…</option>
              {depart?.nom && !personnes.some((p) => cleSansOrdre(p.nom) === cleSansOrdre(depart.nom)) && <option value={depart.nom}>{depart.nom}</option>}
              {personnes.map((p) => <option key={p.nom} value={p.nom}>{p.nom}{p.poste ? ` — ${p.poste}` : ""}</option>)}
            </Select>
          )}
        </Champ>
        <Champ label="Site d'entrée" requis Icone={MapPin}>
          <Select value={v.site} onChange={(e) => setV({ ...v, site: e.target.value })} className={classeChamp} aria-label="site" disabled={!!depart?.site}>
            <option value="">Choisir…</option>
            {sites.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        </Champ>
        <Champ label="Note (facultatif)" Icone={MessageSquareText}>
          <input value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} placeholder="Arrivé ce matin par le convoi…" className={classeChamp} />
        </Champ>
        <button disabled={envoi || !v.nom || !v.site} onClick={envoyer} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black text-sm shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none flex items-center justify-center gap-2">
          {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}Faire l'entrée
        </button>
      </div>
    </Fenetre>
  );
}

/** Direction : écarts entre les entrées et les affectations des Opérations, puis correction */
function FenetreSynchro({ onClose, onFait, onToast }) {
  const [apercu, setApercu] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => { appeler("synchroniserEntreesOps", { mode: "apercu" }).then(setApercu).catch((e) => { onToast(messageErreur(e), "err"); onClose(); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const appliquer = async () => {
    setEnvoi(true);
    try {
      const r = await appeler("synchroniserEntreesOps", { mode: "appliquer" });
      onToast(`✅ ${r.faits.affectes} affectation(s) corrigée(s), ${r.faits.entrees} entrée(s) faite(s)${r.faits.erreurs.length ? ` · ${r.faits.erreurs.length} à revoir` : ""}`);
      onFait();
    } catch (e) { onToast(messageErreur(e), "err"); setEnvoi(false); }
  };
  const p = apercu?.plan;
  return (
    <Fenetre titre="Synchroniser avec les Opérations" Icone={RefreshCw} onClose={onClose}>
      {!p ? <ChargementZone texte="Comparaison des entrées et des affectations…" /> : (
        <div className="space-y-3 text-sm">
          <p className="rounded-2xl border-l-4 border-ls-blue-400 bg-ls-blue-50 px-3 py-2 text-xs text-slate-700">Chaque personne doit être sur le même site dans tous les modules. L'entrée sur site fait foi ; une personne affectée dans les Opérations sans entrée reçoit l'entrée (le coordinateur puis la RH la valident). Les personnes en route ne sont pas touchées.</p>
          {[["Affectation des Opérations à corriger", p.affecter, (x) => `${x.avant || "aucune"} → ${x.site}`], ["Entrée à faire (déjà affecté(e) dans les Opérations)", p.sansEntree, (x) => x.site]].map(([titre, l, sous]) => (
            <div key={titre}>
              <b className="block text-[#0B1E45] mb-1">{titre} ({l.length})</b>
              {!l.length ? <p className="text-xs text-emerald-700 flex items-center gap-1"><Check className="w-3.5 h-3.5" />Rien à faire.</p> : (
                <ul className="space-y-1 max-h-56 overflow-y-auto">
                  {l.map((x) => <li key={x.nom} className="flex items-center gap-2 text-xs rounded-xl bg-slate-50 px-2.5 py-1.5"><b className="mot-entier flex-1 min-w-0">{x.nom}</b><span className="text-slate-600 mot-entier">{sous(x)}</span></li>)}
                </ul>
              )}
            </div>
          ))}
          <button disabled={envoi || (!p.affecter.length && !p.sansEntree.length)} onClick={appliquer} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black text-sm shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none flex items-center justify-center gap-2">
            {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}Synchroniser
          </button>
        </div>
      )}
    </Fenetre>
  );
}

const FILTRES = { moi: (d) => d.aMoi, demandee: (d) => d.statut === "demandee", encours: (d) => ["attente_coordinateur", "attente_rh"].includes(d.statut), validee: (d) => d.statut === "validee", refusee: (d) => d.statut === "refusee" };

export default function EntreesSite({ session, onToast, onRetour, libelleRetour = "Retour", siteDefaut = "", enTete = true, marge = true }) {
  const [data, setData] = useState(null);
  const [filtre, setFiltre] = useState("");
  const [site, setSite] = useState("");
  const [cherche, setCherche] = useState("");
  const [ouverte, setOuverte] = useState(null);
  const [nouvelle, setNouvelle] = useState(null);
  const [synchro, setSynchro] = useState(false);
  const charger = () => appeler("listerEntreesSite", {}).then(setData).catch((e) => { setData({ liste: [], droits: {}, erreur: messageErreur(e) }); });
  useEffect(() => { charger(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const ctx = useMemo(() => ({ cfgOps: { coordinateurs: (data?.coordinateurs || []).map((nom) => ({ nom })) }, gestionnairesRh: data?.rh || [] }), [data]);
  const liste = data?.liste || [];
  const n = useMemo(() => Object.fromEntries(Object.entries(FILTRES).map(([k, f]) => [k, liste.filter(f).length])), [liste]);
  const sitesListe = useMemo(() => [...new Set(liste.map((d) => d.site))].sort(), [liste]);
  const visibles = useMemo(() => liste
    .filter((d) => (!filtre || FILTRES[filtre](d)) && (!site || d.site === site) && (!cherche || sansAccent(d.nom).includes(sansAccent(cherche))))
    .sort((a, b) => Number(b.aMoi) - Number(a.aMoi) || Number(enCours(b)) - Number(enCours(a)) || (b.entreeAt || b.at || 0) - (a.entreeAt || a.at || 0)), [liste, filtre, site, cherche]);
  const fini = () => { setOuverte(null); setNouvelle(null); charger(); };
  const droits = { ...(data?.droits || {}), uid: session?.uid };
  const choisir = (k) => setFiltre((f) => (f === k ? "" : k));
  return (
    <div className={`space-y-3 max-w-3xl mx-auto ${enTete && marge ? "p-4 pb-28" : ""}`}>
      {onRetour && <BoutonRetour onClick={onRetour}>{libelleRetour}</BoutonRetour>}
      {enTete && <EnTetePage Icone={DoorOpen} titre="Entrées sur site" sousTitre="Le superviseur fait l'entrée, le coordinateur puis la RH la valident" />}
      {droits.faire && <button onClick={() => setNouvelle({})} className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black text-sm shadow-md"><UserPlus className="w-4 h-4" />Faire une entrée sur un site</button>}
      {!data ? <ChargementZone texte="Chargement des entrées…" /> : data.erreur ? (
        <p className="rounded-2xl border-2 border-red-200 bg-red-50 p-3 text-sm text-red-900">{data.erreur}</p>
      ) : (<>
        {droits.direction && (
          <button onClick={() => setSynchro(true)} className="w-full rounded-2xl border border-slate-200 bg-white p-3 shadow-sm flex items-center gap-3 text-left hover:shadow-md">
            <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white flex items-center justify-center shrink-0"><RefreshCw className="w-5 h-5" /></span>
            <span className="flex-1 min-w-0"><span className="block text-sm font-black text-[#0B1E45]">Synchroniser avec les Opérations</span><span className="block text-xs text-slate-500">Même site partout : entrées, affectations, fichier RH</span></span>
          </button>
        )}
        <div className="grid grid-cols-2 gap-2">
          <TuileEtat Icone={ListChecks} label="À faire par moi" nombre={n.moi} sous={n.moi ? "Valider ou faire l'entrée" : "Rien en attente"} couleur="#ED7D31" choisie={filtre === "moi"} onClick={() => choisir("moi")} />
          <TuileEtat Icone={Hourglass} label="En validation" nombre={n.encours} sous="Coordinateur ou RH" couleur="#FFC000" choisie={filtre === "encours"} onClick={() => choisir("encours")} />
          <TuileEtat Icone={Clock} label="Entrées à faire" nombre={n.demandee} sous="Demandées au pointage" couleur="#2F75B5" choisie={filtre === "demandee"} onClick={() => choisir("demandee")} />
          <TuileEtat Icone={CheckCircle2} label="Validées" nombre={n.validee} sous="Par la RH" couleur="#00B050" choisie={filtre === "validee"} onClick={() => choisir("validee")} />
          <TuileEtat Icone={XCircle} label="Refusées" nombre={n.refusee} sous="Retour sur le site d'avant" couleur="#808080" choisie={filtre === "refusee"} onClick={() => choisir("refusee")} large />
        </div>
        <div className="rounded-3xl border border-slate-200 bg-white p-3 shadow-sm space-y-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={cherche} onChange={(e) => setCherche(e.target.value)} placeholder="Rechercher un nom…" className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 shadow-sm text-sm focus:outline-none focus:ring-2 focus:ring-ls-blue-200" />
          </div>
          <Select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp} icone={MapPin} aria-label="site">
            <option value="">Tous les sites</option>
            {sitesListe.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        </div>
        <div className="flex items-center justify-between px-1">
          <b className="text-sm text-[#0B1E45]">{filtre ? { moi: "À faire par moi", demandee: "Entrées à faire", encours: "En validation", validee: "Validées", refusee: "Refusées" }[filtre] : "Toutes les entrées"} ({visibles.length})</b>
          {filtre && <button onClick={() => setFiltre("")} className="text-xs font-black text-ls-blue-700">Tout afficher</button>}
        </div>
        {!visibles.length ? (
          <p className="rounded-2xl border-2 border-dashed border-slate-200 p-5 text-center text-sm text-slate-500 flex flex-col items-center gap-1"><DoorOpen className="w-6 h-6 text-slate-400" />Aucune entrée ici.</p>
        ) : <div className="space-y-2">{visibles.map((d) => <CarteEntree key={d.id} d={d} ctx={ctx} onOuvrir={setOuverte} />)}</div>}
      </>)}
      {ouverte && <FicheEntree d={ouverte} ctx={ctx} droits={droits} onClose={() => setOuverte(null)} onFait={fini} onToast={onToast} onFaireEntree={(d) => { setOuverte(null); setNouvelle(d); }} />}
      {synchro && <FenetreSynchro onClose={() => setSynchro(false)} onFait={() => { setSynchro(false); charger(); }} onToast={onToast} />}
      {nouvelle && <FenetreNouvelle depart={nouvelle.id ? nouvelle : null} siteDefaut={siteDefaut} onClose={() => setNouvelle(null)} onFait={fini} onToast={onToast} />}
    </div>
  );
}
