// =============================================================
// Comptabilité et trésorerie (Mme SOULAMA, 22/12/2026) : l'écran du service financier et de la Direction.
// En haut, le tableau de bord (trésorerie disponible, ce que les clients doivent, ce qui doit sortir, alertes) ;
// en dessous, tous les onglets du service rangés par rubrique : Caisse, Factures et recouvrement, Dépenses et
// fournisseurs, Banque et obligations, Paie, Analyse. Chaque onglet ouvre l'écran existant (Caisse, Financier…).
// =============================================================
import React, { useEffect, useState } from "react";
import {
  Landmark, Wallet, Banknote, ListChecks, Layers, CalendarDays, Hourglass, History, Building2, Receipt, Users, FileCheck2,
  ClipboardCheck, BookUser, CalendarClock, Truck, PieChart, Store, ShieldCheck, Scale, CalendarCheck, Coins, LineChart,
  Percent, AlertTriangle, ChevronRight, RefreshCw, HandCoins, ArrowDownRight, ArrowUpRight, LayoutDashboard,
} from "lucide-react";
import { EnTeteModule, EnTetePage, Bandeau, ChiffreBandeau, Chargement, ValeurAjustee } from "../habillage";
import { IllustrationFinancier } from "../IllustrationsModules";
import { Carte } from "../caisse/ui";
import { Tuile } from "../hse/habillageHse";
import { TEINTES_ETAPES as TEINTE } from "../EtapesSaisie";
import VerrouModule from "../VerrouModule";
import DepensesCategories from "./DepensesCategories";
import RatiosTresorerie from "./RatiosTresorerie";
import OngletRepliable from "../OngletRepliable";
import { useVuePersistante } from "../vuePersistante";
import { appeler, messageErreur } from "../session";
import { formatF } from "../../functions/shared/caisse/outils.js";
import { ongletsTresorerie, ongletTresorerie } from "../../functions/shared/financier/tresorerie-hub.js";

const ICONES = {
  caisse_liste: ListChecks, caisse_bloc: Layers, caisse_solde: Wallet, caisse_operations: CalendarDays, caisse_delais: Hourglass,
  caisse_historique: History, caisseaa: Building2, recouvrement: HandCoins, cheques_clients: Receipt, bons: FileCheck2,
  journees: ClipboardCheck, clients_rep: BookUser, echeancier: CalendarClock, cheques_fournisseurs: Truck, depenses: PieChart,
  repertoire: Store, banque: Landmark, cnps: ShieldCheck, impots: Scale, synthese_paie: CalendarCheck, masse_salariale: Coins,
  rapport_jour: LineChart, rentabilite: Percent, cheques_attente: Hourglass,
};
const TEINTES_RUBRIQUE = { caisse: "orange", clients: "vert", fournisseurs: "rose", banque: "bleu", paie: "violet", analyse: "sarcelle" };
const ICONES_RUBRIQUE = { caisse: Wallet, clients: HandCoins, fournisseurs: CalendarClock, banque: Landmark, paie: CalendarCheck, analyse: LineChart };
const F = (n) => (n == null ? "—" : formatF(n));

export default function TresorerieApp({ session, payeur = false, modules = [], onMenu, onOuvrir, onToast }) {
  const [ouvert, setOuvert] = useState(!!session.support || session.roleCaisse === "DG");
  const [s, setS] = useState(null);
  const [erreur, setErreur] = useState("");
  const [charge, setCharge] = useState(false);
  const droits = { roleCaisse: session.roleCaisse, support: !!session.support, payeur: !!payeur, modules };
  const rubriques = ongletsTresorerie(droits);
  const lire = () => {
    setCharge(true); setErreur("");
    appeler("syntheseTresorerie").then(setS).catch((e) => setErreur(messageErreur(e))).finally(() => setCharge(false));
  };
  useEffect(() => { if (ouvert) lire(); }, [ouvert]); // eslint-disable-line react-hooks/exhaustive-deps
  const ouvrir = (k) => { const o = ongletTresorerie(droits, k); if (o) onOuvrir({ module: o.module, vue: o.vue }); };
  const peut = (k) => !!ongletTresorerie(droits, k);
  // 29/12/2026 (Mme SOULAMA) : seules les têtes d'onglets sont visibles ; un toucher ouvre l'onglet
  const [onglet, setOnglet] = useVuePersistante("treso-onglet", "");
  const basculer = (k) => setOnglet(onglet === k ? "" : k);
  const lien = (k) => (peut(k) ? () => ouvrir(k) : undefined);

  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <EnTeteModule module="COMPTABILITÉ ET TRÉSORERIE" session={session} onMenu={onMenu} cle="tresorerie" largeur="max-w-5xl" />
      <main className="max-w-5xl mx-auto px-4 py-4 space-y-4">
        <EnTetePage Icone={Landmark} decor={<IllustrationFinancier />} titre="Comptabilité et trésorerie"
          sousTitre="Caisse, factures et recouvrement, dépenses, banques, paie : tout le service financier" />
        {!ouvert && <VerrouModule session={session} module="financier" titre="Comptabilité et trésorerie" onOuvert={() => setOuvert(true)} onToast={onToast} />}
        {ouvert && (<>
          {erreur && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" /> <span className="flex-1">{erreur}</span>
              <button onClick={lire} className="px-3 py-1.5 rounded-xl bg-white border border-red-200 font-bold text-xs">Réessayer</button>
            </div>
          )}
          <p className="px-1 text-[12px] font-bold text-slate-500">Touchez un onglet pour l'ouvrir.</p>
          <div className="space-y-2.5">
            <OngletRepliable titre="Ratios" sous="Rentabilité, charges, salaires, délai des clients" Icone={Percent} classe={TEINTE.vert}
              ouvert={onglet === "ratios"} onBasculer={() => basculer("ratios")}>
              <RatiosTresorerie treso={s} auteur={session.nom} onToast={onToast} />
            </OngletRepliable>
            <OngletRepliable titre="Tableau de bord" sous="Trésorerie disponible, clients, dépenses à payer, alertes" Icone={LayoutDashboard} classe={TEINTE.bleu}
              valeur={s ? formatF(s.position.tresorerie) : null} ouvert={onglet === "tableau"} onBasculer={() => basculer("tableau")}>
              {!s && !erreur && <Chargement />}
              {s && <TableauBord s={s} lien={lien} charge={charge} relire={lire} />}
            </OngletRepliable>
            {s?.alertes?.length > 0 && onglet !== "tableau" && (
              <button onClick={() => basculer("tableau")} className="w-full rounded-2xl border border-red-200 bg-red-50 px-3 py-2.5 text-left text-sm font-bold text-red-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" /><span className="flex-1">{s.alertes.length} point(s) à voir tout de suite</span><ChevronRight className="w-4 h-4" />
              </button>
            )}
            <OngletRepliable titre="Dépenses par catégorie" sous="Ce qui a été payé, rangé par nature, service et site" Icone={PieChart} classe={TEINTE.rose}
              ouvert={onglet === "categories"} onBasculer={() => basculer("categories")}>
              <DepensesCategories onToast={onToast} onOuvrirDemande={(id) => { try { sessionStorage.setItem("ls-caisse-ouvrir", id); } catch { /* rien */ } window.dispatchEvent(new CustomEvent("ls-ouvrir-module", { detail: "caisse" })); }} />
            </OngletRepliable>
            {rubriques.map((r) => {
              const Ic = ICONES_RUBRIQUE[r.k] || Wallet;
              const t = TEINTES_RUBRIQUE[r.k] || "bleu";
              return (
                <OngletRepliable key={r.k} titre={r.titre} sous={r.sous} Icone={Ic} classe={TEINTE[t]} valeur={`${r.onglets.length} écran${r.onglets.length > 1 ? "s" : ""}`}
                  ouvert={onglet === r.k} onBasculer={() => basculer(r.k)}>
                  <div className="grid sm:grid-cols-2 gap-2">
                    {r.onglets.map((o) => {
                      const Io = ICONES[o.k] || ChevronRight;
                      return (
                        <button key={o.k} onClick={() => ouvrir(o.k)}
                          className="text-left rounded-2xl border border-slate-200 bg-white hover:border-ls-blue-300 hover:shadow-md p-2.5 flex items-center gap-2.5 shadow-sm transition min-w-0">
                          <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${TEINTE[t]}`}><Io className="w-5 h-5" /></span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-black text-ls-blue-900 leading-tight mot-entier">{o.titre}</span>
                            <span className="block text-[11px] text-slate-500 leading-tight mot-entier">{o.sous}</span>
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </OngletRepliable>
              );
            })}
          </div>
        </>)}
      </main>
    </div>
  );
}

function TableauBord({ s, lien, charge, relire }) {
  const c = s.caisse, b = s.banques, r = s.recouvrement, d = s.depenses, p = s.position;
  const disponible = p.tresorerie;
  const net = disponible + r.echu - p.aSortir;
  return (<>
    <Bandeau>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-bold text-white/75">Position de trésorerie</div>
          <ValeurAjustee className="text-2xl font-black leading-tight font-chiffres">{formatF(disponible)}</ValeurAjustee>
          <div className="text-xs text-white/80">Disponible : Wave + espèces + banques{b.sansSolde || !b.liste.length ? " (banques sans solde non comptées)" : ""}</div>
        </div>
        <button onClick={relire} disabled={charge} className="w-10 h-10 rounded-2xl bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0" title="Actualiser">
          <RefreshCw className={`w-5 h-5 ${charge ? "animate-spin" : ""}`} />
        </button>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <ChiffreBandeau libelle="À recevoir des clients" valeur={formatF(r.total)} sous={`dont échu ${formatF(r.echu)}`} onClick={lien("recouvrement")} />
        <ChiffreBandeau libelle="À sortir sous 30 jours" valeur={formatF(p.aSortir)} sous="Caisse à payer + échéancier" onClick={lien("echeancier")} />
        <ChiffreBandeau libelle="Encaissé ce mois" valeur={formatF(r.encaisseMois)} sous={`Facturé : ${formatF(r.factureMois)}`} onClick={lien("recouvrement")} />
        <ChiffreBandeau libelle="Position nette" valeur={formatF(net)} sous="Disponible + échu − à sortir" alerte={net < 0} />
      </div>
    </Bandeau>

    {s.alertes.length > 0 && (
      <Carte titre={`À voir tout de suite (${s.alertes.length})`} Icone={AlertTriangle} classe="bg-red-100 text-red-700">
        <div className="space-y-1.5">
          {s.alertes.map((a) => {
            const f = lien(a.ecran);
            const Balise = f ? "button" : "div";
            return (
              <Balise key={a.cle} onClick={f} className={`w-full text-left rounded-xl border p-2.5 text-sm flex items-center gap-2 ${a.niveau === "rouge" ? "border-red-200 bg-red-50 text-red-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
                <AlertTriangle className="w-4 h-4 shrink-0" /> <span className="flex-1 font-bold">{a.texte}</span>
                {f && <ChevronRight className="w-4 h-4 shrink-0 opacity-60" />}
              </Balise>
            );
          })}
        </div>
      </Carte>
    )}

    <div className="grid lg:grid-cols-2 gap-3">
      <Carte titre="Caisse" Icone={Wallet} classe={TEINTE.orange}>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <Tuile Icone={Wallet} teinte="ciel" libelle="Solde Wave" valeur={F(c.wave)} sous={c.waveSousSeuil ? "Sous le seuil" : `Seuil ${formatF(c.seuil)}`} alerte={c.waveSousSeuil} onClick={lien("caisse_solde")} />
          <Tuile Icone={Banknote} teinte="vert" libelle="Espèces" valeur={F(c.especes)} onClick={lien("caisse_solde")} />
          <Tuile Icone={ListChecks} teinte="ambre" libelle="À valider" valeur={c.aValider.nb} sous={formatF(c.aValider.total)} onClick={lien("caisse_liste")} />
          <Tuile Icone={HandCoins} teinte="bleu" libelle="À payer" valeur={c.aPayer.nb} sous={`${formatF(c.aPayer.total)}${c.aPayer.partiels ? ` · ${c.aPayer.partiels} partiel(s)` : ""}`} onClick={lien("caisse_bloc") || lien("caisse_liste")} />
          <Tuile Icone={ArrowDownRight} teinte="rose" libelle="Payé ce mois" valeur={formatF(c.payeMois.total)} sous={`${c.payeMois.nb} paiement(s)`} onClick={lien("caisse_operations")} />
          <Tuile Icone={FileCheck2} teinte="violet" libelle="Sans justificatif" valeur={c.sansJustificatif.nb} sous={formatF(c.sansJustificatif.total)} alerte={c.sansJustificatif.nb > 0} onClick={lien("caisse_liste")} />
        </div>
      </Carte>
      <Carte titre="Clients : factures et recouvrement" Icone={HandCoins} classe={TEINTE.vert}>
        <div className="grid grid-cols-2 gap-2">
          <Tuile Icone={HandCoins} teinte="vert" libelle="À recouvrer" valeur={formatF(r.total)} sous={`${r.ouvertes} facture(s) ouverte(s)`} onClick={lien("recouvrement")} />
          <Tuile Icone={AlertTriangle} teinte="ambre" libelle="Échu (en retard)" valeur={formatF(r.echu)} onClick={lien("recouvrement")} />
          <Tuile Icone={History} teinte="rose" libelle="Plus de 90 jours" valeur={formatF(r.plus90)} alerte={r.plus90 > 0} onClick={lien("recouvrement")} />
          <Tuile Icone={Users} teinte="bleu" libelle="Sans relance (30 j)" valeur={r.sansRelance} sous="clients en retard" alerte={r.sansRelance > 0} onClick={lien("recouvrement")} />
        </div>
        {r.aReverser > 0 && <div className="mt-2 text-xs text-slate-600">À reverser à des clients (soldes en notre défaveur) : <b>{formatF(r.aReverser)}</b></div>}
      </Carte>
      <Carte titre="Dépenses à payer (chèques, traites, virements)" Icone={CalendarClock} classe={TEINTE.rose}>
        <div className="grid grid-cols-2 gap-2">
          <Tuile Icone={CalendarClock} teinte="rose" libelle="Total à payer" valeur={formatF(d.total)} onClick={lien("echeancier")} />
          <Tuile Icone={AlertTriangle} teinte="ambre" libelle="En retard" valeur={formatF(d.retard)} sous={`${d.nbRetard} dépense(s)`} alerte={d.nbRetard > 0} onClick={lien("echeancier")} />
          <Tuile Icone={CalendarDays} teinte="bleu" libelle="Dans les 7 jours" valeur={formatF(d.semaine)} onClick={lien("echeancier")} />
          <Tuile Icone={Receipt} teinte="violet" libelle="Chèques émis non débités" valeur={formatF(d.chequesEmis)} onClick={lien("cheques_fournisseurs")} />
        </div>
        {d.sansDate > 0 && <div className="mt-2 text-xs text-slate-600">Sans date d'échéance : <b>{formatF(d.sansDate)}</b> (à dater)</div>}
      </Carte>
      <Carte titre="Banques" Icone={Landmark} classe={TEINTE.bleu}>
        {!b.liste.length ? (
          <button onClick={lien("banque")} className="w-full rounded-2xl border-2 border-dashed border-slate-300 p-4 text-sm text-slate-500 flex items-center justify-center gap-2">
            <Landmark className="w-4 h-4" /> Aucune banque enregistrée : ajoutez-les dans Banques et relevés
          </button>
        ) : (
          <div className="space-y-1.5">
            {b.liste.map((x) => (
              <button key={x.id} onClick={lien("banque")} className="w-full text-left rounded-xl border border-slate-200 bg-white p-2.5 flex items-center gap-2 hover:border-ls-blue-300">
                <span className="w-8 h-8 rounded-xl bg-ls-blue-100 text-ls-blue-700 flex items-center justify-center shrink-0"><Landmark className="w-4 h-4" /></span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-black text-ls-blue-900 mot-entier">{x.nom}</span>
                  <span className="block text-[11px] text-slate-500">{x.definie ? `Prévisionnel ${formatF(x.previsionnel)}` : "Solde de départ à saisir"}</span>
                </span>
                <span className="text-sm font-black font-chiffres tabular-nums">{x.definie ? formatF(x.actuel) : "—"}</span>
              </button>
            ))}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Tuile Icone={ArrowUpRight} teinte="vert" libelle="Chèques déposés à encaisser" valeur={formatF(b.deposes)} onClick={lien("cheques_clients")} />
              <Tuile Icone={ArrowDownRight} teinte="rose" libelle="Chèques émis à débiter" valeur={formatF(b.emis)} onClick={lien("cheques_fournisseurs")} />
            </div>
          </div>
        )}
      </Carte>
    </div>
    {s.cheques && s.cheques.nb > 0 && (
      <Carte titre="Chèques en attente de passage sur le compte" Icone={Hourglass} classe={TEINTE.orange}>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Tuile Icone={ArrowDownRight} teinte="rose" libelle="Sorties dans 7 jours" valeur={formatF(s.cheques.sorties7)} onClick={lien("cheques_attente")} />
          <Tuile Icone={ArrowUpRight} teinte="vert" libelle="Entrées dans 7 jours" valeur={formatF(s.cheques.entrees7)} onClick={lien("cheques_attente")} />
          <Tuile Icone={AlertTriangle} teinte="ambre" libelle="Date dépassée" valeur={s.cheques.retard} alerte={s.cheques.retard > 0} onClick={lien("cheques_attente")} />
          <Tuile Icone={CalendarDays} teinte="bleu" libelle="Sans date prévue" valeur={s.cheques.sansDate} sous="à indiquer" onClick={lien("cheques_attente")} />
        </div>
        {(s.cheques.prochains || []).length > 0 && (
          <div className="mt-2 space-y-1">
            {s.cheques.prochains.map((x) => (
              <button key={x.id} onClick={lien("cheques_attente")} className="w-full text-left flex items-center gap-2 text-[12.5px] rounded-lg px-2 py-1 hover:bg-slate-50">
                <span className="px-1.5 py-0.5 rounded-md text-[11px] font-black whitespace-nowrap text-white" style={{ background: x.rebours.couleur }}>{x.rebours.court}</span>
                <span className="flex-1 min-w-0 mot-entier text-slate-700">{x.tiers}{x.numero ? ` · n° ${x.numero}` : ""}</span>
                <span className="font-chiffres font-black whitespace-nowrap">{x.categorie === "client" ? "+" : "−"} {formatF(x.montant)}</span>
              </button>
            ))}
          </div>
        )}
      </Carte>
    )}
    <Carte titre="Bons de travail (pour facturer)" Icone={FileCheck2} classe={TEINTE.sarcelle}>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Tuile Icone={FileCheck2} teinte="bleu" libelle="Attendus" valeur={s.bons.attendus} onClick={lien("bons")} />
        <Tuile Icone={AlertTriangle} teinte="ambre" libelle="Depuis 8 jours ou plus" valeur={s.bons.retard} alerte={s.bons.retard > 0} onClick={lien("bons")} />
        <Tuile Icone={Hourglass} teinte="orange" libelle="Urgents (7 jours)" valeur={s.bons.urgents} onClick={lien("bons")} />
        <Tuile Icone={ClipboardCheck} teinte="vert" libelle="Remis, à confirmer" valeur={s.bons.remis} onClick={lien("bons")} />
      </div>
    </Carte>
  </>);
}
