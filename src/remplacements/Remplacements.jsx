// =============================================================
// Remplacements (Mme SOULAMA, 15/12/2026) : désigner un remplaçant de la même famille de métier (les moins sollicités
// d'abord), avec la date de début ; la demande de transport du remplaçant est créée « à compléter » (montant, n° Wave)
// dans la Caisse. Bouton « Remplacer » sur toute personne (Pointage), personnes à remplacer (fin de rotation, panne qui a
// bloqué la journée), liste des remplacements. Logique : functions/shared/remplacements.js ; serveur : remplacements.js.
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { UserPlus, UserMinus, Users, CalendarDays, Truck, AlertTriangle, Wallet, X, Inbox, RefreshCw, Star, Clock, Coffee, MapPin, CheckCircle2 } from "lucide-react";
import { appeler, suivreUtilisateurs, suivreSitesAjoutes, messageErreur } from "../session";
import { tousLesSites } from "../../functions/shared/sites.js";
import { MOTIFS_REMPLACEMENT, AUTRE_MOTIF_R, STATUTS_REMPLACEMENT, libelleMotifR, ligneTransport } from "../../functions/shared/remplacements.js";
import { Fenetre, Champ, Carte, classeChamp } from "../caisse/ui.jsx";
import { ChargementZone } from "../habillage";
import Select from "../Select";
import { demanderTexte } from "../Dialogues";
import { suivreConfigCaisse, suivrePersonnel } from "../caisse/caisse-service";
import NouvelleDemande from "../caisse/NouvelleDemande";

const jourFr = (d) => String(d || "").split("-").reverse().join("/");
const aujourdhui = () => new Date().toISOString().slice(0, 10);
const nb = (n) => String(n).replace(".", ",");
const SANS = "__sans_remplacant__";
/** Libellé d'un remplaçant dans la liste : nom, puis rang, jours travaillés, repos, poste */
const libelleCandidat = (c) => `${c.nom} — n°${c.rang} · ${nb(c.joursTravailles)} j travaillés${c.enRepos ? ` · ${c.joursRepos} j de repos` : ""}${c.auTravailAujourdhui ? ` · au travail${c.siteAujourdhui ? ` à ${c.siteAujourdhui}` : ""}` : ""}${c.poste ? ` · ${c.poste}` : ""}`;

/** Fenêtre « Remplacer » : candidats de la même famille, date de début, motif ; puis transport à compléter */
export function FenetreRemplacer({ personne, motif: motifDefaut = "", origine = "bouton", origineRef = "", onClose, onToast, onFait }) {
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState("");
  const [sitesAjoutes, setSitesAjoutes] = useState([]);
  useEffect(() => suivreSitesAjoutes(setSitesAjoutes), []);
  const [v, setV] = useState({ remplacant: "", site: personne?.site || "", dateDebut: aujourdhui(), motif: motifDefaut, precision: "" });
  const set = (k, x) => setV((y) => ({ ...y, [k]: x }));
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => {
    appeler("candidatsRemplacement", { nom: personne?.nom }).then((r) => {
      setDonnees(r);
      if (!v.site && r?.personne?.site) set("site", r.personne.site);
    }).catch((e) => setErreur(messageErreur(e)));
  }, [personne?.nom]); // eslint-disable-line react-hooks/exhaustive-deps
  const sites = tousLesSites(sitesAjoutes);
  const sans = v.remplacant === SANS;
  const dispos = (donnees?.candidats || []).filter((c) => c.disponible !== false);
  const occupes = (donnees?.candidats || []).filter((c) => c.disponible === false);
  const choisi = !sans && (donnees?.candidats || []).find((c) => c.nom === v.remplacant);
  const pret = v.remplacant && v.site && v.dateDebut && v.motif && (v.motif !== AUTRE_MOTIF_R || v.precision.trim().length >= 4);
  const envoyer = async () => {
    setEnvoi(true);
    try {
      const donneesEnvoi = sans ? { ...v, remplacant: "", sansRemplacant: true } : v;
      const r = await appeler("designerRemplacant", { remplace: personne.nom, ...donneesEnvoi, origine, origineRef });
      onToast?.(sans ? `${personne.nom} : pas de remplaçant (enregistré)` : `${v.remplacant} désigné(e) : demande de transport à compléter`);
      onFait?.({ id: r.id, remplace: personne.nom, ...donneesEnvoi, ligne: r.ligne });
    } catch (e) { onToast?.(messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  return (
    <Fenetre titre={`Remplacer ${personne?.nom || ""}`} sous={donnees?.libelleFamille ? `Remplaçant : ${donnees.libelleFamille.toLowerCase()} uniquement` : ""} Icone={UserPlus} onClose={onClose}>
      {erreur ? <p className="rounded-xl bg-red-50 border-2 border-red-200 px-3 py-2 text-sm font-bold text-red-800">{erreur}</p>
        : !donnees ? <ChargementZone texte="Recherche des remplaçants…" /> : (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-[#0B1E45]">Remplaçant <span className="text-red-600">*</span> <span className="font-normal text-slate-500">· disponibles d'abord, les moins sollicités en tête (30 derniers jours)</span></span>
            <Select value={v.remplacant} onChange={(e) => set("remplacant", e.target.value)} recherche titre="Remplaçant" aria-label="Remplaçant" className={classeChamp}>
              <option value="">Choisir le remplaçant…</option>
              <optgroup label="Aucun remplacement"><option value={SANS}>Pas de remplaçant — la personne part sans être remplacée</option></optgroup>
              {dispos.length > 0 && <optgroup label={`Disponibles (${dispos.length}) · les moins sollicités d'abord`}>{dispos.map((c) => <option key={c.nom} value={c.nom}>{libelleCandidat(c)}</option>)}</optgroup>}
              {occupes.length > 0 && <optgroup label={`Déjà au travail aujourd'hui (${occupes.length})`}>{occupes.map((c) => <option key={c.nom} value={c.nom}>{libelleCandidat(c)}</option>)}</optgroup>}
            </Select>
            {!donnees.candidats.length && <p className="text-[11px] text-slate-500 flex items-center gap-1.5"><Inbox className="w-3.5 h-3.5" />Personne d'autre dans ce métier : choisissez « Pas de remplaçant » si besoin.</p>}
            {choisi && (
              <div className="rounded-2xl border-2 border-ls-orange-300 bg-ls-orange-50 px-3 py-2 flex items-center gap-2.5">
                <span className={`w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-black text-white shrink-0 ${choisi.rang === 1 ? "bg-emerald-600" : "bg-ls-blue-600"}`}>{choisi.rang === 1 ? <Star className="w-4 h-4" /> : choisi.rang}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-black text-[#0B1E45] mot-entier">{choisi.nom}</span>
                  <span className="block text-[11px] text-slate-600 mot-entier">{[choisi.poste, choisi.site].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="flex flex-col items-end gap-0.5 shrink-0">
                  <span className="px-2 py-0.5 rounded-full bg-white text-[10.5px] font-bold text-slate-700 inline-flex items-center gap-1"><Clock className="w-3 h-3" />{nb(choisi.joursTravailles)} j travaillés</span>
                  {choisi.enRepos && <span className="px-2 py-0.5 rounded-full bg-teal-50 text-[10.5px] font-bold text-teal-800 inline-flex items-center gap-1"><Coffee className="w-3 h-3" />{choisi.joursRepos} j de repos</span>}
                  {choisi.auTravailAujourdhui && <span className="px-2 py-0.5 rounded-full bg-amber-50 text-[10.5px] font-bold text-amber-800 inline-flex items-center gap-1"><MapPin className="w-3 h-3" />au travail{choisi.siteAujourdhui ? ` à ${choisi.siteAujourdhui}` : ""}</span>}
                </span>
              </div>
            )}
            {sans && <p className="rounded-xl bg-slate-50 border-2 border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-700 flex gap-1.5"><UserMinus className="w-3.5 h-3.5 shrink-0 mt-px" />{personne?.nom} part sans être remplacé(e) : aucune demande de transport ; le site, la RH et le coordinateur sont prévenus.</p>}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Champ label={sans ? "Site concerné" : "Site où il / elle travaillera"} requis>
              <Select value={v.site} onChange={(e) => set("site", e.target.value)} className={classeChamp}>
                <option value="">Choisir…</option>{sites.map((s) => <option key={s} value={s}>{s}</option>)}
              </Select>
            </Champ>
            <Champ label={sans ? "Part le" : "Commence le"} requis>
              <input type="date" min={aujourdhui()} value={v.dateDebut} onChange={(e) => set("dateDebut", e.target.value)} className={classeChamp} />
            </Champ>
          </div>
          <Champ label="Motif du remplacement" requis>
            <Select value={v.motif} onChange={(e) => set("motif", e.target.value)} className={classeChamp}>
              <option value="">Choisir…</option>{MOTIFS_REMPLACEMENT.map((m) => <option key={m} value={m}>{m}</option>)}
            </Select>
          </Champ>
          {v.motif === AUTRE_MOTIF_R && <Champ label="Précisez" requis><input value={v.precision} onChange={(e) => set("precision", e.target.value)} className={classeChamp} /></Champ>}
          {!sans && <p className="rounded-xl bg-ls-blue-50 border border-ls-blue-200 px-3 py-2 text-[11px] text-ls-blue-900 flex gap-1.5"><Wallet className="w-3.5 h-3.5 shrink-0 mt-px" />La demande de paiement du transport du remplaçant sera créée à compléter (montant et n° Wave), puis envoyée à la Caisse.</p>}
          <button type="button" disabled={!pret || envoi} onClick={envoyer}
            className="w-full py-3 rounded-2xl text-sm font-black text-white bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 disabled:from-slate-300 disabled:to-slate-300 inline-flex items-center justify-center gap-2">
            {sans ? <UserMinus className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}{envoi ? "Enregistrement…" : sans ? "Enregistrer : pas de remplaçant" : "Désigner le remplaçant"}
          </button>
        </div>
      )}
    </Fenetre>
  );
}

/** Demande de transport du remplaçant, préremplie dans le formulaire de la Caisse (à compléter : montant, n° Wave) */
export function TransportRemplacement({ remplacement: r, session, onToast, onFini }) {
  const [configBase, setConfigBase] = useState(null);
  const [sitesAjoutes, setSitesAjoutes] = useState([]);
  const [utilisateurs, setUtilisateurs] = useState([]);
  const [personnel, setPersonnel] = useState(undefined);
  useEffect(() => suivreConfigCaisse(setConfigBase), []);
  useEffect(() => suivreSitesAjoutes(setSitesAjoutes), []);
  useEffect(() => suivreUtilisateurs(setUtilisateurs), []);
  useEffect(() => suivrePersonnel(setPersonnel), []);
  const config = useMemo(() => configBase && { ...configBase, sites: tousLesSites(sitesAjoutes) }, [configBase, sitesAjoutes]);
  const personnes = useMemo(() => (personnel?.personnel || []).map((p) => ({ nom: p.nom, categorie: p.categorie || "AUTRES", poste: p.poste || "", site: p.site || "", ...(p.telephone ? { telephone: p.telephone } : {}) })), [personnel]);
  if (!session.roleCaisse && !session.support) return <Carte titre="Demande de transport"><p className="text-sm text-slate-700">Votre compte n'a pas de rôle dans la Caisse : demandez à la Direction de vous l'attribuer, ou à un collègue de compléter la demande.</p></Carte>;
  if (!config || personnel === undefined) return <ChargementZone />;
  const utilisateur = { uid: session.uid, nom: session.nom, roles: session.roleCaisse ? [session.roleCaisse] : [], support: !!session.support };
  const initial = {
    ref: r.id,
    valeurs: { type: "transport", sites: [r.site], objet: `Transport de ${r.remplacant}, remplaçant de ${r.remplace} à ${r.site} (début le ${jourFr(r.dateDebut)})`,
      groupeActif: true, groupe: [r.ligne || ligneTransport(r)] },
  };
  return (
    <NouvelleDemande config={config} utilisateur={utilisateur} utilisateurs={utilisateurs} personnes={personnes} toutes={[]} onToast={onToast} online={navigator.onLine}
      initial={initial} libelleRetour="Remplacements" onAnnuler={() => onFini?.(false)}
      onEnvoyee={async (id) => {
        try { await appeler("lierTransportRemplacement", { id: r.id, demandeId: id }); onToast?.("Demande de transport envoyée à la Caisse"); }
        catch (e) { onToast?.(messageErreur(e), "err"); }
        onFini?.(true);
      }} />
  );
}

/** Écran « Remplacements » : personnes à remplacer, remplacements en cours, nouveau remplacement */
export default function Remplacements({ session, onToast }) {
  const [donnees, setDonnees] = useState(null);
  const [personnel, setPersonnel] = useState(undefined);
  useEffect(() => suivrePersonnel(setPersonnel), []);
  const [choix, setChoix] = useState("");
  const [fenetre, setFenetre] = useState(null);
  const [transport, setTransport] = useState(null);
  const charger = () => appeler("listerRemplacements", {}).then(setDonnees).catch((e) => { onToast?.(messageErreur(e), "err"); setDonnees({ remplacements: [], aRemplacer: [] }); });
  useEffect(() => { charger(); }, []);
  const noms = useMemo(() => (personnel?.personnel || []).map((p) => p.nom).sort((a, b) => a.localeCompare(b)), [personnel]);
  if (transport) return <TransportRemplacement remplacement={transport} session={session} onToast={onToast} onFini={() => { setTransport(null); charger(); }} />;
  if (!donnees) return <ChargementZone texte="Chargement des remplacements…" />;
  if (donnees.peut === false) return <Carte titre="Remplacements"><p className="text-sm text-slate-700">Réservé aux superviseurs, au coordinateur, à la RH et à la Direction.</p></Carte>;
  const annuler = async (r) => {
    const motif = await demanderTexte(r.sansRemplacant ? `Pourquoi annuler « pas de remplaçant » pour ${r.remplace} ?` : `Pourquoi annuler le remplacement de ${r.remplace} par ${r.remplacant} ?`, { titre: "Annuler le remplacement", ok: "Annuler le remplacement", min: 4 });
    if (!motif) return;
    try { await appeler("annulerRemplacement", { id: r.id, motif }); onToast?.("Remplacement annulé"); charger(); } catch (e) { onToast?.(messageErreur(e), "err"); }
  };
  return (
    <div className="space-y-3">
      <Carte titre="Nouveau remplacement" Icone={UserPlus}>
        <p className="text-xs text-slate-600 mb-2">Un superviseur ne remplace qu'un superviseur, un chauffeur qu'un chauffeur, un opérateur qu'un opérateur, un mécanicien qu'un mécanicien… Les disponibles qui ont le moins travaillé sont proposés en premier ; « Pas de remplaçant » est possible.</p>
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="flex-1"><Select value={choix} onChange={(e) => setChoix(e.target.value)} recherche aria-label="Personne à remplacer" className={classeChamp}>
            <option value="">Personne à remplacer…</option>{noms.map((n) => <option key={n} value={n}>{n}</option>)}
          </Select></div>
          <button type="button" disabled={!choix} onClick={() => setFenetre({ personne: { nom: choix } })} className="px-4 py-2.5 rounded-xl text-sm font-black text-white bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 disabled:from-slate-300 disabled:to-slate-300 inline-flex items-center justify-center gap-1.5"><UserPlus className="w-4 h-4" />Remplacer</button>
        </div>
      </Carte>
      <Carte titre={`Personnes à remplacer (${donnees.aRemplacer.length})`} Icone={AlertTriangle}>
        {!donnees.aRemplacer.length ? <div className="rounded-2xl border-2 border-dashed border-slate-200 p-3 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox className="w-4 h-4" />Personne à remplacer pour l'instant.</div> : (
          <ul className="space-y-2">
            {donnees.aRemplacer.map((a) => (
              <li key={`${a.origineRef}-${a.nom}`} className={`rounded-2xl border border-slate-200 border-l-4 ${a.origine === "panne" ? "border-l-red-500" : "border-l-amber-400"} bg-white p-2.5 flex items-center gap-2`}>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-black text-[#0B1E45] mot-entier">{a.nom}</span>
                  <span className="block text-[11px] text-slate-600 mot-entier">{a.site} · {a.detail}</span>
                </span>
                <button type="button" onClick={() => setFenetre({ personne: { nom: a.nom, site: a.site }, motif: a.motif, origine: a.origine, origineRef: a.origineRef })} className="px-3 py-2 rounded-xl text-xs font-black text-white bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 inline-flex items-center gap-1.5 shrink-0"><UserPlus className="w-3.5 h-3.5" />Remplacer</button>
              </li>
            ))}
          </ul>
        )}
      </Carte>
      <Carte titre={`Remplacements (45 derniers jours)`} Icone={Users}>
        <div className="flex justify-end mb-2"><button type="button" onClick={charger} className="px-3 py-1.5 rounded-full bg-slate-100 text-xs font-bold text-slate-700 inline-flex items-center gap-1"><RefreshCw className="w-3.5 h-3.5" />Actualiser</button></div>
        {!donnees.remplacements.length ? <div className="rounded-2xl border-2 border-dashed border-slate-200 p-3 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox className="w-4 h-4" />Aucun remplacement.</div> : (
          <ul className="space-y-2">
            {donnees.remplacements.map((r) => {
              const st = STATUTS_REMPLACEMENT[r.statut] || {};
              return (
                <li key={r.id} className={`rounded-2xl border border-slate-200 bg-white p-2.5 space-y-1.5 ${r.statut === "annule" ? "opacity-60" : ""}`}>
                  <div className="flex items-start gap-2">
                    <span className="flex-1 min-w-0 text-sm text-[#0B1E45] mot-entier">{r.sansRemplacant ? <><b>{r.remplace}</b> : pas de remplaçant</> : <><b>{r.remplacant}</b> remplace <b>{r.remplace}</b></>}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold text-white shrink-0" style={{ backgroundColor: st.couleur }}>{st.libelle}</span>
                  </div>
                  <div className="text-[11px] text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
                    <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3" />{r.site}</span>
                    <span className="inline-flex items-center gap-1"><CalendarDays className="w-3 h-3" />{r.sansRemplacant ? "part le" : "à partir du"} {jourFr(r.dateDebut)}</span>
                    <span>{libelleMotifR(r)}</span>
                    <span>par {r.par?.nom}</span>
                  </div>
                  {r.transport && <div className="text-[11px] font-bold text-ls-blue-800 inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" />Transport : demande {r.transport.num}</div>}
                  {r.statut !== "annule" && (
                    <div className="flex flex-wrap gap-2 justify-end">
                      <button type="button" onClick={() => annuler(r)} className="px-3 py-1.5 rounded-xl text-xs font-bold text-red-700 bg-white border-2 border-red-200 inline-flex items-center gap-1"><X className="w-3.5 h-3.5" />Annuler</button>
                      {r.statut === "transport_a_completer" && <button type="button" onClick={() => setTransport(r)} className="px-3 py-1.5 rounded-xl text-xs font-black text-white bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 inline-flex items-center gap-1"><Truck className="w-3.5 h-3.5" />Compléter la demande de transport</button>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Carte>
      {fenetre && <FenetreRemplacer {...fenetre} onClose={() => setFenetre(null)} onToast={onToast}
        onFait={(r) => { setFenetre(null); if (r.sansRemplacant) charger(); else setTransport(r); }} />}
    </div>
  );
}
