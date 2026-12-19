// =====================================================================
// CONTRÔLE DES SITES (Mme SOULAMA, 17/12/2026) : questionnaire urgent envoyé à la RH, au coordinateur, au responsable
// des opérations et aux superviseurs. Pour chaque site : le personnel et les camions que l'application connaît ce jour-là ;
// chacun répond ligne par ligne (présent ? au travail ?) et ajoute ce qui manque. Le comparatif met l'application et les
// réponses côte à côte et signale les écarts. Logique : functions/shared/controles ; serveur : functions/controles-sites.js.
// =====================================================================
import React, { useEffect, useMemo, useState } from "react";
import {
  ClipboardCheck, Users, Truck, MapPin, Send, Plus, X, Check, AlertTriangle, BellRing, Download, RefreshCw, ChevronRight,
  MessageSquareText, Scale,
} from "lucide-react";
import { EnTeteModule, EnTetePage, Bandeau, ChiffreBandeau, ChargementZone, BoutonRetour, nomAffiche } from "../habillage";
import { defiler, useDetail } from "../DetailChiffre";
import { Carte, telechargerCsv, classeChamp } from "../caisse/ui";
import { GrilleOnglets } from "../hse/habillageHse";
import { confirmer } from "../Dialogues";
import { LIEN_ENTRANT } from "../lienEntrant";
import { appeler, messageErreur } from "../session";
import {
  PRESENCES, ETATS_PERSONNE, ETATS_VEHICULE, QUI, libelle, sansReponse, lignesExportComparatif,
} from "../../functions/shared/controles/index.js";

const dateFr = (d) => String(d || "").split("-").reverse().join("/");
const heure = (ms) => (ms ? new Date(ms).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "");
const BOUTON = "py-3 rounded-2xl font-black flex items-center justify-center gap-1.5 text-white disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none";
const cleBrouillon = (id, site) => `ls-controle-${id}-${site}`;

/** Ce que dit l'application pour une ligne */
function TexteApp({ sorte, l }) {
  if (sorte === "personnes") {
    if (l.app.pointe) return <span className="text-emerald-700 font-bold">Pointé(e) · {libelle(ETATS_PERSONNE, l.app.etat)}{l.app.vehicule ? ` · ${l.app.vehicule}` : ""}</span>;
    return <span className="text-amber-700 font-bold">Pas pointé(e) aujourd'hui{l.app.affecte || l.app.planning ? " · prévu(e) sur le site" : ""}</span>;
  }
  if (l.app.present) return <span className={`font-bold ${l.app.etat === "panne" ? "text-red-700" : "text-emerald-700"}`}>Sur le site · {libelle(ETATS_VEHICULE, l.app.etat)}{l.app.cause ? ` (${l.app.cause})` : ""}</span>;
  return <span className="text-amber-700 font-bold">Aucune preuve aujourd'hui · {l.app.affecte ? "affecté au site" : "rattaché au site"}</span>;
}

/** Une ligne du questionnaire : présent ? état ? note */
function LigneQuestion({ sorte, l, rep, onChange }) {
  const etats = sorte === "personnes" ? ETATS_PERSONNE : ETATS_VEHICULE;
  const [note, setNote] = useState(!!rep?.n);
  const fait = rep?.p && (rep.p !== "oui" || rep.e);
  const set = (x) => onChange({ ...(rep || {}), ...x });
  return (
    <div className={`rounded-2xl border-2 bg-white p-3 space-y-2 ${fait ? "border-emerald-200" : "border-slate-200"}`}>
      <div className="flex items-start gap-2">
        <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${sorte === "personnes" ? "bg-violet-100 text-violet-700" : "bg-ls-blue-100 text-ls-blue-700"}`}>
          {sorte === "personnes" ? <Users className="w-4 h-4" /> : <Truck className="w-4 h-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className={`font-black text-[#0B1E45] mot-entier ${sorte === "vehicules" ? "font-mono" : ""}`}>{sorte === "personnes" ? nomAffiche(l.nom) : l.nom}</div>
          <div className="text-[11px] text-slate-500 mot-entier">{[l.fonction || l.type].filter(Boolean).join(" · ")}</div>
          <div className="text-[11.5px] mt-0.5">Application : <TexteApp sorte={sorte} l={l} /></div>
        </div>
        {fait && <Check className="w-5 h-5 text-emerald-600 shrink-0" />}
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {PRESENCES.map(([k, lib]) => (
          <button key={k} type="button" onClick={() => set({ p: k, e: k === "oui" ? rep?.e || "" : "" })}
            className={`min-h-[40px] rounded-xl border-2 text-xs font-bold ${rep?.p === k ? (k === "oui" ? "bg-emerald-600 border-emerald-600 text-white" : k === "non" ? "bg-red-600 border-red-600 text-white" : "bg-slate-600 border-slate-600 text-white") : "bg-white border-slate-200 text-slate-700"}`}>
            {lib}
          </button>
        ))}
      </div>
      {rep?.p === "oui" && (
        <div className={`grid gap-1.5 ${etats.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}>
          {etats.map(([k, lib]) => (
            <button key={k} type="button" onClick={() => set({ e: k })}
              className={`min-h-[38px] rounded-xl border-2 text-[11.5px] font-bold ${rep.e === k ? "bg-ls-blue-600 border-ls-blue-600 text-white" : "bg-white border-slate-200 text-slate-700"}`}>{lib}</button>
          ))}
        </div>
      )}
      {note ? (
        <input value={rep?.n || ""} onChange={(e) => set({ n: e.target.value })} maxLength={150} placeholder="Précision (facultatif)" className={classeChamp} />
      ) : (
        <button type="button" onClick={() => setNote(true)} className="text-[11px] font-bold text-ls-blue-700 flex items-center gap-1"><MessageSquareText className="w-3.5 h-3.5" /> Ajouter une précision</button>
      )}
    </div>
  );
}

/** Ajouts : ce qui manque dans l'application */
function Ajouts({ sorte, liste, onChange }) {
  const [nom, setNom] = useState("");
  const [fonction, setFonction] = useState("");
  const etats = sorte === "personnes" ? ETATS_PERSONNE : ETATS_VEHICULE;
  const ajouter = () => { if (!nom.trim()) return; onChange([...liste, { nom: nom.trim(), fonction: fonction.trim(), e: "travail" }]); setNom(""); setFonction(""); };
  return (
    <div className="rounded-2xl border-2 border-dashed border-ls-orange-300 bg-ls-orange-50/40 p-3 space-y-2">
      <div className="text-xs font-black text-ls-orange-700">{sorte === "personnes" ? "Personne présente sur le site mais absente de la liste" : "Camion ou engin sur le site mais absent de la liste"}</div>
      {liste.map((a, i) => (
        <div key={i} className="rounded-xl bg-white border border-slate-200 p-2 space-y-1.5">
          <div className="flex items-center gap-2">
            <span className={`font-black text-[#0B1E45] flex-1 mot-entier ${sorte === "vehicules" ? "font-mono" : ""}`}>{a.nom}{a.fonction ? <span className="text-[11px] font-normal text-slate-500"> · {a.fonction}</span> : null}</span>
            <button type="button" aria-label="Retirer" onClick={() => onChange(liste.filter((_, j) => j !== i))} className="w-7 h-7 rounded-full bg-red-50 text-red-600 flex items-center justify-center"><X className="w-4 h-4" /></button>
          </div>
          <div className={`grid gap-1.5 ${etats.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}>
            {etats.map(([k, lib]) => (
              <button key={k} type="button" onClick={() => onChange(liste.map((x, j) => (j === i ? { ...x, e: k } : x)))}
                className={`min-h-[34px] rounded-xl border-2 text-[11px] font-bold ${a.e === k ? "bg-ls-blue-600 border-ls-blue-600 text-white" : "bg-white border-slate-200 text-slate-700"}`}>{lib}</button>
            ))}
          </div>
        </div>
      ))}
      <div className="flex flex-col sm:flex-row gap-2">
        <input value={nom} onChange={(e) => setNom(e.target.value)} placeholder={sorte === "personnes" ? "Nom et prénoms" : "Immatriculation"} className={classeChamp} />
        {sorte === "personnes" && <input value={fonction} onChange={(e) => setFonction(e.target.value)} placeholder="Fonction (facultatif)" className={classeChamp} />}
        <button type="button" onClick={ajouter} disabled={!nom.trim()} className={`${BOUTON} px-4 bg-gradient-to-r from-ls-orange-500 to-ls-orange-600`}><Plus className="w-4 h-4" /> Ajouter</button>
      </div>
    </div>
  );
}

/** Questionnaire d'un site */
function Questionnaire({ campagne, donnees, onRetour, onToast }) {
  const id = campagne.id;
  const s = donnees.site;
  const depart = () => {
    try { const b = JSON.parse(localStorage.getItem(cleBrouillon(id, s)) || "null"); if (b) return b; } catch { /* rien */ }
    return donnees.reponse || { personnes: {}, vehicules: {}, ajoutsPersonnes: [], ajoutsVehicules: [], obs: "" };
  };
  const [r, setR] = useState(depart);
  const [onglet, setOnglet] = useState("personnes");
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => { try { localStorage.setItem(cleBrouillon(id, s), JSON.stringify(r)); } catch { /* rien */ } }, [r, id, s]);
  const manque = sansReponse(donnees, r);
  const nb = (sorte) => (donnees[sorte] || []).length;
  const faits = (sorte) => (donnees[sorte] || []).filter((l) => r[sorte]?.[l.cle]?.p && (r[sorte][l.cle].p !== "oui" || r[sorte][l.cle].e)).length;
  const envoyer = async () => {
    setEnvoi(true);
    try {
      await appeler("repondreControleSite", { id, site: s, reponse: r });
      try { localStorage.removeItem(cleBrouillon(id, s)); } catch { /* rien */ }
      onToast?.(`Réponses envoyées pour ${s}`);
      onRetour(true);
    } catch (e) { onToast?.(messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  const lignes = donnees[onglet] || [];
  return (
    <div className="space-y-3">
      <BoutonRetour onClick={() => onRetour(false)}>Sites</BoutonRetour>
      <EnTetePage Icone={MapPin} titre={s} sousTitre={`Confirmez ce que l'application connaît aujourd'hui (${dateFr(campagne.date)}). Pour chaque ligne : présent ou absent, et son état.`} />
      {donnees.reponse && <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 font-bold flex items-center gap-2"><Check className="w-4 h-4" /> Vous avez déjà répondu à {heure(donnees.reponse.at)} ; vous pouvez corriger et renvoyer.</div>}
      <GrilleOnglets colonnes={2} actif={onglet} onChange={setOnglet} onglets={[
        { id: "personnes", libelle: `Personnel (${faits("personnes")}/${nb("personnes")})`, Icone: Users, teinte: "violet" },
        { id: "vehicules", libelle: `Camions et engins (${faits("vehicules")}/${nb("vehicules")})`, Icone: Truck, teinte: "bleu" },
      ]} />
      {!lignes.length && <div className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">L'application ne connaît {onglet === "personnes" ? "personne" : "aucun camion"} sur ce site aujourd'hui. Ajoutez ce qui manque ci-dessous.</div>}
      <div className="space-y-2">
        {lignes.map((l) => <LigneQuestion key={l.cle} sorte={onglet} l={l} rep={r[onglet]?.[l.cle]} onChange={(x) => setR((p) => ({ ...p, [onglet]: { ...p[onglet], [l.cle]: x } }))} />)}
      </div>
      <Ajouts sorte={onglet} liste={onglet === "personnes" ? r.ajoutsPersonnes || [] : r.ajoutsVehicules || []}
        onChange={(x) => setR((p) => ({ ...p, [onglet === "personnes" ? "ajoutsPersonnes" : "ajoutsVehicules"]: x }))} />
      <Carte titre="Observation sur le site" Icone={MessageSquareText}>
        <textarea value={r.obs || ""} onChange={(e) => setR((p) => ({ ...p, obs: e.target.value }))} maxLength={500} rows={3} placeholder="Facultatif" className={classeChamp} />
      </Carte>
      <div className="sticky bottom-3 z-10 rounded-3xl bg-white border border-slate-200 shadow-lg p-3 space-y-2">
        <div className="text-xs font-bold text-center text-slate-600">{manque.length ? `Il reste ${manque.length} ligne(s) sans réponse` : "Toutes les lignes ont une réponse"}</div>
        <button onClick={envoyer} disabled={envoi || manque.length > 0} className={`${BOUTON} w-full bg-gradient-to-r from-emerald-600 to-emerald-500`}>
          <Send className="w-4 h-4" /> {envoi ? "Envoi…" : "Envoyer mes réponses"}
        </button>
      </div>
    </div>
  );
}

const STATUT = { accord: ["D'accord", "bg-emerald-100 text-emerald-800"], ecart: ["Écart", "bg-red-100 text-red-700"], sans_reponse: ["Sans réponse", "bg-slate-100 text-slate-600"] };

/** Comparatif : sites puis détail */
function Comparatif({ id, onToast }) {
  const [c, setC] = useState(null);
  const [site, setSite] = useState(null);
  const [detail, setDetail] = useState(null);
  const [onglet, setOnglet] = useState("personnes");
  const [filtre, setFiltre] = useState("ecart");
  const [tour, setTour] = useState(0);
  const dt = useDetail();
  useEffect(() => { let v = true; setC(null); appeler("comparatifControleSites", { id }).then((x) => v && setC(x)).catch((e) => onToast?.(messageErreur(e), "err")); return () => { v = false; }; }, [id, tour, onToast]);
  useEffect(() => {
    if (!site) { setDetail(null); return; }
    let v = true; setDetail(null);
    appeler("comparatifControleSites", { id, site }).then((x) => v && setDetail(x.detail?.[site] || null)).catch((e) => onToast?.(messageErreur(e), "err"));
    return () => { v = false; };
  }, [id, site, onToast]);
  const exporter = async () => {
    try {
      const x = await appeler("comparatifControleSites", { id, tout: true });
      telechargerCsv(`Controle_sites_${x.campagne.date}.csv`, lignesExportComparatif(x.detail || {}));
      onToast?.("Comparatif téléchargé");
    } catch (e) { onToast?.(messageErreur(e), "err"); }
  };
  if (!c) return <ChargementZone texte="Comparaison avec l'application…" />;
  if (site) {
    const r = c.sites.find((x) => x.site === site);
    const lignes = (detail?.[onglet]?.lignes || []).filter((l) => filtre === "tout" || l.statut === filtre);
    return (
      <div className="space-y-3">
        <BoutonRetour onClick={() => setSite(null)}>Tous les sites</BoutonRetour>
        <EnTetePage Icone={Scale} titre={`Comparatif · ${site}`} sousTitre={r?.repondants?.length ? `Réponses : ${r.repondants.map((x) => `${nomAffiche(x.nom)} (${QUI[x.qui] || x.qui})`).join(", ")}` : "Personne n'a encore répondu pour ce site."} />
        <GrilleOnglets colonnes={2} actif={onglet} onChange={setOnglet} onglets={[
          { id: "personnes", libelle: `Personnel (${r?.personnes?.ecarts || 0} écart(s))`, Icone: Users, teinte: "violet" },
          { id: "vehicules", libelle: `Camions (${r?.vehicules?.ecarts || 0} écart(s))`, Icone: Truck, teinte: "bleu" },
        ]} />
        <div className="grid grid-cols-4 gap-1.5">
          {[["ecart", "Écarts"], ["sans_reponse", "Sans réponse"], ["accord", "D'accord"], ["tout", "Tout"]].map(([k, lib]) => (
            <button key={k} onClick={() => setFiltre(k)} className={`py-2 rounded-xl border-2 text-[11.5px] font-bold ${filtre === k ? "bg-ls-blue-600 border-ls-blue-600 text-white" : "bg-white border-slate-200 text-slate-700"}`}>{lib}</button>
          ))}
        </div>
        {!detail ? <ChargementZone /> : !lignes.length ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">Aucune ligne dans ce filtre.</div>
        ) : lignes.map((l) => (
          <div key={l.cle} className={`rounded-2xl bg-white border-2 p-3 space-y-1.5 ${l.statut === "ecart" ? "border-red-200" : l.statut === "accord" ? "border-emerald-200" : "border-slate-200"}`}>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <div className={`font-black text-[#0B1E45] mot-entier ${onglet === "vehicules" ? "font-mono" : ""}`}>{onglet === "personnes" ? nomAffiche(l.nom) : l.nom}</div>
                <div className="text-[11px] text-slate-500">{l.fonction || l.type || ""}</div>
              </div>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-black whitespace-nowrap ${STATUT[l.statut][1]}`}>{STATUT[l.statut][0]}</span>
            </div>
            <div className="text-[11.5px]">Application : {l.ajout ? <span className="text-red-700 font-bold">absent(e) de l'application</span> : <TexteApp sorte={onglet} l={l} />}</div>
            {l.sources?.length > 0 && <div className="text-[10.5px] text-slate-400 mot-entier">{l.sources.join(" · ")}</div>}
            {l.avis.map((a) => (
              <div key={a.uid} className="text-[11.5px] text-slate-700"><b>{nomAffiche(a.nom)}</b> : {libelle(PRESENCES, a.p)}{a.e ? ` · ${libelle(onglet === "personnes" ? ETATS_PERSONNE : ETATS_VEHICULE, a.e)}` : ""}{a.n ? ` — ${a.n}` : ""}</div>
            ))}
            {l.ecarts.map((e, i) => <div key={i} className="text-[11.5px] text-red-700 font-bold flex gap-1"><AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> {e}</div>)}
          </div>
        ))}
        {detail?.obs?.length > 0 && (
          <Carte titre="Observations" Icone={MessageSquareText}>
            {detail.obs.map((o, i) => <div key={i} className="text-sm"><b>{nomAffiche(o.nom)}</b> : {o.obs}</div>)}
          </Carte>
        )}
      </div>
    );
  }
  const voirSites = (titre, n) => dt.ouvrir({ titre, vide: "Aucun site.", lignes: c.sites.filter((x) => n(x) > 0).sort((a, b) => n(b) - n(a)).map((x) => ({ cle: x.site, titre: x.site,
    sous: `Personnel ${x.personnes.total} · camions ${x.vehicules.total}`, valeur: `${n(x)}`, onClick: () => setSite(x.site) })) });
  const tot = c.sites.reduce((a, s) => ({ e: a.e + s.personnes.ecarts + s.vehicules.ecarts, sr: a.sr + s.personnes.sansReponse + s.vehicules.sansReponse, ac: a.ac + s.personnes.accord + s.vehicules.accord }), { e: 0, sr: 0, ac: 0 });
  return (
    <div className="space-y-3">
      {dt.fenetre}
      <Bandeau>
        <ChiffreBandeau libelle="Écarts" valeur={tot.e} alerte={tot.e > 0} onClick={() => voirSites("Écarts par site", (x) => x.personnes.ecarts + x.vehicules.ecarts)} />
        <ChiffreBandeau libelle="Sans réponse" valeur={tot.sr} onClick={() => voirSites("Lignes sans réponse par site", (x) => x.personnes.sansReponse + x.vehicules.sansReponse)} />
        <ChiffreBandeau libelle="D'accord" valeur={tot.ac} onClick={() => voirSites("Lignes d'accord par site", (x) => x.personnes.accord + x.vehicules.accord)} />
      </Bandeau>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => setTour((t) => t + 1)} className={`${BOUTON} bg-gradient-to-r from-ls-blue-700 to-ls-blue-500`}><RefreshCw className="w-4 h-4" /> Actualiser</button>
        <button onClick={exporter} className={`${BOUTON} bg-gradient-to-r from-emerald-600 to-emerald-500`}><Download className="w-4 h-4" /> Excel</button>
      </div>
      {c.frais && <div className="text-[11px] text-slate-500 text-center">Comparé à l'état actuel de l'application (pointages, convois, annonces de ce jour).</div>}
      {c.sites.map((s) => (
        <button key={s.site} onClick={() => setSite(s.site)} className="w-full text-left rounded-3xl bg-white border border-slate-200 shadow-sm p-3 flex items-center gap-3">
          <span className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${s.personnes.ecarts + s.vehicules.ecarts ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"}`}><MapPin className="w-5 h-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-black text-[#0B1E45] mot-entier">{s.site}</span>
            <span className="block text-[11.5px] text-slate-600">Personnel : {s.personnes.ecarts} écart(s), {s.personnes.sansReponse} sans réponse sur {s.personnes.total} · Camions : {s.vehicules.ecarts} écart(s), {s.vehicules.sansReponse} sans réponse sur {s.vehicules.total}</span>
            <span className="block text-[11px] text-slate-400 mot-entier">{s.repondants.length ? `Réponses : ${s.repondants.map((x) => nomAffiche(x.nom)).join(", ")}` : "Aucune réponse"}</span>
          </span>
          <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
        </button>
      ))}
      {c.sansReponse.length > 0 && (
        <Carte titre={`Pas encore répondu (${c.sansReponse.length})`} Icone={BellRing}>
          {c.sansReponse.map((x, i) => <div key={i} className="text-sm"><b>{nomAffiche(x.nom)}</b> <span className="text-slate-500">· {QUI[x.qui] || x.qui}{x.sites?.length ? ` · ${x.sites.join(", ")}` : ""}</span></div>)}
        </Carte>
      )}
    </div>
  );
}

export default function ControleSites({ session, onMenu, onToast }) {
  const [id] = useState(() => LIEN_ENTRANT.get("id") || "");
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState("");
  const [vue, setVue] = useState("repondre");
  const [site, setSite] = useState(null);
  const [donneesSite, setDonneesSite] = useState(null);
  const [tour, setTour] = useState(0);
  const [action, setAction] = useState(false);
  useEffect(() => {
    let v = true; setErreur("");
    appeler("controleSites", { id }).then((x) => { if (v) { setD(x); if (!x.moi && x.peutComparer) setVue((p) => (p === "repondre" ? "comparatif" : p)); } })
      .catch((e) => v && setErreur(messageErreur(e)));
    return () => { v = false; };
  }, [id, tour]);
  useEffect(() => {
    if (!site || !d?.campagne) { setDonneesSite(null); return; }
    let v = true; setDonneesSite(null);
    appeler("controleSites", { id: d.campagne.id, site }).then((x) => v && setDonneesSite(x.site)).catch((e) => onToast?.(messageErreur(e), "err"));
    return () => { v = false; };
  }, [site, d?.campagne, onToast]);

  const lancer = async () => {
    if (!(await confirmer("Une notification urgente part tout de suite vers Mme YTE (RH), M. TRAORE (coordinateur), M. KAMARA (responsable des opérations) et les superviseurs, avec le questionnaire sur le personnel et les camions de chaque site.", { titre: "Lancer le contrôle des sites ?", ok: "Envoyer" }))) return;
    setAction(true);
    try {
      const r = await appeler("lancerControleSites", {});
      onToast?.(r.deja ? "Le contrôle de ce jour est déjà lancé." : `Contrôle lancé : ${r.invites} personne(s) invitée(s), ${r.envoyes} notification(s) sur téléphone`);
      setTour((t) => t + 1);
    } catch (e) { onToast?.(messageErreur(e), "err"); } finally { setAction(false); }
  };
  const relancer = async () => {
    if (!(await confirmer("Un rappel urgent part vers les personnes qui n'ont encore répondu pour aucun site.", { titre: "Relancer ?", ok: "Relancer" }))) return;
    setAction(true);
    try { const r = await appeler("relancerControleSites", { id: d.campagne.id }); onToast?.(`Rappel envoyé à ${r.relances} personne(s)`); } catch (e) { onToast?.(messageErreur(e), "err"); } finally { setAction(false); }
  };

  const sitesTries = useMemo(() => [...(d?.sites || [])].sort((a, b) => Number(b.propose) - Number(a.propose) || a.site.localeCompare(b.site)), [d]);
  const c = d?.campagne;
  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <EnTeteModule module="Contrôle des sites" session={session} onMenu={onMenu} cle="controle" recherche={false} />
      <main className="max-w-3xl mx-auto p-4 space-y-3">
        {erreur ? <div className="rounded-2xl bg-red-50 border border-red-200 p-3 text-sm text-red-700 font-bold">{erreur}</div>
          : !d ? <ChargementZone texte="Chargement du contrôle…" />
          : site ? (donneesSite ? <Questionnaire campagne={c} donnees={donneesSite} onToast={onToast} onRetour={(envoye) => { setSite(null); if (envoye) setTour((t) => t + 1); }} /> : <ChargementZone />)
          : (
          <>
            <EnTetePage Icone={ClipboardCheck} titre="Contrôle des sites" sousTitre="Personnel et flotte de chaque site : confirmez ce que dit l'application, un comparatif est fait site par site." />
            {!c ? (
              <div className="rounded-3xl bg-white border border-slate-200 p-4 space-y-3 text-center">
                <div className="text-sm text-slate-600">Aucun contrôle n'a encore été lancé.</div>
                {d.peutLancer && <button onClick={lancer} disabled={action} className={`${BOUTON} w-full bg-gradient-to-r from-red-600 to-red-500`}><BellRing className="w-4 h-4" /> Lancer le contrôle aujourd'hui</button>}
              </div>
            ) : (
              <>
                <Bandeau>
                  <ChiffreBandeau libelle="Contrôle du" valeur={dateFr(c.date)} sous={`à rendre avant ${String(c.echeance).replace(":", " h ")}`} onClick={() => { setVue("repondre"); defiler("ctl-sites"); }} />
                  <ChiffreBandeau libelle="Ont répondu" valeur={`${c.repondu} / ${c.invites}`} accent onClick={() => { if (d.peutComparer) setVue("comparatif"); else defiler("ctl-sites"); }} />
                  <ChiffreBandeau libelle="Sites" valeur={d.sites.length} onClick={() => { setVue("repondre"); defiler("ctl-sites"); }} />
                </Bandeau>
                {d.peutLancer && (
                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={relancer} disabled={action} className={`${BOUTON} bg-gradient-to-r from-ls-orange-500 to-ls-orange-600`}><BellRing className="w-4 h-4" /> Relancer</button>
                    <button onClick={lancer} disabled={action} className={`${BOUTON} bg-gradient-to-r from-ls-blue-700 to-ls-blue-500`}><RefreshCw className="w-4 h-4" /> Nouveau contrôle</button>
                  </div>
                )}
                {(d.moi || d.peutComparer) && (
                  <GrilleOnglets colonnes={d.peutComparer ? 2 : 1} actif={vue} onChange={setVue} onglets={[
                    { id: "repondre", libelle: "Répondre", Icone: ClipboardCheck, teinte: "orange" },
                    ...(d.peutComparer ? [{ id: "comparatif", libelle: "Comparatif", Icone: Scale, teinte: "bleu" }] : []),
                  ]} />
                )}
                {vue === "comparatif" && d.peutComparer ? <Comparatif id={c.id} onToast={onToast} /> : (
                  <div className="space-y-2 scroll-mt-4" id="ctl-sites">
                    {d.moi?.sites?.length > 0 && <div className="text-xs text-slate-500">Vos sites d'abord ; vous pouvez aussi répondre pour un autre site où vous êtes aujourd'hui.</div>}
                    {sitesTries.map((s) => (
                      <button key={s.site} onClick={() => setSite(s.site)} className={`w-full text-left rounded-3xl bg-white border-2 shadow-sm p-3 flex items-center gap-3 ${s.moi ? "border-emerald-200" : s.propose ? "border-ls-orange-300" : "border-slate-200"}`}>
                        <span className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${s.moi ? "bg-emerald-100 text-emerald-700" : "bg-ls-orange-100 text-ls-orange-700"}`}>{s.moi ? <Check className="w-5 h-5" /> : <MapPin className="w-5 h-5" />}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-black text-[#0B1E45] mot-entier">{s.site}</span>
                          <span className="block text-[11.5px] text-slate-600">{s.personnes || 0} personne(s) · {s.vehicules || 0} camion(s) / engin(s) · {s.reponses} réponse(s)</span>
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-black whitespace-nowrap ${s.moi ? "bg-emerald-100 text-emerald-800" : s.propose ? "bg-ls-orange-100 text-ls-orange-700" : "bg-slate-100 text-slate-500"}`}>{s.moi ? "Répondu" : s.propose ? "À faire" : "Autre site"}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
