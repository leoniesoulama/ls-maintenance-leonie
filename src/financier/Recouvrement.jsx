// =============================================================
// Financier > Recouvrement (factures clients, paiements reçus, relances) et Échéancier (dépenses à payer par chèque,
// traite ou virement, chèques émis). Mme SOULAMA, 22/12/2026. Logique : functions/shared/financier/recouvrement.js ;
// lecture et écritures : commandes de functions/financier-recouvrement.js (aucune règle Firestore).
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import {
  HandCoins, FileText, Wallet, PhoneCall, Plus, AlertTriangle, CalendarClock, Users, Search, CheckCircle2, Ban, Pencil, Banknote, Landmark,
  History, ChevronRight, Download, Clock, FileWarning, Inbox, Send, ExternalLink, Repeat, Bell, Hourglass,
} from "lucide-react";
import Select from "../Select";
import { SelectCategorie, InfoCategorie } from "../caisse/CategoriesFinance";
import { libelleCategorie, detailsCategorie } from "../../functions/shared/caisse/categories-finance.js";
import Tableau from "../Tableau";
import BoutonsExport from "../ExportRapport";
import { useDetail, fcfa } from "../DetailChiffre";
import { Carte, Champ, Fenetre, classeChamp, TuileEtat } from "../caisse/ui";
import { EnTetePage, Bandeau, ChiffreBandeau, ValeurAjustee, ChargementZone } from "../habillage";
import { IllustrationFinancier } from "../IllustrationsModules";
import { messageErreur } from "../session";
import { Rebours, FenetreDatePassage, LignesCheques } from "./ChequesAttente";
import { enAttenteDePassage } from "../../functions/shared/financier/cheques.js";
import { commandeFin } from "./financier-service";
import {
  TRANCHES_AGE, TYPES_RELANCE, MODES_ENCAISSEMENT, MODES_PAIEMENT, CATEGORIES_ENGAGEMENT, STATUTS_ENGAGEMENT, historiqueCheques,
  lignesExportRecouvrement, lignesExportEngagements,
} from "../../functions/shared/financier/recouvrement.js";

const pad = (n) => String(n).padStart(2, "0");
const aujourdhui = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const jourFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "—");
const BOUTON = "rounded-xl px-3 py-2 text-sm font-bold flex items-center justify-center gap-1.5";
const PRINCIPAL = `${BOUTON} text-white bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 hover:from-ls-blue-800 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none shadow-sm`;
const SECOND = `${BOUTON} bg-white border border-slate-200 text-ls-blue-800 hover:bg-slate-50`;
const ONGLET = (a) => `px-3 py-1.5 rounded-full text-xs font-black whitespace-nowrap ${a ? "text-white bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 shadow" : "text-ls-blue-800 hover:bg-ls-blue-50"}`;
const STATUTS_FACTURE = {
  a_echoir: { nom: "À échoir", couleur: "#2F75B5" }, echue: { nom: "Échue", couleur: "#C00000" }, partielle: { nom: "Payée en partie", couleur: "#ED7D31" },
  reglee: { nom: "Réglée", couleur: "#00B050" }, avoir: { nom: "Avoir", couleur: "#7030A0" },
};
function PastilleStatut({ s }) {
  return <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-black text-white whitespace-nowrap" style={{ backgroundColor: s?.couleur || "#808080" }}>{s?.nom || "?"}</span>;
}

/** Données du recouvrement et de l'échéancier (une seule lecture, relue après chaque action) */
export function useRecouvrement(onToast) {
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState("");
  const relire = async () => {
    try { setD(await commandeFin("recouvrementFin", {})); setErreur(""); }
    catch (e) { setErreur(messageErreur(e)); }
  };
  useEffect(() => { relire(); }, []);
  const agir = async (type, data, message) => {
    try { const r = await commandeFin(type, data); if (message) onToast("✅ " + message); await relire(); return r || true; }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); return false; }
  };
  return { d, erreur, relire, agir };
}

// ================================================================= RECOUVREMENT
export function RecouvrementClients({ u, onToast }) {
  const { d, erreur, agir } = useRecouvrement(onToast);
  const [onglet, setOnglet] = useState("clients");
  const [client, setClient] = useState(null);
  const [fenetre, setFenetre] = useState(null);
  const dt = useDetail();
  if (erreur) return <div className="rounded-2xl bg-red-50 border border-red-200 p-3 text-sm text-red-800">{erreur}</div>;
  if (!d) return <ChargementZone texte="Lecture des factures et des paiements…" />;
  const s = d.synthese;
  const ficheClient = client && s.clients.find((c) => c.cle === client);
  const ouvrirFactures = (titre, liste, sens) => dt.ouvrir({
    titre, sens, unite: "F",
    lignes: liste.map((f) => ({ cle: f.id, titre: `${f.num} · ${f.clientNom || f.client}`, sous: `${jourFr(f.date)} · ${f.nature?.slice(0, 80) || ""}${f.retard > 0 ? ` · ${f.retard} j de retard` : ""}`,
      valeur: fcfa(f.reste ?? f.net), alerte: f.retard > 90, onClick: () => { dt.fermer(); setFenetre({ type: "facture", f }); } })),
  });
  const toutesOuvertes = s.clients.flatMap((c) => c.factures.filter((f) => f.reste > 0).map((f) => ({ ...f, clientNom: c.nom })));
  return (
    <div className="space-y-4">
      <EnTetePage Icone={HandCoins} decor={<IllustrationFinancier />} titre="Recouvrement clients" sousTitre="Factures émises, paiements reçus, relances et âge des créances"
        action={<div className="flex gap-2"><button className={PRINCIPAL} onClick={() => setFenetre({ type: "encaissement" })}><Wallet className="w-4 h-4" /> Paiement reçu</button>
          <button className={SECOND} onClick={() => setFenetre({ type: "facture-saisie" })}><Plus className="w-4 h-4" /> Facture</button></div>} />

      {!d.repriseFaite && d.peutGerer && <RepriseDrive agir={agir} />}

      <Bandeau>
        <div className="grid grid-cols-2 gap-2">
          <ChiffreBandeau libelle="À recouvrer" valeur={fcfa(s.total)} sous={`${s.nbFacturesOuvertes} facture(s) ouverte(s)`} accent onClick={() => ouvrirFactures("Factures ouvertes", toutesOuvertes)} />
          <ChiffreBandeau libelle="Échu (en retard)" valeur={fcfa(s.echu)} alerte={s.echu > 0} onClick={() => ouvrirFactures("Factures échues", toutesOuvertes.filter((f) => f.retard > 0), "Échéance dépassée et pas encore payée.")} />
          <ChiffreBandeau libelle="Plus de 90 jours" valeur={fcfa(s.plus90)} onClick={() => ouvrirFactures("Plus de 90 jours de retard", toutesOuvertes.filter((f) => f.retard > 90), "Créances à relancer en priorité (courrier, visite).")} />
          <ChiffreBandeau libelle="Encaissé ce mois" valeur={fcfa(s.encaisseMois)} sous={`Facturé ce mois : ${fcfa(s.factureMois)}`} onClick={() => setOnglet("encaissements")} />
        </div>
        {s.aReverser > 0 && <div className="text-[12px] text-white/85">À reverser à des clients (soldes en notre défaveur) : <b>{fcfa(s.aReverser)}</b></div>}
      </Bandeau>

      <Carte titre="Âge des créances" Icone={Clock}>
        <BarreAge tranches={s.tranches} total={s.total} onTranche={(t) => ouvrirFactures(t.nom, toutesOuvertes.filter((f) => (t.cle === "a_echoir" ? f.retard <= 0 : f.retard > (TRANCHES_AGE[TRANCHES_AGE.indexOf(t) - 1]?.max ?? -Infinity) && f.retard <= t.max)))} />
      </Carte>

      <AlertesRecouvrement s={s} d={d} onClient={setClient} setFenetre={setFenetre} />

      <div className="bg-white rounded-full p-1 shadow-sm border border-slate-100 flex gap-1 overflow-x-auto">
        {[["clients", "Clients"], ["factures", "Factures"], ["encaissements", "Paiements reçus"], ["relances", "Relances"]].map(([k, l]) => (
          <button key={k} className={ONGLET(onglet === k)} onClick={() => setOnglet(k)}>{l}</button>
        ))}
      </div>
      {onglet === "clients" && <ListeClients s={s} onClient={setClient} />}
      {onglet === "factures" && <ListeFactures d={d} s={s} onFacture={(f) => setFenetre({ type: "facture", f })} />}
      {onglet === "encaissements" && <ListeEncaissements d={d} />}
      {onglet === "relances" && <ListeRelances d={d} s={s} onRelance={() => setFenetre({ type: "relance" })} />}

      <BoutonsExport whatsapp={false} nom={`Recouvrement_${d.jour}`} lignes={() => lignesExportRecouvrement(s)} rubrique="RECOUVREMENT" onToast={onToast} />

      {ficheClient && <FicheClient c={ficheClient} d={d} onClose={() => setClient(null)} setFenetre={setFenetre} />}
      {fenetre?.type === "encaissement" && <FenetreEncaissement d={d} initial={fenetre.initial} agir={agir} onClose={() => setFenetre(null)} />}
      {fenetre?.type === "facture-saisie" && <FenetreFacture d={d} initial={fenetre.initial} agir={agir} onClose={() => setFenetre(null)} />}
      {fenetre?.type === "relance" && <FenetreRelance d={d} initial={fenetre.initial} agir={agir} onClose={() => setFenetre(null)} />}
      {fenetre?.type === "facture" && <FicheFacture f={fenetre.f} d={d} agir={agir} onClose={() => setFenetre(null)} onModifier={(f) => setFenetre({ type: "facture-saisie", initial: f })} />}
      {dt.fenetre}
    </div>
  );
}

function BarreAge({ tranches, total, onTranche }) {
  return (
    <div className="space-y-2">
      <div className="flex h-4 rounded-full overflow-hidden bg-slate-100">
        {TRANCHES_AGE.map((t) => (tranches[t.cle] > 0 ? <div key={t.cle} style={{ width: `${(100 * tranches[t.cle]) / Math.max(1, total)}%`, backgroundColor: t.couleur }} /> : null))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {TRANCHES_AGE.map((t) => (
          <button key={t.cle} onClick={() => onTranche(t)} className="flex items-center gap-2 rounded-xl px-2.5 py-1.5 hover:bg-slate-50 text-left">
            <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: t.couleur }} />
            <span className="flex-1 text-[13px] text-slate-700">{t.nom}</span>
            <span className="font-chiffres font-bold text-[13px] text-[#0B1E45]">{fcfa(tranches[t.cle])}</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          </button>
        ))}
      </div>
    </div>
  );
}

function AlertesRecouvrement({ s, d, onClient, setFenetre }) {
  const items = [];
  if (s.relancesDues.length) items.push({ Icone: PhoneCall, couleur: "bg-red-50 border-red-200 text-red-900", titre: `${s.relancesDues.length} relance(s) à faire aujourd'hui`, liste: s.relancesDues.map((c) => ({ nom: c.nom, onClick: () => onClient(c.cle) })) });
  if (s.sansRelance.length) items.push({ Icone: AlertTriangle, couleur: "bg-amber-50 border-amber-200 text-amber-900", titre: `${s.sansRelance.length} client(s) en retard sans relance depuis 30 jours`, liste: s.sansRelance.map((c) => ({ nom: `${c.nom} (${fcfa(c.echu)})`, onClick: () => onClient(c.cle) })) });
  if (d.chequesNonRattaches.length) items.push({ Icone: Banknote, couleur: "bg-ls-blue-50 border-ls-blue-100 text-ls-blue-900", titre: `${d.chequesNonRattaches.length} chèque(s) client de l'onglet Clients pas encore rattaché(s) au recouvrement`, liste: d.chequesNonRattaches.map((o) => ({ nom: `${o.client} · n° ${o.numero} · ${fcfa(o.montant)}`, onClick: () => setFenetre({ type: "encaissement", initial: { operationId: o.id, client: o.client, montant: o.montant, date: o.date, mode: "cheque", ref: o.numero } }) })) });
  if (s.ecartsReprise.length) items.push({ Icone: FileWarning, couleur: "bg-amber-50 border-amber-200 text-amber-900", titre: "Écarts de reprise du Drive à justifier", liste: s.ecartsReprise.map((e) => ({ nom: `${e.nom} : ${fcfa(e.montant)}`, onClick: () => onClient(e.cle) })) });
  if (s.aConfirmer.length) items.push({ Icone: FileWarning, couleur: "bg-amber-50 border-amber-200 text-amber-900", titre: `${s.aConfirmer.length} facture(s) sans point des arriérés : paiement à confirmer`, liste: s.aConfirmer.map((f) => ({ nom: `${f.num} · ${f.clientNom} · ${fcfa(f.net)}`, onClick: () => setFenetre({ type: "facture", f }) })) });
  if (s.horsPoint.length) items.push({ Icone: Inbox, couleur: "bg-slate-50 border-slate-200 text-slate-700", titre: `${s.horsPoint.length} facture(s) du chiffre d'affaires absentes du point des arriérés (non comptées)`, liste: s.horsPoint.map((f) => ({ nom: `${f.num} · ${f.clientNom} · ${fcfa(f.net)}`, onClick: () => setFenetre({ type: "facture", f }) })) });
  if (!items.length) return null;
  return (
    <div className="space-y-2">
      {items.map((it, i) => <BlocAlerte key={i} {...it} />)}
    </div>
  );
}
function BlocAlerte({ Icone, couleur, titre, liste }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <div className={`rounded-2xl border p-3 ${couleur}`}>
      <button onClick={() => setOuvert(!ouvert)} className="w-full flex items-center gap-2 text-left text-sm font-black"><Icone className="w-4 h-4 shrink-0" /><span className="flex-1">{titre}</span><ChevronRight className={`w-4 h-4 transition-transform ${ouvert ? "rotate-90" : ""}`} /></button>
      {ouvert && <div className="mt-2 space-y-1">{liste.slice(0, 60).map((l, i) => <button key={i} onClick={l.onClick} className="block w-full text-left text-[13px] rounded-lg px-2 py-1 bg-white/70 hover:bg-white mot-entier">{l.nom}</button>)}</div>}
    </div>
  );
}

function ListeClients({ s, onClient }) {
  const [q, setQ] = useState("");
  const liste = s.clients.filter((c) => (c.solde !== 0 || c.facture !== 0) && c.nom.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-2">
      <div className="relative"><Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un client…" className={`${classeChamp} pl-9`} /></div>
      {liste.map((c) => (
        <button key={c.cle} onClick={() => onClient(c.cle)} className={`w-full text-left bg-white rounded-2xl border-l-4 border border-slate-100 shadow-sm p-3 hover:shadow-md ${c.echu > 0 ? "border-l-red-500" : c.solde > 0 ? "border-l-ls-blue-500" : c.solde < 0 ? "border-l-purple-500" : "border-l-emerald-500"}`}>
          <div className="flex items-start gap-2">
            <div className="flex-1 min-w-0">
              <div className="font-black text-[#0B1E45] mot-entier">{c.nom}</div>
              <div className="text-[12px] text-slate-500">{c.factures.filter((f) => f.reste > 0).length} facture(s) ouverte(s){c.retardMax > 0 ? ` · ${c.retardMax} j de retard max` : ""}{c.derniereRelance ? ` · relancé le ${jourFr(c.derniereRelance.date)}` : c.echu > 0 ? " · jamais relancé" : ""}</div>
            </div>
            <div className="text-right shrink-0">
              <div className={`font-chiffres font-black ${c.solde < 0 ? "text-purple-700" : "text-[#0B1E45]"}`}>{fcfa(c.solde)}</div>
              {c.echu > 0 && <div className="text-[11px] font-bold text-red-600">dont échu {fcfa(c.echu)}</div>}
              {c.solde < 0 && <div className="text-[11px] font-bold text-purple-700">à reverser</div>}
            </div>
          </div>
        </button>
      ))}
    </div>
  );
}

function ListeFactures({ d, s, onFacture }) {
  const [q, setQ] = useState("");
  const [filtre, setFiltre] = useState("ouvertes");
  const toutes = s.clients.flatMap((c) => c.factures.map((f) => ({ ...f, clientNom: c.nom })));
  const exclues = d.factures.filter((f) => f.exclu || f.annule).map((f) => ({ ...f, statut: f.annule ? "annulee" : "hors" }));
  const base = filtre === "hors" ? exclues : toutes.filter((f) => (filtre === "ouvertes" ? f.reste > 0 : filtre === "echues" ? f.retard > 0 && f.reste > 0 : filtre === "reglees" ? f.statut === "reglee" : true));
  const t = q.toLowerCase();
  const liste = base.filter((f) => !t || [f.num, f.clientNom, f.nature].join(" ").toLowerCase().includes(t)).sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  return (
    <div className="space-y-2">
      <div className="flex gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[180px]"><Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="N°, client, objet…" className={`${classeChamp} pl-9`} /></div>
        <Select value={filtre} onChange={(e) => setFiltre(e.target.value)} className={classeChamp} aria-label="Factures">
          <option value="ouvertes">Pas encore payées</option><option value="echues">Échues</option><option value="reglees">Réglées</option><option value="toutes">Toutes</option><option value="hors">Annulées ou hors solde</option>
        </Select>
      </div>
      <Tableau lignes={liste} onLigne={onFacture} vide="Aucune facture." largeurMin={620} colonnes={[
        { titre: "N°", rendu: (f) => <span className="font-mono text-[12px]">{f.num}</span> },
        { titre: "Date", rendu: (f) => jourFr(f.date) },
        { titre: "Client", rendu: (f) => <span className="mot-entier">{f.clientNom}</span> },
        { titre: "Net", classe: "text-right", rendu: (f) => fcfa(f.net) },
        { titre: "Reste", classe: "text-right", rendu: (f) => (f.reste != null ? fcfa(f.reste) : "—") },
        { titre: "État", rendu: (f) => (f.statut === "annulee" ? <PastilleStatut s={{ nom: "Annulée", couleur: "#808080" }} /> : f.statut === "hors" ? <PastilleStatut s={{ nom: "Hors solde", couleur: "#94A3B8" }} /> : <PastilleStatut s={STATUTS_FACTURE[f.statut]} />) },
      ]} />
    </div>
  );
}

function ListeEncaissements({ d }) {
  const liste = d.encaissements.filter((e) => !e.annule).sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  return <Tableau lignes={liste} vide="Aucun paiement reçu enregistré." largeurMin={600} colonnes={[
    { titre: "Date", rendu: (e) => jourFr(e.date) },
    { titre: "Client", rendu: (e) => <span className="mot-entier">{e.clientNom || e.client}</span> },
    { titre: "Mode", rendu: (e) => `${MODES_ENCAISSEMENT[e.mode] || e.mode || "—"}${e.ref ? ` ${e.ref}` : ""}` },
    { titre: "Banque", rendu: (e) => e.banque || "—" },
    { titre: "Montant", classe: "text-right", rendu: (e) => <span className={e.mode === "ecart_reprise" ? "text-amber-700" : ""}>{fcfa(e.montant)}</span> },
  ]} />;
}

function ListeRelances({ d, s, onRelance }) {
  const liste = d.relances.filter((r) => !r.annule).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  return (
    <div className="space-y-2">
      <button className={`${PRINCIPAL} w-full`} onClick={onRelance}><PhoneCall className="w-4 h-4" /> Noter une relance</button>
      {s.relancesDues.length > 0 && <div className="rounded-2xl bg-red-50 border border-red-200 p-3 text-sm text-red-900">À relancer aujourd'hui : {s.relancesDues.map((c) => c.nom).join(", ")}</div>}
      <Tableau lignes={liste} vide="Aucune relance notée." largeurMin={620} colonnes={[
        { titre: "Date", rendu: (r) => jourFr(r.date) },
        { titre: "Client", rendu: (r) => <span className="mot-entier">{r.clientNom || r.client}</span> },
        { titre: "Type", rendu: (r) => TYPES_RELANCE[r.type] || r.type },
        { titre: "Ce qui a été dit", rendu: (r) => <span className="mot-entier text-[12px]">{r.note}{r.promesse ? ` · promesse : ${jourFr(r.promesse)}${r.montantPromis ? ` (${fcfa(r.montantPromis)})` : ""}` : ""}</span> },
        { titre: "Prochaine", rendu: (r) => jourFr(r.prochaine) },
      ]} />
    </div>
  );
}

function FicheClient({ c, d, onClose, setFenetre }) {
  return (
    <Fenetre titre={c.nom} Icone={Users} sous={`Solde ${fcfa(c.solde)} · échu ${fcfa(c.echu)}`} onClose={onClose}>
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          {[["Facturé", c.facture], ["Encaissé", c.encaisse], ["Solde", c.solde]].map(([l, v]) => (
            <div key={l} className="rounded-2xl bg-ls-blue-50 border border-ls-blue-100 p-2 text-center"><div className="text-[11px] font-bold text-ls-blue-700">{l}</div><ValeurAjustee className="font-chiffres font-black text-[#0B1E45]">{fcfa(v)}</ValeurAjustee></div>
          ))}
        </div>
        {c.ecartReprise ? <div className="rounded-xl bg-amber-50 border border-amber-200 p-2 text-[12px] text-amber-900">Écart de reprise du Drive à justifier : {fcfa(c.ecartReprise)} (le solde a été ramené au point des arriérés de la comptabilité).</div> : null}
        {c.promesse && <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2 text-[12px] text-emerald-900">Promesse de paiement le {jourFr(c.promesse.promesse)}{c.promesse.montantPromis ? ` : ${fcfa(c.promesse.montantPromis)}` : ""}.</div>}
        <div className="grid grid-cols-3 gap-2">
          <button className={PRINCIPAL} onClick={() => setFenetre({ type: "encaissement", initial: { client: c.nom } })}><Wallet className="w-4 h-4" /> Paiement</button>
          <button className={SECOND} onClick={() => setFenetre({ type: "relance", initial: { client: c.nom } })}><PhoneCall className="w-4 h-4" /> Relance</button>
          <button className={SECOND} onClick={() => setFenetre({ type: "facture-saisie", initial: { client: c.nom } })}><Plus className="w-4 h-4" /> Facture</button>
        </div>
        <div className="text-sm font-black text-[#0B1E45]">Factures</div>
        <Tableau lignes={c.factures.slice().reverse()} onLigne={(f) => setFenetre({ type: "facture", f: { ...f, clientNom: c.nom } })} vide="Aucune facture." largeurMin={520} colonnes={[
          { titre: "N°", rendu: (f) => <span className="font-mono text-[12px]">{f.num}</span> },
          { titre: "Date", rendu: (f) => jourFr(f.date) },
          { titre: "Net", classe: "text-right", rendu: (f) => fcfa(f.net) },
          { titre: "Reste", classe: "text-right", rendu: (f) => fcfa(f.reste) },
          { titre: "État", rendu: (f) => <PastilleStatut s={STATUTS_FACTURE[f.statut]} /> },
        ]} />
        <div className="text-sm font-black text-[#0B1E45]">Paiements reçus</div>
        <Tableau lignes={c.encaissements} vide="Aucun paiement." largeurMin={420} colonnes={[
          { titre: "Date", rendu: (e) => jourFr(e.date) },
          { titre: "Mode", rendu: (e) => `${MODES_ENCAISSEMENT[e.mode] || e.mode || "—"}${e.ref ? ` ${e.ref}` : ""}` },
          { titre: "Montant", classe: "text-right", rendu: (e) => fcfa(e.montant) },
        ]} />
        <div className="text-sm font-black text-[#0B1E45]">Relances</div>
        <Tableau lignes={c.relances} vide="Aucune relance." largeurMin={420} colonnes={[
          { titre: "Date", rendu: (r) => jourFr(r.date) },
          { titre: "Type", rendu: (r) => TYPES_RELANCE[r.type] || r.type },
          { titre: "Note", rendu: (r) => <span className="mot-entier text-[12px]">{r.note}</span> },
        ]} />
      </div>
    </Fenetre>
  );
}

function FicheFacture({ f, d, agir, onClose, onModifier }) {
  const [motif, setMotif] = useState("");
  const brute = d.factures.find((x) => x.id === f.id) || f;
  const info = [
    ["Client", brute.clientNom || brute.client], ["N° de facture", brute.num], ["Date", jourFr(brute.date)], ["Échéance", jourFr(f.echeanceCalc || brute.echeance)],
    ["Objet", brute.nature], ["Période", brute.periode], ["Montant HT", brute.caht != null ? fcfa(brute.caht) : ""], ["TVA", brute.tva != null ? fcfa(brute.tva) : ""],
    ["Montant TTC", brute.ttc != null ? fcfa(brute.ttc) : ""], ...Object.entries(brute.deductions || {}).map(([k, v]) => [`Déduction : ${k}`, fcfa(v)]),
    ["Net à payer", fcfa(brute.net)], ["Réglé", f.regle != null ? fcfa(f.regle) : ""], ["Reste", f.reste != null ? fcfa(f.reste) : ""],
    ["Code chantier", brute.codeChantier], ["Bon de commande", brute.bonCommande], ["Observation", brute.observation], ["Situation (Drive)", brute.situation],
    ["Origine", brute.origine === "drive" ? `Reprise du Drive · ${brute.source || ""}` : "Saisie dans l'application"],
  ].filter(([, v]) => v);
  return (
    <Fenetre titre={`Facture ${brute.num}`} Icone={FileText} sous={brute.clientNom || brute.client} onClose={onClose}>
      <div className="space-y-3">
        {brute.annule && <div className="rounded-xl bg-slate-100 p-2 text-[13px]">Annulée : {brute.annule.motif}</div>}
        {brute.exclu && <div className="rounded-xl bg-amber-50 border border-amber-200 p-2 text-[13px] text-amber-900">{brute.motifExclusion || "Facture laissée hors du solde."}</div>}
        {brute.aConfirmer && !brute.exclu && <div className="rounded-xl bg-amber-50 border border-amber-200 p-2 text-[13px] text-amber-900">Client sans point des arriérés dans le Drive : le paiement de cette facture est à confirmer.</div>}
        <div className="rounded-2xl border border-slate-100 divide-y divide-slate-100">
          {info.map(([l, v]) => <div key={l} className="flex gap-3 px-3 py-1.5 text-[13px]"><span className="w-32 shrink-0 text-slate-500">{l}</span><span className="flex-1 mot-entier font-semibold text-[#0B1E45]">{v}</span></div>)}
        </div>
        {d.peutGerer && !brute.annule && (
          <div className="space-y-2">
            <input value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Motif (obligatoire pour annuler ou changer le solde)" className={classeChamp} />
            <div className="grid grid-cols-2 gap-2">
              <button className={SECOND} onClick={() => onModifier(brute)}><Pencil className="w-4 h-4" /> Modifier</button>
              {(brute.exclu || brute.aConfirmer)
                ? <button className={PRINCIPAL} disabled={motif.trim().length < 4} onClick={async () => (await agir("compterFactureFin", { id: brute.id, compter: true, motif }, "Facture comptée dans le solde")) && onClose()}><CheckCircle2 className="w-4 h-4" /> La compter</button>
                : <button className={SECOND} disabled={motif.trim().length < 4} onClick={async () => (await agir("compterFactureFin", { id: brute.id, compter: false, motif }, "Facture laissée hors du solde")) && onClose()}><Inbox className="w-4 h-4" /> Hors solde</button>}
              <button className={`${BOUTON} col-span-2 text-white bg-gradient-to-r from-red-600 to-red-500 disabled:from-slate-300 disabled:to-slate-300`} disabled={motif.trim().length < 4}
                onClick={async () => (await agir("annulerFactureFin", { id: brute.id, motif }, "Facture annulée")) && onClose()}><Ban className="w-4 h-4" /> Annuler la facture</button>
            </div>
          </div>
        )}
        {Array.isArray(brute.histo) && brute.histo.length > 0 && (
          <div className="text-[12px] text-slate-500 space-y-0.5"><div className="font-black text-slate-700 flex items-center gap-1"><History className="w-3.5 h-3.5" /> Historique</div>
            {brute.histo.map((h, i) => <div key={i}>{new Date(h.at).toLocaleString("fr-FR")} · {h.par?.nom} · {h.action}{h.note ? ` : ${h.note}` : ""}</div>)}</div>
        )}
      </div>
    </Fenetre>
  );
}

function ListeClientsChoix({ d, value, onChange }) {
  return (
    <>
      <input list="ls-clients-recouvrement" value={value} onChange={(e) => onChange(e.target.value)} placeholder="Nom du client" className={classeChamp} />
      <datalist id="ls-clients-recouvrement">{d.clients.map((c) => <option key={c.cle} value={c.nom} />)}</datalist>
    </>
  );
}

function FenetreFacture({ d, initial, agir, onClose }) {
  const modif = !!initial?.id;
  const [v, setV] = useState({ client: initial?.clientNom || initial?.client || "", num: "", date: aujourdhui(), echeance: "", nature: "", periode: "", caht: "", tva: "", ttc: "", net: "", codeChantier: "", bonCommande: "", observation: "", avoir: false, ...(modif ? { ...initial, client: initial.clientNom || initial.client } : {}) });
  const [motif, setMotif] = useState("");
  const maj = (x) => setV((p) => ({ ...p, ...x }));
  const ttcCalc = v.caht !== "" && v.caht != null ? Math.round(Number(v.caht || 0) + Number(v.tva || 0)) : null;
  return (
    <Fenetre titre={modif ? `Modifier la facture ${initial.num}` : "Nouvelle facture client"} Icone={FileText} onClose={onClose}>
      <div className="space-y-2.5">
        <Champ label="Client" requis><ListeClientsChoix d={d} value={v.client} onChange={(client) => maj({ client })} /></Champ>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Champ label="N° de facture" requis><input value={v.num} onChange={(e) => maj({ num: e.target.value })} className={classeChamp} /></Champ>
          <Champ label="Date de la facture" requis><input type="date" value={v.date} onChange={(e) => maj({ date: e.target.value })} className={classeChamp} /></Champ>
          <Champ label="Échéance (sinon 30 jours)"><input type="date" value={v.echeance || ""} onChange={(e) => maj({ echeance: e.target.value })} className={classeChamp} /></Champ>
          <Champ label="Période"><input value={v.periode || ""} onChange={(e) => maj({ periode: e.target.value })} placeholder="Du 21/11 au 20/12/2026" className={classeChamp} /></Champ>
        </div>
        <Champ label="Objet (prestation, site)" requis><input value={v.nature} onChange={(e) => maj({ nature: e.target.value })} placeholder="Location journalière de camions 12 roues – Tongon" className={classeChamp} /></Champ>
        <div className="grid grid-cols-3 gap-2">
          <Champ label="Montant HT"><input inputMode="numeric" value={v.caht ?? ""} onChange={(e) => maj({ caht: e.target.value })} className={classeChamp} /></Champ>
          <Champ label="TVA"><input inputMode="numeric" value={v.tva ?? ""} onChange={(e) => maj({ tva: e.target.value })} className={classeChamp} /></Champ>
          <Champ label="TTC"><input inputMode="numeric" value={v.ttc ?? ""} onChange={(e) => maj({ ttc: e.target.value })} placeholder={ttcCalc != null ? String(ttcCalc) : ""} className={classeChamp} /></Champ>
        </div>
        <Champ label="Net à payer (après carburant, retenues…)" requis><input inputMode="numeric" value={v.net ?? ""} onChange={(e) => maj({ net: e.target.value })} placeholder="Si vide : le TTC" className={classeChamp} /></Champ>
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Code chantier"><input value={v.codeChantier || ""} onChange={(e) => maj({ codeChantier: e.target.value })} className={classeChamp} /></Champ>
          <Champ label="Bon de commande"><input value={v.bonCommande || ""} onChange={(e) => maj({ bonCommande: e.target.value })} className={classeChamp} /></Champ>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!v.avoir} onChange={(e) => maj({ avoir: e.target.checked })} /> C'est un avoir (montant négatif)</label>
        <Champ label="Observation"><textarea value={v.observation || ""} onChange={(e) => maj({ observation: e.target.value })} className={classeChamp} rows={2} /></Champ>
        {modif && <Champ label="Motif de la modification" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>}
        <button className={`${PRINCIPAL} w-full py-3`} onClick={async () => {
          const net = v.net === "" || v.net == null ? (v.ttc !== "" && v.ttc != null ? v.ttc : ttcCalc) : v.net;
          (await agir("enregistrerFactureFin", { ...v, ttc: v.ttc === "" ? ttcCalc : v.ttc, net, motif, id: modif ? initial.id : undefined }, modif ? "Facture modifiée" : "Facture enregistrée")) && onClose();
        }}><CheckCircle2 className="w-4 h-4" /> Enregistrer</button>
      </div>
    </Fenetre>
  );
}

function FenetreEncaissement({ d, initial, agir, onClose }) {
  const [v, setV] = useState({ client: "", date: aujourdhui(), montant: "", mode: "cheque", ref: "", banque: "", factures: [], observation: "", ...(initial || {}) });
  const maj = (x) => setV((p) => ({ ...p, ...x }));
  const cle = useMemo(() => d.clients.find((c) => c.nom.toLowerCase() === v.client.toLowerCase())?.cle, [v.client, d.clients]);
  const ouvertes = cle ? (d.synthese.clients.find((c) => c.cle === cle)?.factures || []).filter((f) => f.reste > 0) : [];
  const basculer = (id) => maj({ factures: v.factures.includes(id) ? v.factures.filter((x) => x !== id) : [...v.factures, id] });
  return (
    <Fenetre titre="Paiement reçu d'un client" Icone={Wallet} sous={initial?.operationId ? "Rattacher un chèque déjà enregistré" : ""} onClose={onClose}>
      <div className="space-y-2.5">
        <Champ label="Client" requis><ListeClientsChoix d={d} value={v.client} onChange={(client) => maj({ client, factures: [] })} /></Champ>
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Date de réception" requis><input type="date" value={v.date} onChange={(e) => maj({ date: e.target.value })} className={classeChamp} /></Champ>
          <Champ label="Montant reçu" requis><input inputMode="numeric" value={v.montant} onChange={(e) => maj({ montant: e.target.value })} className={classeChamp} /></Champ>
        </div>
        <Champ label="Mode" requis>
          <Select value={v.mode} onChange={(e) => maj({ mode: e.target.value })} className={classeChamp} disabled={!!initial?.operationId}>
            {Object.entries(MODES_ENCAISSEMENT).filter(([k]) => !["ecart_reprise", "mixte"].includes(k)).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </Champ>
        <div className="grid grid-cols-2 gap-2">
          <Champ label={v.mode === "cheque" ? "N° du chèque" : v.mode === "traite" ? "N° de la traite" : "Référence"} requis={["cheque", "traite"].includes(v.mode)}><input value={v.ref} onChange={(e) => maj({ ref: e.target.value })} className={classeChamp} /></Champ>
          <Champ label={v.mode === "cheque" ? "Banque du client" : "Banque"}><input value={v.banque} onChange={(e) => maj({ banque: e.target.value })} className={classeChamp} /></Champ>
        </div>
        {v.mode === "cheque" && !initial?.operationId && <div className="rounded-xl bg-ls-blue-50 border border-ls-blue-100 p-2 text-[12px] text-ls-blue-900">Le chèque apparaîtra aussi dans l'onglet Clients pour son dépôt et son encaissement en banque.</div>}
        {ouvertes.length > 0 && (
          <Champ label="Factures payées (sinon : les plus anciennes d'abord)">
            <div className="space-y-1 max-h-52 overflow-auto">
              {ouvertes.map((f) => (
                <label key={f.id} className="flex items-center gap-2 rounded-xl border border-slate-100 px-2 py-1.5 text-[13px]">
                  <input type="checkbox" checked={v.factures.includes(f.id)} onChange={() => basculer(f.id)} />
                  <span className="flex-1 mot-entier">{f.num} · {jourFr(f.date)}</span><span className="font-chiffres font-bold">{fcfa(f.reste)}</span>
                </label>
              ))}
            </div>
          </Champ>
        )}
        <Champ label="Observation"><input value={v.observation} onChange={(e) => maj({ observation: e.target.value })} className={classeChamp} /></Champ>
        <button className={`${PRINCIPAL} w-full py-3`} onClick={async () => (await agir("enregistrerEncaissementFin", v, "Paiement enregistré")) && onClose()}><CheckCircle2 className="w-4 h-4" /> Enregistrer le paiement</button>
      </div>
    </Fenetre>
  );
}

function FenetreRelance({ d, initial, agir, onClose }) {
  const [v, setV] = useState({ client: "", date: aujourdhui(), type: "appel", contact: "", note: "", promesse: "", montantPromis: "", prochaine: "", ...(initial || {}) });
  const maj = (x) => setV((p) => ({ ...p, ...x }));
  return (
    <Fenetre titre="Noter une relance" Icone={PhoneCall} onClose={onClose}>
      <div className="space-y-2.5">
        <Champ label="Client" requis><ListeClientsChoix d={d} value={v.client} onChange={(client) => maj({ client })} /></Champ>
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Date" requis><input type="date" value={v.date} onChange={(e) => maj({ date: e.target.value })} className={classeChamp} /></Champ>
          <Champ label="Type" requis><Select value={v.type} onChange={(e) => maj({ type: e.target.value })} className={classeChamp}>{Object.entries(TYPES_RELANCE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Champ>
        </div>
        <Champ label="Personne contactée"><input value={v.contact} onChange={(e) => maj({ contact: e.target.value })} className={classeChamp} /></Champ>
        <Champ label="Ce qui a été dit ou envoyé" requis><textarea value={v.note} onChange={(e) => maj({ note: e.target.value })} rows={3} className={classeChamp} /></Champ>
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Paiement promis le"><input type="date" value={v.promesse} onChange={(e) => maj({ promesse: e.target.value })} className={classeChamp} /></Champ>
          <Champ label="Montant promis"><input inputMode="numeric" value={v.montantPromis} onChange={(e) => maj({ montantPromis: e.target.value })} className={classeChamp} /></Champ>
        </div>
        <Champ label="Prochaine relance le"><input type="date" value={v.prochaine} onChange={(e) => maj({ prochaine: e.target.value })} className={classeChamp} /></Champ>
        <button className={`${PRINCIPAL} w-full py-3`} onClick={async () => (await agir("noterRelanceFin", v, "Relance notée")) && onClose()}><CheckCircle2 className="w-4 h-4" /> Enregistrer</button>
      </div>
    </Fenetre>
  );
}

function RepriseDrive({ agir }) {
  const [ap, setAp] = useState(null);
  const [encours, setEncours] = useState(false);
  return (
    <div className="rounded-2xl border-2 border-dashed border-ls-blue-200 bg-white p-3 space-y-2">
      <div className="text-sm font-black text-[#0B1E45] flex items-center gap-1.5"><Download className="w-4 h-4" /> Reprendre le recouvrement du Drive</div>
      <p className="text-[12px] text-slate-600">Factures et paiements du point des arriérés et du chiffre d'affaires 2026, dettes fournisseurs et sous-traitants (copies lues le 22/12/2026, le Drive n'est pas modifié). À faire une seule fois.</p>
      {ap && <div className="text-[12px] rounded-xl bg-ls-blue-50 p-2 text-ls-blue-900">{ap.factures} factures (dont {ap.horsPoint} hors du point des arriérés), {ap.encaissements} paiements, {ap.engagements} dépenses ({fcfa(ap.aPayer)} à payer). Total du point des arriérés : {fcfa(ap.recapTotal)}. {ap.deja ? `${ap.deja} déjà repris.` : ""}</div>}
      <div className="grid grid-cols-2 gap-2">
        <button className={SECOND} disabled={encours} onClick={async () => { setEncours(true); const r = await agir("importerRecouvrementDrive", { mode: "apercu" }); setEncours(false); if (r) setAp(r); }}>Voir ce qui sera repris</button>
        <button className={PRINCIPAL} disabled={!ap || encours} onClick={async () => { setEncours(true); await agir("importerRecouvrementDrive", { mode: "importer" }, "Reprise du Drive faite"); setEncours(false); }}>Reprendre</button>
      </div>
    </div>
  );
}

// ================================================================= ÉCHÉANCIER DES DÉPENSES
export function EcheancierDepenses({ u, cfg, onToast }) {
  const { d, erreur, agir } = useRecouvrement(onToast);
  const [onglet, setOnglet] = useState("a_payer");
  const [fenetre, setFenetre] = useState(null);
  const dt = useDetail();
  if (erreur) return <div className="rounded-2xl bg-red-50 border border-red-200 p-3 text-sm text-red-800">{erreur}</div>;
  if (!d) return <ChargementZone texte="Lecture des dépenses à payer…" />;
  const s = d.echeancier;
  const cheques = historiqueCheques(d.engagements);
  const ouvrirListe = (titre, liste, sens) => dt.ouvrir({ titre, sens, lignes: liste.map((e) => ({ cle: e.id, titre: e.fournisseur, sous: `${jourFr(e.dateCle || e.echeance)} · ${e.designation}`, valeur: fcfa(e.montant), alerte: e.periode === "retard", onClick: () => { dt.fermer(); setFenetre({ type: "engagement", e }); } })) });
  const groupes = [["retard", "En retard", s.retard], ["semaine", "Dans les 7 jours", s.semaine], ["mois", "Dans les 30 jours", s.mois], ["plus_tard", "Plus tard", s.plusTard], ["sans_date", "Sans échéance", s.sansDate]];
  return (
    <div className="space-y-4">
      <EnTetePage Icone={CalendarClock} decor={<IllustrationFinancier />} titre="Échéancier des dépenses" sousTitre="Ce qui reste à payer par chèque, traite ou virement, et les chèques émis"
        action={<button className={PRINCIPAL} onClick={() => setFenetre({ type: "saisie" })}><Plus className="w-4 h-4" /> Dépense à payer</button>} />
      <Bandeau>
        <div className="grid grid-cols-2 gap-2">
          <ChiffreBandeau libelle="Total à payer" valeur={fcfa(s.total)} sous={`${s.lignes.length} dépense(s)`} accent onClick={() => ouvrirListe("Toutes les dépenses à payer", s.lignes)} />
          <ChiffreBandeau libelle="En retard" valeur={fcfa(s.sommes.retard)} alerte={s.sommes.retard > 0} onClick={() => ouvrirListe("Dépenses en retard", s.retard, "Échéance dépassée : à payer ou à renégocier.")} />
          <ChiffreBandeau libelle="Dans les 7 jours" valeur={fcfa(s.sommes.semaine)} onClick={() => ouvrirListe("À payer dans les 7 jours", s.semaine)} />
          <ChiffreBandeau libelle="Chèques émis non débités" valeur={fcfa(s.sommes.chequesEmis)} sous={`${s.chequesEmis.length} chèque(s)`} onClick={() => ouvrirListe("Chèques émis pas encore débités", s.chequesEmis, "Prévoir le solde en banque pour leur encaissement.")} />
        </div>
      </Bandeau>
      <div className="bg-white rounded-full p-1 shadow-sm border border-slate-100 flex gap-1 overflow-x-auto">
        {[["a_payer", "À payer"], ["fournisseurs", "Par fournisseur"], ["cheques", "Chèques émis"], ["payees", "Payées"]].map(([k, l]) => <button key={k} className={ONGLET(onglet === k)} onClick={() => setOnglet(k)}>{l}</button>)}
      </div>
      {onglet === "a_payer" && groupes.filter(([, , l]) => l.length).map(([k, titre, l]) => (
        <Carte key={k} titre={`${titre} · ${fcfa(l.reduce((x, e) => x + e.montant, 0))}`} Icone={k === "retard" ? AlertTriangle : CalendarClock}>
          <div className="space-y-2">{l.map((e) => <CarteEngagement key={e.id} e={e} onClick={() => setFenetre({ type: "engagement", e })} />)}</div>
        </Carte>
      ))}
      {onglet === "a_payer" && !s.lignes.length && <div className="rounded-2xl border-2 border-dashed border-slate-200 p-6 text-center text-sm text-slate-500"><Inbox className="w-7 h-7 mx-auto text-slate-300 mb-1" />Rien à payer.</div>}
      {onglet === "fournisseurs" && <Tableau lignes={s.parFournisseur} vide="Rien à payer." largeurMin={420} onLigne={(f) => ouvrirListe(f.nom, s.lignes.filter((e) => e.fournisseur === f.nom))} colonnes={[
        { titre: "Fournisseur", rendu: (f) => <span className="mot-entier">{f.nom}</span> },
        { titre: "Dépenses", classe: "text-right", rendu: (f) => f.nb },
        { titre: "Total", classe: "text-right", rendu: (f) => fcfa(f.total) },
        { titre: "Dont en retard", classe: "text-right", rendu: (f) => (f.retard ? <span className="text-red-600">{fcfa(f.retard)}</span> : "—") },
      ]} />}
      {onglet === "cheques" && <Tableau lignes={cheques} cle={(c, i) => c.cle || i} vide="Aucun chèque émis enregistré." largeurMin={560} onLigne={(c) => setFenetre({ type: "engagement", e: d.engagements.find((x) => x.id === c.id) })} colonnes={[
        { titre: "Date", rendu: (c) => jourFr(c.date) }, { titre: "N°", rendu: (c) => <span className="font-mono text-[12px]">{c.num}</span> }, { titre: "Banque", rendu: (c) => c.banque || "—" },
        { titre: "Bénéficiaire", rendu: (c) => <span className="mot-entier">{c.fournisseur}</span> }, { titre: "Montant", classe: "text-right", rendu: (c) => fcfa(c.montant) },
        { titre: "Passage prévu", rendu: (c) => (c.statut === "cheque_emis" ? (c.encaissementPrevu ? jourFr(c.encaissementPrevu) : <span className="text-amber-700">à indiquer</span>) : "—") },
        { titre: "État", rendu: (c) => <PastilleStatut s={STATUTS_ENGAGEMENT[c.statut]} /> },
      ]} />}
      {onglet === "payees" && <Tableau lignes={s.payes.slice().sort((a, b) => String(b.paiement?.date || b.date || "").localeCompare(String(a.paiement?.date || a.date || "")))} vide="Aucune dépense payée." largeurMin={520} onLigne={(e) => setFenetre({ type: "engagement", e })} colonnes={[
        { titre: "Payée le", rendu: (e) => jourFr(e.paiement?.date || e.date) }, { titre: "Bénéficiaire", rendu: (e) => <span className="mot-entier">{e.fournisseur}</span> },
        { titre: "Objet", rendu: (e) => <span className="mot-entier text-[12px]">{e.designation}</span> }, { titre: "Montant", classe: "text-right", rendu: (e) => fcfa(e.montant) },
      ]} />}
      <BoutonsExport whatsapp={false} nom={`Echeancier_depenses_${d.jour}`} lignes={() => lignesExportEngagements(s)} rubrique="ÉCHÉANCIER DES DÉPENSES" onToast={onToast} />
      {fenetre?.type === "saisie" && <FenetreEngagement initial={fenetre.initial} agir={agir} onClose={() => setFenetre(null)} />}
      {fenetre?.type === "engagement" && fenetre.e && <FicheEngagement e={fenetre.e} d={d} cfg={cfg} agir={agir} onClose={() => setFenetre(null)} onModifier={(e) => setFenetre({ type: "saisie", initial: e })} />}
      {dt.fenetre}
    </div>
  );
}

/** Chèque d'une dépense vu comme une opération fournisseur (compte à rebours, changement de date) */
const opDuCheque = (e, c) => ({ id: c.operationId, categorie: "fournisseur", statut: c.statutOp || "emis", encaissementPrevu: c.encaissementPrevu || "", dateEmission: c.date || "",
  montant: Number(c.montant) || 0, fournisseur: e.fournisseur, numero: c.num || "", reports: c.reports || [] });

function CarteEngagement({ e, onClick }) {
  const st = STATUTS_ENGAGEMENT[e.statut];
  const cs = (e.cheques || []).filter((c) => !c.annule && c.statutOp !== "annule");
  const prochain = cs.filter((c) => (!c.statutOp || c.statutOp === "emis") && c.operationId).map((c) => opDuCheque(e, c)).sort((a, b) => String(a.encaissementPrevu || "9").localeCompare(String(b.encaissementPrevu || "9")))[0];
  return (
    <button onClick={onClick} className="w-full text-left bg-white rounded-2xl border border-slate-100 border-l-4 shadow-sm p-3 hover:shadow-md" style={{ borderLeftColor: st?.couleur }}>
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <div className="font-black text-[#0B1E45] mot-entier">{e.fournisseur}</div>
          <div className="text-[12px] text-slate-600 mot-entier">{e.designation}</div>
          <div className="text-[11.5px] text-slate-500 mt-0.5">{MODES_PAIEMENT[e.modePrevu] || ""}{e.dateCle ? ` · échéance ${jourFr(e.dateCle)}` : " · sans échéance"}{e.retard > 0 ? ` · ${e.retard} j de retard` : ""}{cs.length === 1 && cs[0].num ? ` · chèque n° ${cs[0].num}` : ""}</div>
          {(cs.length > 1 || (cs.length && e.resteAEmettre > 0) || prochain) && (
            <div className="flex flex-wrap items-center gap-1 mt-1 text-[11px]">
              {cs.length > 1 && <span className="px-1.5 py-0.5 rounded-md bg-violet-50 text-violet-700 font-bold">{cs.length} chèques</span>}
              {cs.length > 0 && e.resteAEmettre > 0 && <span className="px-1.5 py-0.5 rounded-md bg-red-50 text-red-700 font-bold">Reste {fcfa(e.resteAEmettre)}</span>}
              {prochain && <Rebours op={prochain} />}
            </div>
          )}
        </div>
        <div className="text-right shrink-0"><div className="font-chiffres font-black text-[#0B1E45]">{fcfa(e.montant)}</div><PastilleStatut s={st} /></div>
      </div>
    </button>
  );
}

function FenetreEngagement({ initial, agir, onClose }) {
  const modif = !!initial?.id;
  const [v, setV] = useState({ fournisseur: "", designation: "", date: aujourdhui(), montant: "", modePrevu: "cheque", echeance: "", categorie: "fournisseur", site: "", facture: "", observation: "", ...(initial || {}) });
  const [motif, setMotif] = useState("");
  const maj = (x) => setV((p) => ({ ...p, ...x }));
  return (
    <Fenetre titre={modif ? "Modifier la dépense à payer" : "Nouvelle dépense à payer"} Icone={Landmark} onClose={onClose}>
      <div className="space-y-2.5">
        <Champ label="Fournisseur ou bénéficiaire" requis><input value={v.fournisseur} onChange={(e) => maj({ fournisseur: e.target.value })} className={classeChamp} /></Champ>
        <Champ label="Objet" requis><input value={v.designation} onChange={(e) => maj({ designation: e.target.value })} placeholder="Achat de 84 pneus pour Tongon" className={classeChamp} /></Champ>
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Montant" requis><input inputMode="numeric" value={v.montant} onChange={(e) => maj({ montant: e.target.value })} className={classeChamp} /></Champ>
          <Champ label="Échéance"><input type="date" value={v.echeance || ""} onChange={(e) => maj({ echeance: e.target.value })} className={classeChamp} /></Champ>
          <Champ label="Mode prévu" requis><Select value={v.modePrevu} onChange={(e) => maj({ modePrevu: e.target.value })} className={classeChamp}>{Object.entries(MODES_PAIEMENT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Champ>
          <Champ label="Catégorie"><Select value={v.categorie} onChange={(e) => maj({ categorie: e.target.value })} className={classeChamp}>{Object.entries(CATEGORIES_ENGAGEMENT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Champ>
          <Champ label="Date de la facture"><input type="date" value={v.date || ""} onChange={(e) => maj({ date: e.target.value })} className={classeChamp} /></Champ>
          <Champ label="N° de facture du fournisseur"><input value={v.facture || ""} onChange={(e) => maj({ facture: e.target.value })} className={classeChamp} /></Champ>
        </div>
        <Champ label="Catégorie détaillée (pour la Caisse et le Pilotage)">
          <SelectCategorie type="tout" value={v.cat || ""} onChange={(k) => maj({ cat: k, detail: "" })} className={classeChamp} vide="— À préciser à l'envoi en Caisse —" />
          <InfoCategorie cat={v.cat} />
        </Champ>
        {detailsCategorie(v.cat).length > 0 && (
          <Champ label="Détail de la catégorie">
            <Select value={v.detail || ""} onChange={(e) => maj({ detail: e.target.value })} titre="Détail de la catégorie" className={classeChamp}>
              <option value="">— À préciser —</option>
              {detailsCategorie(v.cat).map((x) => <option key={x} value={x}>{x}</option>)}
            </Select>
          </Champ>
        )}
        <Champ label="Observation"><input value={v.observation || ""} onChange={(e) => maj({ observation: e.target.value })} className={classeChamp} /></Champ>
        {modif && <Champ label="Motif de la modification" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>}
        <button className={`${PRINCIPAL} w-full py-3`} onClick={async () => (await agir("enregistrerEngagementFin", { ...v, motif, id: modif ? initial.id : undefined }, modif ? "Dépense modifiée" : "Dépense enregistrée")) && onClose()}><CheckCircle2 className="w-4 h-4" /> Enregistrer</button>
      </div>
    </Fenetre>
  );
}

function FicheEngagement({ e, d, cfg, agir, onClose, onModifier }) {
  const [action, setAction] = useState(null);
  const [v, setV] = useState({ num: "", banque: cfg?.banques?.find((b) => b.actif !== false)?.id || cfg?.banques?.[0]?.id || "", date: aujourdhui(), encaissementPrevu: e.echeance || "", mode: "virement", ref: "", motif: "", nouveauMode: "" });
  const [lignes, setLignes] = useState([{ numero: "", montant: String(e.resteAEmettre ?? e.montant), encaissementPrevu: e.echeance || "" }]);
  const [dateCheque, setDateCheque] = useState(null);
  const maj = (x) => setV((p) => ({ ...p, ...x }));
  const ouvert = e.statut === "a_payer" || e.statut === "cheque_emis";
  const cheques = (e.cheques || []).filter((c) => !c.annule);
  const reste = e.resteAEmettre ?? e.montant;
  const enAttente = cheques.filter((c) => c.operationId && (!c.statutOp || c.statutOp === "emis"));
  const info = [["Bénéficiaire", e.fournisseur], ["Objet", e.designation], ["Montant", fcfa(e.montant)], ["Catégorie", [CATEGORIES_ENGAGEMENT[e.categorie], libelleCategorie(e.cat), e.detail].filter(Boolean).join(" · ")], ["Mode prévu", MODES_PAIEMENT[e.modePrevu]],
    ["Date", jourFr(e.date)], ["Échéance", jourFr(e.echeance)], ["N° facture", e.facture],
    ["Payée", e.paiement ? `le ${jourFr(e.paiement.date)}${e.paiement.ref ? ` · ${e.paiement.ref}` : ""}${e.paiement.viaCaisse ? " · par la Caisse" : ""}` : ""],
    ["Caisse", e.caisse?.num ? `Demande ${e.caisse.num}` : ""], ["Observation", e.observation],
    ["Origine", e.origine === "drive" ? `Reprise du Drive · ${e.source || ""}` : "Saisie dans l'application"]].filter(([, x]) => x);
  return (
    <Fenetre titre={e.fournisseur} Icone={Landmark} sous={`${fcfa(e.montant)} · ${STATUTS_ENGAGEMENT[e.statut]?.nom || ""}`} onClose={onClose}>
      <div className="space-y-3">
        <div className="rounded-2xl border border-slate-100 divide-y divide-slate-100">
          {info.map(([l, x]) => <div key={l} className="flex gap-3 px-3 py-1.5 text-[13px]"><span className="w-28 shrink-0 text-slate-500">{l}</span><span className="flex-1 mot-entier font-semibold text-[#0B1E45]">{x}</span></div>)}
        </div>
        {cheques.length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2">
            <div className="font-black text-[14px] text-[#0B1E45] flex items-center gap-1.5"><Banknote className="w-4 h-4 text-ls-blue-600" /> Chèques de cette dépense · {cheques.length}</div>
            {cheques.map((c, i) => {
              const op = opDuCheque(e, c);
              const annule = c.statutOp === "annule";
              return (
                <div key={c.operationId || i} className={`rounded-xl border border-slate-100 px-2.5 py-2 flex items-center gap-2 ${annule ? "opacity-50" : ""}`}>
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-bold text-slate-900">n° {c.num || "à compléter"}{c.nomBanque ? <span className="font-normal text-slate-500"> · {c.nomBanque}</span> : null}</div>
                    <div className="text-[11.5px] text-slate-500">{c.statutOp === "debite" ? `Débité le ${jourFr(c.dateDebit)}` : annule ? "Annulé" : c.encaissementPrevu ? `Passage prévu le ${jourFr(c.encaissementPrevu)}` : "Date de passage à indiquer"}{c.mode === "virement" ? " · virement" : ""}</div>
                  </div>
                  <div className="text-right shrink-0 space-y-0.5">
                    <div className="font-chiffres font-black text-[13px]">{fcfa(c.montant)}</div>
                    {enAttenteDePassage(op) && <Rebours op={op} />}
                  </div>
                  {enAttenteDePassage(op) && c.operationId && <button onClick={() => setDateCheque(op)} className="p-2 rounded-lg bg-ls-orange-50 text-ls-orange-700 hover:bg-ls-orange-100 shrink-0" aria-label="Changer la date de passage" title="Changer la date de passage"><Hourglass className="w-4 h-4" /></button>}
                </div>
              );
            })}
            {reste > 0 && <div className="rounded-xl bg-red-50 text-red-700 px-2.5 py-1.5 text-[12px] font-bold">Reste à couvrir : {fcfa(reste)}</div>}
          </div>
        )}
        {/* Tous les paiements passent par la Caisse (Mme SOULAMA, 22/12/2026) : la dépense devient une demande de paiement
            du service financier, validée par M. ou Mme SOULAMA et payée dans la Caisse */}
        {e.statut === "a_payer" && !action && !cheques.length && (
          <div className="rounded-2xl border border-violet-200 bg-violet-50 p-3 space-y-2">
            <div className="text-[13px] text-violet-900">Tous les paiements passent par la Caisse : la demande est validée par M. ou Mme SOULAMA, puis payée par la caisse. Elle n'est visible que du service financier et de la Direction.</div>
            <button className={`${PRINCIPAL} w-full py-3`} onClick={async () => (await agir("envoyerEngagementCaisse", { id: e.id }, "Envoyée en Caisse")) && onClose()}><Send className="w-4 h-4" /> Envoyer en Caisse pour paiement</button>
          </div>
        )}
        {e.statut === "en_caisse" && !action && (
          <div className="rounded-2xl border border-violet-200 bg-violet-50 p-3 space-y-2">
            <div className="text-[13px] text-violet-900">En Caisse : demande <b>{e.caisse?.num}</b>. Elle sera « chèque émis » ou « payée » dès que la caisse la paie.</div>
            <button className={`${SECOND} w-full`} onClick={() => { try { sessionStorage.setItem("ls-caisse-ouvrir", e.caisse?.id || ""); } catch { /* rien */ } window.dispatchEvent(new CustomEvent("ls-ouvrir-module", { detail: "caisse" })); }}>
              <ExternalLink className="w-4 h-4" /> Ouvrir la demande dans la Caisse
            </button>
          </div>
        )}
        {ouvert && !action && (
          <div className="grid grid-cols-2 gap-2">
            {e.statut === "a_payer" && reste > 0 && (e.modePrevu === "cheque" || e.modePrevu === "traite") && <button className={`${PRINCIPAL} col-span-2 py-3`} onClick={() => setAction("cheques")}><Banknote className="w-4 h-4" /> {cheques.length ? "Ajouter des chèques pour le reste" : "Enregistrer un ou plusieurs chèques"}</button>}
            {e.statut === "cheque_emis" && <button className={PRINCIPAL} onClick={() => setAction("payer")}><CheckCircle2 className="w-4 h-4" /> {enAttente.length > 1 ? "Tous les chèques débités" : "Chèque débité"}</button>}
            <button className={SECOND} onClick={() => { maj({ nouveauMode: "" }); setAction("mode"); }}><Repeat className="w-4 h-4" /> Changer le type de paiement</button>
            {d.peutGerer && e.statut === "a_payer" && <button className={SECOND} onClick={() => onModifier(e)}><Pencil className="w-4 h-4" /> Modifier</button>}
            {d.peutGerer && e.statut !== "en_caisse" && <button className={`${BOUTON} text-white bg-gradient-to-r from-red-600 to-red-500`} onClick={() => setAction("annuler")}><Ban className="w-4 h-4" /> Annuler</button>}
          </div>
        )}
        {ouvert && !action && d.peutGerer && e.statut === "a_payer" && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
            <span className="text-slate-500">Déjà réglée avant la Caisse :</span>
            <button className="text-ls-blue-700 font-bold underline" onClick={() => setAction("payer")}>déjà payée</button>
          </div>
        )}
        {action === "cheques" && (
          <div className="space-y-2 rounded-2xl bg-slate-50 p-3">
            <div className="text-[12.5px] text-slate-600">Un achat peut se payer en plusieurs chèques : indiquez chacun avec son montant et la date à laquelle il doit passer sur le compte (compte à rebours, la comptabilité et la Direction sont prévenues).</div>
            <div className="grid grid-cols-2 gap-2">
              <Champ label="Date d'émission" requis><input type="date" value={v.date} onChange={(x) => maj({ date: x.target.value })} className={classeChamp} /></Champ>
              <Champ label="Banque" requis><Select value={v.banque} onChange={(x) => maj({ banque: x.target.value })} className={classeChamp}>{(cfg?.banques || []).map((b) => <option key={b.id} value={b.id}>{b.nom}</option>)}</Select></Champ>
            </div>
            <LignesCheques lignes={lignes} setLignes={setLignes} plafond={reste} dateMin={v.date} />
            <p className="text-[12px] text-slate-500">Chaque chèque apparaît aussi dans l'onglet Fournisseurs (solde prévisionnel de la banque).</p>
            <div className="grid grid-cols-2 gap-2">
              <button className={SECOND} onClick={() => setAction(null)}>Retour</button>
              <button className={PRINCIPAL} onClick={async () => (await agir("emettreChequeEngagementFin", { id: e.id, date: v.date, banque: v.banque, cheques: lignes }, lignes.length > 1 ? `${lignes.length} chèques enregistrés` : "Chèque enregistré")) && onClose()}>Enregistrer {lignes.length > 1 ? `les ${lignes.length} chèques` : "le chèque"}</button>
            </div>
          </div>
        )}
        {action === "mode" && (
          <div className="space-y-2 rounded-2xl bg-slate-50 p-3">
            <Champ label="Nouveau type de paiement" requis>
              <Select value={v.nouveauMode} onChange={(x) => maj({ nouveauMode: x.target.value })} className={classeChamp}>
                <option value="">Choisir…</option>{Object.entries(MODES_PAIEMENT).filter(([k]) => k !== e.modePrevu || enAttente.length).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            </Champ>
            {enAttente.length > 0 && <p className="text-[12px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5">{enAttente.length} chèque(s) pas encore débité(s) seront annulés ; la dépense redevient « à payer ».</p>}
            <Champ label="Motif" requis><input value={v.motif} onChange={(x) => maj({ motif: x.target.value })} className={classeChamp} /></Champ>
            <p className="flex gap-1.5 text-[12px] text-slate-600"><Bell className="w-4 h-4 shrink-0 text-amber-600" />La Direction reçoit une notification de ce changement.</p>
            <div className="grid grid-cols-2 gap-2">
              <button className={SECOND} onClick={() => setAction(null)}>Retour</button>
              <button className={PRINCIPAL} disabled={!v.nouveauMode || v.motif.trim().length < 4} onClick={async () => (await agir("changerModeEngagementFin", { id: e.id, mode: v.nouveauMode, motif: v.motif }, "Type de paiement changé : la Direction est prévenue")) && onClose()}>Changer</button>
            </div>
          </div>
        )}
        {action === "payer" && (
          <div className="space-y-2 rounded-2xl bg-slate-50 p-3">
            <Champ label={e.statut === "cheque_emis" ? "Date du débit" : "Date du paiement"} requis><input type="date" value={v.date} onChange={(x) => maj({ date: x.target.value })} className={classeChamp} /></Champ>
            {e.statut === "a_payer" && (
              <div className="grid grid-cols-2 gap-2">
                <Champ label="Payée par"><Select value={v.mode} onChange={(x) => maj({ mode: x.target.value })} className={classeChamp}><option value="virement">Virement</option><option value="especes">Espèces</option><option value="autre">Autre</option></Select></Champ>
                <Champ label="Référence"><input value={v.ref} onChange={(x) => maj({ ref: x.target.value })} className={classeChamp} /></Champ>
              </div>
            )}
            <button className={`${PRINCIPAL} w-full`} onClick={async () => (await agir("payerEngagementFin", { id: e.id, date: v.date, mode: e.statut === "a_payer" ? v.mode : undefined, ref: v.ref }, "Paiement enregistré")) && onClose()}>Confirmer</button>
          </div>
        )}
        {dateCheque && <FenetreDatePassage op={dateCheque} envoyer={agir} onClose={() => { setDateCheque(null); onClose(); }} />}
        {action === "annuler" && (
          <div className="space-y-2 rounded-2xl bg-red-50 p-3">
            <Champ label="Motif" requis><input value={v.motif} onChange={(x) => maj({ motif: x.target.value })} className={classeChamp} /></Champ>
            <button className={`${BOUTON} w-full text-white bg-gradient-to-r from-red-600 to-red-500 disabled:from-slate-300 disabled:to-slate-300`} disabled={v.motif.trim().length < 4} onClick={async () => (await agir("annulerEngagementFin", { id: e.id, motif: v.motif }, "Dépense annulée")) && onClose()}>Annuler la dépense</button>
          </div>
        )}
      </div>
    </Fenetre>
  );
}
