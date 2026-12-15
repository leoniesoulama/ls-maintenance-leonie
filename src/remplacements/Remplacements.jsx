// =============================================================
// Remplacements (Mme SOULAMA, 15/12/2026) : désigner un remplaçant de la même famille de métier (les moins sollicités
// d'abord), avec la date de début ; la demande de transport du remplaçant est créée « à compléter » (montant, n° Wave)
// dans la Caisse. Bouton « Remplacer » sur toute personne (Pointage), personnes à remplacer (fin de rotation, panne qui a
// bloqué la journée), liste des remplacements. Logique : functions/shared/remplacements.js ; serveur : remplacements.js.
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { UserPlus, Users, CalendarDays, Truck, AlertTriangle, Wallet, X, Inbox, RefreshCw, Star, Clock, Coffee, MapPin, CheckCircle2 } from "lucide-react";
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
  const pret = v.remplacant && v.site && v.dateDebut && v.motif && (v.motif !== AUTRE_MOTIF_R || v.precision.trim().length >= 4);
  const envoyer = async () => {
    setEnvoi(true);
    try {
      const r = await appeler("designerRemplacant", { remplace: personne.nom, ...v, origine, origineRef });
      onToast?.(`${v.remplacant} désigné(e) : demande de transport à compléter`);
      onFait?.({ id: r.id, remplace: personne.nom, ...v, ligne: r.ligne });
    } catch (e) { onToast?.(messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  return (
    <Fenetre titre={`Remplacer ${personne?.nom || ""}`} sous={donnees?.libelleFamille ? `Remplaçant : ${donnees.libelleFamille.toLowerCase()} uniquement` : ""} Icone={UserPlus} onClose={onClose}>
      {erreur ? <p className="rounded-xl bg-red-50 border-2 border-red-200 px-3 py-2 text-sm font-bold text-red-800">{erreur}</p>
        : !donnees ? <ChargementZone texte="Recherche des remplaçants…" /> : (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-[#0B1E45]">Remplaçant <span className="text-red-600">*</span> <span className="font-normal text-slate-500">· les moins sollicités d'abord (30 derniers jours)</span></span>
            {!donnees.candidats.length ? (
              <div className="rounded-2xl border-2 border-dashed border-slate-200 p-3 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox className="w-4 h-4" />Personne d'autre dans ce métier.</div>
            ) : (
              <ul className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
                {donnees.candidats.map((c, i) => (
                  <li key={c.nom}>
                    <button type="button" onClick={() => set("remplacant", c.nom)}
                      className={`w-full text-left rounded-2xl border-2 px-3 py-2 flex items-center gap-2.5 ${v.remplacant === c.nom ? "border-ls-orange-500 bg-ls-orange-50" : "border-slate-200 bg-white hover:border-ls-blue-200"}`}>
                      <span className={`w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-black text-white shrink-0 ${i === 0 ? "bg-emerald-600" : "bg-ls-blue-600"}`}>{i === 0 ? <Star className="w-4 h-4" /> : i + 1}</span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-black text-[#0B1E45] mot-entier">{c.nom}</span>
                        <span className="block text-[11px] text-slate-600 mot-entier">{[c.poste, c.site].filter(Boolean).join(" · ")}</span>
                      </span>
                      <span className="flex flex-col items-end gap-0.5 shrink-0">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10.5px] font-bold text-slate-700 inline-flex items-center gap-1"><Clock className="w-3 h-3" />{nb(c.joursTravailles)} j travaillés</span>
                        {c.enRepos && <span className="px-2 py-0.5 rounded-full bg-teal-50 text-[10.5px] font-bold text-teal-800 inline-flex items-center gap-1"><Coffee className="w-3 h-3" />{c.joursRepos} j de repos</span>}
                        {c.auTravailAujourdhui && <span className="px-2 py-0.5 rounded-full bg-amber-50 text-[10.5px] font-bold text-amber-800 inline-flex items-center gap-1"><MapPin className="w-3 h-3" />au travail{c.siteAujourdhui ? ` à ${c.siteAujourdhui}` : ""}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Champ label="Site où il / elle travaillera" requis>
              <Select value={v.site} onChange={(e) => set("site", e.target.value)} className={classeChamp}>
                <option value="">Choisir…</option>{sites.map((s) => <option key={s} value={s}>{s}</option>)}
              </Select>
            </Champ>
            <Champ label="Commence le" requis>
              <input type="date" min={aujourdhui()} value={v.dateDebut} onChange={(e) => set("dateDebut", e.target.value)} className={classeChamp} />
            </Champ>
          </div>
          <Champ label="Motif du remplacement" requis>
            <Select value={v.motif} onChange={(e) => set("motif", e.target.value)} className={classeChamp}>
              <option value="">Choisir…</option>{MOTIFS_REMPLACEMENT.map((m) => <option key={m} value={m}>{m}</option>)}
            </Select>
          </Champ>
          {v.motif === AUTRE_MOTIF_R && <Champ label="Précisez" requis><input value={v.precision} onChange={(e) => set("precision", e.target.value)} className={classeChamp} /></Champ>}
          <p className="rounded-xl bg-ls-blue-50 border border-ls-blue-200 px-3 py-2 text-[11px] text-ls-blue-900 flex gap-1.5"><Wallet className="w-3.5 h-3.5 shrink-0 mt-px" />La demande de paiement du transport du remplaçant sera créée à compléter (montant et n° Wave), puis envoyée à la Caisse.</p>
          <button type="button" disabled={!pret || envoi} onClick={envoyer}
            className="w-full py-3 rounded-2xl text-sm font-black text-white bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 disabled:from-slate-300 disabled:to-slate-300 inline-flex items-center justify-center gap-2">
            <UserPlus className="w-4 h-4" />{envoi ? "Enregistrement…" : "Désigner le remplaçant"}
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
    const motif = await demanderTexte(`Pourquoi annuler le remplacement de ${r.remplace} par ${r.remplacant} ?`, { titre: "Annuler le remplacement", ok: "Annuler le remplacement", min: 4 });
    if (!motif) return;
    try { await appeler("annulerRemplacement", { id: r.id, motif }); onToast?.("Remplacement annulé"); charger(); } catch (e) { onToast?.(messageErreur(e), "err"); }
  };
  return (
    <div className="space-y-3">
      <Carte titre="Nouveau remplacement" Icone={UserPlus}>
        <p className="text-xs text-slate-600 mb-2">Un superviseur ne remplace qu'un superviseur, un chauffeur qu'un chauffeur, un opérateur qu'un opérateur, un mécanicien qu'un mécanicien… Les moins sollicités sont proposés en premier.</p>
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
                    <span className="flex-1 min-w-0 text-sm text-[#0B1E45] mot-entier"><b>{r.remplacant}</b> remplace <b>{r.remplace}</b></span>
                    <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold text-white shrink-0" style={{ backgroundColor: st.couleur }}>{st.libelle}</span>
                  </div>
                  <div className="text-[11px] text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
                    <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3" />{r.site}</span>
                    <span className="inline-flex items-center gap-1"><CalendarDays className="w-3 h-3" />à partir du {jourFr(r.dateDebut)}</span>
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
        onFait={(r) => { setFenetre(null); setTransport(r); }} />}
    </div>
  );
}
