// =============================================================
// Suivi des pièces (Mme SOULAMA, 20/12/2026) : achat par le coursier, dépôt à la gare, arrivée sur le site,
// remise à une personne du site, pose (photos de la pièce abîmée et de la pièce posée). Serveur : functions/suivi-pieces.js.
// Module à part (tout compte) et onglet « Pièces » du module Coursiers.
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import {
  Package, ShoppingCart, Bus, MapPin, Wrench, AlertTriangle, CheckCircle2, Inbox, RefreshCw, Camera, Truck, User, Clock, Hand, Send, Wallet, Image as ImageIcon, PackageCheck,
} from "lucide-react";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { storage } from "../firebase";
import { appeler, messageErreur, suivreUtilisateurs, suivreSitesAjoutes } from "../session";
import { compresserImage, suivreConfigCaisse, suivrePersonnel } from "../caisse/caisse-service";
import NouvelleDemande from "../caisse/NouvelleDemande";
import { Fenetre, Carte, Champ, classeChamp, FriseCompacte, TuileEtat } from "../caisse/ui.jsx";
import { EnTeteModule, EnTetePage, ChargementZone, BoutonRetour } from "../habillage";
import { ChoixBoutons, Recherche, GrilleOnglets } from "../hse/habillageHse.jsx";
import BoutonsPhoto from "../pointage/BoutonsPhoto";
import Select from "../Select";
import { consommerLien } from "../lienEntrant";
import { tousLesSites } from "../../functions/shared/sites.js";
import {
  STATUTS_SUIVI, ETATS_ARRIVEE, RAISONS_NON_POSE, DEVENIR_ANCIENNE, ETAPES_FRISE, DELAI_ARRIVEE_JOURS, libelleSuivi, aPoser, resteAAttendre, resteAPoser, dernierEnvoi,
} from "../../functions/shared/maintenance/suivi-pieces.js";
import { bloquerSiVoirComme } from "../voirComme";

const jjmm = (ms) => (ms ? new Date(ms).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const sansAccents = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Photo réduite sur le téléphone : photos/suivi/… */
async function envoyerPhoto(fichier, galerie) {
  const blob = await compresserImage(fichier);
  const path = `photos/suivi/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const r = ref(storage, path);
  bloquerSiVoirComme(); await uploadBytes(r, blob, { contentType: "image/jpeg" });
  return { path, url: await getDownloadURL(r), galerie: !!galerie };
}
/** Choix de photo envoyée tout de suite (état d'envoi affiché) */
function ChampPhoto({ label, valeur, onChange, requis = false }) {
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  return (
    <Champ label={label} requis={requis} Icone={Camera}>
      <BoutonsPhoto photo={!!valeur} galerie={valeur?.galerie} avis={null} onChoix={async (f, gal) => {
        if (!f) return;
        setEnvoi(true); setErreur("");
        try { onChange(await envoyerPhoto(f, gal)); } catch { setErreur("La photo n'a pas pu être envoyée : vérifiez le réseau et réessayez."); }
        setEnvoi(false);
      }} />
      {envoi && <p className="text-xs text-ls-blue-700 font-bold mt-1">Envoi de la photo…</p>}
      {erreur && <p className="text-xs text-red-700 font-bold mt-1">{erreur}</p>}
      {valeur && !envoi && <img src={valeur.url} alt="" className="mt-2 h-24 rounded-xl border border-slate-200 object-cover" />}
    </Champ>
  );
}

/** Frise : Achetée → Envoyée → Arrivée → Reçue → Posée */
function etapesFrise(s) {
  const n = STATUTS_SUIVI[s.statut]?.etape ?? 0;
  const faits = [!!s.achat, (s.envois || []).length > 0 || s.achat?.mode === "sur_place", (s.arrivees || []).length > 0, !!s.remise?.confirmeLe || (s.poses || []).length > 0, ["posee", "en_stock"].includes(s.statut)];
  return ETAPES_FRISE.map((t, i) => ({ titre: i === 4 && s.pourStock ? "En stock" : t, etat: s.statut === "annulee" ? "attente" : faits[i] ? "fait" : i === n || (i === faits.findIndex((x) => !x)) ? (s.statut === "probleme" && i >= 2 ? "refuse" : "encours") : "attente" }));
}
const QUOI = { prendre: "Je m'en occupe", acheter: "Achetée", sur_place: "Achetée sur place / livrée au site", deposer: "Déposée à la gare", arriver: "Pièce arrivée ?", confirmer: "J'ai bien reçu la pièce", poser: "Pièce posée ?", pas_pose: "Pas encore posée", frais: "Frais d'envoi (Caisse)" };
const A_FAIRE = { acheter: "à acheter", deposer: "à déposer à la gare", arriver: "à confirmer à l'arrivée", poser: "à poser", confirmer: "à confirmer (reçue)" };

function Pastille({ s }) {
  const st = STATUTS_SUIVI[s.statut] || {};
  return <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-black text-white whitespace-nowrap" style={{ backgroundColor: st.couleur }}>{st.nom}</span>;
}

function CarteSuivi({ s, onOuvrir }) {
  const faire = (s.actions || []).find((a) => A_FAIRE[a]);
  const env = dernierEnvoi(s);
  return (
    <button onClick={() => onOuvrir(s)} className="w-full text-left rounded-2xl border-2 bg-white shadow-sm hover:shadow-md p-3 space-y-2" style={{ borderLeftWidth: 6, borderLeftColor: STATUTS_SUIVI[s.statut]?.couleur || "#CBD5E1" }}>
      <div className="flex items-start gap-2">
        <span className="w-9 h-9 rounded-xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0"><Package className="w-5 h-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-black text-[#0B1E45] mot-entier leading-tight">{(s.lignes || []).map((l) => `${l.qte} × ${l.designation}`).join(", ")}</p>
          <p className="text-[11px] text-slate-500 leading-snug">{s.pdr} · {s.pourStock ? "Stock du site" : s.immat} · {s.site}</p>
        </div>
        <Pastille s={s} />
      </div>
      <FriseCompacte etapes={etapesFrise(s)} IconeEnCours={Clock} />
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        {env && <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 font-bold flex items-center gap-1"><Bus className="w-3 h-3" />{env.compagnie || "Transporteur"}{env.colis ? ` · colis ${env.colis}` : ""}</span>}
        {s.remise?.nom && <span className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-800 font-bold flex items-center gap-1"><User className="w-3 h-3" />Remise à {s.remise.nom}</span>}
        {s.retard && <span className="px-2 py-0.5 rounded-full bg-red-600 text-white font-black flex items-center gap-1"><AlertTriangle className="w-3 h-3" />Pas arrivée après {s.jours} jours</span>}
        {s.urgence && s.urgence !== "normale" && <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 font-black">Urgent</span>}
      </div>
      {faire && <p className="text-xs font-black text-ls-orange-700">À faire par vous : pièce {A_FAIRE[faire]}</p>}
    </button>
  );
}

// ---------------------------------------------------------------- Fenêtres d'action
function FenetreAcheter({ s, surPlace, onClose, onValider }) {
  const [note, setNote] = useState(""); const [photo, setPhoto] = useState(null);
  return (
    <Fenetre titre={surPlace ? "Achetée sur place ou livrée au site" : "Pièce achetée"} Icone={ShoppingCart} sous={libelleSuivi(s)} onClose={onClose}>
      <div className="space-y-3">
        {surPlace && <p className="text-xs text-slate-600">La pièce n'a pas besoin d'être envoyée : on vous demandera tout de suite si elle est arrivée sur le site.</p>}
        <Champ label="Où l'avez-vous achetée ? (facultatif)"><input className={classeChamp} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Boutique, quartier…" /></Champ>
        <ChampPhoto label="Photo du ticket ou de la pièce (facultatif)" valeur={photo} onChange={setPhoto} />
        <button onClick={() => onValider({ note, photo })} className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black flex items-center justify-center gap-2"><CheckCircle2 className="w-5 h-5" />Enregistrer</button>
      </div>
    </Fenetre>
  );
}
function FenetreDeposer({ s, compagnies, onClose, onValider }) {
  const [v, setV] = useState({ compagnie: "", colis: "", frais: "", destination: s.site, note: "" });
  const [photoRecu, setPhoto] = useState(null);
  const maj = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const ok = v.compagnie.trim().length >= 2 && v.colis.trim() && photoRecu;
  return (
    <Fenetre titre={(s.envois || []).length ? "Nouvel envoi" : "Déposée à la gare"} Icone={Bus} sous={libelleSuivi(s)} onClose={onClose}>
      <div className="space-y-3">
        <Champ label="Gare, compagnie ou transporteur" requis Icone={Bus}>
          <input className={classeChamp} list="suivi-compagnies" value={v.compagnie} onChange={maj("compagnie")} placeholder="Nom de la compagnie" />
          <datalist id="suivi-compagnies">{compagnies.map((c) => <option key={c} value={c} />)}</datalist>
        </Champ>
        <Champ label="N° du colis ou du ticket de dépôt" requis><input className={classeChamp} value={v.colis} onChange={maj("colis")} /></Champ>
        <Champ label="Destination" Icone={MapPin}><input className={classeChamp} value={v.destination} onChange={maj("destination")} /></Champ>
        <Champ label="Frais d'envoi payés (F, facultatif)" Icone={Wallet}><input className={classeChamp} inputMode="numeric" value={v.frais} onChange={(e) => setV({ ...v, frais: e.target.value.replace(/\D/g, "") })} /></Champ>
        <ChampPhoto label="Photo du reçu de dépôt" requis valeur={photoRecu} onChange={setPhoto} />
        <Champ label="Remarque (facultatif)"><input className={classeChamp} value={v.note} onChange={maj("note")} /></Champ>
        <button disabled={!ok} onClick={() => onValider({ ...v, photoRecu })} className="w-full py-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none"><Send className="w-5 h-5" />Enregistrer l'envoi</button>
        {!ok && <p className="text-[11px] text-slate-500 text-center">Compagnie, n° du colis et photo du reçu obligatoires.</p>}
      </div>
    </Fenetre>
  );
}
function FenetreArrivee({ s, onClose, onValider, onToast }) {
  const [etat, setEtat] = useState("bon");
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState(null);
  const attendues = (s.lignes || []).filter((l) => resteAAttendre(l) > 0);
  const [bonnes, setBonnes] = useState(() => Object.fromEntries(attendues.map((l) => [l.index, ""])));
  const [personnes, setPersonnes] = useState(null);
  const [qui, setQui] = useState("");
  useEffect(() => { appeler("personnesSitePiece", { id: s.pdr }).then((r) => setPersonnes(r.personnes || [])).catch((e) => { onToast(messageErreur(e), "err"); setPersonnes([]); }); }, []);
  const nbBonnes = etat === "bon" ? 1 : attendues.reduce((n, l) => n + (Number(bonnes[l.index]) || 0), 0);
  const choisi = (personnes || []).find((p) => p.nom === qui);
  const ok = photo && (etat === "bon" || note.trim().length >= 3) && (!nbBonnes || choisi) && (etat !== "incomplet" || nbBonnes > 0);
  return (
    <Fenetre titre="La pièce est-elle arrivée ?" Icone={PackageCheck} sous={libelleSuivi(s)} onClose={onClose}>
      <div className="space-y-3">
        <Champ label="État de la pièce à l'arrivée" requis>
          <ChoixBoutons colonnes={2} value={etat} onChange={setEtat} couleur={etat === "bon" ? "vert" : "orange"} options={Object.entries(ETATS_ARRIVEE).map(([k, l]) => [k, l])} />
        </Champ>
        {etat !== "bon" && (
          <div className="rounded-2xl border-2 border-amber-200 bg-amber-50 p-3 space-y-2">
            <p className="text-xs font-black text-amber-900">Combien de pièces sont arrivées en bon état ?</p>
            {attendues.map((l) => (
              <div key={l.index} className="flex items-center gap-2">
                <span className="flex-1 text-sm text-slate-800 mot-entier">{l.designation} <span className="text-slate-500">(attendu : {resteAAttendre(l)})</span></span>
                <input className={`${classeChamp} !w-20 text-center`} inputMode="numeric" value={bonnes[l.index]} onChange={(e) => setBonnes({ ...bonnes, [l.index]: e.target.value.replace(/\D/g, "") })} placeholder="0" />
              </div>
            ))}
            <Champ label="Ce qui ne va pas" requis><input className={classeChamp} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. carton abîmé, filtre à gasoil au lieu du filtre à huile" /></Champ>
          </div>
        )}
        <ChampPhoto label="Photo de la pièce ou du colis reçu" requis valeur={photo} onChange={setPhoto} />
        {nbBonnes > 0 && (
          <Champ label="À qui l'avez-vous remise ?" requis Icone={User}>
            {personnes === null ? <ChargementZone texte="Personnes du site…" /> : (
              <Select value={qui} onChange={(e) => setQui(e.target.value)} recherche aria-label="personne du site">
                <option value="">— Choisir la personne —</option>
                {personnes.map((p) => <option key={p.nom} value={p.nom}>{p.nom}{p.fonction ? ` — ${p.fonction}` : ""}{p.pointe ? "" : " (pas pointé aujourd'hui)"}</option>)}
              </Select>
            )}
            <p className="text-[11px] text-slate-500 mt-1">Personnes pointées ou affectées sur {s.site} aujourd'hui. Elle devra confirmer qu'elle a reçu la pièce.</p>
          </Champ>
        )}
        <button disabled={!ok} onClick={() => onValider({ etat, note, photo, lignes: attendues.map((l) => ({ index: l.index, bonne: Number(bonnes[l.index]) || 0 })), remiseA: choisi ? { nom: choisi.nom, uid: choisi.uid, fonction: choisi.fonction } : null })}
          className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none"><CheckCircle2 className="w-5 h-5" />Oui, elle est arrivée</button>
        <p className="text-[11px] text-slate-500 text-center">Pas encore arrivée ? Fermez : on vous redemandera demain. Au-delà de {DELAI_ARRIVEE_JOURS} jours, la Maintenance et la Direction sont prévenues.</p>
      </div>
    </Fenetre>
  );
}
function FenetrePoser({ s, onClose, onValider }) {
  const lignes = aPoser(s);
  const [v, setV] = useState(() => Object.fromEntries(lignes.map((l) => [l.index, { qte: String(resteAPoser(l)), remplace: null, ancienne: "", photoAncienne: null, photoNouvelle: null, compteur: "", note: "" }])));
  const maj = (i, k, x) => setV((a) => ({ ...a, [i]: { ...a[i], [k]: x } }));
  const manque = lignes.some((l) => { const x = v[l.index]; return Number(x.qte) > 0 && (x.remplace === null || (x.remplace && (!x.photoAncienne || !x.photoNouvelle || !x.ancienne))); });
  const aucune = !lignes.some((l) => Number(v[l.index].qte) > 0);
  return (
    <Fenetre titre="La pièce est-elle posée ?" Icone={Wrench} sous={libelleSuivi(s)} onClose={onClose}>
      <div className="space-y-3">
        {lignes.map((l) => {
          const x = v[l.index];
          return (
            <div key={l.index} className="rounded-2xl border-2 border-slate-200 p-3 space-y-2 border-l-4 !border-l-purple-500">
              <p className="text-sm font-black text-[#0B1E45] mot-entier">{l.designation}</p>
              <Champ label={`Quantité posée (sur ${resteAPoser(l)} reçue(s))`}><input className={classeChamp} inputMode="numeric" value={x.qte} onChange={(e) => maj(l.index, "qte", e.target.value.replace(/\D/g, ""))} /></Champ>
              {Number(x.qte) > 0 && <>
                <Champ label="Remplace-t-elle une autre pièce ?" requis>
                  <ChoixBoutons value={x.remplace === null ? "" : x.remplace ? "oui" : "non"} onChange={(r) => maj(l.index, "remplace", r === "oui")} options={[["oui", "Oui, elle remplace une pièce"], ["non", "Non, première pose"]]} colonnes={2} />
                </Champ>
                {x.remplace && <>
                  <ChampPhoto label="Photo de la pièce abîmée (remplacée)" requis valeur={x.photoAncienne} onChange={(p) => maj(l.index, "photoAncienne", p)} />
                  <ChampPhoto label="Photo de la pièce posée" requis valeur={x.photoNouvelle} onChange={(p) => maj(l.index, "photoNouvelle", p)} />
                  <Champ label="Que devient la pièce remplacée ?" requis>
                    <Select value={x.ancienne} onChange={(e) => maj(l.index, "ancienne", e.target.value)} aria-label="pièce remplacée">
                      <option value="">— Choisir —</option>
                      {Object.entries(DEVENIR_ANCIENNE).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                    </Select>
                  </Champ>
                </>}
                {x.remplace === false && <ChampPhoto label="Photo de la pièce posée (facultatif)" valeur={x.photoNouvelle} onChange={(p) => maj(l.index, "photoNouvelle", p)} />}
                <Champ label="Compteur du camion (km ou heures, facultatif)"><input className={classeChamp} inputMode="numeric" value={x.compteur} onChange={(e) => maj(l.index, "compteur", e.target.value.replace(/\D/g, ""))} /></Champ>
                <Champ label="Remarque (facultatif)"><input className={classeChamp} value={x.note} onChange={(e) => maj(l.index, "note", e.target.value)} /></Champ>
              </>}
            </div>
          );
        })}
        <button disabled={manque || aucune} onClick={() => onValider({ lignes: lignes.map((l) => ({ index: l.index, ...v[l.index], qte: Number(v[l.index].qte) || 0, compteur: v[l.index].compteur === "" ? null : Number(v[l.index].compteur) })).filter((x) => x.qte > 0) })}
          className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none"><CheckCircle2 className="w-5 h-5" />Oui, elle est posée</button>
      </div>
    </Fenetre>
  );
}
function FenetrePasPose({ s, onClose, onValider }) {
  const [raison, setRaison] = useState(""); const [note, setNote] = useState("");
  return (
    <Fenetre titre="Pas encore posée" Icone={Clock} sous={libelleSuivi(s)} onClose={onClose}>
      <div className="space-y-3">
        <Champ label="Pourquoi ?" requis><ChoixBoutons colonnes={2} value={raison} onChange={setRaison} couleur="orange" options={Object.entries(RAISONS_NON_POSE)} /></Champ>
        <Champ label={raison === "autre" ? "Précisez" : "Remarque (facultatif)"} requis={raison === "autre"}><input className={classeChamp} value={note} onChange={(e) => setNote(e.target.value)} /></Champ>
        <button disabled={!raison || (raison === "autre" && note.trim().length < 3)} onClick={() => onValider({ raison, note })} className="w-full py-3 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">Enregistrer</button>
        <p className="text-[11px] text-slate-500 text-center">La question reviendra demain.</p>
      </div>
    </Fenetre>
  );
}

/** Frais d'envoi : demande de la Caisse préremplie, rattachée à la pièce */
function FraisEnvoi({ s, session, onToast, onFini }) {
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
  if (!session.roleCaisse && !session.support) return <Carte titre="Frais d'envoi"><p className="text-sm text-slate-700">Votre compte n'a pas de rôle dans la Caisse : demandez à la Direction de vous l'attribuer.</p></Carte>;
  if (!config || personnel === undefined) return <ChargementZone />;
  const e = dernierEnvoi(s);
  const utilisateur = { uid: session.uid, nom: session.nom, roles: session.roleCaisse ? [session.roleCaisse] : [], support: !!session.support };
  const initial = { ref: `frais-${s.pdr}-${e?.n || 1}`, valeurs: { type: "autre", service: "Maintenance", sites: [s.site], fournisseur: e?.compagnie || "",
    objet: `Frais d'envoi à la gare de la pièce ${s.pdr} (${(s.lignes || []).map((l) => l.designation).join(", ")}) vers ${s.site}${e?.colis ? `, colis ${e.colis}` : ""}`,
    ...(s.chauffeur ? { chauffeurs: String(s.chauffeur).split(",").map((x) => x.trim()).filter(Boolean) } : {}),
    lignes: [{ lib: `Frais d'envoi ${e?.compagnie || ""} · ${s.pdr}`.trim(), mt: e?.frais || "", engin: s.pourStock ? "" : s.immat }] } };
  return (
    <NouvelleDemande config={config} utilisateur={utilisateur} utilisateurs={utilisateurs} personnes={personnes} toutes={[]} onToast={onToast} online={navigator.onLine}
      initial={initial} libelleRetour="Suivi des pièces" onAnnuler={() => onFini(false)}
      onEnvoyee={async (id) => {
        try { await appeler("agirSuiviPiece", { id: s.pdr, action: "frais", demandeId: id }); onToast("Frais d'envoi demandés à la Caisse"); }
        catch (er) { onToast(messageErreur(er), "err"); }
        onFini(true);
      }} />
  );
}

function FicheSuivi({ s, onClose, onAction }) {
  const lien = (p, t) => (p?.url ? <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-ls-blue-700 font-bold underline"><ImageIcon className="w-3.5 h-3.5" />{t}</a> : null);
  return (
    <Fenetre titre={`Pièce ${s.pdr}`} Icone={Package} sous={`${STATUTS_SUIVI[s.statut]?.nom} · ${s.pourStock ? "Stock du site" : s.immat} · ${s.site}`} onClose={onClose}>
      <div className="space-y-3">
        <FriseCompacte etapes={etapesFrise(s)} IconeEnCours={Clock} />
        {s.retard && <p className="rounded-2xl bg-red-600 text-white text-sm font-black px-3 py-2 flex items-center gap-2"><AlertTriangle className="w-5 h-5" />Pas arrivée après {s.jours} jours : vérifiez auprès de la gare.</p>}
        <div className="rounded-2xl border border-slate-200 divide-y">
          {(s.lignes || []).map((l) => (
            <div key={l.index} className="px-3 py-2 text-sm">
              <p className="font-black text-[#0B1E45] mot-entier">{l.designation}{l.ref ? <span className="text-slate-500 font-normal"> · {l.ref}</span> : null}</p>
              <p className="text-[11px] text-slate-600">Demandé {l.qte} · reçu {l.recue}{l.pneu ? " · pneu (pose dans Pneumatiques)" : ` · posé ${l.montee}`}</p>
            </div>
          ))}
        </div>
        {(s.actions || []).length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            {s.actions.map((a) => (
              <button key={a} onClick={() => onAction(a)} className={`py-2.5 px-2 rounded-xl font-black text-sm text-white flex items-center justify-center gap-1.5 text-center leading-tight ${["pas_pose", "frais"].includes(a) ? "bg-gradient-to-r from-ls-orange-500 to-ls-orange-600" : "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500"}`}>
                {{ prendre: Hand, acheter: ShoppingCart, sur_place: MapPin, deposer: Bus, arriver: PackageCheck, confirmer: CheckCircle2, poser: Wrench, pas_pose: Clock, frais: Wallet }[a] && React.createElement({ prendre: Hand, acheter: ShoppingCart, sur_place: MapPin, deposer: Bus, arriver: PackageCheck, confirmer: CheckCircle2, poser: Wrench, pas_pose: Clock, frais: Wallet }[a], { className: "w-4 h-4 shrink-0" })}
                <span className="mot-entier">{QUOI[a]}</span>
              </button>
            ))}
          </div>
        )}
        {s.achat && <p className="text-xs text-slate-700"><b>Achat :</b> {s.achat.mode === "sur_place" ? "sur place / livrée au site" : "par le coursier"} · {s.achat.par?.nom} · {jjmm(s.achat.at)}{s.achat.note ? ` · ${s.achat.note}` : ""} {lien(s.achat.photo, "photo")}</p>}
        {(s.envois || []).map((e) => (
          <div key={e.n} className="rounded-2xl bg-sky-50 border border-sky-200 px-3 py-2 text-xs text-sky-900 space-y-0.5">
            <p className="font-black flex items-center gap-1"><Bus className="w-4 h-4" />Envoi {e.n} · {e.compagnie}{e.colis ? ` · colis ${e.colis}` : ""}</p>
            <p>{jjmm(e.at)} · {e.par?.nom || ""} · vers {e.destination}{e.frais ? ` · frais ${e.frais.toLocaleString("fr-FR")} F` : ""}{e.fraisDemande ? ` · demandé en Caisse (${e.fraisDemande.num})` : ""}</p>
            {lien(e.photoRecu, "Reçu de dépôt")}
          </div>
        ))}
        {(s.arrivees || []).map((a, i) => (
          <div key={i} className={`rounded-2xl border px-3 py-2 text-xs space-y-0.5 ${a.etat === "bon" ? "bg-emerald-50 border-emerald-200 text-emerald-900" : "bg-red-50 border-red-200 text-red-900"}`}>
            <p className="font-black flex items-center gap-1"><PackageCheck className="w-4 h-4" />Arrivée : {ETATS_ARRIVEE[a.etat] || a.etat}</p>
            <p>{jjmm(a.at)} · {a.par?.nom || ""}{a.remiseA ? ` · remise à ${a.remiseA.nom}` : ""}{a.note ? ` · ${a.note}` : ""}</p>
            {lien(a.photo, "Photo à l'arrivée")}
          </div>
        ))}
        {s.remise?.nom && <p className="text-xs text-purple-900"><b>Remise à :</b> {s.remise.nom}{s.remise.confirmeLe ? ` · reçue (confirmé le ${jjmm(s.remise.confirmeLe)})` : " · pas encore confirmé"}</p>}
        {(s.poses || []).map((p, i) => (
          <div key={i} className="rounded-2xl bg-purple-50 border border-purple-200 px-3 py-2 text-xs text-purple-900 space-y-0.5">
            <p className="font-black flex items-center gap-1"><Wrench className="w-4 h-4" />Posée : {p.qte} × {(s.lignes || []).find((l) => l.index === p.index)?.designation}</p>
            <p>{jjmm(p.at)} · {p.par?.nom}{p.remplace ? ` · remplace une pièce : ${DEVENIR_ANCIENNE[p.ancienne] || ""}` : " · première pose"}{p.note ? ` · ${p.note}` : ""}</p>
            <div className="flex gap-3">{lien(p.photoAncienne, "Pièce abîmée")}{lien(p.photoNouvelle, "Pièce posée")}</div>
          </div>
        ))}
        {(s.nonPoses || []).slice(-3).map((p, i) => <p key={i} className="text-xs text-amber-800">⏳ {jjmm(p.at)} · {p.par?.nom} : {RAISONS_NON_POSE[p.raison]}{p.note ? ` · ${p.note}` : ""}</p>)}
        <details className="rounded-2xl border border-slate-200 px-3 py-2">
          <summary className="text-xs font-black text-slate-700 cursor-pointer">Historique ({(s.histo || []).length})</summary>
          <ol className="mt-2 space-y-1">{[...(s.histo || [])].reverse().map((h, i) => <li key={i} className="text-[11px] text-slate-600"><b>{jjmm(h.at)}</b> · {h.par?.nom} · {h.action}{h.note ? ` · ${h.note}` : ""}</li>)}</ol>
        </details>
      </div>
    </Fenetre>
  );
}

/** Écran du suivi des pièces. `integre` : dans le module Coursiers (sans en-tête de module) */
export default function SuiviPieces({ session, onMenu, onToast, onRetour = null, libelleRetour = "Retour", integre = false }) {
  const [donnees, setDonnees] = useState(null);
  const [onglet, setOnglet] = useState("moi");
  const [filtre, setFiltre] = useState("");
  const [cherche, setCherche] = useState("");
  const [ouvert, setOuvert] = useState(null);
  const [action, setAction] = useState(null);
  const [frais, setFrais] = useState(null);
  const charger = () => appeler("listerSuiviPieces", {}).then(setDonnees).catch((e) => { onToast(messageErreur(e), "err"); setDonnees((d) => d || { suivis: [], moi: {} }); });
  useEffect(() => { charger(); const t = setInterval(charger, 60000); return () => clearInterval(t); }, []);
  // Lien d'une notification : ouvre la fiche de la pièce
  useEffect(() => {
    if (!donnees) return;
    const id = consommerLien("suivi");
    if (id) { const s = donnees.suivis.find((x) => x.pdr === id); if (s) setOuvert(s.pdr); else onToast("Ce suivi est terminé ou introuvable.", "info"); }
  }, [donnees]);
  const suivis = donnees?.suivis || [];
  const pourMoi = suivis.filter((s) => (s.actions || []).some((a) => a !== "frais"));
  const ouverts = suivis.filter((s) => s.ouvert);
  const fermes = suivis.filter((s) => !s.ouvert);
  useEffect(() => { if (donnees && !pourMoi.length && onglet === "moi") setOnglet("cours"); }, [donnees]);
  const base = onglet === "moi" ? pourMoi : onglet === "cours" ? ouverts : fermes;
  const q = sansAccents(cherche);
  const liste = base.filter((s) => (!filtre || (filtre === "retard" ? s.retard : s.statut === filtre))
    && (!q || sansAccents(`${s.pdr} ${s.site} ${s.immat} ${(s.lignes || []).map((l) => l.designation).join(" ")} ${s.remise?.nom || ""} ${(s.envois || []).map((e) => `${e.compagnie} ${e.colis}`).join(" ")}`).includes(q)));
  const compte = (k) => ouverts.filter((s) => s.statut === k).length;
  const compagnies = [...new Set(suivis.flatMap((s) => (s.envois || []).map((e) => e.compagnie)).filter(Boolean))].sort();
  const fiche = ouvert ? suivis.find((s) => s.pdr === ouvert) : null;

  const agir = async (a, extra = {}) => {
    try {
      const r = await appeler("agirSuiviPiece", { id: fiche.pdr, action: a, ...extra });
      onToast({ prendre: "La pièce est à vous", acheter: "Pièce achetée : déposez-la à la gare", sur_place: "Le superviseur va confirmer son arrivée", deposer: "Envoi enregistré : le superviseur du site est prévenu", arriver: "Arrivée enregistrée : la personne qui l'a reçue est prévenue", confirmer: "Merci : dites quand elle sera posée", poser: r.statut === "posee" ? "Pièce posée : suivi terminé" : "Pose enregistrée", pas_pose: "Noté : on vous redemandera demain" }[a] || "Enregistré");
      setAction(null);
      await charger();
      if (a === "deposer" && Number(extra.frais) > 0 && (session.roleCaisse || session.support)) setFrais(fiche.pdr);
    } catch (e) { onToast(messageErreur(e), "err"); }
  };
  const ouvrirAction = (a) => {
    if (["prendre", "confirmer"].includes(a)) return agir(a);
    if (a === "frais") return setFrais(fiche.pdr);
    setAction(a);
  };

  if (frais) {
    const s = suivis.find((x) => x.pdr === frais);
    return (
      <div className={integre ? "" : "min-h-screen bg-slate-50 pb-10"}>
        {!integre && <EnTeteModule module="SUIVI DES PIÈCES" session={session} onMenu={onMenu} />}
        {s ? <FraisEnvoi s={s} session={session} onToast={onToast} onFini={() => { setFrais(null); charger(); }} /> : null}
      </div>
    );
  }

  const contenu = (
    <>
      {onRetour && <BoutonRetour onClick={onRetour}>{libelleRetour}</BoutonRetour>}
      {!integre && <EnTetePage Icone={Package} titre="Suivi des pièces" sousTitre="Achat, gare, arrivée sur le site, pose : chaque pièce suivie jusqu'au camion."
        action={<button onClick={charger} className="py-2.5 rounded-2xl border-2 border-slate-200 bg-white font-bold text-sm text-slate-700 flex items-center justify-center gap-2"><RefreshCw className="w-4 h-4" />Actualiser</button>} />}
      {!donnees ? <ChargementZone texte="Lecture des pièces…" /> : <>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <TuileEtat Icone={ShoppingCart} label="À acheter" nombre={compte("a_acheter")} couleur={STATUTS_SUIVI.a_acheter.couleur} choisie={filtre === "a_acheter"} onClick={() => { setOnglet("cours"); setFiltre(filtre === "a_acheter" ? "" : "a_acheter"); }} />
          <TuileEtat Icone={Bus} label="À envoyer" nombre={compte("achetee")} couleur={STATUTS_SUIVI.achetee.couleur} choisie={filtre === "achetee"} onClick={() => { setOnglet("cours"); setFiltre(filtre === "achetee" ? "" : "achetee"); }} />
          <TuileEtat Icone={Truck} label="En route" nombre={compte("en_route")} sous={ouverts.filter((s) => s.retard).length ? `dont ${ouverts.filter((s) => s.retard).length} en retard` : null} couleur={STATUTS_SUIVI.en_route.couleur} choisie={filtre === "en_route"} onClick={() => { setOnglet("cours"); setFiltre(filtre === "en_route" ? "" : "en_route"); }} />
          <TuileEtat Icone={Wrench} label="À poser" nombre={compte("remise")} couleur={STATUTS_SUIVI.remise.couleur} choisie={filtre === "remise"} onClick={() => { setOnglet("cours"); setFiltre(filtre === "remise" ? "" : "remise"); }} />
          <TuileEtat Icone={AlertTriangle} label="Problème" nombre={compte("probleme")} couleur={STATUTS_SUIVI.probleme.couleur} choisie={filtre === "probleme"} onClick={() => { setOnglet("cours"); setFiltre(filtre === "probleme" ? "" : "probleme"); }} />
          <TuileEtat Icone={Clock} label="En retard" nombre={ouverts.filter((s) => s.retard).length} sous={`plus de ${DELAI_ARRIVEE_JOURS} jours`} couleur="#C00000" choisie={filtre === "retard"} onClick={() => { setOnglet("cours"); setFiltre(filtre === "retard" ? "" : "retard"); }} />
        </div>
        <GrilleOnglets colonnes={3} actif={onglet} onChange={(o) => { setOnglet(o); setFiltre(""); }} onglets={[
          { id: "moi", libelle: `À faire par moi (${pourMoi.length})`, badge: pourMoi.length, Icone: Hand, teinte: "orange" },
          { id: "cours", libelle: `En cours (${ouverts.length})`, Icone: Truck },
          { id: "fini", libelle: `Terminées, 30 j (${fermes.length})`, Icone: CheckCircle2, teinte: "vert" },
        ]} />
        <Recherche value={cherche} onChange={setCherche} placeholder="Pièce, camion, site, colis, personne…" />
        {liste.length ? <div className="space-y-2">{liste.map((s) => <CarteSuivi key={s.pdr} s={s} onOuvrir={(x) => setOuvert(x.pdr)} />)}</div>
          : <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500"><Inbox className="w-6 h-6 mx-auto text-slate-300 mb-1" />{onglet === "moi" ? "Rien à faire pour vous en ce moment." : "Aucune pièce ici."}</p>}
        <p className="text-[11px] text-slate-500">Chaque demande d'achat de pièces payée par la Caisse apparaît ici. Les questions (achat, envoi, arrivée, pose) reviennent chaque jour jusqu'à la pose.</p>
      </>}
      {fiche && !action && <FicheSuivi s={fiche} onClose={() => setOuvert(null)} onAction={ouvrirAction} />}
      {fiche && (action === "acheter" || action === "sur_place") && <FenetreAcheter s={fiche} surPlace={action === "sur_place"} onClose={() => setAction(null)} onValider={(x) => agir(action, x)} />}
      {fiche && action === "deposer" && <FenetreDeposer s={fiche} compagnies={compagnies} onClose={() => setAction(null)} onValider={(x) => agir("deposer", x)} />}
      {fiche && action === "arriver" && <FenetreArrivee s={fiche} onToast={onToast} onClose={() => setAction(null)} onValider={(x) => agir("arriver", x)} />}
      {fiche && action === "poser" && <FenetrePoser s={fiche} onClose={() => setAction(null)} onValider={(x) => agir("poser", x)} />}
      {fiche && action === "pas_pose" && <FenetrePasPose s={fiche} onClose={() => setAction(null)} onValider={(x) => agir("pas_pose", x)} />}
    </>
  );
  if (integre) return <div className="space-y-3">{contenu}</div>;
  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <EnTeteModule module="SUIVI DES PIÈCES" session={session} onMenu={onMenu} cle="suivi_pieces" />
      <main className="max-w-3xl mx-auto px-4 py-4 space-y-3">{contenu}</main>
    </div>
  );
}
