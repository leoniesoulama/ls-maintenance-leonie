// =============================================================
// Gestion des chauffeurs (Mme SOULAMA, 29/12/2026) : quatre onglets.
// - Retrait d'urgence : le chauffeur quitte son site, son transport « Départ en repos » part directement en Caisse.
// - Échanger : camions, sites et / ou jour et nuit entre deux chauffeurs.
// - Rotation : les chauffeurs en repos ; « Rappeler » prévient le chauffeur et envoie son transport « Départ sur site ».
// - Suivi RH : pas sur un site depuis plus de 7 jours, sans camion 2 jours de suite, moins de 22 jours au prorata.
// Commandes : functions/gestion-chauffeurs.js ; logique : functions/shared/chauffeurs/gestion.js.
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { UserMinus, ArrowLeftRight, BedDouble, Bell, Truck, MapPin, Sun, Moon, CalendarDays, Wallet, Route, AlertTriangle, CheckCircle2, Inbox, RefreshCw, Users, Clock, Star, UserPlus, History, PhoneCall } from "lucide-react";
import { appeler, suivreSitesAjoutes, messageErreur } from "../session";
import { tousLesSites } from "../../functions/shared/sites.js";
import { MOTIFS_RETRAIT, AUTRE_RETRAIT, CHAMPS_ECHANGE, controlerRetrait, controlerRappel, controlerEchange, apresEchange, JOURS_DUS } from "../../functions/shared/chauffeurs/gestion.js";
import { Carte, Fenetre, Champ, classeChamp } from "../caisse/ui.jsx";
import { GrilleOnglets, Tuile, ChoixBoutons, Recherche, initiales } from "../hse/habillageHse";
import { ChargementZone } from "../habillage";
import IconeWave from "../IconeWave";
import Select from "../Select";
import { confirmer } from "../Dialogues";
import { FenetreRemplacer } from "../remplacements/Remplacements";
import { useVuePersistante } from "../vuePersistante";

const fr = (d) => String(d || "").split("-").reverse().join("/");
const jourIso = (ms) => new Date(ms).toISOString().slice(0, 10);
const plus = (d, n) => jourIso(Date.parse(`${d}T12:00:00Z`) + n * 864e5);
const serviceLib = (s) => (s === "nuit" ? "Nuit" : "Jour");
const vide = (t, Icone = Inbox) => <div className="rounded-2xl border-2 border-dashed border-slate-200 p-3 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Icone className="w-4 h-4" />{t}</div>;

function Pastille({ Icone, children, ton = "bg-slate-100 text-slate-700" }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${ton}`}><Icone className="w-3 h-3" />{children}</span>;
}
function Situation({ c }) {
  if (!c) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      <Pastille Icone={MapPin} ton="bg-ls-blue-50 text-ls-blue-800">{c.site || "Site inconnu"}</Pastille>
      <Pastille Icone={Truck} ton="bg-orange-50 text-orange-800">{c.camion || "Camion inconnu"}</Pastille>
      <Pastille Icone={c.service === "nuit" ? Moon : Sun} ton={c.service === "nuit" ? "bg-indigo-50 text-indigo-800" : "bg-amber-50 text-amber-800"}>{serviceLib(c.service)}</Pastille>
      {c.enRepos && <Pastille Icone={BedDouble} ton="bg-emerald-50 text-emerald-800">En repos depuis {c.joursRepos} j</Pastille>}
      {c.dernierePresence && <Pastille Icone={CalendarDays}>Dernier jour sur site : {fr(c.dernierePresence)}</Pastille>}
    </div>
  );
}
function Avatar({ nom, ton = "bg-ls-blue-600" }) {
  return <span className={`w-9 h-9 rounded-full ${ton} text-white text-xs font-black flex items-center justify-center shrink-0`}>{initiales(nom)}</span>;
}

/** Champs du transport (trajet, montant, Wave) communs au retrait et au rappel */
function ChampsTransport({ v, set, chauffeur }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <Champ label="Trajet" requis Icone={Route}><input value={v.trajet} onChange={(e) => set("trajet", e.target.value)} placeholder="ex. Tongon → Korhogo" className={classeChamp} /></Champ>
      <Champ label="Montant du transport (F)" requis Icone={Wallet}><input inputMode="numeric" value={v.montant} onChange={(e) => set("montant", e.target.value.replace(/[^\d ]/g, ""))} placeholder="ex. 5 000" className={classeChamp} /></Champ>
      <Champ label="Numéro Wave du chauffeur" requis Icone={IconeWave}>
        <input inputMode="numeric" value={v.wave} disabled={!!chauffeur?.waveConfirme} onChange={(e) => set("wave", e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="10 chiffres" className={`${classeChamp} disabled:bg-slate-50`} />
        {chauffeur?.waveConfirme && <span className="text-[11px] text-emerald-700 font-bold">Numéro confirmé par le chauffeur</span>}
      </Champ>
      <Champ label="Compagnie de transport (facultatif)" Icone={Truck}><input value={v.compagnie} onChange={(e) => set("compagnie", e.target.value)} className={classeChamp} /></Champ>
    </div>
  );
}

function Erreurs({ liste }) {
  if (!liste.length) return null;
  return <ul className="rounded-xl border border-red-200 bg-red-50 p-2.5 space-y-0.5 text-xs text-red-800">{liste.map((e) => <li key={e} className="flex gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />{e}</li>)}</ul>;
}

// ---------------------------------------------------------------- 1. Retrait d'urgence
function OngletRetrait({ donnees, sites, onToast, recharger }) {
  const [nom, setNom] = useState("");
  const c = donnees.chauffeurs.find((x) => x.nom === nom);
  const [v, setV] = useState({ site: "", motif: "", precision: "", trajet: "", montant: "", wave: "", compagnie: "" });
  const set = (k, x) => setV((y) => ({ ...y, [k]: x }));
  useEffect(() => { if (c) setV((y) => ({ ...y, site: c.site || "", wave: c.wave || "" })); }, [nom]); // eslint-disable-line react-hooks/exhaustive-deps
  const [envoi, setEnvoi] = useState(false);
  const [fait, setFait] = useState(null);
  const [remplacer, setRemplacer] = useState(null);
  const erreurs = nom ? controlerRetrait({ ...v, nom }) : [];
  const valider = async () => {
    if (erreurs.length) return;
    if (!(await confirmer(`Retirer ${nom} du site ${v.site} ? Sa demande de transport « Départ en repos » (${v.trajet}, ${v.montant} F) part tout de suite en Caisse.`, { titre: "Retrait d'urgence", ok: "Retirer et envoyer le transport", danger: true }))) return;
    setEnvoi(true);
    try {
      const r = await appeler("retirerChauffeurUrgence", { ...v, nom });
      setFait({ nom, site: v.site, num: r.num, sortieOps: r.sortieOps });
      onToast?.(`${nom} retiré(e) : transport ${r.num} en Caisse`);
      setNom(""); setV({ site: "", motif: "", precision: "", trajet: "", montant: "", wave: "", compagnie: "" }); recharger();
    } catch (e) { onToast?.(messageErreur(e), "err"); }
    setEnvoi(false);
  };
  return (
    <div className="space-y-3">
      {fait && (
        <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50 p-3 space-y-2">
          <div className="flex items-start gap-2 text-sm text-emerald-900"><CheckCircle2 className="w-5 h-5 shrink-0" /><span><b>{fait.nom}</b> est retiré(e) de {fait.site}. Transport « Départ en repos » transmis à la Caisse : <b>{fait.num}</b>.{fait.sortieOps ? " Sortie faite dans les Opérations." : ""}</span></div>
          <button type="button" onClick={() => setRemplacer({ nom: fait.nom, site: fait.site })} className="w-full py-2.5 rounded-xl text-sm font-black text-white bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 inline-flex items-center justify-center gap-2"><UserPlus className="w-4 h-4" />Désigner un remplaçant</button>
        </div>
      )}
      <Carte titre="Retirer un chauffeur en urgence" Icone={UserMinus} classe="bg-red-50 text-red-600">
        <p className="text-xs text-slate-600 mb-2">Maladie, décès dans la famille, indiscipline… Le chauffeur sort de la liste de son site et sa demande de transport « Départ en repos » part directement en Caisse (circuit de validation habituel, puis paiement sur son Wave).</p>
        <div className="space-y-2">
          <Champ label="Chauffeur" requis Icone={Users}>
            <Select value={nom} onChange={(e) => setNom(e.target.value)} recherche aria-label="Chauffeur à retirer" className={classeChamp}>
              <option value="">Choisir le chauffeur…</option>
              {donnees.chauffeurs.filter((x) => !x.enRepos).map((x) => <option key={x.cle} value={x.nom}>{x.nom}{x.site ? ` — ${x.site}` : ""}</option>)}
            </Select>
          </Champ>
          {c && <Situation c={c} />}
          {nom && <>
            <Champ label="Site qu'il quitte" requis Icone={MapPin}>
              <Select value={v.site} onChange={(e) => set("site", e.target.value)} recherche aria-label="Site quitté" className={classeChamp}><option value="">Choisir…</option>{sites.map((s) => <option key={s} value={s}>{s}</option>)}</Select>
            </Champ>
            <Champ label="Motif" requis Icone={AlertTriangle}>
              <Select value={v.motif} onChange={(e) => set("motif", e.target.value)} aria-label="Motif du retrait" className={classeChamp}><option value="">Choisir…</option>{MOTIFS_RETRAIT.map((m) => <option key={m} value={m}>{m}</option>)}</Select>
            </Champ>
            {v.motif && <Champ label={v.motif === AUTRE_RETRAIT ? "Précision (obligatoire)" : "Précision (facultatif)"}><input value={v.precision} onChange={(e) => set("precision", e.target.value)} className={classeChamp} /></Champ>}
            <ChampsTransport v={v} set={set} chauffeur={c} />
            <Erreurs liste={erreurs} />
            <button type="button" disabled={envoi || !!erreurs.length} onClick={valider} className="w-full py-3 rounded-2xl text-sm font-black text-white bg-gradient-to-r from-red-600 to-red-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none inline-flex items-center justify-center gap-2"><UserMinus className="w-4 h-4" />{envoi ? "Envoi…" : "Retirer et envoyer le transport en Caisse"}</button>
          </>}
        </div>
      </Carte>
      {remplacer && <FenetreRemplacer personne={remplacer} motif="Autre (à préciser)" onClose={() => setRemplacer(null)} onToast={onToast} onFait={() => { setRemplacer(null); onToast?.("Remplaçant désigné : complétez sa demande de transport dans Pointage › Remplacer"); }} />}
    </div>
  );
}

// ---------------------------------------------------------------- 2. Échange de postes
function OngletEchange({ donnees, onToast, recharger }) {
  const [a, setA] = useState(""); const [b, setB] = useState("");
  const [champs, setChamps] = useState([]);
  const [date, setDate] = useState(donnees.aujourdhui);
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const ca = donnees.chauffeurs.find((x) => x.nom === a); const cb = donnees.chauffeurs.find((x) => x.nom === b);
  const erreurs = a && b ? controlerEchange({ a: ca, b: cb, champs, date, motif, aujourdhui: donnees.aujourdhui }) : [];
  const apres = ca && cb ? apresEchange(ca, cb, champs) : null;
  const basculer = (k) => setChamps((l) => (l.includes(k) ? l.filter((x) => x !== k) : [...l, k]));
  const valider = async () => {
    if (erreurs.length) return;
    if (!(await confirmer(`Échanger ${CHAMPS_ECHANGE.filter((x) => champs.includes(x.k)).map((x) => x.libelle.toLowerCase()).join(", ")} entre ${a} et ${b} à partir du ${fr(date)} ?`, { titre: "Échange de postes", ok: "Échanger" }))) return;
    setEnvoi(true);
    try {
      const r = await appeler("echangerChauffeurs", { a, b, champs, date, motif });
      onToast?.(`Échange fait : ${r.resume}${r.joursPlanning ? ` (planning : ${r.joursPlanning} jour(s))` : ""}`);
      if (r.notes?.length) onToast?.(`À vérifier : ${r.notes.join(" ; ")}`, "err");
      setA(""); setB(""); setChamps([]); setMotif(""); recharger();
    } catch (e) { onToast?.(messageErreur(e), "err"); }
    setEnvoi(false);
  };
  const choix = (val, setVal, autre, label) => (
    <Champ label={label} requis Icone={Users}>
      <Select value={val} onChange={(e) => setVal(e.target.value)} recherche aria-label={label} className={classeChamp}>
        <option value="">Choisir…</option>
        {donnees.chauffeurs.filter((x) => x.nom !== autre && !x.enRepos).map((x) => <option key={x.cle} value={x.nom}>{x.nom}{x.site ? ` — ${x.site}` : ""}</option>)}
      </Select>
    </Champ>
  );
  const Ligne = ({ c, n }) => (
    <div className="rounded-2xl border border-slate-200 bg-white p-2.5 space-y-1.5">
      <div className="flex items-center gap-2"><Avatar nom={c.nom} ton="bg-purple-600" /><b className="text-sm text-[#0B1E45] mot-entier">{c.nom}</b></div>
      <div className="text-[11px] text-slate-500 font-bold">Aujourd'hui</div><Situation c={c} />
      {apres && champs.length > 0 && <><div className="text-[11px] text-purple-700 font-bold">Après l'échange</div><Situation c={n} /></>}
    </div>
  );
  return (
    <Carte titre="Échanger les postes de deux chauffeurs" Icone={ArrowLeftRight} classe="bg-purple-50 text-purple-600">
      <p className="text-xs text-slate-600 mb-2">Ils échangent leurs camions, leurs sites et / ou jour et nuit. Les deux chauffeurs, leurs superviseurs, le coordinateur et la RH sont prévenus. Le nouveau camion et le service sont proposés au pointage ; un changement de site passe par l'entrée sur site (coordinateur, puis RH).</p>
      <div className="space-y-2">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">{choix(a, setA, b, "Premier chauffeur")}{choix(b, setB, a, "Second chauffeur")}</div>
        {ca && cb && <div className="grid grid-cols-1 sm:grid-cols-2 gap-2"><Ligne c={ca} n={apres?.a} /><Ligne c={cb} n={apres?.b} /></div>}
        <div>
          <div className="text-xs font-bold text-[#0B1E45] mb-1">Qu'est-ce qu'ils échangent ?</div>
          <div className="grid grid-cols-3 gap-1.5">
            {CHAMPS_ECHANGE.map(({ k, libelle }) => {
              const on = champs.includes(k); const I = k === "camion" ? Truck : k === "site" ? MapPin : Moon;
              return <button key={k} type="button" onClick={() => basculer(k)} className={`min-h-[56px] rounded-xl border-2 p-2 text-xs font-bold flex flex-col items-center justify-center gap-1 ${on ? "bg-purple-600 border-purple-600 text-white" : "bg-white border-slate-200 text-slate-700"}`}><I className="w-4 h-4" />{libelle}{on && <CheckCircle2 className="w-3.5 h-3.5" />}</button>;
            })}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Champ label="À partir du" requis Icone={CalendarDays}><input type="date" value={date} min={donnees.aujourdhui} max={plus(donnees.aujourdhui, 14)} onChange={(e) => setDate(e.target.value)} className={classeChamp} /></Champ>
          <Champ label="Motif" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="ex. demande du client, camion de nuit" className={classeChamp} /></Champ>
        </div>
        <Erreurs liste={erreurs} />
        <button type="button" disabled={envoi || !a || !b || !!erreurs.length} onClick={valider} className="w-full py-3 rounded-2xl text-sm font-black text-white bg-gradient-to-r from-purple-700 to-purple-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none inline-flex items-center justify-center gap-2"><ArrowLeftRight className="w-4 h-4" />{envoi ? "Enregistrement…" : "Échanger"}</button>
      </div>
    </Carte>
  );
}

// ---------------------------------------------------------------- 3. Rotation : chauffeurs en repos
function FenetreRappel({ c, sites, aujourdhui, onClose, onToast, onFait }) {
  const [v, setV] = useState({ site: c.site || "", date: aujourdhui, trajet: "", montant: "", wave: c.wave || "", compagnie: "", motif: "" });
  const set = (k, x) => setV((y) => ({ ...y, [k]: x }));
  const [envoi, setEnvoi] = useState(false);
  const erreurs = controlerRappel({ ...v, nom: c.nom }, aujourdhui);
  const valider = async () => {
    setEnvoi(true);
    try { const r = await appeler("rappelerChauffeur", { ...v, nom: c.nom }); onToast?.(`${c.nom} rappelé(e)${r.prevenu ? " et prévenu(e)" : " (sans compte : prévenez-le par téléphone)"} : transport ${r.num} en Caisse`); onFait(); }
    catch (e) { onToast?.(messageErreur(e), "err"); }
    setEnvoi(false);
  };
  return (
    <Fenetre titre={`Rappeler ${c.nom}`} sous={`En repos depuis ${c.joursRepos} jour(s)`} Icone={PhoneCall} onClose={onClose}>
      <div className="space-y-2">
        <Champ label="Site où il doit monter" requis Icone={MapPin}>
          <Select value={v.site} onChange={(e) => set("site", e.target.value)} recherche aria-label="Site du rappel" className={classeChamp}><option value="">Choisir…</option>{sites.map((s) => <option key={s} value={s}>{s}</option>)}</Select>
        </Champ>
        <Champ label="Départ" requis Icone={CalendarDays}><ChoixBoutons options={[[aujourdhui, "Aujourd'hui"], [plus(aujourdhui, 1), "Demain"]]} value={v.date} onChange={(x) => set("date", x)} couleur="vert" /></Champ>
        <Champ label="Pourquoi il est rappelé" requis><input value={v.motif} onChange={(e) => set("motif", e.target.value)} placeholder="ex. camion sans chauffeur, remplacement" className={classeChamp} /></Champ>
        <ChampsTransport v={v} set={set} chauffeur={c} />
        <Erreurs liste={erreurs} />
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-xl bg-white border-2 border-slate-200 text-sm font-bold text-slate-700">Annuler</button>
          <button type="button" disabled={envoi || !!erreurs.length} onClick={valider} className="flex-1 py-2.5 rounded-xl text-sm font-black text-white bg-gradient-to-r from-emerald-600 to-emerald-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">{envoi ? "Envoi…" : "Rappeler et envoyer le transport"}</button>
        </div>
      </div>
    </Fenetre>
  );
}
function OngletRotation({ donnees, sites, onToast, recharger }) {
  const [filtre, setFiltre] = useState("tous");
  const [q, setQ] = useState("");
  const [rappel, setRappel] = useState(null);
  const enRepos = donnees.chauffeurs.filter((x) => x.enRepos).sort((x, y) => (y.prioritaire - x.prioritaire) || (x.joursTravailles - y.joursTravailles) || (y.joursRepos - x.joursRepos));
  const prioritaires = enRepos.filter((x) => x.prioritaire);
  const liste = (filtre === "prioritaires" ? prioritaires : enRepos).filter((x) => !q || x.nom.toLowerCase().includes(q.toLowerCase()) || (x.site || "").toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Tuile libelle="En repos" valeur={enRepos.length} Icone={BedDouble} teinte="vert" onClick={() => setFiltre("tous")} actif={filtre === "tous"} />
        <Tuile libelle="Repos de 7 jours ou plus" valeur={prioritaires.length} sous="à rappeler en premier" Icone={Star} teinte="ambre" onClick={() => setFiltre("prioritaires")} actif={filtre === "prioritaires"} />
      </div>
      <Carte titre="Chauffeurs en repos" Icone={BedDouble} classe="bg-emerald-50 text-emerald-600">
        <p className="text-xs text-slate-600 mb-2">En repos = transport « Départ en repos » payé, pas encore remonté. Les plus reposés et les moins sollicités ce mois-ci sont en tête. « Rappeler » prévient le chauffeur et envoie sa demande de transport « Départ sur site » à la Caisse.</p>
        <Recherche value={q} onChange={setQ} placeholder="Rechercher un nom ou un site…" className="mb-2" />
        {!liste.length ? vide("Aucun chauffeur en repos.", BedDouble) : (
          <ul className="space-y-2">
            {liste.map((c) => (
              <li key={c.cle} className={`rounded-2xl border border-slate-200 border-l-4 ${c.prioritaire ? "border-l-amber-400" : "border-l-emerald-400"} bg-white p-2.5 flex items-center gap-2`}>
                <Avatar nom={c.nom} ton="bg-emerald-600" />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-black text-[#0B1E45] mot-entier">{c.nom}</span>
                  <span className="flex flex-wrap gap-1 mt-0.5">
                    <Pastille Icone={Clock} ton={c.prioritaire ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"}>{c.joursRepos} j de repos</Pastille>
                    <Pastille Icone={CalendarDays}>{c.joursTravailles} j travaillés ce mois</Pastille>
                    {c.site && <Pastille Icone={MapPin} ton="bg-ls-blue-50 text-ls-blue-800">{c.site}</Pastille>}
                  </span>
                </span>
                {donnees.peut && <button type="button" onClick={() => setRappel(c)} className="px-3 py-2 rounded-xl text-xs font-black text-white bg-gradient-to-r from-emerald-600 to-emerald-500 inline-flex items-center gap-1.5 shrink-0"><PhoneCall className="w-3.5 h-3.5" />Rappeler</button>}
              </li>
            ))}
          </ul>
        )}
      </Carte>
      {rappel && <FenetreRappel c={rappel} sites={sites} aujourdhui={donnees.aujourdhui} onClose={() => setRappel(null)} onToast={onToast} onFait={() => { setRappel(null); recharger(); }} />}
    </div>
  );
}

// ---------------------------------------------------------------- 4. Suivi RH
function OngletSuivi({ onToast }) {
  const [d, setD] = useState(null);
  const [voir, setVoir] = useState("hors");
  const charger = () => { setD(null); appeler("suiviChauffeursRH", {}).then(setD).catch((e) => { onToast?.(messageErreur(e), "err"); setD({ erreur: true }); }); };
  useEffect(() => { charger(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <ChargementZone texte="Calcul du suivi…" />;
  if (d.erreur) return vide("Suivi indisponible pour l'instant.", AlertTriangle);
  const per = d.bilan.periode;
  const titres = { hors: `Pas sur un site depuis plus de 7 jours`, sans: "Sans camion 2 jours de suite ou plus", bilan: `Moins de ${JOURS_DUS} jours sur site (${per.complet ? `mois de ${per.mois.split("-").reverse().join("/")}` : `au ${fr(per.fin)}, prorata du mois`})` };
  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-600">La RH reçoit chaque jour les nouveaux cas « plus de 7 jours hors site » et « 2 jours sans camion ». Chaque lundi, la Direction, tous les superviseurs et le personnel administratif reçoivent la liste des chauffeurs sous {JOURS_DUS} jours sur site, au prorata du mois (et de l'arrivée pour un nouveau).</p>
      <div className="grid grid-cols-3 gap-2">
        <Tuile libelle="Hors site +7 j" valeur={d.horsSite.length} Icone={MapPin} teinte="rose" onClick={() => setVoir("hors")} actif={voir === "hors"} />
        <Tuile libelle="Sans camion 2 j" valeur={d.sansCamion.length} Icone={Truck} teinte="orange" onClick={() => setVoir("sans")} actif={voir === "sans"} />
        <Tuile libelle={`Sous ${JOURS_DUS} j`} valeur={d.bilan.lignes.length} Icone={CalendarDays} teinte="violet" onClick={() => setVoir("bilan")} actif={voir === "bilan"} />
      </div>
      <Carte titre={titres[voir]} Icone={Bell} classe="bg-amber-50 text-amber-600">
        <div className="flex justify-end mb-2"><button type="button" onClick={charger} className="px-3 py-1.5 rounded-full bg-slate-100 text-xs font-bold text-slate-700 inline-flex items-center gap-1"><RefreshCw className="w-3.5 h-3.5" />Actualiser</button></div>
        {voir === "hors" && (!d.horsSite.length ? vide("Aucun chauffeur hors site depuis plus de 7 jours.") : (
          <ul className="space-y-2">{d.horsSite.map((x) => (
            <li key={x.cle} className="rounded-2xl border border-slate-200 border-l-4 border-l-rose-400 bg-white p-2.5 flex items-center gap-2">
              <Avatar nom={x.nom} ton="bg-rose-600" />
              <span className="flex-1 min-w-0"><span className="block text-sm font-black text-[#0B1E45] mot-entier">{x.nom}</span>
                <span className="block text-[11px] text-slate-600">Dernier jour sur site le {fr(x.dernier)}{x.site ? ` à ${x.site}` : ""}{x.derniereSituation ? ` · depuis : ${x.derniereSituation}` : ""}</span></span>
              <span className="text-lg font-black text-rose-700 font-chiffres shrink-0">{x.jours} j</span>
            </li>))}</ul>))}
        {voir === "sans" && (!d.sansCamion.length ? vide("Aucun chauffeur sans camion 2 jours de suite.") : (
          <ul className="space-y-2">{d.sansCamion.map((x) => (
            <li key={x.cleAlerte} className="rounded-2xl border border-slate-200 border-l-4 border-l-orange-400 bg-white p-2.5 flex items-center gap-2">
              <Avatar nom={x.nom} ton="bg-orange-500" />
              <span className="flex-1 min-w-0"><span className="block text-sm font-black text-[#0B1E45] mot-entier">{x.nom}</span>
                <span className="block text-[11px] text-slate-600">Depuis le {fr(x.debut)}{x.site ? ` · ${x.site}` : ""}{x.motifs.length ? ` · ${x.motifs.join(", ")}` : ""}</span></span>
              <span className="text-lg font-black text-orange-700 font-chiffres shrink-0">{x.jours} j</span>
            </li>))}</ul>))}
        {voir === "bilan" && (!d.bilan.lignes.length ? vide(`Tous les chauffeurs sont au-dessus du prorata de ${JOURS_DUS} jours.`) : (
          <ul className="space-y-2">{d.bilan.lignes.map((x) => (
            <li key={x.cle} className="rounded-2xl border border-slate-200 border-l-4 border-l-purple-400 bg-white p-2.5 flex items-center gap-2">
              <Avatar nom={x.nom} ton="bg-purple-600" />
              <span className="flex-1 min-w-0"><span className="block text-sm font-black text-[#0B1E45] mot-entier">{x.nom}</span>
                <span className="block text-[11px] text-slate-600">{x.site || "Site inconnu"}{x.debut > per.debut ? ` · arrivé(e) le ${fr(x.debut)}` : ""} · manque {x.manque} j</span></span>
              <span className="text-sm font-black text-purple-800 font-chiffres shrink-0 text-right">{x.jours} j<br /><span className="text-[10px] text-slate-500 font-bold">sur {x.attendu}</span></span>
            </li>))}</ul>))}
      </Carte>
    </div>
  );
}

// ---------------------------------------------------------------- Écran
const LIB_MVT = { retrait: ["Retrait d'urgence", "border-l-red-500", UserMinus], rappel: ["Rappel", "border-l-emerald-500", PhoneCall], echange: ["Échange", "border-l-purple-500", ArrowLeftRight] };
function Mouvements({ liste }) {
  if (!liste?.length) return null;
  return (
    <Carte titre="Derniers mouvements" Icone={History}>
      <ul className="space-y-2">
        {liste.slice(0, 15).map((m) => {
          const [lib, bord, I] = LIB_MVT[m.type] || ["", "border-l-slate-300", History];
          return (
            <li key={m.id} className={`rounded-2xl border border-slate-200 border-l-4 ${bord} bg-white p-2.5 text-sm text-[#0B1E45]`}>
              <div className="flex items-center gap-1.5 font-black"><I className="w-4 h-4" />{lib}</div>
              <div className="text-[12px] mot-entier">{m.type === "echange" ? `${m.a?.nom} ⇄ ${m.b?.nom} : ${m.resume} (à partir du ${fr(m.date)})` : `${m.nom} — ${m.site}${m.demande?.num ? ` · transport ${m.demande.num}` : ""}`}</div>
              <div className="text-[11px] text-slate-500">par {m.par?.nom} · {new Date(m.at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</div>
            </li>
          );
        })}
      </ul>
    </Carte>
  );
}

export default function GestionChauffeurs({ onToast, ongletInitial = "" }) {
  const [onglet, setOnglet] = useVuePersistante("gestion-chauffeurs", "retrait");
  useEffect(() => { if (ongletInitial) setOnglet(ongletInitial); }, [ongletInitial]); // eslint-disable-line react-hooks/exhaustive-deps
  const [donnees, setDonnees] = useState(null);
  const [sitesAjoutes, setSitesAjoutes] = useState(null);
  useEffect(() => suivreSitesAjoutes(setSitesAjoutes), []);
  const sites = useMemo(() => tousLesSites(sitesAjoutes).filter((s) => s !== "Hors site"), [sitesAjoutes]);
  const charger = () => appeler("gestionChauffeurs", {}).then(setDonnees).catch((e) => { onToast?.(messageErreur(e), "err"); setDonnees({ erreur: messageErreur(e) }); });
  useEffect(() => { charger(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const enRepos = donnees?.chauffeurs?.filter((x) => x.enRepos).length || 0;
  const onglets = [
    { id: "retrait", libelle: "Retrait d'urgence", Icone: UserMinus, teinte: "rose" },
    { id: "echange", libelle: "Échanger", Icone: ArrowLeftRight, teinte: "violet" },
    { id: "rotation", libelle: "Rotation (repos)", Icone: BedDouble, teinte: "vert", badge: enRepos },
    { id: "suivi", libelle: "Suivi RH", Icone: Bell, teinte: "ambre" },
  ];
  return (
    <div className="space-y-3">
      <GrilleOnglets onglets={onglets} actif={onglet} onChange={setOnglet} colonnes={4} />
      {onglet === "suivi" ? <OngletSuivi onToast={onToast} /> : !donnees ? <ChargementZone texte="Chargement des chauffeurs…" />
        : donnees.erreur ? <Carte titre="Gestion des chauffeurs"><p className="text-sm text-slate-700">{donnees.erreur}</p></Carte>
          : (<>
            {!donnees.peut && <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">Consultation seulement : le retrait, l'échange et le rappel sont réservés aux superviseurs, au coordinateur, aux responsables des opérations, à la RH et à la Direction.</div>}
            {onglet === "retrait" && donnees.peut && <OngletRetrait donnees={donnees} sites={sites} onToast={onToast} recharger={charger} />}
            {onglet === "echange" && donnees.peut && <OngletEchange donnees={donnees} onToast={onToast} recharger={charger} />}
            {onglet === "rotation" && <OngletRotation donnees={donnees} sites={sites} onToast={onToast} recharger={charger} />}
            <Mouvements liste={donnees.mouvements} />
          </>)}
    </div>
  );
}
