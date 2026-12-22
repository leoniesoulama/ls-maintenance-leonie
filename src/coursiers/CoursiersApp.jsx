// =====================================================================
// MODULE COURSIER (Mme SOULAMA, 14/12/2026) : chaque collaborateur demande une course et voit les courses à faire de
// chaque coursier ; l'agent est toujours prévenu quand le coursier est trop chargé. Les coursiers y voient leurs courses
// (commencer, faite, non faite) et leur pointage ; ils n'ont que la Caisse et ce module.
// Logique : functions/shared/coursiers/index.js ; serveur : functions/coursiers.js (commandes, aucune règle à publier).
// =====================================================================
import React, { useEffect, useMemo, useState } from "react";
import {
  Bike, Send, ListChecks, Inbox, Users, CalendarCheck, MapPin, Clock, AlertTriangle, Play, CheckCircle2, XCircle,
  Repeat, Ban, Phone, User, FileText, Zap, Loader2, RefreshCw, History, Check, Navigation, Car, Bus, UserCheck,
  ArrowRightLeft, ThumbsUp, ThumbsDown, Building2, Image as ImageIcon, Pause, CornerDownLeft, Search, Moon, LogOut, CalendarClock, Package,
} from "lucide-react";
import { ref as refStockage, uploadBytes, getDownloadURL } from "firebase/storage";
import { storage } from "../firebase";
import BoutonsPhoto from "../pointage/BoutonsPhoto";
import { positionPonctuelle } from "../pointage/pointage-service";
import { compresserImage } from "../caisse/caisse-service";
import { EnTeteModule, EnTetePage, BarreBas, ChargementZone, BoutonRetour } from "../habillage";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import Select from "../Select";
import { TYPE_DU_MOTIF } from "../../functions/shared/repertoire/index.js";
import { MaJournee } from "../pointage/PointageApp";
import { suivreConfigPointage } from "../pointage/pointage-service";
import { useVuePersistante } from "../vuePersistante";
import SuiviPieces from "../suivi/SuiviPieces";
import { appeler, messageErreur, suivreSitesAjoutes } from "../session";
import { demanderTexte } from "../Dialogues";
import { tousLesSites } from "../../functions/shared/sites.js";
import {
  MOTIFS_COURSE, LIEUX_COURSE, STATUTS_COURSE, SEUIL_CHARGE, nettoyerCourse, controlerCourse, alerteTropCharge,
  libelleCourse, trierCourses, actionsCourse, estOuverte, estCoursier, ZONES_COURSE, ZONE_AUTRE, MOYENS_COURSE, cleZone,
  libelleZone, coursierDeZone, CAUSES_ATTENTE, texteAttente, parZone, lieuDepart, heureDepart, soirEnAttente,
} from "../../functions/shared/coursiers/index.js";
import { HEURE_FIN_SERVICE, MESSAGE_HORS_SERVICE, apresHeureFin, courseHorsService, lendemain } from "../../functions/shared/coursiers/service.js";
import { chargesCoursiers, agirSurCourse } from "../../functions/shared/coursiers/index.js";
import { coursesAbidjanaise, courseDepuisAbidjanaise, coursierLsPour, champsVersAbidjanaise, courseAbjAGarder, debutFinisAbj, OUVERTS_ABJ, MESSAGE_COURSE_ABIDJANAISE } from "../../functions/shared/coursiers/abidjanaise.js";
import { suivreCoursesAbidjanaise, lireCourseAbidjanaiseDirect, majCourseAbidjanaiseDirect } from "./abidjanaise-direct.js";
import { bloquerSiVoirComme } from "../voirComme";

const ICONES_MOYEN = { moto: Bike, taxi: Car, superviseur: UserCheck, vehicule: Bus };

/** Photo prise sur place à la fin d'une course */
async function envoyerPhotoCourse(blob, galerie) {
  const path = `photos/courses/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const r = refStockage(storage, path);
  bloquerSiVoirComme(); await uploadBytes(r, blob, { contentType: "image/jpeg" });
  return { path, url: await getDownloadURL(r), at: Date.now(), galerie };
}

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
      {c.statut === "en_attente" && c.attente && <p className="text-[11px] font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 flex items-center gap-1.5"><Pause className="w-3.5 h-3.5 shrink-0" />En attente depuis {heure(c.attente.at).slice(-5)} : {texteAttente(c.attente)}</p>}
      {soirEnAttente(c) && estOuverte(c) && <p className="text-[11px] font-bold text-indigo-900 bg-indigo-50 border border-indigo-200 rounded-lg px-2 py-1 flex items-center gap-1.5"><Moon className="w-3.5 h-3.5 shrink-0" />Demandée après {HEURE_FIN_SERVICE} h : le coursier doit accepter ou refuser</p>}
      {(c.recherches || []).length > 0 && estOuverte(c) && <p className="text-[11px] font-bold text-sky-900 bg-sky-50 border border-sky-200 rounded-lg px-2 py-1 flex items-center gap-1.5"><Search className="w-3.5 h-3.5 shrink-0" />Recherche : {c.recherches.length + 1}e endroit ({c.recherches.length} sans résultat)</p>}
      {c.arrivee?.at && estOuverte(c) && <p className="text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1 flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 shrink-0" />Arrivé sur place à {heure(c.arrivee.at).slice(-5)}{c.arrivee.sansGps ? " (sans position)" : ""}</p>}
      {c.transfert?.vers && estOuverte(c) && <p className="text-[11px] font-bold text-purple-800 bg-purple-50 border border-purple-200 rounded-lg px-2 py-1 flex items-center gap-1.5"><ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />Transfert proposé à {c.transfert.vers.nom} : en attente de sa réponse</p>}
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 flex items-center gap-1"><User className="w-3 h-3" />Demandée par <b className="mot-entier">{c.demandeur?.nom}</b></span>
        {c.source === "abidjanaise" && <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-black flex items-center gap-1"><Building2 className="w-3 h-3" />Abidjanaise</span>}
        {libelleZone(c) && <span className="px-2 py-0.5 rounded-full bg-ls-orange-50 text-ls-orange-700 flex items-center gap-1"><Navigation className="w-3 h-3" /><b className="mot-entier">{libelleZone(c)}</b></span>}
        {montrerCoursier && <span className="px-2 py-0.5 rounded-full bg-ls-blue-50 text-ls-blue-800 flex items-center gap-1"><Bike className="w-3 h-3" /><b className="mot-entier">{c.coursier?.nom}</b></span>}
        {c.fini?.moyen && <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 flex items-center gap-1"><Check className="w-3 h-3" />{MOYENS_COURSE[c.fini.moyen]}</span>}
      </div>
    </button>
  );
}

/** Fiche d'une course : détails, historique, actions selon la personne */
/** « Je suis arrivé sur place » : position prise si le téléphone la donne (jamais bloquant) (18/12/2026) */
function BoutonArrivee({ c, onAgir }) {
  const [envoi, setEnvoi] = useState(false);
  const pointer = async () => {
    setEnvoi(true);
    try { const gps = await positionPonctuelle(12000); await onAgir(c, "arriver", { gps: gps || null }); } finally { setEnvoi(false); }
  };
  return (
    <button onClick={pointer} disabled={envoi} className="col-span-2 py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 disabled:from-slate-300 disabled:to-slate-300 text-white font-black flex items-center justify-center gap-2">
      {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <MapPin className="w-4 h-4" />}{envoi ? "Recherche de votre position…" : "Je suis arrivé sur place"}
    </button>
  );
}

function FicheCourse({ c, moi, charges, onClose, onAgir, onFin, onAttente, onChercher }) {
  const actions = actionsCourse(c, moi);
  const [reaffecter, setReaffecter] = useState(false); // false | "reaffecter" | "transferer"
  const [nouveau, setNouveau] = useState("");
  // Coursier de l'Abidjanaise (sans compte LS) : confié seulement par la personne autorisée, jamais par transfert (v451)
  const autresTous = charges.filter((x) => x.uid !== c.coursier?.uid && (!x.externe || x.choisissable));
  const autres = reaffecter === "transferer" ? autresTous.filter((x) => !x.externe) : autresTous;
  const ligne = (Icone, libelle, valeur) => valeur ? (
    <div className="flex items-start gap-2 text-sm"><Icone className="w-4 h-4 text-ls-blue-600 shrink-0 mt-0.5" /><span className="text-slate-500 shrink-0">{libelle}</span><b className="text-slate-800 mot-entier">{valeur}</b></div>
  ) : null;
  return (
    <Fenetre titre={`Course ${c.num}`} Icone={Bike} sous={libelleCourse(c)} onClose={onClose}>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5 items-center"><EtiquetteStatut c={c} />{c.urgence === "urgente" && <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-red-100 text-red-700">Urgente</span>}</div>
        {c.source === "abidjanaise" && <p className="rounded-xl border-2 border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 flex gap-2"><Building2 className="w-4 h-4 shrink-0" />{!estOuverte(c)
          ? `Course de l'appli de L'Abidjanaise${c.coursierAbidjanaise ? ` (coursier « ${c.coursierAbidjanaise} »)` : ""}, ${c.statut === "faite" ? "faite" : "annulée"}${c.fini?.at ? ` à ${heure(c.fini.at).slice(-5)}` : ""}.`
          : c.recup
          ? `Récupération d'argent de l'appli de L'Abidjanaise${c.coursierAbidjanaise ? ` (coursier « ${c.coursierAbidjanaise} »)` : ""} : elle se confirme dans l'appli de l'Abidjanaise.`
          : `Course de l'appli de L'Abidjanaise${c.coursierAbidjanaise ? ` (coursier « ${c.coursierAbidjanaise} »)` : ""} : le coursier la confirme ici (faite, en attente) ; l'appli de l'Abidjanaise est mise à jour.`}</p>}
        {c.source !== "abidjanaise" && c.coursier?.uid?.startsWith("abj-ext-") && <p className="rounded-xl border-2 border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 flex gap-2"><Building2 className="w-4 h-4 shrink-0" />{c.coursier.nom} est coursier de L'Abidjanaise : il fait et confirme cette course dans l'appli de l'Abidjanaise ; elle se met à jour ici toute seule.{c.retourRefus?.message ? ` Dernière action refusée : ${c.retourRefus.message}` : ""}</p>}
        {c.statut === "en_attente" && c.attente && <p className="rounded-xl border-2 border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 flex gap-2"><Pause className="w-4 h-4 shrink-0" />En attente sur place depuis {heure(c.attente.at)} : {texteAttente(c.attente)}. Le coursier fait une autre course et revient.</p>}
        {(c.attentes || []).length > 1 && <p className="text-[11px] text-slate-500">Mise en attente {c.attentes.length} fois.</p>}
        {soirEnAttente(c) && estOuverte(c) && <p className="rounded-xl border-2 border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-900 flex gap-2"><Moon className="w-4 h-4 shrink-0" />Course demandée après {HEURE_FIN_SERVICE} h, hors service : le demandeur dit qu'elle ne peut pas attendre demain. {c.coursier?.nom} doit l'accepter ou la refuser (si refus, elle passe à demain).</p>}
        {c.horsService?.reponse && <p className="text-[11px] text-slate-500 flex items-center gap-1.5"><Moon className="w-3.5 h-3.5" />Course du soir {c.horsService.reponse === "acceptee" ? "acceptée" : "refusée et reportée"} par {c.horsService.par?.nom || "le coursier"}{c.horsService.motif ? ` : ${c.horsService.motif}` : ""}.</p>}
        {(c.recherches || []).length > 0 && (
          <div className="rounded-xl border-2 border-sky-200 bg-sky-50 px-3 py-2 space-y-1">
            <p className="text-xs font-black text-sky-900 flex items-center gap-1.5"><Search className="w-4 h-4" />Endroits déjà visités sans trouver ({c.recherches.length})</p>
            {c.recherches.map((r, i) => (
              <p key={i} className="text-[11px] text-sky-900"><span className="font-chiffres">{heure(r.at)}</span> · <b className="mot-entier">{[r.lieu, r.zone === ZONE_AUTRE ? r.precisionZone || ZONE_AUTRE : r.zone].filter(Boolean).join(" · ") || "lieu non précisé"}</b>{r.note ? ` : ${r.note}` : ""}</p>
            ))}
            <p className="text-[11px] font-bold text-sky-900">Endroit actuel : {[c.destination === "Autre lieu" ? c.precisionLieu : c.destination, libelleZone(c)].filter(Boolean).join(" · ")}</p>
          </div>
        )}
        {c.transfert?.vers && estOuverte(c) && <p className="rounded-xl border-2 border-purple-200 bg-purple-50 px-3 py-2 text-xs font-bold text-purple-900 flex gap-2"><ArrowRightLeft className="w-4 h-4 shrink-0" />{c.transfert.de?.nom} propose cette course à {c.transfert.vers.nom} : en attente de sa réponse (oui ou non).</p>}
        {c.alerteCharge && estOuverte(c) && <p className="rounded-xl border-2 border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0" />{c.alerteCharge}</p>}
        <div className="space-y-1.5">
          {ligne(FileText, "À faire :", c.objet)}
          {ligne(MapPin, "Départ :", lieuDepart(c))}
          {ligne(Play, "Parti à :", heureDepart(c) ? heure(heureDepart(c)) : "")}
          {ligne(Navigation, "Zone :", libelleZone(c))}
          {c.arrivee?.at && <div className="flex items-center gap-2 text-sm"><MapPin className="w-4 h-4 text-emerald-600" /><span className="font-bold text-slate-700">Arrivé sur place à {heure(c.arrivee.at).slice(-5)}</span>{c.arrivee.gps ? <a target="_blank" rel="noreferrer" href={`https://maps.google.com/?q=${c.arrivee.gps.lat},${c.arrivee.gps.lng}`} className="font-bold text-emerald-700 underline">voir la position</a> : <span className="text-[11px] font-bold text-amber-700">position non disponible</span>}</div>}
          {ligne(MapPin, "Lieu :", c.destination === "Autre lieu" ? c.precisionLieu : c.destination)}
          {ligne(Clock, "Pour le :", `${dateFr(c.date)}${c.heureLimite ? ` avant ${c.heureLimite}` : ""}`)}
          {ligne(Building2, "Établissement :", (c.fini?.tiers || c.tiers)?.nom)}
          {ligne(User, "Contact :", c.contact)}
          {c.telephone && <div className="flex items-center gap-2 text-sm"><Phone className="w-4 h-4 text-ls-blue-600" /><a href={`tel:${c.telephone}`} className="font-bold text-ls-blue-700 underline">{c.telephone}</a></div>}
          {ligne(User, "Demandée par :", c.demandeur?.nom)}
          {ligne(Bike, "Coursier :", c.coursier?.nom)}
          {ligne(CheckCircle2, "Remis à :", c.fini?.remisA)}
          {ligne(Bike, "Fait :", c.fini?.moyen ? MOYENS_COURSE[c.fini.moyen] : "")}
          {c.fini?.gps && <div className="flex items-center gap-2 text-sm"><MapPin className="w-4 h-4 text-emerald-600" /><a target="_blank" rel="noreferrer" href={`https://maps.google.com/?q=${c.fini.gps.lat},${c.fini.gps.lng}`} className="font-bold text-emerald-700 underline">Position à la fin de la course</a></div>}
          {c.fini?.photo?.source === "abidjanaise" && <p className="text-[11px] font-bold text-slate-500">Photo et position prises dans l'appli de L'Abidjanaise (pointage du coursier).</p>}
          {c.fini?.photo?.url && <a href={c.fini.photo.url} target="_blank" rel="noreferrer" className="block"><img src={c.fini.photo.url} alt="Photo de la course" className="w-full max-h-56 object-cover rounded-xl border border-slate-200" /></a>}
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
            <p className="text-xs font-bold text-slate-600">{reaffecter === "transferer" ? "À quel coursier proposer la course ? Il répondra oui ou non ; tant qu'il n'a pas accepté, elle reste à vous." : "À quel coursier confier la course ?"}</p>
            <Select value={nouveau} onChange={(e) => setNouveau(e.target.value)} className={classeChamp} titre="Coursier">
              <option value="">Choisir le coursier…</option>
              {autres.map((x) => <option key={x.uid} value={x.uid}>{x.nom} — {x.charge} à faire{x.tropCharge ? " (trop chargé)" : ""}</option>)}
            </Select>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setReaffecter(false)} className="py-2.5 rounded-xl border-2 border-slate-200 font-bold text-sm text-slate-700">Annuler</button>
              <button disabled={!nouveau} onClick={() => onAgir(c, reaffecter, { coursier: nouveau })}
                className="py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold text-sm disabled:from-slate-300 disabled:to-slate-300">{reaffecter === "transferer" ? "Proposer" : "Confier"}</button>
            </div>
          </div>
        ) : actions.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            {actions.includes("arriver") && <BoutonArrivee c={c} onAgir={onAgir} />}
            {actions.includes("demarrer") && <button onClick={() => onAgir(c, "demarrer")} className="col-span-2 py-3 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black flex items-center justify-center gap-2"><Play className="w-4 h-4" />Je pars faire la course</button>}
            {actions.includes("accepter_soir") && <button onClick={() => onAgir(c, "accepter_soir")} className="py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black flex items-center justify-center gap-2"><ThumbsUp className="w-4 h-4" />Oui, je la fais ce soir</button>}
            {actions.includes("refuser_soir") && <button onClick={() => onAgir(c, "refuser_soir")} className="py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white font-black flex items-center justify-center gap-2"><CalendarClock className="w-4 h-4" />Non, demain</button>}
            {actions.includes("accepter") && <button onClick={() => onAgir(c, "accepter")} className="py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black flex items-center justify-center gap-2"><ThumbsUp className="w-4 h-4" />Oui, je la prends</button>}
            {actions.includes("refuser") && <button onClick={() => onAgir(c, "refuser")} className="py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white font-black flex items-center justify-center gap-2"><ThumbsDown className="w-4 h-4" />Non</button>}
            {actions.includes("reprendre") && <button onClick={() => onAgir(c, "reprendre")} className="col-span-2 py-3 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black flex items-center justify-center gap-2"><CornerDownLeft className="w-4 h-4" />Je suis de retour sur place</button>}
            {actions.includes("terminer") && <button onClick={() => onFin(c, "terminer")} className="py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black flex items-center justify-center gap-2"><CheckCircle2 className="w-4 h-4" />Course faite</button>}
            {actions.includes("echec") && <button onClick={() => onFin(c, "echec")} className="py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white font-black flex items-center justify-center gap-2"><XCircle className="w-4 h-4" />Pas faite</button>}
            {actions.includes("chercher_ailleurs") && <button onClick={() => onChercher(c)} className="col-span-2 py-2.5 rounded-xl border-2 border-sky-300 bg-sky-50 text-sky-900 font-black text-sm flex items-center justify-center gap-1.5"><Search className="w-4 h-4" />Pas trouvé ici : chercher à un autre endroit</button>}
            {actions.includes("attendre") && <button onClick={() => onAttente(c)} className="col-span-2 py-2.5 rounded-xl border-2 border-amber-300 bg-amber-50 text-amber-900 font-black text-sm flex items-center justify-center gap-1.5"><Pause className="w-4 h-4" />Mettre en attente (je ne peux pas encore la faire)</button>}
            {actions.includes("transferer") && autresTous.some((x) => !x.externe) && <button onClick={() => { setNouveau(""); setReaffecter("transferer"); }} className="py-2.5 rounded-xl border-2 border-purple-200 text-purple-800 font-bold text-sm flex items-center justify-center gap-1.5"><ArrowRightLeft className="w-4 h-4" />Transférer</button>}
            {actions.includes("retirer_transfert") && <button onClick={() => onAgir(c, "retirer_transfert")} className="py-2.5 rounded-xl border-2 border-slate-200 text-slate-700 font-bold text-sm flex items-center justify-center gap-1.5"><XCircle className="w-4 h-4" />Retirer le transfert</button>}
            {actions.includes("reaffecter") && autresTous.length > 0 && <button onClick={() => { setNouveau(""); setReaffecter("reaffecter"); }} className="py-2.5 rounded-xl border-2 border-ls-blue-200 text-ls-blue-800 font-bold text-sm flex items-center justify-center gap-1.5"><Repeat className="w-4 h-4" />Autre coursier</button>}
            {actions.includes("annuler") && <button onClick={() => onAgir(c, "annuler")} className="py-2.5 rounded-xl border-2 border-red-200 text-red-700 font-bold text-sm flex items-center justify-center gap-1.5"><Ban className="w-4 h-4" />Annuler</button>}
          </div>
        )}
      </div>
    </Fenetre>
  );
}

/**
 * Fin d'une course (Mme SOULAMA, 14/12/2026) : comment elle a été faite (moto, taxi, avec le superviseur, véhicule) ;
 * sur place, le coursier confirme avec une photo et la localisation du téléphone.
 */
// Répertoire (16/12/2026) : l'établissement où va ou arrive le coursier (fournisseur, client…) rejoint le Répertoire
const TYPES_ETABLISSEMENT = [["fournisseur", "Fournisseur"], ["client", "Client"], ["prospect", "Client potentiel"], ["administration", "Administration / banque"], ["autre", "Autre"]];
function ChampTiers({ valeur, onChange, telephone = false, titre }) {
  const t = valeur || { nom: "", type: "", telephone: "" };
  const maj = (x) => onChange({ ...t, ...x });
  return (
    <div className="rounded-2xl border-2 border-ls-blue-100 bg-ls-blue-50/40 p-2.5 space-y-2">
      <p className="text-sm font-black text-[#0B1E45] flex items-center gap-1.5"><Building2 className="w-4 h-4 text-ls-blue-600" /> {titre}</p>
      <input value={t.nom} onChange={(e) => maj({ nom: e.target.value })} placeholder="ex. Ets Koné Pièces, Total Vridi, SODECI…" className={classeChamp} />
      {t.nom.trim().length >= 2 && (
        <>
          <div className="flex flex-wrap gap-1.5">
            {TYPES_ETABLISSEMENT.map(([k, l]) => (
              <button key={k} type="button" onClick={() => maj({ type: k })}
                className={`px-3 py-1.5 rounded-full border-2 text-xs font-black ${t.type === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 border-transparent text-white" : "bg-white border-slate-200 text-slate-700"}`}>{l}</button>
            ))}
          </div>
          {telephone && <input inputMode="tel" value={t.telephone || ""} onChange={(e) => maj({ telephone: e.target.value })} placeholder="Téléphone de l'établissement (facultatif)" className={classeChamp} />}
        </>
      )}
      <p className="text-[11px] text-slate-500">Facultatif : le nom, le téléphone et la position s'ajoutent au Répertoire des fournisseurs et clients.</p>
    </div>
  );
}

function FenetreFin({ c, action, moi, onClose, onValider }) {
  const faite = action === "terminer";
  const parLeCoursier = c.coursier?.uid === moi.uid;
  const [moyen, setMoyen] = useState("");
  const [texte, setTexte] = useState("");
  const [photo, setPhoto] = useState(null);
  const [galerie, setGalerie] = useState(false);
  const [apercu, setApercu] = useState("");
  const [gps, setGps] = useState(undefined);
  const [envoi, setEnvoi] = useState(false);
  const [tiers, setTiers] = useState(() => ({ nom: c.tiers?.nom || "", type: c.tiers?.type || TYPE_DU_MOTIF[c.motif] || "", telephone: c.tiers?.telephone || c.telephone || "" }));
  const localiser = () => { setGps(undefined); positionPonctuelle(15000).then(setGps); };
  useEffect(localiser, []);
  const choisir = async (file, depuisGalerie) => {
    if (!file) return;
    try { const b = await compresserImage(file); setPhoto(b); setGalerie(depuisGalerie); setApercu(URL.createObjectURL(b)); } catch { /* photo illisible */ }
  };
  const manque = [
    !moyen && "Choisissez comment la course a été faite.",
    !faite && texte.trim().length < 4 && "Indiquez pourquoi la course n'a pas pu être faite.",
    faite && parLeCoursier && !photo && "Prenez une photo sur place.",
    faite && parLeCoursier && !gps && "Activez la localisation du téléphone.",
  ].filter(Boolean);
  const valider = async () => {
    if (manque.length) return;
    setEnvoi(true);
    try {
      const p = photo ? await envoyerPhotoCourse(photo, galerie) : null;
      await onValider({ moyen, ...(faite ? { remisA: texte, ...(tiers.nom.trim().length >= 2 ? { tiers } : {}) } : { motif: texte }), photo: p, gps: gps || null });
    } finally { setEnvoi(false); }
  };
  return (
    <Fenetre titre={faite ? "Course faite" : "Course non faite"} Icone={faite ? CheckCircle2 : XCircle} sous={`${c.num} · ${libelleCourse(c)}`} onClose={onClose}>
      <div className="space-y-3">
        <div>
          <p className="text-sm font-black text-[#0B1E45] mb-1.5">Comment la course a-t-elle été faite ?</p>
          <div className="grid grid-cols-2 auto-rows-fr gap-2">
            {Object.entries(MOYENS_COURSE).map(([k, l]) => {
              const I = ICONES_MOYEN[k];
              return (
                <button key={k} type="button" onClick={() => setMoyen(k)}
                  className={`min-h-[64px] rounded-2xl border-2 px-2 py-2 text-[13px] font-black flex flex-col items-center justify-center gap-1 text-center leading-tight ${moyen === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 border-transparent text-white" : "bg-white border-slate-200 text-slate-700"}`}>
                  <I className="w-5 h-5" />{l}
                </button>
              );
            })}
          </div>
        </div>
        <Champ label={faite ? "Remis à (facultatif)" : "Pourquoi la course n'a pas pu être faite ?"} requis={!faite}>
          <input value={texte} onChange={(e) => setTexte(e.target.value)} className={classeChamp} placeholder={faite ? "ex. Mme Koné, accueil de la banque" : "ex. bureau fermé, personne absente"} />
        </Champ>
        {faite && <ChampTiers valeur={tiers} onChange={setTiers} telephone titre="Où êtes-vous ? (fournisseur, client…)" />}
        {(faite || photo) && (
          <div className="space-y-1.5">
            <p className="text-sm font-black text-[#0B1E45]">Photo sur place {faite && parLeCoursier ? "" : "(facultative)"}</p>
            <BoutonsPhoto photo={photo} galerie={galerie} onChoix={choisir} avis="Photo de la galerie : le demandeur verra qu'elle a été importée." />
            {apercu && <img src={apercu} alt="Aperçu" className="w-full max-h-48 object-cover rounded-xl border border-slate-200" />}
          </div>
        )}
        <div className={`rounded-xl border-2 px-3 py-2 text-xs font-bold flex items-center gap-2 ${gps ? "border-emerald-200 bg-emerald-50 text-emerald-800" : gps === undefined ? "border-slate-200 bg-slate-50 text-slate-600" : "border-red-200 bg-red-50 text-red-800"}`}>
          {gps === undefined ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <MapPin className="w-4 h-4 shrink-0" />}
          <span className="flex-1">{gps ? "Position enregistrée" : gps === undefined ? "Recherche de la position…" : "Position introuvable : activez la localisation du téléphone"}</span>
          {gps === null && <button type="button" onClick={localiser} className="underline">Réessayer</button>}
        </div>
        {manque.length > 0 && <p className="text-xs font-bold text-red-700">{manque[0]}</p>}
        <button onClick={valider} disabled={envoi || manque.length > 0}
          className={`w-full py-3.5 rounded-2xl text-white font-black flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300 bg-gradient-to-r ${faite ? "from-emerald-600 to-emerald-500" : "from-red-600 to-red-500"}`}>
          {envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : faite ? <CheckCircle2 className="w-5 h-5" /> : <XCircle className="w-5 h-5" />}
          {faite ? "Confirmer : course faite" : "Envoyer"}
        </button>
      </div>
    </Fenetre>
  );
}

/**
 * Mise en attente (Mme SOULAMA, 14/12/2026) : le coursier est sur place mais ne peut pas encore faire la course ; la cause
 * est toujours demandée ; il va faire une autre course et revient.
 */
function FenetreAttente({ c, onClose, onValider }) {
  const [cause, setCause] = useState("");
  const [precision, setPrecision] = useState("");
  const [repasser, setRepasser] = useState("");
  const [gps, setGps] = useState(undefined);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => { positionPonctuelle(15000).then(setGps); }, []);
  const manque = !cause ? "Choisissez la cause de l'attente." : cause === "autre" && precision.trim().length < 4 ? "Précisez la cause de l'attente." : "";
  const valider = async () => {
    if (manque) return;
    setEnvoi(true);
    try { await onValider({ cause, precision, repasser, gps: gps || null }); } finally { setEnvoi(false); }
  };
  return (
    <Fenetre titre="Mettre la course en attente" Icone={Pause} sous={`${c.num} · ${libelleCourse(c)}`} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm text-slate-700">Vous êtes sur place mais vous ne pouvez pas encore faire la course : indiquez pourquoi, puis allez faire une autre course. Le demandeur est prévenu.</p>
        <div>
          <p className="text-sm font-black text-[#0B1E45] mb-1.5">Pourquoi ? <span className="text-red-600">*</span></p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {Object.entries(CAUSES_ATTENTE).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setCause(k)}
                className={`min-h-[48px] rounded-2xl border-2 px-3 py-2 text-[13px] font-black text-left leading-tight ${cause === k ? "bg-gradient-to-r from-amber-500 to-amber-400 border-transparent text-white" : "bg-white border-slate-200 text-slate-700"}`}>{l}</button>
            ))}
          </div>
        </div>
        <Champ label={cause === "autre" ? "Précisez la cause" : "Précision (facultatif)"} requis={cause === "autre"}>
          <input value={precision} onChange={(e) => setPrecision(e.target.value)} className={classeChamp} placeholder="ex. le chèque sera signé après la réunion" />
        </Champ>
        <Champ label="Repasser vers (facultatif)" Icone={Clock}>
          <input type="time" value={repasser} onChange={(e) => setRepasser(e.target.value)} className={classeChamp} />
        </Champ>
        {manque && <p className="text-xs font-bold text-red-700">{manque}</p>}
        <button onClick={valider} disabled={envoi || !!manque}
          className="w-full py-3.5 rounded-2xl text-white font-black flex items-center justify-center gap-2 bg-gradient-to-r from-amber-500 to-amber-400 disabled:from-slate-300 disabled:to-slate-300">
          {envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <Pause className="w-5 h-5" />}Mettre en attente
        </button>
      </div>
    </Fenetre>
  );
}

/**
 * Recherche d'une pièce (Mme SOULAMA, 14/12/2026) : « au lieu de mettre fait, rechercher un autre endroit » : le coursier
 * indique où il va chercher (endroit et zone), autant de fois que nécessaire jusqu'à ce qu'il trouve.
 */
function FenetreChercher({ c, onClose, onValider }) {
  const [lieu, setLieu] = useState("");
  const [zone, setZone] = useState("");
  const [precisionZone, setPrecisionZone] = useState("");
  const [note, setNote] = useState("");
  const [gps, setGps] = useState(undefined);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => { positionPonctuelle(15000).then(setGps); }, []);
  const manque = lieu.trim().length < 2 ? "Indiquez le nouvel endroit où chercher." : !zone ? "Choisissez la zone du nouvel endroit." : zone === ZONE_AUTRE && precisionZone.trim().length < 3 ? "Précisez la zone." : "";
  const valider = async () => {
    if (manque) return;
    setEnvoi(true);
    try { await onValider({ lieu, zone, precisionZone, note, gps: gps || null }); } finally { setEnvoi(false); }
  };
  const ici = [c.destination === "Autre lieu" ? c.precisionLieu : c.destination, libelleZone(c)].filter(Boolean).join(" · ") || "l'endroit prévu";
  return (
    <Fenetre titre="Chercher à un autre endroit" Icone={Search} sous={`${c.num} · ${libelleCourse(c)}`} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm text-slate-700">Pas trouvé à <b>{ici}</b>. Indiquez où vous allez chercher maintenant : la course continue et le demandeur est prévenu. Vous pourrez recommencer autant de fois que nécessaire, puis touchez « Course faite » quand vous avez trouvé.</p>
        <Champ label="Ce qu'on vous a dit ici (facultatif)">
          <input value={note} onChange={(e) => setNote(e.target.value)} className={classeChamp} placeholder="ex. plus en stock, prix trop élevé…" />
        </Champ>
        <Champ label="Nouvel endroit" requis Icone={MapPin}>
          <input value={lieu} onChange={(e) => setLieu(e.target.value)} className={classeChamp} placeholder="ex. Garage Koné, rue 12 ; marché d'Adjamé…" />
        </Champ>
        <Champ label="Zone du nouvel endroit" requis Icone={Navigation}>
          <Select value={zone} onChange={(e) => setZone(e.target.value)} recherche className={classeChamp} icone={Navigation} titre="Zone">
            <option value="">Choisir la zone…</option>
            {ZONES_COURSE.map((g) => <optgroup key={g.commune} label={g.commune}>{g.zones.map((z) => <option key={z}>{z}</option>)}</optgroup>)}
          </Select>
        </Champ>
        {zone === ZONE_AUTRE && <Champ label="Précisez la zone" requis><input value={precisionZone} onChange={(e) => setPrecisionZone(e.target.value)} className={classeChamp} /></Champ>}
        {manque && <p className="text-xs font-bold text-red-700">{manque}</p>}
        <button onClick={valider} disabled={envoi || !!manque}
          className="w-full py-3.5 rounded-2xl text-white font-black flex items-center justify-center gap-2 bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300">
          {envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <Search className="w-5 h-5" />}J'y vais
        </button>
      </div>
    </Fenetre>
  );
}

/** Tuile d'un coursier avec sa charge */
function TuileCoursier({ x, choisi, onClick, conseille }) {
  const rouge = x.tropCharge;
  const fini = x.finService;
  return (
    <button type="button" onClick={onClick}
      className={`rounded-2xl border-2 p-2.5 text-left flex items-center gap-2.5 transition ${choisi ? "border-ls-orange-500 bg-ls-orange-50 shadow-md" : fini ? "border-slate-300 bg-slate-100" : rouge ? "border-red-200 bg-red-50" : "border-slate-200 bg-white"}`}>
      <span className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-black text-white shrink-0 ${fini ? "bg-slate-400" : rouge ? "bg-red-500" : "bg-gradient-to-br from-ls-blue-700 to-ls-blue-500"}`}>{initiales(x.nom)}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-black text-[#0B1E45] mot-entier">{x.nom}</span>
        {x.externe && <span className="block text-[10px] font-black text-amber-700">Coursier de L'Abidjanaise{x.choisissable ? "" : " · choisi seulement par M. OUATTARA (caisse)"}</span>}
        <span className={`block text-[11px] font-bold ${rouge ? "text-red-700" : "text-slate-500"}`}>{x.charge} à faire{x.abidjanaise ? ` (dont ${x.abidjanaise} Abidjanaise)` : ""}{x.enCours ? ` · ${x.enCours} en route` : ""}{x.enAttente ? ` · ${x.enAttente} en attente` : ""}{x.faitesJour ? ` · ${x.faitesJour} faite(s) aujourd'hui` : ""}{rouge ? " · trop chargé" : conseille ? " · le moins chargé" : ""}</span>
        {fini && <span className="mt-0.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-700 text-white text-[10px] font-black"><LogOut className="w-3 h-3" />Fin de service{x.heureFin ? ` à ${x.heureFin}` : ""}</span>}
      </span>
      {choisi && <Check className="w-5 h-5 text-ls-orange-600 shrink-0" />}
    </button>
  );
}

/** Formulaire de demande de course */
function DemandeCourse({ donnees, onEnvoyee, onToast }) {
  const vide = { motif: "", precisionMotif: "", depart: "Siège LS", zone: "", precisionZone: "", destination: "", precisionLieu: "", objet: "", contact: "", telephone: "", urgence: "normale", date: donnees.aujourdhui, heureLimite: "", coursier: "", tiers: null };
  const [v, setV] = useState(vide);
  const [envoi, setEnvoi] = useState(false);
  const set = (k, x) => setV((y) => ({ ...y, [k]: x }));
  // Coursiers qu'on peut choisir ; un coursier de l'Abidjanaise n'est jamais proposé d'office (v451)
  const charges = (donnees.charges || []).filter((x) => !x.externe || x.choisissable);
  const auto = charges.filter((x) => !x.externe);
  const c = nettoyerCourse(v, donnees.aujourdhui);
  // Un coursier va déjà dans cette zone aujourd'hui : la course lui est confiée d'office (14/12/2026)
  // Après 18 h pour aujourd'hui : coursiers hors service ; d'abord ceux qui n'ont pas déclaré leur fin de service
  const soir = courseHorsService(c.date, Date.now());
  const enService = soir ? auto.filter((x) => !x.finService) : auto;
  const deZone = coursierDeZone(donnees.courses || [], cleZone(c), donnees.aujourdhui, enService.map((x) => x.uid));
  const parDefaut = deZone || (enService[0] || auto[0])?.uid;
  const [questionSoir, setQuestionSoir] = useState(false);
  const choisi = charges.find((x) => x.uid === (v.coursier || parDefaut));
  const coursierZone = charges.find((x) => x.uid === deZone);
  const alerte = alerteTropCharge(choisi, auto);
  const erreurs = controlerCourse(c, donnees.aujourdhui);
  const envoyer = async (choix = null) => {
    if (erreurs.length) { onToast(erreurs[0], "err"); return; }
    // Après 18 h : « le coursier est hors service, cette course ne peut-elle pas attendre demain ? »
    if (soir && !choix) { setQuestionSoir(true); return; }
    setQuestionSoir(false);
    const aEnvoyer = choix === "demain" ? { ...v, date: lendemain(donnees.aujourdhui) } : choix === "soir" ? { ...v, ceSoir: true } : v;
    setEnvoi(true);
    try {
      const r = await appeler("demanderCourse", aEnvoyer);
      if (r.soir) onToast(`${r.num} envoyée à ${r.coursier}, qui doit accepter ou refuser (hors service). Vous serez prévenu.`, "info");
      else onToast(`${r.num} ${choix === "demain" ? "prévue pour demain, " : ""}envoyée à ${r.coursier}${r.alerte ? `. ${r.alerte}` : ""}`, r.alerte ? "info" : "ok");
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
          <Champ label="Zone de la course" requis Icone={Navigation}>
            <Select value={v.zone} onChange={(e) => set("zone", e.target.value)} recherche className={`${classeChamp} ${v.zone ? "" : "!border-red-400 !bg-red-50"}`} icone={Navigation} titre="Zone">
              <option value="">Choisir la zone…</option>
              {ZONES_COURSE.map((g) => <optgroup key={g.commune} label={g.commune}>{g.zones.map((z) => <option key={z}>{z}</option>)}</optgroup>)}
            </Select>
          </Champ>
          {v.zone === ZONE_AUTRE && <Champ label="Précisez la zone" requis><input value={v.precisionZone} onChange={(e) => set("precisionZone", e.target.value)} placeholder="ex. Bonoua, Dabou…" className={classeChamp} /></Champ>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Champ label="Type de lieu (facultatif)">
              <Select value={v.destination} onChange={(e) => set("destination", e.target.value)} className={classeChamp} icone={MapPin}>
                <option value="">—</option>{LIEUX_COURSE.map((m) => <option key={m}>{m}</option>)}
              </Select>
            </Champ>
            <Champ label="Départ"><input value={v.depart} onChange={(e) => set("depart", e.target.value)} className={classeChamp} /></Champ>
          </div>
          {v.destination === "Autre lieu" && <Champ label="Précisez le lieu" requis><input value={v.precisionLieu} onChange={(e) => set("precisionLieu", e.target.value)} className={classeChamp} /></Champ>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Champ label="Personne à voir (facultatif)"><input value={v.contact} onChange={(e) => set("contact", e.target.value)} className={classeChamp} /></Champ>
            <Champ label="Téléphone du contact (facultatif)"><input inputMode="tel" value={v.telephone} onChange={(e) => set("telephone", e.target.value)} className={classeChamp} /></Champ>
          </div>
          <ChampTiers valeur={v.tiers ? v.tiers : { nom: "", type: TYPE_DU_MOTIF[v.motif] || "", telephone: "" }} onChange={(t) => set("tiers", { ...t, type: t.type || TYPE_DU_MOTIF[v.motif] || "autre" })} titre="Fournisseur, client ou établissement (facultatif)" />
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
          <p className="text-[11px] text-slate-500">Le coursier qui va déjà dans la zone est choisi d'office, sinon le moins chargé. Un coursier est trop chargé à partir de {SEUIL_CHARGE} courses à faire, celles de l'Abidjanaise comprises.</p>
          {coursierZone && !v.coursier && <p className="rounded-xl border-2 border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 flex gap-2"><Navigation className="w-4 h-4 shrink-0" />{coursierZone.nom} va déjà à {libelleZone(c)} : la course lui est confiée et faite à la suite.</p>}
          {auto.length === 0 && <p className="text-sm text-red-700 font-bold">Aucun coursier n'a de compte actif : prévenez la Direction.</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {charges.map((x) => <TuileCoursier key={x.uid} x={x} conseille={x.uid === auto[0]?.uid} choisi={(v.coursier || parDefaut) === x.uid} onClick={() => set("coursier", v.coursier === x.uid ? "" : x.uid)} />)}
          </div>
          {alerte && <p className="rounded-xl border-2 border-red-300 bg-red-50 px-3 py-2 text-sm font-bold text-red-800 flex gap-2"><AlertTriangle className="w-5 h-5 shrink-0" />{alerte}</p>}
        </div>
      </Carte>
      {soir && <p className="rounded-xl border-2 border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-900 flex gap-2"><Moon className="w-4 h-4 shrink-0" />Il est plus de {HEURE_FIN_SERVICE} h : les coursiers sont hors service. Si la course ne peut pas attendre demain, le coursier devra l'accepter.</p>}
      {erreurs.length > 0 && <p className="text-xs font-bold text-red-700">{erreurs[0]}</p>}
      {questionSoir && (
        <Fenetre titre="Le coursier est hors service" Icone={Moon} onClose={() => setQuestionSoir(false)}>
          <div className="space-y-3">
            <p className="text-sm font-bold text-slate-800">{MESSAGE_HORS_SERVICE}</p>
            <p className="text-xs text-slate-600">Si elle ne peut pas attendre, elle est envoyée à {choisi?.nom || "un coursier"}, qui accepte ou refuse. En cas de refus, elle passe à demain.</p>
            <button onClick={() => envoyer("demain")} className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black flex items-center justify-center gap-2"><CalendarClock className="w-4 h-4" />Oui, elle peut attendre demain</button>
            <button onClick={() => envoyer("soir")} className="w-full py-3 rounded-xl border-2 border-red-200 bg-red-50 text-red-800 font-black flex items-center justify-center gap-2"><Zap className="w-4 h-4" />Non, elle ne peut pas attendre : l'envoyer au coursier</button>
          </div>
        </Fenetre>
      )}
      <button onClick={() => envoyer()} disabled={envoi || erreurs.length > 0 || !charges.length}
        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
        {envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />} Envoyer la demande
      </button>
    </div>
  );
}

/** Toutes les courses en cours (à faire et en route), visibles par tous, avec la charge de chaque coursier */
function TableauCoursiers({ donnees, onOuvrir }) {
  const [filtre, setFiltre] = useState("");
  // Deux listes séparées (Mme SOULAMA, 15/12/2026) : les courses en cours et celles déjà effectuées aujourd'hui par tous les coursiers
  const [onglet, setOnglet] = useState("encours");
  const charges = donnees.charges || [];
  const ouvertes = trierCourses((donnees.courses || []).filter(estOuverte));
  const finiesJour = (donnees.courses || []).filter((c) => !estOuverte(c) && (c.fini?.date === donnees.aujourdhui || (!c.fini && c.date === donnees.aujourdhui)))
    .sort((x, y) => (y.fini?.at || y.annulation?.at || 0) - (x.fini?.at || x.annulation?.at || 0));
  const duCoursier = (l) => (filtre ? l.filter((c) => c.coursier?.uid === filtre) : l);
  const enCours = duCoursier(ouvertes);
  const faites = duCoursier(finiesJour);
  const voir = onglet === "faites" ? faites : enCours;
  const choisi = charges.find((x) => x.uid === filtre);
  const tropCharges = charges.filter((x) => x.tropCharge);
  // Nombre de courses effectuées aujourd'hui par coursier
  const parCoursier = new Map();
  for (const c of finiesJour.filter((c) => c.statut === "faite")) {
    const nom = c.coursier?.nom || "Sans coursier";
    parCoursier.set(nom, (parCoursier.get(nom) || 0) + 1);
  }
  const ongletBtn = (id, libelle, n) => (
    <button type="button" onClick={() => setOnglet(id)}
      className={`flex-1 py-2 rounded-full text-xs font-black transition ${onglet === id ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-slate-600"}`}>
      {libelle} <span className="font-chiffres">({n})</span>
    </button>
  );
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {charges.map((x) => <TuileCoursier key={x.uid} x={x} choisi={filtre === x.uid} onClick={() => setFiltre(filtre === x.uid ? "" : x.uid)} />)}
      </div>
      <p className={`rounded-xl px-3 py-2 text-[11px] font-bold flex items-center gap-1.5 ${donnees.abidjanaise === false ? "bg-amber-50 border border-amber-200 text-amber-900" : "bg-slate-50 border border-slate-200 text-slate-600"}`}>
        <Building2 className="w-3.5 h-3.5 shrink-0" />{donnees.abidjanaise === false ? "Les courses de l'appli de l'Abidjanaise n'ont pas pu être lues : la charge affichée ne compte que LS." : "La charge de chaque coursier compte aussi ses courses de l'appli de l'Abidjanaise (à faire, et faites aujourd'hui)."}
      </p>
      {tropCharges.length > 0 && !filtre && onglet === "encours" && (
        <p className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs font-bold text-red-800">
          Trop chargé : {tropCharges.map((x) => x.nom).join(", ")}. Pour une nouvelle course, préférez un autre coursier.
        </p>
      )}
      <div className="flex gap-1 p-1 rounded-full bg-white border border-slate-200 shadow-sm">
        {ongletBtn("encours", "En cours", enCours.length)}
        {ongletBtn("faites", "Effectuées aujourd'hui", faites.length)}
      </div>
      <Carte titre={`${choisi ? `Courses de ${choisi.nom}` : onglet === "faites" ? "Courses effectuées aujourd'hui" : "Toutes les courses en cours"} · ${voir.length}`} Icone={onglet === "faites" ? CheckCircle2 : ListChecks}>
        {filtre && <button onClick={() => setFiltre("")} className="mb-2 text-xs font-bold text-ls-blue-700 underline">Voir les courses de tous les coursiers</button>}
        {onglet === "faites" && !filtre && parCoursier.size > 0 && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {[...parCoursier.entries()].sort((a, b) => b[1] - a[1]).map(([nom, n]) => (
              <span key={nom} className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-black mot-entier">{nom} : <span className="font-chiffres">{n}</span> faite{n > 1 ? "s" : ""}</span>
            ))}
          </div>
        )}
        {voir.length ? (onglet === "faites"
          ? <div className="space-y-2">{voir.map((c) => <CarteCourse key={c.id} c={c} onOuvrir={onOuvrir} montrerCoursier={!filtre} />)}</div>
          : <ListeParZone courses={voir} onOuvrir={onOuvrir} montrerCoursier={!filtre} />)
          : <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500"><Inbox className="w-6 h-6 mx-auto text-slate-300 mb-1" />{onglet === "faites" ? "Aucune course effectuée aujourd'hui." : "Aucune course en cours."}</p>}
        {onglet === "faites" && <p className="mt-2 text-[11px] text-slate-500">Les courses de l'appli de l'Abidjanaise faites aujourd'hui sont comptées ici aussi (étiquette « Abidjanaise »).</p>}
      </Carte>
    </div>
  );
}

function Liste({ courses, vide, onOuvrir, montrerCoursier = true, zones = false }) {
  if (!courses.length) return <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-6 text-center text-sm text-slate-500"><Inbox className="w-7 h-7 mx-auto text-slate-300 mb-1" />{vide}</p>;
  if (zones) return <ListeParZone courses={courses} onOuvrir={onOuvrir} montrerCoursier={montrerCoursier} />;
  return <div className="space-y-2">{courses.map((c) => <CarteCourse key={c.id} c={c} onOuvrir={onOuvrir} montrerCoursier={montrerCoursier} />)}</div>;
}

/** Courses ouvertes rangées par zone (Mme SOULAMA, 14/12/2026 : « triées par zone »), puis les courses closes */
function ListeParZone({ courses, onOuvrir, montrerCoursier }) {
  const ouvertes = courses.filter(estOuverte);
  const closes = courses.filter((c) => !estOuverte(c));
  return (
    <div className="space-y-3">
      {parZone(ouvertes).map((g, i) => (
        <div key={`${g.zone}-${i}`} className="space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-black text-ls-orange-700"><Navigation className="w-3.5 h-3.5" /><span className="mot-entier">{g.libelle}</span><span className="px-1.5 rounded-full bg-ls-orange-100 font-chiffres">{g.courses.length}</span></p>
          {g.courses.map((c) => <CarteCourse key={c.id} c={c} onOuvrir={onOuvrir} montrerCoursier={montrerCoursier} />)}
        </div>
      ))}
      {closes.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-black text-slate-500">Courses terminées · {closes.length}</p>
          {closes.map((c) => <CarteCourse key={c.id} c={c} onOuvrir={onOuvrir} montrerCoursier={montrerCoursier} />)}
        </div>
      )}
    </div>
  );
}

/**
 * Présence des coursiers au siège (Mme SOULAMA, 14/12/2026) : seule Mme YTE FATIMAH KPILE (RH) la confirme.
 */
function PresenceCoursiers({ onToast }) {
  const [d, setD] = useState(null);
  const [envoi, setEnvoi] = useState("");
  const lire = () => appeler("presenceCoursiers", {}).then(setD).catch((e) => { onToast(messageErreur(e), "err"); setD({ presences: [] }); });
  useEffect(() => { lire(); }, []);
  const decider = async (p, decision) => {
    let motif = "";
    if (decision === "retourner") {
      motif = await demanderTexte(`Pourquoi retourner le pointage de ${p.nom} ?`, { titre: "Retourner le pointage", ok: "Retourner", min: 4 });
      if (motif === null) return;
    }
    setEnvoi(p.uid);
    try {
      await appeler("confirmerPresenceCoursier", { id: p.jour.id, decision, motif });
      onToast(decision === "retourner" ? `Pointage de ${p.nom} retourné` : `Présence de ${p.nom} au siège confirmée`);
      await lire();
    } catch (e) { onToast(messageErreur(e), "err"); } finally { setEnvoi(""); }
  };
  const ETATS = {
    declaree: ["À confirmer", "bg-amber-100 text-amber-800", "#F59E0B"],
    validee: ["Présence confirmée", "bg-emerald-100 text-emerald-800", "#10B981"],
    retournee: ["Retourné", "bg-red-100 text-red-700", "#EF4444"],
    absent: ["Pas encore pointé", "bg-slate-100 text-slate-600", "#94A3B8"],
  };
  if (!d) return <ChargementZone texte="Lecture des pointages des coursiers…" />;
  return (
    <Carte titre={`Présence des coursiers au siège · ${dateFr(d.date)}`} Icone={Building2}>
      <p className="text-[11px] text-slate-500 mb-2">Les coursiers pointent au « Siège LS ». Vous seule confirmez leur présence.</p>
      {!d.presences?.length ? <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500"><Inbox className="w-6 h-6 mx-auto text-slate-300 mb-1" />Aucun coursier.</p> : (
        <div className="space-y-2">
          {d.presences.map((p) => {
            const [lib, cls, bord] = ETATS[p.etat] || ETATS.absent;
            return (
              <div key={p.uid} className="rounded-2xl bg-white border border-slate-200 shadow-sm p-3 space-y-2" style={{ borderLeft: `5px solid ${bord}` }}>
                <div className="flex items-start gap-2.5">
                  <span className="w-10 h-10 rounded-full bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white text-sm font-black flex items-center justify-center shrink-0">{initiales(p.nom)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-black text-sm text-[#0B1E45] mot-entier">{p.nom}</p>
                    <div className="flex flex-wrap gap-1.5 mt-1 text-[11px]">
                      <span className={`px-2 py-0.5 rounded-full font-black ${cls}`}>{lib}</span>
                      {p.jour?.site && <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">{p.jour.site}</span>}
                      {p.jour?.heure && <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-chiffres">{heure(p.jour.heure)}</span>}
                      {p.jour && <span className={`px-2 py-0.5 rounded-full ${p.jour.gps ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{p.jour.gps ? "Localisé" : "Sans localisation"}</span>}
                    </div>
                  </div>
                  {p.jour?.photo && <a href={p.jour.photo} target="_blank" rel="noreferrer" className="shrink-0"><ImageIcon className="w-5 h-5 text-ls-blue-600" /></a>}
                </div>
                {p.jour && p.etat !== "absent" && (
                  <div className="grid grid-cols-2 gap-2">
                    {p.etat !== "validee" && <button disabled={!!envoi} onClick={() => decider(p, "valider")} className="py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black text-sm flex items-center justify-center gap-1.5 disabled:from-slate-300 disabled:to-slate-300"><Check className="w-4 h-4" />Confirmer</button>}
                    {p.etat !== "retournee" && <button disabled={!!envoi} onClick={() => decider(p, "retourner")} className="py-2.5 rounded-xl border-2 border-red-200 text-red-700 font-bold text-sm flex items-center justify-center gap-1.5"><XCircle className="w-4 h-4" />Retourner</button>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Carte>
  );
}

export default function CoursiersApp({ session, onMenu, onToast, onRetour = null }) {
  const [donneesServeur, setDonnees] = useState(null);
  // v453 : si le serveur n'a pas pu lire la base de l'Abidjanaise (quota), le téléphone la lit lui-même
  const [abjDirect, setAbjDirect] = useState(null);
  const lectureDirecte = donneesServeur?.abidjanaise === false;
  useEffect(() => (lectureDirecte ? suivreCoursesAbidjanaise(setAbjDirect) : undefined), [lectureDirecte]);
  const donnees = useMemo(() => {
    if (!donneesServeur || !lectureDirecte || !abjDirect?.ok) return donneesServeur;
    const abj = coursesAbidjanaise(abjDirect.docs, donneesServeur.charges || [], debutFinisAbj());
    const courses = [...(donneesServeur.courses || []).filter((c) => c.source !== "abidjanaise"), ...abj];
    const recalcul = chargesCoursiers(donneesServeur.charges || [], courses, donneesServeur.aujourdhui);
    const charges = (donneesServeur.charges || []).map((x) => ({ ...x, ...(recalcul.find((r) => r.uid === x.uid) || {}) }));
    return { ...donneesServeur, courses, charges, abidjanaise: true, abidjanaiseDirecte: true };
  }, [donneesServeur, lectureDirecte, abjDirect]);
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
  const [envoiCopie, setEnvoiCopie] = useState({ cle: "", at: 0 });
  useEffect(() => {
    if (!lectureDirecte || !abjDirect?.ok || !(coursier || donneesServeur?.moi?.direction)) return;
    const docs = abjDirect.docs.filter((d) => courseAbjAGarder(d.data, debutFinisAbj()));
    const cle = docs.map((d) => `${d.id}:${d.data.statut}:${d.data.coursierNom}`).sort().join("|");
    if (cle === envoiCopie.cle && Date.now() - envoiCopie.at < 120000) return;
    setEnvoiCopie({ cle, at: Date.now() });
    appeler("copieCoursesAbidjanaise", { docs }).catch(() => {});
  }, [abjDirect, lectureDirecte]);
  const courses = donnees?.courses || [];
  const miennes = useMemo(() => trierCourses(courses.filter((c) => c.coursier?.uid === session.uid)), [donnees]);
  const demandees = useMemo(() => trierCourses(courses.filter((c) => c.demandeur?.uid === session.uid)), [donnees]);
  const aFaire = miennes.filter(estOuverte).length;
  const fiche = ouverte ? courses.find((c) => c.id === ouverte.id) || ouverte : null;

  const [finCourse, setFinCourse] = useState(null); // { c, action }
  const [attente, setAttente] = useState(null); // course à mettre en attente
  const [suivante, setSuivante] = useState(null);
  const [chercher, setChercher] = useState(null); // course où chercher ailleurs
  const [questionFin, setQuestionFin] = useState(null); // null | "question" | "course" | "bouton"
  const [repondu, setRepondu] = useState(0);
  // Fin de service (à partir de 18 h) : question à l'ouverture tant qu'il n'a pas fini (puis chaque heure s'il répond non)
  useEffect(() => {
    if (coursier && donnees?.moi?.question && !questionFin && Date.now() - repondu > 60000) setQuestionFin("question");
  }, [donnees]);
  const repondreFin = async (oui, origine) => {
    try {
      const r = await appeler("repondreFinService", { oui, origine });
      setQuestionFin(null); setRepondu(Date.now());
      onToast(oui ? `Fin de service enregistrée à ${r.heure}. Tout le monde voit que vous avez arrêté.${r.ouvertes ? ` Vos ${r.ouvertes} course(s) encore ouverte(s) restent à faire.` : ""} Bonne soirée !` : "D'accord : on vous redemandera dans une heure.");
      await charger();
    } catch (e) { onToast(messageErreur(e), "err"); }
  };
  const agir = async (c, action, extra = {}) => {
    let donneesAction = { id: c.id, action, ...extra };
    if (action === "refuser_soir") {
      const motif = await demanderTexte("Pourquoi ne pouvez-vous pas la faire ce soir ? (facultatif) La course passe à demain.", { titre: "Course du soir", ok: "Reporter à demain", min: 0 });
      if (motif === null) return;
      donneesAction.motif = motif;
    }
    if (action === "refuser") {
      const motif = await demanderTexte("Pourquoi refusez-vous la course ? (facultatif)", { titre: "Refuser le transfert", ok: "Refuser", min: 0 });
      if (motif === null) return;
      donneesAction.motif = motif;
    }
    if (action === "annuler") {
      const motif = await demanderTexte("Motif de l'annulation", { titre: "Annuler la course", ok: "Annuler la course", min: 4 });
      if (motif === null) return;
      donneesAction.motif = motif;
    }
    // v453 : course de l'Abidjanaise et serveur refusé par la base de l'Abidjanaise : le téléphone l'enregistre lui-même
    const directe = async () => {
      const idAbj = String(c.id).slice(4);
      const doc = await lireCourseAbidjanaiseDirect(idAbj);
      if (!doc) throw new Error("Cette course n'existe plus dans l'appli de L'Abidjanaise.");
      if (!OUVERTS_ABJ.includes(doc.statut)) throw new Error("Cette course a déjà été traitée dans l'appli de L'Abidjanaise.");
      if (doc.type === "recup") throw new Error(MESSAGE_COURSE_ABIDJANAISE);
      const leCoursier = coursierLsPour(doc.coursierNom, donnees?.charges || []);
      if (!leCoursier) throw new Error("Le coursier de cette course n'est pas reconnu dans LS.");
      const maintenant = Date.now();
      const course = courseDepuisAbidjanaise(idAbj, doc, leCoursier);
      const res = agirSurCourse(course, action, moi, donneesAction, maintenant, donnees?.aujourdhui || new Date().toISOString().slice(0, 10));
      await majCourseAbidjanaiseDirect(idAbj, champsVersAbidjanaise(action, res, moi, doc, maintenant));
      onToast({ terminer: "Course faite : enregistrée dans l'appli de L'Abidjanaise", attendre: "Course en attente : enregistrée dans l'appli de L'Abidjanaise", reprendre: "Course reprise", arriver: "Arrivée pointée : enregistrée dans l'appli de L'Abidjanaise" }[action] || "Fait");
      setFinCourse(null); setAttente(null); setChercher(null); setOuverte(null);
      await charger();
    };
    if (c.source === "abidjanaise" && lectureDirecte) {
      try { await directe(); } catch (e) { onToast(messageErreur(e), "err"); }
      return;
    }
    try {
      const r = await appeler("agirCourse", donneesAction);
      const regroupees = r?.regroupees?.length ? ` · ${r.regroupees.length} course(s) de la même zone ajoutée(s) à votre trajet` : "";
      if (r?.abidjanaise) onToast({ terminer: "Course faite : enregistrée dans l'appli de L'Abidjanaise", attendre: "Course en attente : enregistrée dans l'appli de L'Abidjanaise", reprendre: "Course reprise", arriver: "Arrivée pointée : enregistrée dans l'appli de L'Abidjanaise" }[action] || "Fait");
      else onToast(({ arriver: "Arrivée pointée : le demandeur est prévenu", demarrer: "Bonne route !", terminer: "Course faite : le demandeur est prévenu", echec: "Le demandeur est prévenu", annuler: "Course annulée", reaffecter: "Course confiée à l'autre coursier", transferer: "Transfert proposé : en attente de sa réponse", accepter: "Course acceptée : elle est à vous", refuser: "Transfert refusé", retirer_transfert: "Transfert retiré", attendre: "Course en attente : le demandeur est prévenu", reprendre: "Course reprise", chercher_ailleurs: "Bonne recherche : le demandeur est prévenu", accepter_soir: "Course acceptée : le demandeur est prévenu", refuser_soir: "Course reportée à demain : le demandeur est prévenu" }[action] || "Fait") + regroupees);
      setFinCourse(null); setAttente(null); setChercher(null);
      await charger();
      if (r?.suivante) { setOuverte(null); setSuivante({ ...r.suivante, apresAttente: action === "attendre" }); }
      // Course faite le soir : « pouvez-vous maintenant clôturer votre journée ? »
      else if (r?.demanderFin) { setOuverte(null); setQuestionFin("course"); }
    } catch (e) {
      if (c.source === "abidjanaise" && /ne répond pas|n'a pas pu enregistrer/i.test(messageErreur(e))) {
        try { await directe(); } catch (e2) { onToast(messageErreur(e2), "err"); }
        return;
      }
      onToast(messageErreur(e), "err");
    }
  };

  const items = [
    coursier && { id: "miennes", Icone: ListChecks, libelle: "Mes courses", badge: aFaire || null },
    { id: "tableau", Icone: Users, libelle: "En cours" },
    { id: "demander", Icone: Send, libelle: "Demander", central: true },
    { id: "demandes", Icone: Inbox, libelle: "Mes demandes" },
    coursier && { id: "pieces", Icone: Package, libelle: "Pièces" },
    coursier && { id: "pointage", Icone: CalendarCheck, libelle: "Pointage" },
    donnees?.moi?.presence && { id: "presence", Icone: Building2, libelle: "Présence" },
  ].filter(Boolean).map((x) => ({ ...x, actif: vue === x.id, onClick: () => setVue(x.id) }));

  const TITRES = {
    miennes: ["Mes courses", "Rangées par zone. Commencez, mettez en attente si besoin, puis indiquez si la course est faite."],
    tableau: ["Courses en cours", "Toutes les courses à faire et en route, et la charge de chaque coursier."],
    demander: ["Demander une course", "Le coursier est prévenu tout de suite."],
    demandes: ["Mes demandes de course", "Suivez vos courses : à faire, en route, faites."],
    pointage: ["Mon pointage", "Au siège, matin et fin de journée."],
    pieces: ["Pièces à acheter et à envoyer", "Achetez la pièce, déposez-la à la gare (compagnie, n° du colis, photo du reçu)."],
    presence: ["Présence des coursiers", "Confirmez leur pointage au siège."],
  };
  const [titre, sous] = TITRES[vue] || TITRES.tableau;
  return (
    <div className="min-h-screen bg-slate-50 pb-28">
      <EnTeteModule module="COURSIERS" session={session} onMenu={onMenu} />
      <main className="max-w-3xl mx-auto px-4 py-4 space-y-3">
        {onRetour && <BoutonRetour onClick={onRetour}>Mon espace</BoutonRetour>}
        <EnTetePage Icone={Bike} titre={titre} sousTitre={sous}
          action={!["pointage", "presence", "pieces"].includes(vue) ? <button onClick={charger} className="py-2.5 rounded-2xl border-2 border-slate-200 bg-white font-bold text-sm text-slate-700 flex items-center justify-center gap-2"><RefreshCw className="w-4 h-4" />Actualiser</button> : null} />
        {!donnees && !["pointage", "presence", "pieces"].includes(vue) ? <ChargementZone texte="Lecture des courses…" /> : (
          <>
            {vue === "miennes" && (donnees?.moi?.finService
              ? <p className="rounded-2xl border-2 border-slate-300 bg-slate-100 px-3 py-2.5 text-sm font-black text-slate-700 flex items-center gap-2"><LogOut className="w-5 h-5" />Fin de service enregistrée{donnees.moi.heureFin ? ` à ${donnees.moi.heureFin}` : ""}. Bonne soirée !</p>
              : apresHeureFin(Date.now()) && <button onClick={() => setQuestionFin("bouton")} className="w-full py-3 rounded-2xl bg-gradient-to-r from-slate-700 to-slate-600 text-white font-black flex items-center justify-center gap-2"><LogOut className="w-5 h-5" />Je suis en fin de service</button>)}
            {vue === "miennes" && <Liste courses={miennes} onOuvrir={setOuverte} montrerCoursier={false} zones vide="Aucune course pour vous. Vous serez prévenu à chaque nouvelle demande." />}
            {vue === "tableau" && <TableauCoursiers donnees={donnees} onOuvrir={setOuverte} />}
            {vue === "demander" && <DemandeCourse donnees={donnees} onToast={onToast} onEnvoyee={() => { charger(); setVue("demandes"); }} />}
            {vue === "demandes" && <Liste courses={demandees} onOuvrir={setOuverte} vide="Vous n'avez pas encore demandé de course." />}
            {vue === "pointage" && (config
              ? <MaJournee session={session} config={config} sites={tousLesSites(sitesAjoutes)} onToast={onToast} />
              : <ChargementZone />)}
            {vue === "presence" && <PresenceCoursiers onToast={onToast} />}
            {vue === "pieces" && <SuiviPieces session={session} onToast={onToast} integre />}
          </>
        )}
      </main>
      <BarreBas items={items} />
      {fiche && !finCourse && !attente && !chercher && <FicheCourse onAttente={setAttente} onChercher={setChercher} c={fiche} moi={moi} charges={donnees?.charges || []} onClose={() => setOuverte(null)} onAgir={async (c, a, x) => { await agir(c, a, x); }}
        onFin={(c, action) => setFinCourse({ c, action })} />}
      {finCourse && <FenetreFin c={finCourse.c} action={finCourse.action} moi={moi} onClose={() => setFinCourse(null)} onValider={(x) => agir(finCourse.c, finCourse.action, x)} />}
      {attente && <FenetreAttente c={attente} onClose={() => setAttente(null)} onValider={(x) => agir(attente, "attendre", x)} />}
      {chercher && <FenetreChercher c={chercher} onClose={() => setChercher(null)} onValider={(x) => agir(chercher, "chercher_ailleurs", x)} />}
      {questionFin && !fiche && !finCourse && !attente && !chercher && !suivante && (
        <Fenetre titre={questionFin === "course" ? "Clôturer votre journée ?" : questionFin === "bouton" ? "Fin de service" : "Avez-vous fini de travailler ?"} Icone={LogOut}
          onClose={() => { if (questionFin === "question") repondreFin(false, "question"); else setQuestionFin(null); }}>
          <div className="space-y-3">
            <p className="text-sm font-bold text-slate-800">{questionFin === "course" ? "Course enregistrée. Pouvez-vous maintenant clôturer votre journée ?" : questionFin === "bouton" ? "Confirmez-vous que vous avez fini de travailler pour aujourd'hui ?" : `Il est plus de ${HEURE_FIN_SERVICE} h. Avez-vous fini de travailler ?`}</p>
            <p className="text-xs text-slate-600">Si oui, tout le monde verra que vous avez arrêté. Si non, on vous redemandera dans une heure.</p>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => repondreFin(false, questionFin)} className="py-3 rounded-xl border-2 border-slate-200 font-black text-sm text-slate-700">Non, pas encore</button>
              <button onClick={() => repondreFin(true, questionFin)} className="py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black text-sm flex items-center justify-center gap-1.5"><Check className="w-4 h-4" />Oui, j'ai fini</button>
            </div>
          </div>
        </Fenetre>
      )}
      {suivante && (
        <Fenetre titre={suivante.apresAttente ? "Faites une autre course en attendant" : "Course suivante dans la même zone"} Icone={Navigation} onClose={() => setSuivante(null)}>
          <div className="space-y-3">
            <p className="text-sm text-slate-700">{suivante.apresAttente ? "Pendant l'attente, allez faire cette course ; revenez ensuite et touchez « Je suis de retour sur place »." : "Vous êtes déjà dans la zone : faites aussi cette course."}</p>
            <p className="rounded-2xl border-2 border-ls-orange-200 bg-ls-orange-50 px-3 py-2.5 text-sm font-black text-[#0B1E45]">{suivante.num} · {suivante.libelle}</p>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setSuivante(null)} className="py-2.5 rounded-xl border-2 border-slate-200 font-bold text-sm text-slate-700">Plus tard</button>
              <button onClick={() => { const c = courses.find((x) => x.id === suivante.id); setSuivante(null); if (c) agir(c, "demarrer"); }}
                className="py-2.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black text-sm flex items-center justify-center gap-1.5"><Play className="w-4 h-4" />J'y vais</button>
            </div>
          </div>
        </Fenetre>
      )}
    </div>
  );
}
