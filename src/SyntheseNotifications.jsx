// =============================================================
// Synthèse des notifications (demande de Mme SOULAMA du 21/10/2026) : toutes les notifications reçues, de tous les
// modules, avec « J'ai pris connaissance » ; la Direction générale (et le support) voit aussi celles de toute l'entreprise
// et qui en a pris connaissance ou non. Données : notifications/{id} (functions/journal-notifications.js).
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { collection, onSnapshot, orderBy, query, where, limit } from "firebase/firestore";
import { X, Loader2, Check, CheckCheck, Bell, Volume2, VolumeX, Wrench, Wallet, Truck, Users, Landmark, CalendarCheck, Clock, ExternalLink, ChevronDown, ChevronUp, Inbox, SlidersHorizontal } from "lucide-react";
import { db } from "./firebase";
import { appeler, messageErreur, suivreUtilisateurs } from "./session";
import Select from "./Select";

import { ChargementZone, EnTetePage, BoutonRetour, BoutonAccueilTexte } from "./habillage";
import { sonActive, changerSon, jouerSon } from "./SonNotifications";
import { enRetardDeLecture, DELAI_LECTURE_H } from "../functions/shared/notifications-lecture.js";
import { etatSensibilisation } from "../functions/shared/sensibilisation.js";

/** Direction (v627) : qui a confirmé « Consultez toujours la cloche » */
function CarteSensibilisation({ utilisateurs }) {
  const [ouvert, setOuvert] = useState(false);
  const e = useMemo(() => etatSensibilisation(utilisateurs, "cloche"), [utilisateurs]);
  if (!e.total) return null;
  return (
    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 space-y-2">
      <button onClick={() => setOuvert(!ouvert)} className="w-full flex items-center gap-3 text-left">
        <span className="w-10 h-10 rounded-2xl bg-ls-orange-50 text-ls-orange-600 flex items-center justify-center shrink-0"><Bell className="w-5 h-5" /></span>
        <span className="flex-1 min-w-0">
          <span className="block text-[15px] font-black text-[#0B1E45]">« Consultez toujours la cloche »</span>
          <span className="block text-xs text-slate-500"><b className="font-chiffres">{e.confirmes.length}</b> sur <b className="font-chiffres">{e.total}</b> membres ont confirmé avoir compris · {e.restants.length} pas encore</span>
        </span>
        <span className={`text-lg font-black font-chiffres ${e.pourcent === 100 ? "text-emerald-600" : "text-ls-orange-600"}`}>{e.pourcent} %</span>
        {ouvert ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
      </button>
      <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-gradient-to-r from-ls-orange-500 to-emerald-500" style={{ width: `${e.pourcent}%` }} /></div>
      {ouvert && (
        <div className="space-y-2 pt-1">
          <p className="text-xs font-black text-slate-600">Pas encore confirmé ({e.restants.length}) : le message s'affichera à leur prochaine ouverture de l'application</p>
          <div className="flex flex-wrap gap-1.5">
            {e.restants.map((u) => <span key={u.uid} className="px-2.5 py-1 rounded-full bg-orange-50 border border-orange-200 text-xs font-bold text-orange-800 mot-entier">{u.nom}</span>)}
            {!e.restants.length && <span className="text-sm font-bold text-emerald-700">Tout le monde a confirmé.</span>}
          </div>
          {e.confirmes.length > 0 && <p className="text-xs font-black text-slate-600 pt-1">Ont confirmé ({e.confirmes.length})</p>}
          <div className="flex flex-wrap gap-1.5">
            {e.confirmes.map((u) => <span key={u.uid} className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800 mot-entier">{u.nom} · {quand(u.at)}</span>)}
          </div>
        </div>
      )}
    </div>
  );
}

// Filtre demandé par un lien de notification (« /?notifications=retard ») : lu une fois à l'ouverture
const CLE_FILTRE = "ls-notifs-filtre";
export function ouvrirNotificationsFiltre(f) { try { sessionStorage.setItem(CLE_FILTRE, f); } catch { /* rien */ } }
function filtreDemande() { try { const f = sessionStorage.getItem(CLE_FILTRE); sessionStorage.removeItem(CLE_FILTRE); return f; } catch { return null; } }

const MODULES = { maintenance: "Maintenance", caisse: "Caisse", operations: "Opérations", rh: "RH", financier: "Financier", pointage: "Pointage" };
const LIBELLES_AUTRES = { lecture: "Lecture", hse: "HSE", coursiers: "Coursiers", planning: "Planning" };
const COULEURS = { maintenance: "bg-ls-blue-100 text-ls-blue-800", caisse: "bg-orange-100 text-orange-800", operations: "bg-slate-200 text-slate-800",
  rh: "bg-indigo-100 text-indigo-800", financier: "bg-emerald-100 text-emerald-800", pointage: "bg-teal-100 text-teal-800" };
// Habillage du 09/11/2026 : icône et teinte de chaque module (apparence seulement)
const ICONES = { maintenance: Wrench, caisse: Wallet, operations: Truck, rh: Users, financier: Landmark, pointage: CalendarCheck };
const TEINTES = { maintenance: "from-ls-blue-600 to-ls-blue-500", caisse: "from-ls-orange-500 to-ls-orange-400", operations: "from-slate-600 to-slate-500",
  rh: "from-indigo-600 to-indigo-500", financier: "from-emerald-600 to-emerald-500", pointage: "from-teal-600 to-teal-500" };
const initiales = (nom) => String(nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
const quand = (t) => new Date(t).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
const PERIODES = { 1: "Aujourd'hui (24 h)", 7: "7 derniers jours", 30: "30 derniers jours", 0: "Tout" };

export const estDirectionNotif = (s) => !!s && (s.roleCaisse === "DG" || s.support === true);

/** Abonnement : mes notifications, ou toutes (Direction) */
function useNotifications(session, toutes) {
  const [liste, setListe] = useState(null);
  useEffect(() => {
    setListe(null);
    const q = toutes ? query(collection(db, "notifications"), orderBy("at", "desc"), limit(400))
      : query(collection(db, "notifications"), where("uids", "array-contains", session.uid), orderBy("at", "desc"), limit(300));
    return onSnapshot(q, (s) => setListe(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => { console.error("Notifications :", e); setListe([]); });
  }, [session.uid, toutes]);
  return liste;
}

export default function SyntheseNotifications({ session, onToast, onClose }) {
  const direction = estDirectionNotif(session);
  const [demande] = useState(() => filtreDemande());
  const [toutes, setToutes] = useState(direction);
  // a_lire | toutes | retard (Direction : destinataires qui n'ont pas coché « J'ai lu » au bout de 24 h)
  const [filtre, setFiltre] = useState(() => (demande === "retard" && direction ? "retard" : "a_lire"));
  const [module, setModule] = useState("");
  const [periode, setPeriode] = useState("7");
  const [ouverte, setOuverte] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [utilisateurs, setUtilisateurs] = useState([]);
  useEffect(() => (direction ? suivreUtilisateurs(setUtilisateurs) : undefined), [direction]);
  const noms = useMemo(() => new Map(utilisateurs.map((u) => [u.uid, u.nom])), [utilisateurs]);
  const liste = useNotifications(session, toutes);
  const lue = (n) => !!n.lus?.[session.uid];
  const depuis = Number(periode) ? Date.now() - Number(periode) * 86400000 : 0;
  // « À prendre en connaissance » : pour moi ; en vue entreprise, notifications dont au moins un destinataire n'a pas pris connaissance
  const nonVue = (n) => (toutes ? (n.uids || []).some((u) => !n.lus?.[u]) && !lue(n) : !lue(n));
  const maintenant = Date.now();
  const retardDe = (n) => enRetardDeLecture(n, maintenant).filter((u) => !direction || toutes || u === session.uid);
  const garde = (n) => (filtre === "toutes" ? true : filtre === "retard" ? retardDe(n).length > 0 : nonVue(n));
  const visibles = (liste || []).filter((n) => n.at >= depuis && (!module || n.module === module) && garde(n));
  const nbRetard = (liste || []).filter((n) => n.at >= depuis && retardDe(n).length > 0).length;
  const aMoi = visibles.filter((n) => !lue(n)).map((n) => n.id);
  const prendre = async (ids) => {
    if (!ids.length) return;
    setEnvoi(true);
    try { const r = await appeler("prendreConnaissance", { ids: ids.slice(0, 200) }); onToast(`✅ Pris connaissance (${r?.n ?? ids.length})`); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
    setEnvoi(false);
  };
  // Accueils du 16/12/2026 : toucher un message le marque comme lu (compteur de la cloche à jour) et ouvre l'élément concerné
  const ouvrirNotif = async (n) => {
    if (!lue(n) && (n.uids || []).includes(session.uid)) await appeler("prendreConnaissance", { ids: [n.id] }).catch(() => {});
    if (n.url && n.url !== "/") window.location.assign(n.url);
  };
  const parModule = Object.fromEntries(Object.keys(MODULES).map((k) => [k, (liste || []).filter((n) => n.at >= depuis && n.module === k && nonVue(n)).length]));
  return createPortal(
    <div className="fixed inset-0 z-[60] bg-slate-50 overflow-y-auto">
      {/* v363 : charte des pages (retour ovale, en-tête au camion), comme les autres écrans */}
      <div className="max-w-3xl mx-auto p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <BoutonRetour onClick={onClose} />
            <BoutonAccueilTexte clair avant={onClose} />
          </div>
          {liste && <span className="px-3 py-1.5 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-xs font-black whitespace-nowrap shadow font-chiffres">{aMoi.length} à lire</span>}
        </div>
        <EnTetePage Icone={Bell} titre={toutes ? "Synthèse des notifications" : "Mes notifications"} sousTitre={toutes ? "Toute l'entreprise (Direction)" : "Ce qui vous a été envoyé"} />
        <ReglageSon />
        {direction && toutes && <CarteSensibilisation utilisateurs={utilisateurs} />}
        {direction && (
          <div className="grid grid-cols-2 gap-1 bg-white border border-slate-200 shadow-sm p-1 rounded-full">
            {[[true, "Toute l'entreprise"], [false, "Les miennes"]].map(([k, l]) => (
              <button key={String(k)} onClick={() => setToutes(k)} className={`py-2 rounded-full font-bold text-sm transition-colors ${toutes === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-slate-500"}`}>{l}</button>
            ))}
          </div>
        )}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3 space-y-2">
        <div className="flex items-center gap-2 text-xs font-black text-ls-blue-700"><SlidersHorizontal className="w-4 h-4 text-ls-orange-500" /> Filtres</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <Select value={filtre} onChange={(e) => setFiltre(e.target.value)} recherche={false} className="w-full px-3 py-2 rounded-xl border-2 border-slate-200 bg-slate-50 text-sm font-bold" aria-label="Filtre">
            <option value="a_lire">Pas encore lues</option>{direction && <option value="retard">Non lues au bout de {DELAI_LECTURE_H} h</option>}<option value="toutes">Toutes</option>
          </Select>
          <Select value={module} onChange={(e) => setModule(e.target.value)} recherche={false} className="w-full px-3 py-2 rounded-xl border-2 border-slate-200 bg-slate-50 text-sm font-bold" aria-label="Module">
            <option value="">Tous les modules</option>{Object.entries(MODULES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
          <Select value={periode} onChange={(e) => setPeriode(e.target.value)} recherche={false} className="w-full px-3 py-2 rounded-xl border-2 border-slate-200 bg-slate-50 text-sm font-bold" aria-label="Période">
            {Object.entries(PERIODES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </div>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
          {Object.entries(MODULES).map(([k, l]) => (
            <button key={k} onClick={() => setModule(module === k ? "" : k)}
              className={`relative rounded-2xl p-2 text-left border-2 bg-white shadow-sm transition-colors ${module === k ? "border-ls-orange-500 ring-2 ring-ls-orange-100" : "border-slate-200"}`}>
              {module === k && <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-ls-orange-500 text-white flex items-center justify-center shadow"><Check className="w-3 h-3" /></span>}
              <span className={`w-7 h-7 rounded-xl bg-gradient-to-br ${TEINTES[k]} text-white flex items-center justify-center mb-1`}>{React.createElement(ICONES[k], { className: "w-4 h-4" })}</span>
              <div className="text-[10px] font-bold text-slate-500 leading-tight">{l}</div>
              <div className={`text-lg font-black leading-tight ${parModule[k] ? "text-slate-900" : "text-slate-300"}`}>{parModule[k]}</div>
            </button>
          ))}
        </div>
        {direction && toutes && nbRetard > 0 && (
          <button onClick={() => setFiltre(filtre === "retard" ? "a_lire" : "retard")}
            className={`w-full rounded-2xl border-2 p-3 flex items-center gap-3 text-left shadow-sm ${filtre === "retard" ? "border-red-500 bg-red-50" : "border-red-200 bg-white"}`}>
            <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-red-600 to-red-500 text-white flex items-center justify-center shrink-0"><Clock className="w-5 h-5" /></span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-black text-red-800"><span className="font-chiffres">{nbRetard}</span> notification{nbRetard > 1 ? "s" : ""} non lue{nbRetard > 1 ? "s" : ""} au bout de {DELAI_LECTURE_H} h</span>
              <span className="block text-xs text-red-700">Au moins un destinataire n'a pas coché « J'ai lu ». Toucher pour {filtre === "retard" ? "revenir à la liste" : "les voir"}.</span>
            </span>
          </button>
        )}
        <p className="text-[11px] text-slate-500">Chiffres : notifications de la période pas encore prises en connaissance{toutes ? " par au moins un destinataire" : ""}.</p>
        {aMoi.length > 0 && (
          <button disabled={envoi} onClick={() => prendre(aMoi)} className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 disabled:from-slate-300 disabled:to-slate-300 text-white font-black text-sm flex items-center justify-center gap-2 shadow-md">
            <CheckCheck className="w-4 h-4" /> J'ai lu tout ce qui est affiché ({Math.min(aMoi.length, 200)})
          </button>
        )}
        {liste === null ? <ChargementZone />
          : !visibles.length ? <div className="bg-white rounded-2xl p-8 text-center border-2 border-dashed border-slate-200 text-slate-500 text-sm space-y-2"><Inbox className="w-10 h-10 mx-auto text-slate-300" /><div className="font-bold">Aucune notification{filtre === "a_lire" ? " en attente" : ""} sur la période.</div></div>
          : (
            <div className="space-y-2">
              {visibles.map((n) => {
                const dest = n.uids || [];
                const vus = dest.filter((u) => n.lus?.[u]);
                const Ic = ICONES[n.module] || Bell;
                return (
                  <div key={n.id} className={`rounded-2xl border bg-white p-3 shadow-sm border-l-[5px] ${lue(n) ? "border-slate-200 border-l-slate-300" : "border-ls-orange-200 border-l-ls-orange-500"}`}>
                    <div className="flex items-start gap-3">
                      <span className={`relative w-10 h-10 rounded-2xl bg-gradient-to-br ${TEINTES[n.module] || "from-slate-500 to-slate-400"} text-white flex items-center justify-center shrink-0 shadow-sm`}>
                        <Ic className="w-5 h-5" />
                        {!lue(n) && <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-ls-orange-500 border-2 border-white" />}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${COULEURS[n.module] || "bg-slate-100"}`}>{MODULES[n.module] || LIBELLES_AUTRES[n.module] || n.module || "—"}</span>
                          <span className="text-[11px] text-slate-400 flex items-center gap-1"><Clock className="w-3 h-3" />{quand(n.at)}</span>
                        </div>
                        <button type="button" onClick={() => ouvrirNotif(n)} className="block w-full text-left">
                          <span className="block font-black text-sm text-slate-900 mt-0.5 mot-entier">{n.titre}</span>
                          <span className="block text-xs text-slate-600 mot-entier">{n.corps}</span>
                        </button>
                        <div className="flex items-center gap-2 flex-wrap mt-2">
                          {n.url && n.url !== "/" && <button type="button" onClick={() => ouvrirNotif(n)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-ls-blue-50 text-ls-blue-700 text-[11px] font-bold"><ExternalLink className="w-3 h-3" /> Ouvrir</button>}
                          {(n.uids || []).includes(session.uid) && (
                            <button type="button" disabled={envoi || lue(n)} onClick={() => prendre([n.id])} aria-pressed={lue(n)}
                              className={`inline-flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-xl border-2 text-[12px] font-bold ${lue(n) ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-ls-orange-300 bg-white text-slate-800 shadow-sm"}`}>
                              <span className={`w-5 h-5 rounded-md border-2 flex items-center justify-center ${lue(n) ? "bg-emerald-600 border-emerald-600 text-white" : "border-slate-400 bg-white"}`}>{lue(n) && <Check className="w-3.5 h-3.5" />}</span>
                              {lue(n) ? `Lu le ${quand(n.lus[session.uid])}` : "J'ai lu"}
                            </button>
                          )}
                          {!lue(n) && (n.uids || []).includes(session.uid) && maintenant - n.at > DELAI_LECTURE_H * 3600e3 && n.module !== "lecture" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-50 text-red-700 text-[11px] font-bold"><Clock className="w-3 h-3" /> Plus de {DELAI_LECTURE_H} h : la Direction est informée</span>
                          )}
                        </div>
                      </div>
                    </div>
                    {toutes && (
                      <button onClick={() => setOuverte(ouverte === n.id ? null : n.id)} className="mt-2 w-full text-left rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 space-y-1.5">
                        <span className="flex items-center justify-between gap-2 text-[11px] font-bold text-ls-blue-700">
                          <span>{dest.length ? `${vus.length} / ${dest.length} destinataire(s) ont coché « J'ai lu »` : "Envoyée aux téléphones abonnés"}{retardDe(n).length > 0 && <span className="text-red-700"> · {retardDe(n).length} pas lu au bout de {DELAI_LECTURE_H} h</span>}</span>
                          {ouverte === n.id ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
                        </span>
                        {dest.length > 0 && <span className="block h-1.5 rounded-full bg-slate-200 overflow-hidden"><span className="block h-full rounded-full bg-emerald-500" style={{ width: `${Math.round((vus.length / dest.length) * 100)}%` }} /></span>}
                      </button>
                    )}
                    {toutes && (ouverte === n.id || filtre === "retard") && dest.length > 0 && (
                      <div className="mt-1 grid sm:grid-cols-2 gap-1">
                        {dest.map((u) => (
                          <div key={u} className={`text-[11px] px-2 py-1.5 rounded-xl flex items-center gap-2 ${n.lus?.[u] ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
                            <span className={`w-6 h-6 rounded-full text-[9px] font-black flex items-center justify-center shrink-0 text-white ${n.lus?.[u] ? "bg-emerald-600" : "bg-amber-500"}`}>{initiales(noms.get(u) || "Compte")}</span>
                            <span className="min-w-0"><b className="block leading-tight mot-entier">{noms.get(u) || "Compte"}</b>{n.lus?.[u] ? `lu le ${quand(n.lus[u])}` : (maintenant - n.at > DELAI_LECTURE_H * 3600e3 && n.module !== "lecture") ? `pas lu depuis plus de ${DELAI_LECTURE_H} h` : "pas encore"}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        <p className="text-[11px] text-slate-500">Toutes les notifications envoyées depuis le 21/10/2026 sont conservées ici, même sur un téléphone où les notifications ne sont pas activées.</p>
      </div>
    </div>,
    document.body
  );
}

/** Sonnerie quand l'application est ouverte (v504) : activer / couper, et essayer le son */
function ReglageSon() {
  const [oui, setOui] = useState(sonActive());
  const basculer = () => { const v = !oui; changerSon(v); setOui(v); if (v) jouerSon(false); };
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3 space-y-2">
      <div className="flex items-center gap-3">
        <span className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${oui ? "bg-emerald-50 text-emerald-600" : "bg-slate-100 text-slate-400"}`}>
          {oui ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
        </span>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-black text-[#0B1E45]">Son des notifications</div>
          <div className="text-xs text-slate-500">{oui ? "Une sonnerie quand une notification arrive, application ouverte." : "Pas de sonnerie quand l'application est ouverte."}</div>
        </div>
        <button onClick={basculer} aria-label={oui ? "Couper le son" : "Activer le son"}
          className={`relative w-14 h-8 rounded-full transition-colors shrink-0 ${oui ? "bg-emerald-500" : "bg-slate-300"}`}>
          <span className={`absolute top-1 w-6 h-6 rounded-full bg-white shadow transition-all ${oui ? "left-7" : "left-1"}`} />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => jouerSon(false)} className="py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-ls-blue-700">Tester le son</button>
        <button onClick={() => jouerSon(true)} className="py-2 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700">Tester le son urgent</button>
      </div>
      <p className="text-[11px] text-slate-500">Application fermée : le son dépend du réglage des notifications du téléphone.</p>
    </div>
  );
}
