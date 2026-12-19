// =====================================================================
// RÉPERTOIRE DES FOURNISSEURS ET CLIENTS (Mme SOULAMA, 16/12/2026) : tous les fournisseurs et clients, ajoutés
// d'office à partir de la Caisse, des demandes d'achat de la Maintenance, du Financier et des courses des coursiers,
// et complétés à la main (téléphone, localisation, démarches commerciales). Toucher un fournisseur montre tout ce qui a
// été acheté chez lui, à quel prix et pour quelle immatriculation ; la barre de recherche retrouve une pièce chez un
// fournisseur. Logique : functions/shared/repertoire ; serveur : functions/repertoire.js (commandes).
// =====================================================================
import React, { useEffect, useMemo, useState } from "react";
import {
  BookUser, Building2, Handshake, Phone, MapPin, Mail, Users, PackageSearch, Receipt, Bike, Plus, PenLine, History, Truck,
  Landmark, Store, Navigation, Loader2, ShoppingCart, Search, Wrench, StickyNote,
} from "lucide-react";
import { EnTeteModule, EnTetePage, Bandeau, ChiffreBandeau, ChargementZone, BoutonRetour } from "../habillage";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import Tableau, { Pastille } from "../Tableau";
import { Recherche, GrilleOnglets, Tuile } from "../hse/habillageHse";
import { defiler, useDetail } from "../DetailChiffre";
import { EnTeteFiche } from "../vuesFiche";
import { useVuePersistante } from "../vuePersistante";
import { appeler, messageErreur } from "../session";
import { positionPonctuelle } from "../pointage/pointage-service";
import { formatF } from "../../functions/shared/caisse/outils.js";
import { TYPES_TIERS, RESULTATS_DEMARCHE, chercherTiers } from "../../functions/shared/repertoire/index.js";

const dateFr = (d) => (d ? String(d).slice(0, 10).split("-").reverse().join("/") : "");
const telLisible = (t) => String(t || "").replace(/(\d{2})(?=\d)/g, "$1 ").trim();
const initiales = (n) => String(n || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
const lienCarte = (g) => (g ? `https://maps.google.com/?q=${g.lat},${g.lng}` : "");
const GROUPES = { fournisseurs: ["fournisseur", "prestataire"], clients: ["client", "prospect"], autres: ["administration", "autre"] };
const dansGroupe = (t, g) => g === "tous" || (t.types || []).some((x) => GROUPES[g]?.includes(x)) || (g === "autres" && !(t.types || []).length);

function Types({ types = [] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {types.map((t) => <span key={t} className="px-2 py-0.5 rounded-full text-[10.5px] font-black text-white" style={{ background: TYPES_TIERS[t]?.couleur || "#94A3B8" }}>{TYPES_TIERS[t]?.nom || t}</span>)}
    </span>
  );
}

/** Une ligne du répertoire : initiales, nom, types, téléphone, localisation, achats */
function LigneTiers({ t, achats, onClick }) {
  return (
    <button onClick={onClick} className="w-full text-left rounded-2xl bg-white border border-slate-200 shadow-sm hover:shadow-md hover:border-ls-blue-200 p-3 flex gap-3">
      <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white font-black flex items-center justify-center shrink-0">{initiales(t.nom)}</span>
      <span className="flex-1 min-w-0 space-y-1">
        <span className="block font-black text-[#0B1E45] mot-entier leading-snug">{t.nom}</span>
        <Types types={t.types} />
        <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-600">
          {t.telephones?.[0] && <span className="flex items-center gap-1"><Phone className="w-3.5 h-3.5 text-ls-blue-600" />{telLisible(t.telephones[0])}</span>}
          {(t.zones?.[0] || t.adresse) && <span className="flex items-center gap-1 mot-entier"><MapPin className="w-3.5 h-3.5 text-ls-orange-600" />{[t.zones?.[0], t.adresse].filter(Boolean).join(" · ")}</span>}
          {t.achats > 0 && <span className="flex items-center gap-1"><ShoppingCart className="w-3.5 h-3.5 text-emerald-600" />{t.achats} achat{t.achats > 1 ? "s" : ""}{achats && t.montant != null ? ` · ${formatF(t.montant)}` : ""}</span>}
          {t.visites > 0 && <span className="flex items-center gap-1"><Bike className="w-3.5 h-3.5 text-cyan-600" />{t.visites} visite{t.visites > 1 ? "s" : ""}</span>}
          {t.demarches > 0 && <span className="flex items-center gap-1"><Handshake className="w-3.5 h-3.5 text-orange-600" />{t.demarches} démarche{t.demarches > 1 ? "s" : ""}</span>}
        </span>
        {t.pieces?.length > 0 && <span className="block text-[11px] text-slate-500 mot-entier">{t.pieces.slice(0, 3).join(" · ")}</span>}
      </span>
    </button>
  );
}

/** Pièces trouvées chez les fournisseurs (recherche) */
function PiecesTrouvees({ pieces, onTiers }) {
  return (
    <Carte titre={`Pièces trouvées chez les fournisseurs (${pieces.length})`} Icone={PackageSearch}>
      <Tableau largeurMin={720} hauteurMax={420} lignes={pieces} cle={(p) => `${p.cle}|${p.designation}`} onLigne={(p) => onTiers(p.cle)}
        vide="Aucune pièce trouvée."
        colonnes={[
          { titre: "Pièce", rendu: (p) => <span className="mot-entier"><b>{p.designation}</b>{p.ref ? <span className="block text-[11px] text-slate-500 font-mono">{p.ref}</span> : null}</span> },
          { titre: "Fournisseur", rendu: (p) => <span className="font-bold text-ls-blue-700 mot-entier">{p.fournisseur}</span> },
          { titre: "Dernier prix", classe: "text-right", rendu: (p) => (p.dernierPrix ? formatF(p.dernierPrix) : "—") },
          { titre: "Le plus bas", classe: "text-right", rendu: (p) => (p.prixMin ? formatF(p.prixMin) : "—") },
          { titre: "Achats", classe: "text-right", rendu: (p) => p.nombre },
          { titre: "Immatriculations", rendu: (p) => <span className="font-mono text-[11px] flex flex-wrap gap-x-1.5">{p.engins.length ? p.engins.map((e) => <span key={e} className="whitespace-nowrap">{e}</span>) : "—"}</span> },
          { titre: "Dernier achat", rendu: (p) => dateFr(p.dernier) },
        ]} />
    </Carte>
  );
}

// ---------------------------------------------------------------- Saisie
const TYPES_CHOIX = Object.entries(TYPES_TIERS);
function FenetreTiers({ depart, onClose, onEnregistre, onToast }) {
  const [v, setV] = useState(() => ({
    nom: depart?.nom || "", types: depart?.types?.length ? depart.types : ["fournisseur"], telephones: (depart?.telephones || []).map(telLisible).join(", "),
    contact: depart?.contact || depart?.contacts?.[0] || "", email: depart?.email || "", adresse: depart?.adresse || "", zone: depart?.zone || depart?.zones?.[0] || "",
    ville: depart?.ville || "", activite: depart?.activite || "", notes: depart?.notes || "", gps: depart?.gps || null,
  }));
  const [envoi, setEnvoi] = useState(false);
  const [pos, setPos] = useState("");
  const set = (k, x) => setV((y) => ({ ...y, [k]: x }));
  const basculer = (t) => set("types", v.types.includes(t) ? v.types.filter((x) => x !== t) : [...v.types, t]);
  const position = async () => {
    setPos("…");
    const g = await positionPonctuelle(15000);
    if (g) { set("gps", g); setPos("ok"); } else setPos("ko");
  };
  const enregistrer = async () => {
    setEnvoi(true);
    try {
      const r = await appeler("enregistrerTiers", { ...v, cle: depart?.cle || "", telephones: v.telephones.split(/[,;/]/) });
      onToast("✅ Fiche enregistrée dans le Répertoire", "ok"); onEnregistre(r.cle);
    } catch (e) { onToast(messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  return (
    <Fenetre titre={depart?.cle ? "Compléter la fiche" : "Ajouter un fournisseur ou un client"} Icone={depart?.cle ? PenLine : Plus} sous={depart?.nom || ""} onClose={onClose}>
      <div className="space-y-2.5">
        <Champ label="Nom de l'entreprise ou de la personne" requis Icone={Building2}><input value={v.nom} onChange={(e) => set("nom", e.target.value)} className={classeChamp} placeholder="ex. Ets Koné Pièces Auto" /></Champ>
        <div>
          <p className="text-sm font-bold text-[#0B1E45] mb-1.5">Type</p>
          <div className="flex flex-wrap gap-1.5">
            {TYPES_CHOIX.map(([k, x]) => (
              <button key={k} type="button" onClick={() => basculer(k)}
                className={`px-3 py-1.5 rounded-full border-2 text-xs font-black ${v.types.includes(k) ? "border-transparent text-white" : "bg-white border-slate-200 text-slate-700"}`}
                style={v.types.includes(k) ? { background: x.couleur } : undefined}>{x.nom}</button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Champ label="Téléphones (séparés par une virgule)" Icone={Phone}><input inputMode="tel" value={v.telephones} onChange={(e) => set("telephones", e.target.value)} className={classeChamp} placeholder="07 07 12 34 56, 01 02 03 04 05" /></Champ>
          <Champ label="Personne à contacter" Icone={Users}><input value={v.contact} onChange={(e) => set("contact", e.target.value)} className={classeChamp} /></Champ>
          <Champ label="E-mail" Icone={Mail}><input type="email" value={v.email} onChange={(e) => set("email", e.target.value)} className={classeChamp} /></Champ>
          <Champ label="Zone ou quartier" Icone={Navigation}><input value={v.zone} onChange={(e) => set("zone", e.target.value)} className={classeChamp} placeholder="ex. Adjamé, Yopougon, Zone 4" /></Champ>
          <Champ label="Adresse" Icone={MapPin}><input value={v.adresse} onChange={(e) => set("adresse", e.target.value)} className={classeChamp} placeholder="Rue, repère" /></Champ>
          <Champ label="Ville" Icone={MapPin}><input value={v.ville} onChange={(e) => set("ville", e.target.value)} className={classeChamp} placeholder="Abidjan, Korhogo…" /></Champ>
        </div>
        <Champ label="Ce qu'il vend ou fait (pièces, services…)" Icone={Store}><textarea rows={2} value={v.activite} onChange={(e) => set("activite", e.target.value)} className={classeChamp} placeholder="ex. Filtres, pneus Sinotruck, batteries" /></Champ>
        <Champ label="Notes" Icone={StickyNote}><textarea rows={2} value={v.notes} onChange={(e) => set("notes", e.target.value)} className={classeChamp} /></Champ>
        <div className={`rounded-xl border-2 px-3 py-2 text-xs font-bold flex items-center gap-2 ${v.gps ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-slate-50 text-slate-600"}`}>
          {pos === "…" ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <MapPin className="w-4 h-4 shrink-0" />}
          <span className="flex-1">{v.gps ? "Localisation enregistrée" : pos === "ko" ? "Position introuvable : activez la localisation" : "Vous êtes sur place ? Enregistrez la localisation."}</span>
          <button type="button" onClick={position} className="underline shrink-0">{v.gps ? "Mettre à jour" : "Je suis ici"}</button>
        </div>
        <button onClick={enregistrer} disabled={envoi || v.nom.trim().length < 2 || !v.types.length}
          className="w-full py-3.5 rounded-2xl text-white font-black flex items-center justify-center gap-2 bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 disabled:from-slate-300 disabled:to-slate-300">
          {envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <BookUser className="w-5 h-5" />} Enregistrer dans le Répertoire
        </button>
      </div>
    </Fenetre>
  );
}

function FenetreDemarche({ tiers, onClose, onEnregistre, onToast }) {
  const [v, setV] = useState({ nom: "", types: ["prospect"], telephones: "", objet: "", resultat: "", precision: "", date: new Date().toISOString().slice(0, 10), relance: "" });
  const [envoi, setEnvoi] = useState(false);
  const set = (k, x) => setV((y) => ({ ...y, [k]: x }));
  const enregistrer = async () => {
    setEnvoi(true);
    try {
      const r = await appeler("noterDemarche", { ...v, cle: tiers?.cle || "", telephones: v.telephones.split(/[,;/]/) });
      onToast("✅ Démarche commerciale enregistrée", "ok"); onEnregistre(r.cle);
    } catch (e) { onToast(messageErreur(e), "err"); } finally { setEnvoi(false); }
  };
  return (
    <Fenetre titre="Démarche commerciale" Icone={Handshake} sous={tiers?.nom || "Nouveau client ou client potentiel"} onClose={onClose}>
      <div className="space-y-2.5">
        {!tiers && (
          <>
            <Champ label="Entreprise ou personne rencontrée" requis Icone={Building2}><input value={v.nom} onChange={(e) => set("nom", e.target.value)} className={classeChamp} placeholder="ex. Mine d'or de …" /></Champ>
            <div className="grid grid-cols-2 gap-2">
              {[["prospect", "Client potentiel"], ["client", "Déjà client"]].map(([k, l]) => (
                <button key={k} type="button" onClick={() => set("types", [k])}
                  className={`py-2 rounded-xl border-2 text-sm font-black ${v.types[0] === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 border-transparent text-white" : "bg-white border-slate-200 text-slate-700"}`}>{l}</button>
              ))}
            </div>
            <Champ label="Téléphone (facultatif)" Icone={Phone}><input inputMode="tel" value={v.telephones} onChange={(e) => set("telephones", e.target.value)} className={classeChamp} /></Champ>
          </>
        )}
        <Champ label="Démarche (visite, appel, présentation, devis…)" requis Icone={Handshake}>
          <textarea rows={3} value={v.objet} onChange={(e) => set("objet", e.target.value)} className={classeChamp} placeholder="ex. Présentation de nos camions bennes au responsable logistique" />
        </Champ>
        <div>
          <p className="text-sm font-bold text-[#0B1E45] mb-1.5">Résultat <span className="text-red-600">*</span></p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {Object.entries(RESULTATS_DEMARCHE).map(([k, l]) => (
              <button key={k} type="button" onClick={() => set("resultat", k)}
                className={`min-h-[44px] px-2 py-1.5 rounded-xl border-2 text-xs font-black ${v.resultat === k ? "bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 border-transparent text-white" : "bg-white border-slate-200 text-slate-700"}`}>{l}</button>
            ))}
          </div>
        </div>
        {v.resultat === "autre" && <Champ label="Précisez" requis><input value={v.precision} onChange={(e) => set("precision", e.target.value)} className={classeChamp} /></Champ>}
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Date de la démarche"><input type="date" value={v.date} onChange={(e) => set("date", e.target.value)} className={classeChamp} /></Champ>
          <Champ label="Relancer le (facultatif)"><input type="date" value={v.relance} onChange={(e) => set("relance", e.target.value)} className={classeChamp} /></Champ>
        </div>
        <button onClick={enregistrer} disabled={envoi || v.objet.trim().length < 4 || !v.resultat || (!tiers && v.nom.trim().length < 2)}
          className="w-full py-3.5 rounded-2xl text-white font-black flex items-center justify-center gap-2 bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 disabled:from-slate-300 disabled:to-slate-300">
          {envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <Handshake className="w-5 h-5" />} Enregistrer la démarche
        </button>
      </div>
    </Fenetre>
  );
}

// ---------------------------------------------------------------- Fiche d'un tiers
function FicheTiers({ cle, onRetour, onToast, onOuvrirDemande, onModifier, onDemarche, rafraichir }) {
  const [d, setD] = useState(null);
  const [filtre, setFiltre] = useState("");
  useEffect(() => {
    setD(null);
    appeler("ficheRepertoire", { cle }).then(setD).catch((e) => { onToast(messageErreur(e), "err"); onRetour(); });
  }, [cle, rafraichir]);
  const achats = useMemo(() => {
    const ms = String(filtre).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/\s+/).filter(Boolean);
    return (d?.achats || []).filter((a) => ms.every((m) => `${a.designation} ${a.ref} ${a.engin} ${a.num}`.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(m)));
  }, [d, filtre]);
  if (!d) return <div className="space-y-3"><BoutonRetour onClick={onRetour}>Répertoire</BoutonRetour><ChargementZone texte="Chargement de la fiche…" /></div>;
  const t = d.tiers; const f = d.fiche || {};
  return (
    <div className="space-y-3">
      <BoutonRetour onClick={onRetour}>Répertoire</BoutonRetour>
      <EnTeteFiche Icone={Building2} surTitre="Répertoire" numero={(t.types || []).map((x) => TYPES_TIERS[x]?.nom).join(" · ") || "Fournisseur ou client"} mono={false} titre={t.nom}
        montant={d.droits.achats && t.montant ? formatF(t.montant) : null} montantLibelle="Total acheté"
        meta={[t.zones?.join(", "), t.ville, t.dernier && `Dernière activité : ${dateFr(t.dernier)}`]}>
        {t.autresNoms?.length > 0 && <p className="text-xs text-slate-500">Aussi écrit : {t.autresNoms.join(" · ")}</p>}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button onClick={() => onModifier({ ...t, contact: f.contact || t.contacts?.[0] || "", zone: f.zone || t.zones?.[0] || "", notes: f.notes || "", cle: t.cle })} className="py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-[13px] font-black flex items-center justify-center gap-1.5"><PenLine className="w-4 h-4" /> Compléter la fiche</button>
          <button onClick={onDemarche} className="py-2.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white text-sm font-black flex items-center justify-center gap-1.5"><Handshake className="w-4 h-4" /> Démarche</button>
        </div>
      </EnTeteFiche>

      <Carte titre="Coordonnées" Icone={Phone}>
        <div className="space-y-1.5 text-sm">
          {(t.telephones || []).map((x) => <a key={x} href={`tel:${x}`} className="flex items-center gap-2 font-bold text-ls-blue-700 underline"><Phone className="w-4 h-4" />{telLisible(x)}</a>)}
          {(t.contacts || []).map((x) => <p key={x} className="flex items-center gap-2"><Users className="w-4 h-4 text-ls-blue-600" />{x}</p>)}
          {t.email && <a href={`mailto:${t.email}`} className="flex items-center gap-2 text-ls-blue-700 underline"><Mail className="w-4 h-4" />{t.email}</a>}
          {(t.adresse || t.zones?.length > 0) && <p className="flex items-center gap-2 mot-entier"><MapPin className="w-4 h-4 text-ls-orange-600 shrink-0" />{[t.adresse, ...(t.zones || []), t.ville].filter(Boolean).join(" · ")}</p>}
          {t.gps && <a target="_blank" rel="noreferrer" href={lienCarte(t.gps)} className="flex items-center gap-2 font-bold text-emerald-700 underline"><Navigation className="w-4 h-4" />Voir sur la carte</a>}
          {t.activite && <p className="flex items-start gap-2 mot-entier"><Store className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />{t.activite}</p>}
          {f.notes && <p className="flex items-start gap-2 mot-entier"><StickyNote className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />{f.notes}</p>}
          {!t.telephones?.length && !t.adresse && !t.gps && !t.zones?.length && (
            <p className="text-xs text-slate-500">Aucune coordonnée pour l'instant : touchez « Compléter la fiche » (ou un coursier les ajoute à sa prochaine course).</p>
          )}
        </div>
      </Carte>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Tuile libelle="Achats" valeur={t.achats} Icone={ShoppingCart} onClick={() => defiler("rep-achats")} />
        {d.droits.achats && <Tuile libelle="Payé" valeur={formatF(t.paye || 0)} Icone={Receipt} teinte="vert" onClick={() => defiler("rep-achats")} />}
        <Tuile libelle="Immatriculations" valeur={t.engins} Icone={Truck} teinte="orange" onClick={() => defiler("rep-immat")} />
        <Tuile libelle="Visites des coursiers" valeur={t.visites} Icone={Bike} teinte="violet" onClick={() => defiler("rep-visites")} />
      </div>

      {d.droits.achats ? (
        <>
          <Carte titre={`Ce qui a été acheté chez lui (${d.nbAchats})`} Icone={ShoppingCart} id="rep-achats">
            <div className="space-y-2">
              {d.nbAchats > 5 && <Recherche value={filtre} onChange={setFiltre} placeholder="Chercher une pièce, une immatriculation…" />}
              <Tableau largeurMin={760} hauteurMax={480} lignes={achats} cle={(a) => `${a.source}-${a.id}-${a.ligne}`}
                vide="Aucun achat enregistré chez lui."
                onLigne={onOuvrirDemande ? (a) => (a.source === "caisse" ? onOuvrirDemande(a.id) : onOuvrirDemande(`pdr-${a.id}`)) : undefined}
                colonnes={[
                  { titre: "Date", rendu: (a) => dateFr(a.date) },
                  { titre: "N°", rendu: (a) => <span className="font-mono text-[11px]">{a.num}</span> },
                  { titre: "Article", rendu: (a) => <span className="mot-entier"><b>{a.designation}</b>{a.ref ? <span className="block text-[11px] text-slate-500 font-mono">{a.ref}</span> : null}</span> },
                  { titre: "Qté", classe: "text-right", rendu: (a) => a.qte ?? "—" },
                  { titre: "Prix unitaire", classe: "text-right", rendu: (a) => (a.pu ? formatF(a.pu) : "—") },
                  { titre: "Total", classe: "text-right", rendu: (a) => formatF(a.mt) },
                  { titre: "Immatriculation", rendu: (a) => <span className="font-mono text-[11px] flex flex-wrap gap-x-1.5">{a.engin ? a.engin.split(", ").map((e) => <span key={e} className="whitespace-nowrap">{e}</span>) : "—"}</span> },
                  { titre: "État", rendu: (a) => <Pastille classe={a.paye ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}>{a.paye ? "Payé" : a.etat || "En cours"}</Pastille> },
                ]} />
              {onOuvrirDemande && achats.length > 0 && <p className="text-[11px] text-slate-500">Touchez une ligne pour ouvrir la demande dans la Caisse.</p>}
            </div>
          </Carte>
          {d.parEngin.length > 0 && (
            <Carte titre="Par immatriculation" Icone={Truck} id="rep-immat">
              <Tableau largeurMin={290} lignes={d.parEngin} cle={(x) => x.engin}
                colonnes={[
                  { titre: "Immatriculation", rendu: (x) => <span className="font-mono font-bold">{x.engin}</span> },
                  { titre: "Achats", classe: "text-right", rendu: (x) => x.achats },
                  { titre: "Montant", classe: "text-right", rendu: (x) => formatF(x.montant) },
                ]} />
            </Carte>
          )}
          {d.operations.length > 0 && (
            <Carte titre="Chèques et virements (Financier)" Icone={Landmark}>
              <Tableau largeurMin={420} lignes={d.operations} cle={(o, i) => i}
                colonnes={[
                  { titre: "Date", rendu: (o) => dateFr(o.date) },
                  { titre: "Sens", rendu: (o) => (o.sens === "client" ? "Reçu du client" : "Payé au fournisseur") },
                  { titre: "N° / facture", rendu: (o) => <span className="mot-entier">{[o.numero, o.facture].filter(Boolean).join(" · ")}</span> },
                  { titre: "Montant", classe: "text-right", rendu: (o) => formatF(o.montant) },
                ]} />
            </Carte>
          )}
        </>
      ) : t.achats > 0 && (
        <p className="rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 flex gap-2"><ShoppingCart className="w-4 h-4 shrink-0" />{t.achats} achat(s) enregistrés chez lui ; le détail des prix est réservé aux comptes de la Caisse et de la Direction.{t.pieces?.length ? ` Pièces : ${t.pieces.join(", ")}.` : ""}</p>
      )}

      {d.visites.length > 0 && (
        <Carte titre={`Visites des coursiers (${d.visites.length})`} Icone={Bike} id="rep-visites">
          <ul className="space-y-1.5">
            {d.visites.map((v, i) => (
              <li key={i} className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
                <span className="font-bold">{dateFr(v.date)}</span> · {v.motif}{v.coursier ? ` · ${v.coursier}` : ""}
                <span className="block text-xs text-slate-500 mot-entier">{[v.zone, v.lieu, v.contact, v.telephone && telLisible(v.telephone)].filter(Boolean).join(" · ")}{v.statut !== "faite" ? " · course pas encore faite" : ""}</span>
                {v.gps && <a target="_blank" rel="noreferrer" href={lienCarte(v.gps)} className="text-xs font-bold text-emerald-700 underline">Position du coursier sur place</a>}
              </li>
            ))}
          </ul>
        </Carte>
      )}

      {(f.demarches || []).length > 0 && (
        <Carte titre={`Démarches commerciales (${f.demarches.length})`} Icone={Handshake}>
          <ul className="space-y-1.5">
            {[...f.demarches].reverse().map((x, i) => (
              <li key={i} className="rounded-xl border-l-4 border-ls-orange-500 bg-white border border-slate-200 px-3 py-2 text-sm">
                <span className="font-bold">{dateFr(x.date)}</span> · <span className="font-black text-ls-orange-700">{x.resultat === "autre" ? x.precision : RESULTATS_DEMARCHE[x.resultat]}</span>
                <span className="block mot-entier">{x.objet}</span>
                <span className="block text-[11px] text-slate-500">Par {x.par?.nom}{x.relance ? ` · à relancer le ${dateFr(x.relance)}` : ""}</span>
              </li>
            ))}
          </ul>
        </Carte>
      )}

      {(f.histo || []).length > 0 && (
        <Carte titre="Historique de la fiche" Icone={History}>
          <ul className="space-y-1 text-xs text-slate-600">
            {[...f.histo].reverse().slice(0, 30).map((h, i) => <li key={i}>{new Date(h.at).toLocaleString("fr-FR")} · {h.par?.nom} · {h.action}</li>)}
          </ul>
        </Carte>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Écran principal
export default function RepertoireApp({ session, onMenu, onToast, onOuvrirDemande }) {
  const [donnees, setDonnees] = useState(null);
  const [vue, setVue] = useVuePersistante("repertoire", "tous");
  const [ouvert, setOuvert] = useVuePersistante("repertoire-fiche", null);
  const [q, setQ] = useState("");
  const [trouve, setTrouve] = useState(null);
  const [cherche, setCherche] = useState(false);
  const [editer, setEditer] = useState(null);
  const [demarche, setDemarche] = useState(null);
  const [tour, setTour] = useState(0);
  const charger = () => appeler("repertoire", {}).then(setDonnees).catch((e) => { onToast(messageErreur(e), "err"); setDonnees((d) => d || { tiers: [], droits: {} }); });
  useEffect(() => { charger(); }, [tour]);
  // Une carte de l'accueil « Noter une démarche commerciale » ouvre directement le formulaire
  useEffect(() => { if (vue === "demarche") { setDemarche({ nouveau: true }); setVue("clients"); } }, [vue]);
  // Recherche : tiers (sur le téléphone) et pièces chez les fournisseurs (serveur, prix compris)
  useEffect(() => {
    if (q.trim().length < 2) { setTrouve(null); return undefined; }
    setCherche(true);
    const t = setTimeout(() => appeler("rechercherRepertoire", { q }).then(setTrouve).catch(() => setTrouve(null)).finally(() => setCherche(false)), 400);
    return () => clearTimeout(t);
  }, [q]);
  const droitsAchats = !!donnees?.droits?.achats;
  const liste = useMemo(() => (donnees?.tiers || []).filter((t) => dansGroupe(t, vue === "demarche" ? "clients" : vue)), [donnees, vue]);
  const affiches = useMemo(() => (q.trim().length >= 2 ? chercherTiers(liste, q) : liste), [liste, q]);
  const tous = donnees?.tiers || [];
  const compte = (g) => tous.filter((t) => dansGroupe(t, g)).length;
  const dt = useDetail();
  const onTiers = setOuvert;
  const apresEnregistrement = (cle) => { setEditer(null); setDemarche(null); setTour((x) => x + 1); if (cle) setOuvert(cle); };

  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <EnTeteModule module="Répertoire" session={session} onMenu={onMenu} cle="repertoire" recherche={false} />
      <main className="max-w-3xl mx-auto p-4 space-y-3">
        {dt.fenetre}
        {ouvert ? (
          <FicheTiers cle={ouvert} rafraichir={tour} onRetour={() => setOuvert(null)} onToast={onToast} onOuvrirDemande={onOuvrirDemande}
            onModifier={setEditer} onDemarche={() => setDemarche(tous.find((t) => t.cle === ouvert) || { cle: ouvert })} />
        ) : (
          <>
            <EnTetePage Icone={BookUser} titre="Répertoire" sousTitre="Fournisseurs et clients : téléphone, localisation, achats et prix"
              action={<>
                <button onClick={() => setEditer({})} className="py-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black flex items-center justify-center gap-1.5"><Plus className="w-4 h-4" /> Ajouter</button>
                <button onClick={() => setDemarche({ nouveau: true })} className="py-3 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black flex items-center justify-center gap-1.5"><Handshake className="w-4 h-4" /> Démarche</button>
              </>} />
            <div className="relative">
              <Recherche value={q} onChange={setQ} placeholder="Fournisseur, client, téléphone, zone ou pièce (ex. filtre à huile)…" />
              {cherche && <Loader2 className="w-4 h-4 animate-spin text-ls-blue-600 absolute right-3 top-1/2 -translate-y-1/2" />}
            </div>
            {!donnees ? <ChargementZone texte="Chargement du répertoire…" /> : (
              <>
                <Bandeau>
                  <div className={`grid gap-2 ${droitsAchats ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}>
                    <ChiffreBandeau libelle="Fournisseurs" valeur={compte("fournisseurs")} onClick={() => setVue("fournisseurs")} />
                    <ChiffreBandeau libelle="Clients" valeur={compte("clients")} onClick={() => setVue("clients")} />
                    <ChiffreBandeau libelle="Avec téléphone" valeur={tous.filter((t) => t.telephones?.length).length} sous={`sur ${tous.length}`} onClick={() => dt.ouvrir({ titre: "Avec téléphone", vide: "Aucun.", lignes: tous.filter((t) => t.telephones?.length).map((t) => ({ cle: t.cle, titre: t.nom, sous: (t.telephones || []).join(" · "), onClick: () => onTiers(t.cle) })) })} />
                    {droitsAchats && <ChiffreBandeau libelle="Total des achats" valeur={formatF(tous.reduce((s, t) => s + (t.montant || 0), 0))} accent onClick={() => dt.ouvrir({ titre: "Achats par fournisseur", vide: "Aucun achat.", lignes: tous.filter((t) => t.montant).sort((a, b) => b.montant - a.montant).map((t) => ({ cle: t.cle, titre: t.nom, sous: `${t.achats || 0} achat(s)`, valeur: formatF(t.montant), onClick: () => onTiers(t.cle) })) })} />}
                  </div>
                </Bandeau>
                <GrilleOnglets colonnes={4} actif={vue === "demarche" ? "clients" : vue} onChange={setVue}
                  onglets={[
                    { id: "tous", libelle: `Tous (${tous.length})`, Icone: BookUser },
                    { id: "fournisseurs", libelle: `Fournisseurs (${compte("fournisseurs")})`, Icone: Wrench, teinte: "orange" },
                    { id: "clients", libelle: `Clients (${compte("clients")})`, Icone: Handshake, teinte: "vert" },
                    { id: "autres", libelle: `Autres (${compte("autres")})`, Icone: Landmark, teinte: "violet" },
                  ]} />
                {trouve?.pieces?.length > 0 && <PiecesTrouvees pieces={trouve.pieces} onTiers={setOuvert} />}
                {q.trim().length >= 2 && !droitsAchats && (
                  <p className="text-[11px] text-slate-500 flex gap-1.5"><Search className="w-3.5 h-3.5 shrink-0" />La recherche des pièces avec leur prix est réservée aux comptes de la Caisse et de la Direction.</p>
                )}
                <p className="text-sm font-black text-[#0B1E45]">{q.trim().length >= 2 ? `Fournisseurs et clients trouvés (${affiches.length})` : `${affiches.length} fiche(s)`}</p>
                {affiches.length ? (
                  <ul className="space-y-2">
                    {affiches.slice(0, 300).map((t) => <li key={t.cle}><LigneTiers t={t} achats={droitsAchats} onClick={() => setOuvert(t.cle)} /></li>)}
                  </ul>
                ) : (
                  <div className="bg-white/60 rounded-2xl p-6 text-center border-2 border-dashed border-slate-200 text-slate-500 text-sm">
                    <BookUser className="w-7 h-7 mx-auto text-slate-300 mb-1" />{q ? "Aucun fournisseur ni client ne correspond." : "Aucune fiche dans cette rubrique."}
                  </div>
                )}
                {affiches.length > 300 && <p className="text-xs text-slate-500 text-center">Les 300 premiers sont affichés : précisez la recherche.</p>}
                <p className="text-[11px] text-slate-500">Les fournisseurs et clients s'ajoutent d'office depuis la Caisse, les demandes d'achat, le Financier et les courses des coursiers.</p>
              </>
            )}
          </>
        )}
      </main>
      {editer && <FenetreTiers depart={editer.cle ? editer : null} onClose={() => setEditer(null)} onEnregistre={apresEnregistrement} onToast={onToast} />}
      {demarche && <FenetreDemarche tiers={demarche.nouveau ? null : demarche} onClose={() => setDemarche(null)} onEnregistre={apresEnregistrement} onToast={onToast} />}
    </div>
  );
}
