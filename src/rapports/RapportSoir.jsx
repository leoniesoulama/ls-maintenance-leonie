// =====================================================================
// RAPPORT DU SOIR (Mme SOULAMA, 26/12/2026) : chaque jour à 21 h 30, un PDF des collaborateurs qui n'ont rien saisi dans
// l'application, des camions en panne et depuis quand, et des contrôles HSE non effectués. La notification ouvre cet
// écran et télécharge le PDF. Logique : functions/shared/rapports/discipline.js ; serveur : functions/rapport-soir.js.
// =====================================================================
import React, { useEffect, useRef, useState } from "react";
import { UserX, Truck, ShieldAlert, CalendarDays, RefreshCw, FileText, ChevronLeft, ChevronRight } from "lucide-react";
import { EnTeteModule, EnTetePage, ChargementZone, ValeurAjustee } from "../habillage";
import { Carte } from "../caisse/ui";
import Tableau from "../Tableau";
import { appeler, messageErreur } from "../session";
import { consommerLien } from "../lienEntrant";
import { ouvrirPanne } from "../ouvrirPanne";
import { lignesRapportDiscipline } from "../../functions/shared/rapports/discipline.js";
import BoutonsExport, { exporterPdf } from "../ExportRapport";
import { lignesActiviteMois, libelleMois } from "../../functions/shared/rapports/activite-mois.js";
import { useDetail } from "../DetailChiffre";
import { Users, UserCheck } from "lucide-react";

const aujourdhui = () => new Date().toISOString().slice(0, 10);
const fr = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");
const col = (cle, titre, droite = false) => ({ titre, ...(droite ? { classe: "text-right" } : {}), rendu: (l) => <span className="mot-entier">{l[cle] ?? ""}</span> });
const decaler = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

function Chiffre({ Icone, libelle, valeur, couleur, onClick }) {
  return (
    <button type="button" onClick={onClick} className="rounded-2xl bg-white border border-slate-200 shadow-sm p-3 text-left hover:bg-slate-50">
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${couleur}`}><Icone className="w-5 h-5" /></div>
      <ValeurAjustee className="mt-2 text-2xl font-black font-chiffres tabular-nums text-slate-900">{valeur}</ValeurAjustee>
      <div className="text-xs font-semibold text-slate-600 leading-tight">{libelle}</div>
    </button>
  );
}

const NOMS_COMMANDES = { payerDemande: "Paiement", validerDemande: "Validation d'une demande", creerDemande: "Demande de paiement", demanderCourse: "Demande de course",
  agirCourse: "Course", soumettreLotRations: "Envoi de rations", annoncerCamionsSite: "Annonce des camions", cloturerJourneeSite: "Clôture du soir" };
const quoiLisible = (q) => NOMS_COMMANDES[q] || String(q || "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
const moisCourant = () => new Date().toISOString().slice(0, 7);

/** Activité du mois hors pointage (v628) : bureau, encadrement et coursiers */
function ActiviteMois({ session, onToast }) {
  const [mois, setMois] = useState(moisCourant());
  const [r, setR] = useState(null);
  const [erreur, setErreur] = useState("");
  const [tour, setTour] = useState(0);
  const dt = useDetail();
  useEffect(() => {
    let vivant = true;
    setR(null); setErreur("");
    appeler("activiteMoisHorsPointage", { mois, direct: tour > 0 }).then((res) => { if (vivant) setR(res); }).catch((e) => { if (vivant) setErreur(messageErreur(e)); });
    return () => { vivant = false; };
  }, [mois, tour]);
  const detail = (p) => dt.ouvrir({ titre: p.nom, sous: `${p.poste || ""}${p.site ? ` · ${p.site}` : ""} · ${p.libelle}`,
    lignes: p.detail.map((d) => ({ cle: d.date, titre: fr(d.date), sous: d.quoi.map(quoiLisible).join(" · ") })),
    vide: p.joursPointes || p.joursPointageAutres ? `Aucune autre action que le pointage (${p.joursPointes} jour(s) pointé(s)${p.joursPointageAutres ? `, ${p.joursPointageAutres} jour(s) à pointer ou confirmer les autres` : ""}).` : "Rien du tout ce mois-ci." });
  const nom = `Activite-hors-pointage-${mois}`;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 rounded-2xl bg-white border border-slate-200 p-2 shadow-sm">
        <CalendarDays className="w-5 h-5 text-ls-blue-600" />
        <input type="month" value={mois} min="2026-10" max={moisCourant()} onChange={(e) => e.target.value && setMois(e.target.value)} className="flex-1 min-w-0 rounded-xl border border-slate-200 px-2 py-1.5 text-sm" />
        <button type="button" onClick={() => setTour((t) => t + 1)} className="p-2 rounded-xl hover:bg-slate-100" aria-label="Actualiser"><RefreshCw className="w-5 h-5" /></button>
      </div>
      {erreur && <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{erreur}</div>}
      {!r && !erreur && <ChargementZone texte="Calcul de l'activité du mois…" />}
      {r && (
        <>
          <div className="rounded-2xl border border-slate-200 bg-white p-3 text-xs text-slate-600">
            Bureau, encadrement et coursiers ({r.total} comptes), du {fr(r.debut)} au {fr(r.fin)}. Les chauffeurs, opérateurs, manutention, maintenanciers et la Direction ne sont pas comptés.
            Le pointage ne compte pas : il faut une demande, une validation, un paiement, une saisie, une course, une opération ou un rapport.
            {r.journalDepuis && r.journalDepuis > r.debut && <> Le journal de toutes les actions existe depuis le {fr(r.journalDepuis)} ; avant, seules les traces gardées dans les fiches comptent.</>}
            {r.sourcesNonLues?.length > 0 && <span className="text-amber-700"> Non lu : {r.sourcesNonLues.join(", ")}.</span>}
          </div>
          <BoutonsExport nom={nom} lignes={() => lignesActiviteMois(r)} auteur={session?.nom || ""} rubrique="ACTIVITÉ DU MOIS" onToast={onToast} />
          <div className="grid grid-cols-3 gap-2">
            <Chiffre Icone={UserX} libelle="Rien du tout" valeur={r.compteurs.rien} couleur="bg-red-50 text-red-600" onClick={() => document.getElementById("am-inactifs")?.scrollIntoView({ behavior: "smooth" })} />
            <Chiffre Icone={Users} libelle="Seulement pointé" valeur={r.compteurs.pointage_seul + r.compteurs.pointage_autres} couleur="bg-amber-50 text-amber-600" onClick={() => document.getElementById("am-inactifs")?.scrollIntoView({ behavior: "smooth" })} />
            <Chiffre Icone={UserCheck} libelle="Actifs" valeur={r.compteurs.actif} couleur="bg-emerald-50 text-emerald-600" onClick={() => document.getElementById("am-actifs")?.scrollIntoView({ behavior: "smooth" })} />
          </div>
          <Carte id="am-inactifs" titre={`Pas actifs hors pointage en ${libelleMois(r.mois)} (${r.inactifs.length})`} Icone={UserX} classe="bg-red-50 text-red-600">
            <Tableau colonnes={[col("nom", "Nom"), col("poste", "Poste"), col("site", "Site"), col("libelle", "Situation"), col("joursPointes", "Jours pointés", true)]}
              lignes={r.inactifs.map((p) => ({ ...p, id: p.uid }))} onLigne={detail} vide="Tout le monde a été actif ce mois-ci." />
          </Carte>
          <Carte id="am-actifs" titre={`Actifs, du moins au plus actif (${r.actifs.length})`} Icone={UserCheck} classe="bg-emerald-50 text-emerald-600">
            <Tableau colonnes={[col("nom", "Nom"), col("poste", "Poste"), col("joursActifs", "Jours actifs", true), col("derniereFr", "Dernière action")]}
              lignes={r.actifs.map((p) => ({ ...p, id: p.uid, derniereFr: p.derniere ? `${fr(p.derniere.date)} : ${quoiLisible(p.derniere.quoi)}` : "" }))} onLigne={detail} />
          </Carte>
        </>
      )}
      {dt.fenetre}
    </div>
  );
}

export default function RapportSoir({ session, onMenu, onToast }) {
  const [lien] = useState(() => ({ date: consommerLien("date"), pdf: consommerLien("pdf") === "1" }));
  const [date, setDate] = useState(() => (/^\d{4}-\d{2}-\d{2}$/.test(lien.date || "") ? lien.date : aujourdhui()));
  const [r, setR] = useState(null);
  const [erreur, setErreur] = useState("");
  const [tour, setTour] = useState(0);
  const pdfFait = useRef(false);
  const [vue, setVue] = useState("jour");

  useEffect(() => {
    let vivant = true;
    setR(null); setErreur("");
    appeler("rapportSoir", { date }).then((res) => { if (vivant) setR(res); }).catch((e) => { if (vivant) setErreur(messageErreur(e)); });
    return () => { vivant = false; };
  }, [date, tour]);

  const nom = `Rapport-du-soir-${date}`;
  // Ouvert depuis la notification : le PDF se télécharge tout de suite
  useEffect(() => {
    if (!r || !lien.pdf || pdfFait.current) return;
    pdfFait.current = true;
    exporterPdf(nom, lignesRapportDiscipline(r), { auteur: session?.nom || "", rubrique: "RAPPORT DU SOIR" }).catch(() => {});
  }, [r]); // eslint-disable-line react-hooks/exhaustive-deps

  const aller = (id) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <EnTeteModule module="Rapport du soir" session={session} onMenu={onMenu} cle="rapport_soir" recherche={false} />
      <div className="p-4 max-w-4xl mx-auto space-y-3">
        <EnTetePage Icone={FileText} titre="Rapport du soir" sousTitre="Chaque jour à 21 h 30 : qui n'a rien saisi, camions en panne, contrôles HSE non faits" />
        <div className="flex rounded-full bg-white border border-slate-200 p-1 shadow-sm">
          {[["jour", "Un jour"], ["mois", "Le mois (hors pointage)"]].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setVue(k)} className={`flex-1 rounded-full px-3 py-2 text-sm font-bold ${vue === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white" : "text-slate-600"}`}>{l}</button>
          ))}
        </div>
        {vue === "mois" ? <ActiviteMois session={session} onToast={onToast} /> : <>
        <div className="flex items-center gap-2 rounded-2xl bg-white border border-slate-200 p-2 shadow-sm">
          <button type="button" onClick={() => setDate(decaler(date, -1))} className="p-2 rounded-xl hover:bg-slate-100" aria-label="Jour précédent"><ChevronLeft className="w-5 h-5" /></button>
          <CalendarDays className="w-5 h-5 text-ls-blue-600" />
          <input type="date" value={date} max={aujourdhui()} onChange={(e) => e.target.value && setDate(e.target.value)} className="flex-1 min-w-0 rounded-xl border border-slate-200 px-2 py-1.5 text-sm" />
          <button type="button" onClick={() => date < aujourdhui() && setDate(decaler(date, 1))} disabled={date >= aujourdhui()} className="p-2 rounded-xl hover:bg-slate-100 disabled:opacity-30" aria-label="Jour suivant"><ChevronRight className="w-5 h-5" /></button>
          <button type="button" onClick={() => setTour((t) => t + 1)} className="p-2 rounded-xl hover:bg-slate-100" aria-label="Actualiser"><RefreshCw className="w-5 h-5" /></button>
        </div>
        {erreur && <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{erreur}</div>}
        {!r && !erreur && <ChargementZone texte="Calcul du rapport…" />}
        {r && (
          <>
            {!r.garde && <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{r.direct ? "Situation en direct : la journée n'est pas finie, le rapport définitif part à 21 h 30." : "Rapport calculé maintenant (il n'avait pas été gardé ce jour-là)."}</div>}
            <BoutonsExport nom={nom} lignes={() => lignesRapportDiscipline(r)} auteur={session?.nom || ""} rubrique="RAPPORT DU SOIR" onToast={onToast} />
            <div className="grid grid-cols-3 gap-2">
              <Chiffre Icone={UserX} libelle="N'ont rien saisi" valeur={r.inactifs.rien} couleur="bg-red-50 text-red-600" onClick={() => aller("rs-inactifs")} />
              <Chiffre Icone={Truck} libelle="Camions en panne" valeur={r.pannes.pannes.length} couleur="bg-orange-50 text-orange-600" onClick={() => aller("rs-pannes")} />
              <Chiffre Icone={ShieldAlert} libelle="Non inspectés HSE" valeur={r.hse.vehicules.length} couleur="bg-amber-50 text-amber-600" onClick={() => aller("rs-hse")} />
            </div>
            <Carte id="rs-inactifs" titre={`Collaborateurs qui n'ont rien saisi (${r.inactifs.rien})`} Icone={UserX} classe="bg-red-50 text-red-600">
              <p className="text-xs text-slate-500 mb-2">{r.inactifs.ontSaisi} sur {r.inactifs.attendus} ont saisi au moins une chose (pointage, saisie, demande…). Repos, malades et congés ne sont pas comptés.</p>
              {r.inactifs.groupes.filter((g) => g.personnes.length).map((g) => (
                <div key={g.cle} className="mt-3">
                  <div className="text-sm font-bold text-slate-800 mb-1">{g.titre} ({g.personnes.length})</div>
                  <Tableau colonnes={[col("nom", "Nom"), col("poste", "Poste"), col("site", "Site"), col("note", "Remarque")]} lignes={g.personnes.map((p, i) => ({ ...p, id: `${g.cle}-${i}` }))} />
                </div>
              ))}
              {!r.inactifs.rien && <div className="rounded-xl border border-dashed border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-700">Tout le monde a saisi quelque chose aujourd'hui.</div>}
            </Carte>
            <Carte id="rs-pannes" titre={`Camions en panne (${r.pannes.pannes.length})`} Icone={Truck} classe="bg-orange-50 text-orange-600">
              <Tableau colonnes={[col("immat", "Camion"), col("site", "Site"), col("depuisFr", "Depuis"), col("jours", "Jours", true), col("cause", "Cause"), col("maintenancier", "Maintenancier")]}
                lignes={r.pannes.pannes.map((p, i) => ({ ...p, id: `p${i}`, depuisFr: fr(p.depuis) }))} onLigne={(l) => ouvrirPanne({ immat: l.immat, info: { site: l.site, cause: l.cause, depuis: l.depuis, jours: l.jours } })} vide="Aucun camion en panne." />
              {r.pannes.aVerifier.length > 0 && <p className="mt-2 text-xs text-slate-600">{r.pannes.aVerifier.length} autre(s) en panne à la Maintenance mais vu(s) au travail (état à mettre à jour) : {r.pannes.aVerifier.map((p) => p.immat).join(", ")}.</p>}
            </Carte>
            <Carte id="rs-hse" titre="Contrôles HSE non effectués" Icone={ShieldAlert} classe="bg-amber-50 text-amber-600">
              <div className="text-sm font-bold text-slate-800 mb-1">Véhicules non inspectés ({r.hse.vehicules.length}) · {r.hse.inspectes} inspection(s) faite(s)</div>
              <Tableau colonnes={[col("immat", "Véhicule"), col("site", "Site"), col("detail", "Détail")]} lignes={r.hse.vehicules.map((v, i) => ({ ...v, id: `v${i}` }))} vide="Tous les véhicules ont été inspectés." />
              <div className="text-sm font-bold text-slate-800 mt-3 mb-1">Rapports HSE du jour non envoyés ({r.hse.rapports.length})</div>
              <Tableau colonnes={[col("site", "Site"), col("detail", "Détail")]} lignes={r.hse.rapports.map((x, i) => ({ ...x, id: `r${i}` }))} vide="Tous les rapports HSE attendus sont envoyés." />
            </Carte>
          </>
        )}
        </>}
      </div>
    </div>
  );
}
