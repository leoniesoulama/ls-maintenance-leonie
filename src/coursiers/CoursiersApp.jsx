// =====================================================================
// MODULE COURSIER (Mme SOULAMA, 14/12/2026) : chaque collaborateur demande une course et voit les courses à faire de
// chaque coursier ; l'agent est toujours prévenu quand le coursier est trop chargé. Les coursiers y voient leurs courses
// (commencer, faite, non faite) et leur pointage ; ils n'ont que la Caisse et ce module.
// Logique : functions/shared/coursiers/index.js ; serveur : functions/coursiers.js (commandes, aucune règle à publier).
// =====================================================================
import React, { useEffect, useMemo, useState } from "react";
import {
  Bike, Send, ListChecks, Inbox, Users, CalendarCheck, MapPin, Clock, AlertTriangle, Play, CheckCircle2, XCircle,
  Repeat, Ban, Phone, User, FileText, Zap, Loader2, RefreshCw, History, Check,
} from "lucide-react";
import { EnTeteModule, EnTetePage, BarreBas, ChargementZone, BoutonRetour } from "../habillage";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import Select from "../Select";
import { MaJournee } from "../pointage/PointageApp";
import { suivreConfigPointage } from "../pointage/pointage-service";
import { useVuePersistante } from "../vuePersistante";
import { appeler, messageErreur, suivreSitesAjoutes } from "../session";
import { demanderTexte } from "../Dialogues";
import { tousLesSites } from "../../functions/shared/sites.js";
import {
  MOTIFS_COURSE, LIEUX_COURSE, STATUTS_COURSE, SEUIL_CHARGE, nettoyerCourse, controlerCourse, alerteTropCharge,
  libelleCourse, trierCourses, actionsCourse, estOuverte, estCoursier,
} from "../../functions/shared/coursiers/index.js";

const dateFr = (d) => (d ? String(d).slice(0, 10).split("-").reverse().join("/") : "");
const heure = (ms) => (ms ? new Date(ms).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const initiales = (n) => String(n || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toUpperCase();

function EtiquetteStatut({ c }) {
  const s = STATUTS_COURSE[c.statut] || STATUTS_COURSE.a_faire;
  return <span className="px-2 py-0.5 rounded-full text-[11px] font-black text-white whitespace-nowrap" style={{ background: s.couleur }}>{s.libelle}</span>;
}

/** Carte d'une course (liste) */
function CarteCourse({ c, onOuvrir, montrerCoursier = true }) {
  return (
    <button onClick={() => onOuvrir(c)} className="w-full text-left rounded-2xl bg-white border border-slate-200 shadow-sm hover:shadow-md p-3 space-y-1.5"
      style={{ borderLeft: `5px solid ${(STATUTS_COURSE[c.statut] || {}).couleur || "#2F75B5"}` }}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-black text-[#0B1E45] text-sm mot-entier">{libelleCourse(c)}</p>
          <p className="text-[11px] text-slate-500 font-chiffres">{c.num} · {dateFr(c.date)}{c.heureLimite ? ` · avant ${c.heureLimite}` : ""}</p>
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <EtiquetteStatut c={c} />
          {c.urgence === "urgente" && estOuverte(c) && <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-red-100 text-red-700 flex items-center gap-1"><Zap className="w-3 h-3" />Urgente</span>}
        </div>
      </div>
      {c.objet && <p className="text-xs text-slate-700 line-clamp-2">{c.objet}</p>}
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 flex items-center gap-1"><User className="w-3 h-3" />Demandée par <b className="mot-entier">{c.demandeur?.nom}</b></span>
        {montrerCoursier && <span className="px-2 py-0.5 rounded-full bg-ls-blue-50 text-ls-blue-800 flex items-center gap-1"><Bike className="w-3 h-3" /><b className="mot-entier">{c.coursier?.nom}</b></span>}
      </div>
    </button>
  );
}

/** Fiche d'une course : détails, historique, actions selon la personne */
function FicheCourse({ c, moi, charges, onClose, onAgir }) {
  const actions = actionsCourse(c, moi);
  const [reaffecter, setReaffecter] = useState(false);
  const [nouveau, setNouveau] = useState("");
  const autres = charges.filter((x) => x.uid !== c.coursier?.uid);
  const ligne = (Icone, libelle, valeur) => valeur ? (
    <div className="flex items-start gap-2 text-sm"><Icone className="w-4 h-4 text-ls-blue-600 shrink-0 mt-0.5" /><span className="text-slate-500 shrink-0">{libelle}</span><b className="text-slate-800 mot-entier">{valeur}</b></div>
  ) : null;
  return (
    <Fenetre titre={`Course ${c.num}`} Icone={Bike} sous={libelleCourse(c)} onClose={onClose}>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5 items-center"><EtiquetteStatut c={c} />{c.urgence === "urgente" && <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-red-100 text-red-700">Urgente</span>}</div>
        {c.alerteCharge && estOuverte(c) && <p className="rounded-xl border-2 border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0" />{c.alerteCharge}</p>}
        <div className="space-y-1.5">
          {ligne(FileText, "À faire :", c.objet)}
          {ligne(MapPin, "Départ :", c.depart)}
          {ligne(MapPin, "Lieu :", c.destination === "Autre lieu" ? c.precisionLieu : c.destination)}
          {ligne(Clock, "Pour le :", `${dateFr(c.date)}${c.heureLimite ? ` avant ${c.heureLimite}` : ""}`)}
          {ligne(User, "Contact :", c.contact)}
          {c.telephone && <div className="flex items-center gap-2 text-sm"><Phone className="w-4 h-4 text-ls-blue-600" /><a href={`tel:${c.telephone}`} className="font-bold text-ls-blue-700 underline">{c.telephone}</a></div>}
          {ligne(User, "Demandée par :", c.demandeur?.nom)}
          {ligne(Bike, "Coursier :", c.coursier?.nom)}
          {ligne(CheckCircle2, "Remis à :", c.fini?.remisA)}
          {ligne(XCircle, "Pas faite :", c.statut === "echec" ? c.fini?.motif : "")}
          {ligne(Ban, "Annulée :", c.annulation?.motif)}
        </div>
        <div className="rounded-2xl bg-slate-50 border border-slate-200 p-2.5 space-y-1">
          <p className="text-xs font-black text-[#0B1E45] flex items-center gap-1.5"><History className="w-3.5 h-3.5" />Historique</p>
          {(c.histo || []).map((h, i) => (
            <p key={i} className="text-[11px] text-slate-600"><span className="font-chiffres">{heure(h.at)}</span> · {h.action}{h.par?.nom ? ` · ${h.par.nom}` : ""}{h.motif ? ` : ${h.motif}` : h.note ? ` : ${h.note}` : ""}</p>
          ))}
        </div>
        {reaffecter ? (
          <div className="space-y-2">
            <Select value={nouveau} onChange={(e) => setNouveau(e.target.value)} className={classeChamp} titre="Coursier">
              <option value="">Choisir le coursier…</option>
              {autres.map((x) => <option key={x.uid} value={x.uid}>{x.nom} — {x.charge} à faire{x.tropCharge ? " (trop chargé)" : ""}</option>)}
            </Select>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setReaffecter(false)} className="py-2.5 rounded-xl border-2 border-slate-200 font-bold text-sm text-slate-700">Annuler</button>
              <button disabled={!nouveau} onClick={() => onAgir(c, "reaffecter", { coursier: nouveau })}
                className="py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold text-sm disabled:from-slate-300 disabled:to-slate-300">Confier</button>
            </div>
          </div>
        ) : actions.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            {actions.includes("demarrer") && <button onClick={() => onAgir(c, "demarrer")} className="col-span-2 py-3 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black flex items-center justify-center gap-2"><Play className="w-4 h-4" />Je pars faire la course</button>}
            {actions.includes("terminer") && <button onClick={() => onAgir(c, "terminer")} className="py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black flex items-center justify-center gap-2"><CheckCircle2 className="w-4 h-4" />Course faite</button>}
            {actions.includes("echec") && <button onClick={() => onAgir(c, "echec")} className="py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white font-black flex items-center justify-center gap-2"><XCircle className="w-4 h-4" />Pas faite</button>}
            {actions.includes("reaffecter") && autres.length > 0 && <button onClick={() => setReaffecter(true)} className="py-2.5 rounded-xl border-2 border-ls-blue-200 text-ls-blue-800 font-bold text-sm flex items-center justify-center gap-1.5"><Repeat className="w-4 h-4" />Autre coursier</button>}
            {actions.includes("annuler") && <button onClick={() => onAgir(c, "annuler")} className="py-2.5 rounded-xl border-2 border-red-200 text-red-700 font-bold text-sm flex items-center justify-center gap-1.5"><Ban className="w-4 h-4" />Annuler</button>}
          </div>
        )}
      </div>
    </Fenetre>
  );
}

/** Tuile d'un coursier avec sa charge */
function TuileCoursier({ x, choisi, onClick, conseille }) {
  const rouge = x.tropCharge;
  return (
    <button type="button" onClick={onClick}
      className={`rounded-2xl border-2 p-2.5 text-left flex items-center gap-2.5 transition ${choisi ? "border-ls-orange-500 bg-ls-orange-50 shadow-md" : rouge ? "border-red-200 bg-red-50" : "border-slate-200 bg-white"}`}>
      <span className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-black text-white shrink-0 ${rouge ? "bg-red-500" : "bg-gradient-to-br from-ls-blue-700 to-ls-blue-500"}`}>{initiales(x.nom)}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-black text-[#0B1E45] mot-entier">{x.nom}</span>
        <span className={`block text-[11px] font-bold ${rouge ? "text-red-700" : "text-slate-500"}`}>{x.charge} à faire{x.enCours ? ` · ${x.enCours} en route` : ""}{rouge ? " · trop chargé" : conseille ? " · le moins chargé" : ""}</span>
      </span>
      {choisi && <Check className="w-5 h-5 text-ls-orange-600 shrink-0" />}
    </button>
  );
}

/** Formulaire de demande de course */
function DemandeCourse({ donnees, onEnvoyee, onToast }) {
  const vide = { motif: "", precisionMotif: "", depart: "Siège LS", destination: "", precisionLieu: "", objet: "", contact: "", telephone: "", urgence: "normale", date: donnees.aujourdhui, heureLimite: "", coursier: "" };
  const [v, setV] = useState(vide);
  const [envoi, setEnvoi] = useState(false);
  const set = (k, x) => setV((y) => ({ ...y, [k]: x }));
  const charges = donnees.charges || [];
  const choisi = v.coursier ? charges.find((x) => x.uid === v.coursier) : charges[0];
  const alerte = alerteTropCharge(choisi, charges);
  const c = nettoyerCourse(v, donnees.aujourdhui);
  const erreurs = controlerCourse(c, donnees.aujourdhui);
  const envoyer = async () => {
    if (erreurs.length) { onToast(erreurs[0], "err"); return; }
    setEnvoi(true);
    try {
      const r = await appeler("demanderCourse", v);
      onToast(r.alerte ? `${r.num} envoyée à ${r.coursier}. ${r.alerte}` : `${r.num} envoyée à ${r.coursier}`, r.alerte ? "info" : "ok");
      setV(vide); onEnvoyee();
    } catch (e) { onToast(messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  return (
    <div className="space-y-3">
      <Carte titre="La course" Icone={FileText}>
        <div className="space-y-2.5">
          <Champ label="Motif" requis>
            <Select value={v.motif} onChange={(e) => set("motif", e.target.value)} className={classeChamp}>
              <option value="">Choisir…</option>{MOTIFS_COURSE.map((m) => <option key={m}>{m}</option>)}
            </Select>
          </Champ>
          {v.motif === "Autre motif" && <Champ label="Précisez le motif" requis><input value={v.precisionMotif} onChange={(e) => set("precisionMotif", e.target.value)} className={classeChamp} /></Champ>}
          <Champ label="Ce que le coursier doit faire" requis>
            <textarea rows={2} value={v.objet} onChange={(e) => set("objet", e.target.value)} placeholder="ex. Déposer le courrier à la BICICI, retirer le chèque…" className={classeChamp} />
          </Champ>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Champ label="Lieu de la course" requis>
              <Select value={v.destination} onChange={(e) => set("destination", e.target.value)} className={classeChamp} icone={MapPin}>
                <option value="">Choisir…</option>{LIEUX_COURSE.map((m) => <option key={m}>{m}</option>)}
              </Select>
            </Champ>
            <Champ label="Départ"><input value={v.depart} onChange={(e) => set("depart", e.target.value)} className={classeChamp} /></Champ>
          </div>
          {v.destination === "Autre lieu" && <Champ label="Précisez le lieu" requis><input value={v.precisionLieu} onChange={(e) => set("precisionLieu", e.target.value)} className={classeChamp} /></Champ>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Champ label="Personne à voir (facultatif)"><input value={v.contact} onChange={(e) => set("contact", e.target.value)} className={classeChamp} /></Champ>
            <Champ label="Téléphone du contact (facultatif)"><input inputMode="tel" value={v.telephone} onChange={(e) => set("telephone", e.target.value)} className={classeChamp} /></Champ>
          </div>
        </div>
      </Carte>
      <Carte titre="Quand" Icone={Clock}>
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            {[["normale", "Normale", Clock], ["urgente", "Urgente", Zap]].map(([k, l, I]) => (
              <button key={k} type="button" onClick={() => set("urgence", k)}
                className={`py-2.5 rounded-xl border-2 text-sm font-black flex items-center justify-center gap-1.5 ${v.urgence === k ? (k === "urgente" ? "bg-gradient-to-r from-red-600 to-red-500 border-transparent text-white" : "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 border-transparent text-white") : "bg-white border-slate-200 text-slate-700"}`}>
                <I className="w-4 h-4" />{l}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Champ label="Jour"><input type="date" min={donnees.aujourdhui} value={v.date} onChange={(e) => set("date", e.target.value)} className={classeChamp} /></Champ>
            <Champ label="Avant (heure, facultatif)"><input type="time" value={v.heureLimite} onChange={(e) => set("heureLimite", e.target.value)} className={classeChamp} /></Champ>
          </div>
        </div>
      </Carte>
      <Carte titre="Coursier" Icone={Bike}>
        <div className="space-y-2">
          <p className="text-[11px] text-slate-500">Le moins chargé est choisi d'office. Un coursier est trop chargé à partir de {SEUIL_CHARGE} courses à faire.</p>
          {charges.length === 0 && <p className="text-sm text-red-700 font-bold">Aucun coursier n'a de compte actif : prévenez la Direction.</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {charges.map((x, i) => <TuileCoursier key={x.uid} x={x} conseille={i === 0} choisi={(v.coursier || charges[0]?.uid) === x.uid} onClick={() => set("coursier", x.uid)} />)}
          </div>
          {alerte && <p className="rounded-xl border-2 border-red-300 bg-red-50 px-3 py-2 text-sm font-bold text-red-800 flex gap-2"><AlertTriangle className="w-5 h-5 shrink-0" />{alerte}</p>}
        </div>
      </Carte>
      {erreurs.length > 0 && <p className="text-xs font-bold text-red-700">{erreurs[0]}</p>}
      <button onClick={envoyer} disabled={envoi || erreurs.length > 0 || !charges.length}
        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
        {envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />} Envoyer la demande
      </button>
    </div>
  );
}

/** Toutes les courses en cours (à faire et en route), visibles par tous, avec la charge de chaque coursier */
function TableauCoursiers({ donnees, onOuvrir }) {
  const [filtre, setFiltre] = useState("");
  const charges = donnees.charges || [];
  const ouvertes = trierCourses((donnees.courses || []).filter(estOuverte));
  const voir = filtre ? ouvertes.filter((c) => c.coursier?.uid === filtre) : ouvertes;
  const choisi = charges.find((x) => x.uid === filtre);
  const tropCharges = charges.filter((x) => x.tropCharge);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {charges.map((x) => <TuileCoursier key={x.uid} x={x} choisi={filtre === x.uid} onClick={() => setFiltre(filtre === x.uid ? "" : x.uid)} />)}
      </div>
      {tropCharges.length > 0 && !filtre && (
        <p className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs font-bold text-red-800">
          Trop chargé : {tropCharges.map((x) => x.nom).join(", ")}. Pour une nouvelle course, préférez un autre coursier.
        </p>
      )}
      <Carte titre={`${choisi ? `Courses de ${choisi.nom}` : "Toutes les courses en cours"} · ${voir.length}`} Icone={ListChecks}>
        {filtre && <button onClick={() => setFiltre("")} className="mb-2 text-xs font-bold text-ls-blue-700 underline">Voir les courses de tous les coursiers</button>}
        {voir.length ? <div className="space-y-2">{voir.map((c) => <CarteCourse key={c.id} c={c} onOuvrir={onOuvrir} montrerCoursier={!filtre} />)}</div>
          : <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500"><Inbox className="w-6 h-6 mx-auto text-slate-300 mb-1" />Aucune course en cours.</p>}
      </Carte>
    </div>
  );
}

function Liste({ courses, vide, onOuvrir, montrerCoursier = true }) {
  if (!courses.length) return <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-6 text-center text-sm text-slate-500"><Inbox className="w-7 h-7 mx-auto text-slate-300 mb-1" />{vide}</p>;
  return <div className="space-y-2">{courses.map((c) => <CarteCourse key={c.id} c={c} onOuvrir={onOuvrir} montrerCoursier={montrerCoursier} />)}</div>;
}

export default function CoursiersApp({ session, onMenu, onToast, onRetour = null }) {
  const [donnees, setDonnees] = useState(null);
  const [ouverte, setOuverte] = useState(null);
  const coursier = estCoursier(session);
  const [vue, setVue] = useVuePersistante("coursiers", coursier ? "miennes" : "tableau");
  const [config, setConfig] = useState(null);
  const [sitesAjoutes, setSitesAjoutes] = useState([]);
  useEffect(() => (coursier ? suivreConfigPointage(setConfig) : undefined), [coursier]);
  useEffect(() => (coursier ? suivreSitesAjoutes(setSitesAjoutes) : undefined), [coursier]);
  const charger = () => appeler("listerCourses", {}).then(setDonnees).catch((e) => { onToast(messageErreur(e), "err"); setDonnees((d) => d || { courses: [], charges: [], aujourdhui: new Date().toISOString().slice(0, 10), moi: {} }); });
  useEffect(() => { charger(); const t = setInterval(charger, 45000); return () => clearInterval(t); }, []);
  const moi = { uid: session.uid, nom: session.nom, roleCaisse: session.roleCaisse, support: session.support };
  const courses = donnees?.courses || [];
  const miennes = useMemo(() => trierCourses(courses.filter((c) => c.coursier?.uid === session.uid)), [donnees]);
  const demandees = useMemo(() => trierCourses(courses.filter((c) => c.demandeur?.uid === session.uid)), [donnees]);
  const aFaire = miennes.filter(estOuverte).length;
  const fiche = ouverte ? courses.find((c) => c.id === ouverte.id) || ouverte : null;

  const agir = async (c, action, extra = {}) => {
    let donneesAction = { id: c.id, action, ...extra };
    if (action === "terminer") {
      const remisA = await demanderTexte("À qui avez-vous remis le document ou le colis ? (facultatif)", { titre: "Course faite", ok: "Valider", min: 0, placeholder: "ex. Mme Koné, accueil de la banque" });
      if (remisA === null) return;
      donneesAction.remisA = remisA;
    }
    if (action === "echec") {
      const motif = await demanderTexte("Pourquoi la course n'a pas pu être faite ?", { titre: "Course non faite", ok: "Envoyer", min: 4 });
      if (motif === null) return;
      donneesAction.motif = motif;
    }
    if (action === "annuler") {
      const motif = await demanderTexte("Motif de l'annulation", { titre: "Annuler la course", ok: "Annuler la course", min: 4 });
      if (motif === null) return;
      donneesAction.motif = motif;
    }
    try {
      await appeler("agirCourse", donneesAction);
      onToast({ demarrer: "Bonne route !", terminer: "Course faite : le demandeur est prévenu", echec: "Le demandeur est prévenu", annuler: "Course annulée", reaffecter: "Course confiée à l'autre coursier" }[action] || "Fait");
      await charger();
    } catch (e) { onToast(messageErreur(e), "err"); }
  };

  const items = [
    coursier && { id: "miennes", Icone: ListChecks, libelle: "Mes courses", badge: aFaire || null },
    { id: "tableau", Icone: Users, libelle: "En cours" },
    { id: "demander", Icone: Send, libelle: "Demander", central: true },
    { id: "demandes", Icone: Inbox, libelle: "Mes demandes" },
    coursier && { id: "pointage", Icone: CalendarCheck, libelle: "Pointage" },
  ].filter(Boolean).map((x) => ({ ...x, actif: vue === x.id, onClick: () => setVue(x.id) }));

  const TITRES = {
    miennes: ["Mes courses", "Commencez, puis indiquez si la course est faite ou non."],
    tableau: ["Courses en cours", "Toutes les courses à faire et en route, et la charge de chaque coursier."],
    demander: ["Demander une course", "Le coursier est prévenu tout de suite."],
    demandes: ["Mes demandes de course", "Suivez vos courses : à faire, en route, faites."],
    pointage: ["Mon pointage", "Matin et fin de journée."],
  };
  const [titre, sous] = TITRES[vue] || TITRES.tableau;
  return (
    <div className="min-h-screen bg-slate-50 pb-28">
      <EnTeteModule module="COURSIERS" session={session} onMenu={onMenu} />
      <main className="max-w-3xl mx-auto px-4 py-4 space-y-3">
        {onRetour && <BoutonRetour onClick={onRetour}>Mon espace</BoutonRetour>}
        <EnTetePage Icone={Bike} titre={titre} sousTitre={sous}
          action={vue !== "pointage" ? <button onClick={charger} className="py-2.5 rounded-2xl border-2 border-slate-200 bg-white font-bold text-sm text-slate-700 flex items-center justify-center gap-2"><RefreshCw className="w-4 h-4" />Actualiser</button> : null} />
        {!donnees && vue !== "pointage" ? <ChargementZone texte="Lecture des courses…" /> : (
          <>
            {vue === "miennes" && <Liste courses={miennes} onOuvrir={setOuverte} montrerCoursier={false} vide="Aucune course pour vous. Vous serez prévenu à chaque nouvelle demande." />}
            {vue === "tableau" && <TableauCoursiers donnees={donnees} onOuvrir={setOuverte} />}
            {vue === "demander" && <DemandeCourse donnees={donnees} onToast={onToast} onEnvoyee={() => { charger(); setVue("demandes"); }} />}
            {vue === "demandes" && <Liste courses={demandees} onOuvrir={setOuverte} vide="Vous n'avez pas encore demandé de course." />}
            {vue === "pointage" && (config
              ? <MaJournee session={session} config={config} sites={tousLesSites(sitesAjoutes)} onToast={onToast} />
              : <ChargementZone />)}
          </>
        )}
      </main>
      <BarreBas items={items} />
      {fiche && <FicheCourse c={fiche} moi={moi} charges={donnees?.charges || []} onClose={() => setOuverte(null)} onAgir={async (c, a, x) => { await agir(c, a, x); }} />}
    </div>
  );
}
