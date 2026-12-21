// =============================================================
// Maintenance V5 — lot M3 (cahier intégral V5.0, §19, §22) : historique et rapports (indicateurs par site et période,
// délais des pièces, qualité des saisies, discipline des photos, anomalies interservices, chronologie d'un matériel)
// avec exports PDF / tableur ; bloc « anomalies OPÉRATIONS » de la Direction sur le tableau de bord.
// Logique : functions/shared/maintenance/rapports.js.
// =============================================================
import { texteIntervention } from "../../functions/shared/maintenance/intervention.js";
import { useVuePersistante } from "../vuePersistante";
import Select from "../Select";
import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, Loader2, Download, AlertTriangle, BarChart3, Gauge, Timer, ListChecks, Camera, Activity, History, Inbox } from "lucide-react";
import { EnTetePage, Bandeau, ChiffreBandeau, BoutonRetour, ChargementZone } from "../habillage";
import { collection, getDocs, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import { messageErreur } from "../session";
import { Carte, Champ, Fenetre, classeChamp, formatDateHeure, telechargerCsv, BoutonPdf } from "../caisse/ui";
import { nouveauDocument } from "../caisse/pdf";
import { formatF } from "../../functions/shared/caisse/outils.js";
import { ENGINS } from "../data/parc";
import { ETATS, NOMS_SYSTEMES, jourDe, cleMateriel } from "../../functions/shared/maintenance/etats.js";
import { FAMILLES_PIECES } from "../../functions/shared/maintenance/pieces.js";
import {
  ETAPES_DELAI, delaisPar, goulot, indicateursSite, qualiteSaisies, disciplinePhotos, statsAnomalies, chronologieMateriel, comparerAnomalie, NATURES_ANOMALIE,
} from "../../functions/shared/maintenance/rapports.js";
import { HORS_SITE } from "../../functions/shared/operations/index.js";
import { commandeMnt } from "./maintenance-service";
import { useDetail } from "../DetailChiffre";
import { statutPhotos } from "../../functions/shared/maintenance/etats.js";
import { totalDemande } from "../../functions/shared/maintenance/pieces.js";
import { categorieAchat } from "../../functions/shared/maintenance/tickets.js";

// v506 : tout chiffre se touche
const msDe = (t) => (typeof t === "number" ? t : t?.toMillis ? t.toMillis() : t?.seconds ? t.seconds * 1000 : Date.parse(t) || null);
const LIBELLES_TYPE = { panne: "Panne", reparation: "Réparation", maintenance_journaliere: "Maintenance journalière", vidange: "Vidange", lavage: "Lavage", accident: "Accident / incident", incident_pneu: "Incident pneu" };
const ligneEntree = (e, onDetail) => ({ cle: e.id, titre: `${LIBELLES_TYPE[e.type] || e.type}${e.camion ? ` · ${e.camion}` : ""}`,
  sous: [formatDateHeure(msDe(e.ts)), e.site, String(e.maintenancier || "").split(" (")[0], e.description, ["panne", "accident", "incident_pneu", "reparation"].includes(e.type) ? texteIntervention(e).texte : ""].filter(Boolean).join(" · "), onClick: onDetail ? () => onDetail(e) : undefined });

const aujourdhui = () => jourDe(Date.now());
const jourFr = (iso) => (iso ? iso.split("-").reverse().join("/") : "");
const lire = async (nom) => { try { return (await getDocs(collection(db, nom))).docs.map((d) => ({ id: d.id, ...d.data() })); } catch (e) { console.error(nom, e); return []; } };
/** Barre de proportion (habillage du 09/11/2026) */
const Barre = ({ v, max, couleur = "bg-ls-blue-500" }) => <span className="block h-1.5 rounded-full bg-slate-100 overflow-hidden mt-1"><span className={`block h-full rounded-full ${couleur}`} style={{ width: `${max ? Math.max(4, Math.round((v / max) * 100)) : 0}%` }} /></span>;
const Vide = ({ texte }) => <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500"><Inbox className="w-7 h-7 mx-auto text-slate-300 mb-1" />{texte}</p>;
const ICONES_ONGLETS = { indicateurs: Gauge, delais: Timer, qualite: ListChecks, photos: Camera, anomalies: Activity, chronologie: History };
const h = (x) => (x == null ? "—" : `${String(x).replace(".", ",")} h`);

// ---------------------------------------------------------------- Rapports
export function RapportsMaintenance({ session, sites, entries, journalPneus = [], onBack, onToast, onDetail }) {
  const [donnees, setDonnees] = useState(null);
  const [onglet, setOnglet] = useVuePersistante("mnt-rapports", "indicateurs");
  const [site, setSite] = useState("");
  const [du, setDu] = useState(`${aujourdhui().slice(0, 8)}01`);
  const [au, setAu] = useState(aujourdhui());
  const [critere, setCritere] = useState("fournisseur");
  const [materiel, setMateriel] = useState("");
  const dt = useDetail();
  useEffect(() => {
    Promise.all(["mnt_parc", "mnt_episodes", "mnt_historique", "mnt_journaux", "mnt_demandes", "ops_anomalies_materiel", "mnt_photos"].map(lire))
      .then(([parc, episodes, historique, journaux, demandes, anomalies, photos]) => setDonnees({ parc, episodes, historique, journaux, demandes, anomalies, suivis: Object.fromEntries(photos.map((p) => [p.id, p])) }));
  }, []);
  if (!donnees) return <ChargementZone />;
  const filtre = { du, au, site };
  const sitesListe = site ? [site] : [...new Set([...sites, HORS_SITE].filter((s) => donnees.parc.some((m) => m.site === s) || donnees.journaux.some((j) => j.site === s)))];
  const ind = indicateursSite({ ...donnees, entries, ...filtre });
  const demandesP = donnees.demandes.filter((d) => (!site || d.site === site) && d.soumiseLe && jourDe(d.soumiseLe) >= du && jourDe(d.soumiseLe) <= au);
  const delais = delaisPar(demandesP, critere);
  const gl = goulot(demandesP);
  const photos = disciplinePhotos({ entries, suivis: donnees.suivis, ...filtre });
  const anom = statsAnomalies(donnees.anomalies, filtre);
  const chrono = materiel ? chronologieMateriel(materiel, { historique: donnees.historique, entries, demandes: donnees.demandes, journalPneus }) : [];
  const sousTitre = `${site || "Tous les sites"} · du ${jourFr(du)} au ${jourFr(au)}`;
  // Listes derrière les chiffres (mêmes règles que indicateursSite / disciplinePhotos / statsAnomalies)
  const dP = Date.parse(`${du}T00:00:00Z`), fP = Date.parse(`${au}T00:00:00Z`) + 86400000;
  const saisiesP = entries.filter((e) => { const t = msDe(e.ts); return t >= dP && t < fP && (!site || e.site === site); });
  const deTypes = (...t) => saisiesP.filter((e) => t.includes(e.type));
  const voirSaisies = (titre, liste) => dt.ouvrir({ titre, sous: sousTitre, vide: "Aucune saisie sur la période.", lignes: [...liste].sort((a, b) => msDe(b.ts) - msDe(a.ts)).map((e) => ligneEntree(e, onDetail)) });
  const materielsP = donnees.parc.filter((m) => (!site || m.site === site) && m.categorie !== "attelage");
  const clesP = new Set(materielsP.map((m) => m.cle));
  const maintenant = Date.now();
  const episodesP = [...donnees.episodes.filter((e) => clesP.has(e.cle)), ...materielsP.filter((m) => m.episode?.debut).map((m) => ({ cle: m.cle, debut: m.episode.debut, fin: null, motifs: m.episode.motifs }))]
    .filter((e) => e.debut < Math.min(fP, maintenant) && (e.fin ?? maintenant) > dP);
  const nomMateriel = (cle) => materielsP.find((m) => m.cle === cle)?.immat || donnees.parc.find((m) => m.cle === cle)?.immat || cle;
  const ligneEpisode = (e) => { const duree = Math.min(e.fin ?? maintenant, maintenant) - e.debut; return { cle: `${e.cle}-${e.debut}`, titre: nomMateriel(e.cle),
    sous: [`depuis le ${formatDateHeure(e.debut)}`, e.fin ? `jusqu'au ${formatDateHeure(e.fin)}` : "en cours", (e.motifs || []).filter(Boolean).join(", ")].filter(Boolean).join(" · "),
    valeur: h(Math.round((duree / 3600000) * 10) / 10), alerte: duree > 48 * 3600000 }; };
  const voirEpisodes = (titre, liste) => dt.ouvrir({ titre, sous: sousTitre, vide: "Aucune immobilisation sur la période.", lignes: [...liste].sort((a, b) => (Math.min(b.fin ?? maintenant, maintenant) - b.debut) - (Math.min(a.fin ?? maintenant, maintenant) - a.debut)).map(ligneEpisode) });
  const voirDispo = () => dt.ouvrir({ titre: "Disponibilité par matériel", sous: sousTitre, vide: "Aucun matériel.", lignes: materielsP.map((m) => {
    const eps = episodesP.filter((e) => e.cle === m.cle);
    const hIndispo = eps.reduce((s, e) => s + Math.max(0, Math.min(e.fin ?? maintenant, maintenant, fP) - Math.max(e.debut, dP)), 0);
    const periode = Math.max(1, Math.min(fP, maintenant) - dP);
    const dispo = Math.round((1 - hIndispo / periode) * 1000) / 10;
    return { cle: m.cle, titre: m.immat || m.cle, sous: `${m.site || "Sans site"} · ${eps.length} immobilisation(s)`, valeur: `${String(dispo).replace(".", ",")} %`, alerte: dispo < 50, _d: dispo };
  }).sort((a, b) => a._d - b._d) });
  const demP = donnees.demandes.filter((x) => (!site || x.site === site) && x.soumiseLe >= dP && x.soumiseLe < fP && !["refusee", "annulee", "brouillon"].includes(x.statut));
  const voirDemandes = (titre, liste) => dt.ouvrir({ titre, sous: sousTitre, vide: "Aucune demande de pièces.", lignes: [...liste].sort((a, b) => totalDemande(b) - totalDemande(a)).map((x) => ({ cle: x.id, titre: `${x.num || "Demande"}${x.immat ? ` · ${x.immat}` : ""}`,
    sous: [formatDateHeure(x.soumiseLe), x.site, (x.lignes || []).map((l) => l.designation).filter(Boolean).slice(0, 3).join(", ")].filter(Boolean).join(" · "), valeur: formatF(totalDemande(x)) })) });
  const photosP = entries.filter((e) => ["panne", "accident", "incident_pneu"].includes(e.type) && (!site || e.site === site) && (e.t0 ?? msDe(e.ts)) >= dP && (e.t0 ?? msDe(e.ts)) < fP);
  const voirPhotos = (titre, filtre) => voirSaisies(titre, photosP.filter((e) => !filtre || filtre(statutPhotos(e, maintenant))));
  const anomP = donnees.anomalies.filter((a) => a.at >= dP && a.at < fP && (!site || a.site === site));
  const voirAnomalies = (titre, liste) => dt.ouvrir({ titre, sous: sousTitre, vide: "Aucune anomalie.", lignes: [...liste].sort((a, b) => b.at - a.at).map((a) => ({ cle: a.id, titre: `${a.immat || "Matériel"} · ${NATURES_ANOMALIE[a.nature] || a.nature || ""}`,
    sous: [formatDateHeure(a.at), a.site, a.par?.nom, a.resoluLe ? `résolue le ${formatDateHeure(a.resoluLe)}` : "ouverte"].filter(Boolean).join(" · "), alerte: !!(a.comparaison?.divergence || a.comparaison?.siteDivergent),
    valeur: a.resoluLe ? h(Math.round(((a.resoluLe - a.at) / 3600000) * 10) / 10) : undefined })) });

  // Tables d'export (mêmes données que l'écran)
  const tables = {
    indicateurs: () => ({ titre: "Indicateurs de maintenance", entete: ["Indicateur", "Valeur"], lignes: [
      ["Matériels", ind.materiels], ["Disponibilité moyenne", ind.disponibilite == null ? "—" : `${ind.disponibilite} %`], ["Immobilisations", ind.immobilisations], ["Durée moyenne d'arrêt", h(ind.dureeMoyenneH)],
      ["Immobilisations > 48 h", ind.plus48], ["Pannes", ind.pannes], ["Entretiens / vidanges", ind.entretiens], ["Lavages", ind.lavages], ["Accidents / incidents", ind.accidents], ["Incidents de pneus", ind.incidentsPneus],
      ["Coût des pièces demandées", formatF(ind.coutTotal)], ["dont pannes / réparations", formatF(ind.coutPannes)], ["dont entretien préventif", formatF(ind.coutEntretiens)],
      ["dont stock, consommables, autres", formatF(ind.coutAutres)], ...ind.systemes.map(([k, n]) => [`Pannes : ${NOMS_SYSTEMES[k] || "non diagnostiquées"}`, n]), ...ind.coutsMateriel.slice(0, 15).map(([k, v]) => [`Coût ${k}`, formatF(v)])] }),
    delais: () => ({ titre: `Délais des pièces par ${critere}`, entete: ["Critère", "Demandes", "Approbation (h)", "Total jusqu'au montage (h)", ...ETAPES_DELAI.slice(1).map((e) => `${e[1]} (h)`)],
      lignes: delais.map((g) => [g.cle, g.n, g.approbationH ?? "", g.totalH ?? "", ...ETAPES_DELAI.slice(1).map((e) => g.etapesH[e[0]] ?? "")]) }),
    qualite: () => ({ titre: "Qualité des saisies", entete: ["Site", "Jours", "Journaux signés", "Jours sans saisie", "Confirmations RAS", "Corrections après signature", "Dernier journal"],
      lignes: sitesListe.map((s) => { const q = qualiteSaisies({ journaux: donnees.journaux, du, au, site: s }); return [s, q.jours, q.signes, q.sansSaisie.length, q.ras, q.corrections, jourFr(q.derniere)]; }) }),
    photos: () => ({ titre: "Discipline des justificatifs photo", entete: ["Dossiers", "Complets", "Régularisés", "Orange", "Rouges (> 168 h)", "Retard moyen de régularisation"],
      lignes: [[photos.dossiers, photos.complets, photos.regularises, photos.orange, photos.rouges, h(photos.retardMoyenH)]] }),
    anomalies: () => ({ titre: "Anomalies OPÉRATIONS / MAINTENANCE", entete: ["Date", "Site", "Matériel", "Nature", "Signalé par", "État Maintenance au signalement", "Divergence", "Résolue le", "Conclusion"],
      lignes: donnees.anomalies.filter((a) => (!site || a.site === site) && jourDe(a.at) >= du && jourDe(a.at) <= au).sort((a, b) => b.at - a.at)
        .map((a) => [formatDateHeure(a.at), a.site, a.immat, NATURES_ANOMALIE[a.nature], a.par?.nom, ETATS[a.comparaison?.etat]?.nom || "", a.comparaison?.divergence || a.comparaison?.siteDivergent ? "OUI" : "", a.resoluLe ? formatDateHeure(a.resoluLe) : "", a.resolution || ""]) }),
    chronologie: () => ({ titre: `Chronologie ${materiel}`, entete: ["Date", "Événement", "Détail", "Site", "Par"], lignes: chrono.map((x) => [formatDateHeure(x.at), x.quoi, x.detail, x.site || "", x.par || ""]) }),
  };
  const csv = () => {
    const t = tables[onglet]();
    telechargerCsv(`maintenance-${onglet}-${du}_${au}.csv`, [[`LS LOGISTIC & TRANSPORT — Maintenance — ${t.titre}`], ["Période", sousTitre], ["Généré le", formatDateHeure(Date.now())], ["Nombre de lignes", String(t.lignes.length)], [], t.entete, ...t.lignes]);
  };
  const pdf = async () => {
    const t = tables[onglet]();
    const { tableau, enregistrer } = await nouveauDocument(t.titre, `${sousTitre} · ${t.lignes.length} ligne(s)`, session?.nom, t.entete.length > 6, "MAINTENANCE");
    tableau({ head: [t.entete], body: t.lignes.length ? t.lignes.map((l) => l.map(String)) : [[{ content: "Aucune donnée.", colSpan: t.entete.length }]], styles: { fontSize: t.entete.length > 6 ? 7 : 8.5 } });
    enregistrer(`maintenance-${onglet}-${du}_${au}.pdf`);
  };
  const ONGLETS = { indicateurs: "Indicateurs", delais: "Délais pièces", qualite: "Saisies", photos: "Photos", anomalies: "Anomalies", chronologie: "Chronologie" };
  return (
    <div className="p-4 space-y-3 max-w-4xl mx-auto">
      <BoutonRetour onClick={onBack}>Accueil</BoutonRetour>
      <EnTetePage Icone={BarChart3} titre="Historique & rapports" sousTitre={sousTitre} />
      {dt.fenetre}
      <Carte titre="Filtres">
        <Select value={site} onChange={(e) => setSite(e.target.value)} className={`${classeChamp} mb-2`} aria-label="Site"><option value="">Tous les sites</option>{[...sites, HORS_SITE].map((s) => <option key={s} value={s}>{s}</option>)}</Select>
        <div className="grid grid-cols-2 gap-2">
          <input type="date" value={du} max={au} onChange={(e) => e.target.value && setDu(e.target.value)} className={classeChamp} aria-label="Du" />
          <input type="date" value={au} min={du} onChange={(e) => e.target.value && setAu(e.target.value)} className={classeChamp} aria-label="Au" />
        </div>
      </Carte>
      <div className="flex flex-wrap gap-1.5">
        {Object.entries(ONGLETS).map(([k, l]) => { const I = ICONES_ONGLETS[k]; return <button key={k} onClick={() => setOnglet(k)} className={`px-3 py-1.5 rounded-full text-xs font-bold border-2 inline-flex items-center gap-1 shadow-sm ${onglet === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 border-ls-blue-700 text-white" : "bg-white border-slate-200 text-slate-700"}`}><I className="w-3.5 h-3.5" />{l}</button>; })}
      </div>

      {onglet === "indicateurs" && (<>
        <Bandeau>
          <div className="grid grid-cols-3 gap-2">
            <ChiffreBandeau libelle="Disponibilité moyenne" valeur={ind.disponibilite == null ? "—" : `${String(ind.disponibilite).replace(".", ",")} %`} accent onClick={voirDispo} />
            <ChiffreBandeau libelle="Immobilisations" valeur={ind.immobilisations} onClick={() => voirEpisodes("Immobilisations", episodesP)} />
            <ChiffreBandeau libelle="Durée moyenne d'arrêt" valeur={h(ind.dureeMoyenneH)} onClick={() => voirEpisodes("Durée de chaque arrêt", episodesP)} />
            <ChiffreBandeau libelle="Pannes" valeur={ind.pannes} onClick={() => voirSaisies("Pannes", deTypes("panne"))} />
            <ChiffreBandeau libelle="Immobilisés > 48 h" valeur={ind.plus48} alerte={ind.plus48 > 0} onClick={() => voirEpisodes("Immobilisés plus de 48 h", episodesP.filter((e) => Math.min(e.fin ?? maintenant, maintenant) - e.debut > 48 * 3600000))} />
            <ChiffreBandeau libelle="Accidents / pneus" valeur={`${ind.accidents} / ${ind.incidentsPneus}`} onClick={() => voirSaisies("Accidents et incidents de pneus", deTypes("accident", "incident_pneu"))} />
          </div>
        </Bandeau>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {[["Coût des pièces", formatF(ind.coutTotal), () => voirDemandes("Demandes de pièces", demP)], ["Coût pannes / réparations", formatF(ind.coutPannes), () => voirDemandes("Pièces pour pannes / réparations", demP.filter((x) => categorieAchat(x) === "panne"))],
            ["Coût entretien préventif", formatF(ind.coutEntretiens), () => voirDemandes("Pièces pour entretien préventif", demP.filter((x) => categorieAchat(x) === "entretien"))],
            ["Entretiens", ind.entretiens, () => voirSaisies("Entretiens et vidanges", deTypes("maintenance_journaliere", "vidange"))], ["Lavages", ind.lavages, () => voirSaisies("Lavages", deTypes("lavage"))]].map(([l, v, f], i) => (
            <button type="button" onClick={f} key={l} className={`text-left rounded-2xl bg-white border border-slate-200 border-l-[5px] shadow-sm p-2.5 hover:shadow-md ${i < 3 ? "border-l-ls-orange-500" : "border-l-ls-blue-500"}`}><div className="text-[10.5px] font-bold text-slate-500 leading-tight">{l}</div><div className="text-base font-black text-slate-900 whitespace-nowrap">{v}</div></button>
          ))}
        </div>
        <Carte titre="Types de panne récurrents">{ind.systemes.length ? ind.systemes.map(([k, n]) => <div key={k} role="button" onClick={() => voirSaisies(`Pannes : ${NOMS_SYSTEMES[k] || "diagnostic à compléter"}`, deTypes("panne").filter((p) => (p.diag_systeme || "non_diagnostique") === k))} className="text-sm py-1 cursor-pointer hover:bg-slate-50 rounded-lg"><div className="flex justify-between gap-2"><span>{NOMS_SYSTEMES[k] || "Diagnostic à compléter"}</span><b>{n}</b></div><Barre v={n} max={Math.max(...ind.systemes.map((x) => x[1]))} couleur="bg-red-400" /></div>) : <Vide texte="Aucune panne." />}</Carte>
        <Carte titre="Coûts des pièces par matériel">{ind.coutsMateriel.length ? ind.coutsMateriel.slice(0, 20).map(([k, v]) => <div key={k} role="button" onClick={() => voirDemandes(`Pièces de ${k}`, demP.filter((x) => x.immat === k))} className="text-sm py-1 cursor-pointer hover:bg-slate-50 rounded-lg"><div className="flex justify-between gap-2"><span className="font-mono text-xs font-bold">{k}</span><b>{formatF(v)}</b></div><Barre v={v} max={Math.max(...ind.coutsMateriel.map((x) => x[1]))} couleur="bg-ls-orange-500" /></div>) : <Vide texte="Aucune demande de pièces." />}</Carte>
        <Carte titre="Coûts des pièces par système">{ind.coutsFamille.length ? ind.coutsFamille.map(([k, v]) => <div key={k} role="button" onClick={() => voirDemandes(`Pièces : ${FAMILLES_PIECES[k] || k}`, demP.filter((x) => (x.lignes || []).some((l) => l.famille === k)))} className="text-sm py-1 cursor-pointer hover:bg-slate-50 rounded-lg"><div className="flex justify-between gap-2"><span>{FAMILLES_PIECES[k] || k}</span><b>{formatF(v)}</b></div><Barre v={v} max={Math.max(...ind.coutsFamille.map((x) => x[1]))} /></div>) : <Vide texte="Aucun coût." />}</Carte>
      </>)}

      {onglet === "delais" && (<>
        <div className="flex gap-2 items-center"><span className="text-sm">Par</span>
          <Select value={critere} onChange={(e) => setCritere(e.target.value)} className={classeChamp}>{[["fournisseur", "fournisseur"], ["piece", "pièce"], ["modele", "modèle"], ["site", "site"], ["urgence", "urgence"]].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        </div>
        {gl && <div className="rounded-2xl bg-amber-50 border-2 border-amber-300 p-3 text-sm text-amber-900 flex items-start gap-2 shadow-sm"><AlertTriangle className="w-5 h-5 shrink-0 text-amber-500" /><span>Goulot d'étranglement : <b>{gl.libelle}</b> ({h(gl.moyenneH)} en moyenne sur {gl.n} demande(s)).</span></div>}
        <Carte titre={`${demandesP.length} demande(s) de pièces`}>
          {delais.map((g) => (
            <div key={g.cle} className="py-1.5 border-b border-slate-100 last:border-0 text-xs">
              <div className="flex justify-between"><b>{g.cle}</b><span>{g.n} demande(s) · approbation {h(g.approbationH)} · total {h(g.totalH)}</span></div>
              <div className="text-slate-500">{ETAPES_DELAI.slice(1).filter((e) => g.etapesH[e[0]] != null).map((e) => `${e[1]} ${h(g.etapesH[e[0]])}`).join(" · ")}</div>
            </div>
          ))}
          {!delais.length && <Vide texte="Aucune demande sur la période." />}
        </Carte>
      </>)}

      {onglet === "qualite" && (
        <Carte titre="Qualité des saisies (journaux)">
          {sitesListe.map((s) => { const q = qualiteSaisies({ journaux: donnees.journaux, du, au, site: s }); return (
            <div key={s} className="py-1.5 border-b border-slate-100 last:border-0 text-sm">
              <div className="flex justify-between gap-2"><b>{s}</b><span className={`px-2 py-0.5 rounded-full text-xs font-bold ${q.jours && q.signes >= q.jours ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>{q.signes} / {q.jours} jours signés</span></div>
              <Barre v={q.signes} max={q.jours} couleur={q.jours && q.signes >= q.jours ? "bg-emerald-500" : "bg-amber-400"} />
              <div className="text-xs text-slate-500">{q.sansSaisie.length} jour(s) sans saisie · {q.ras} RAS · {q.corrections} correction(s) après signature · dernier {jourFr(q.derniere) || "—"}</div>
            </div>
          ); })}
        </Carte>
      )}

      {onglet === "photos" && (
        <Bandeau>
          <div className="grid grid-cols-3 gap-2">
            <ChiffreBandeau libelle="Dossiers" valeur={photos.dossiers} onClick={() => voirPhotos("Dossiers à photo")} />
            <ChiffreBandeau libelle="Complets" valeur={photos.complets} onClick={() => voirPhotos("Dossiers complets", (st) => st === "complet")} />
            <ChiffreBandeau libelle="Régularisés" valeur={photos.regularises} onClick={() => voirPhotos("Dossiers régularisés", (st) => st === "regularise")} />
            <ChiffreBandeau libelle="À compléter" valeur={photos.orange} accent={photos.orange > 0} onClick={() => voirPhotos("Photos à compléter", (st) => st === "orange")} />
            <ChiffreBandeau libelle="Rouges (> 168 h)" valeur={photos.rouges} alerte={photos.rouges > 0} onClick={() => voirPhotos("Photos manquantes depuis plus de 168 h", (st) => st === "rouge")} />
            <ChiffreBandeau libelle="Retard moyen" valeur={h(photos.retardMoyenH)} onClick={() => voirPhotos("Dossiers régularisés en retard", (st) => st === "regularise")} />
          </div>
        </Bandeau>
      )}

      {onglet === "anomalies" && (<>
        <Bandeau>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <ChiffreBandeau libelle="Signalées" valeur={anom.total} onClick={() => voirAnomalies("Anomalies signalées", anomP)} />
            <ChiffreBandeau libelle="Divergentes" valeur={anom.divergentes} alerte={anom.divergentes > 0} onClick={() => voirAnomalies("Anomalies divergentes", anomP.filter((a) => a.comparaison?.divergence || a.comparaison?.siteDivergent))} />
            <ChiffreBandeau libelle="Ouvertes" valeur={anom.ouvertes} accent={anom.ouvertes > 0} onClick={() => voirAnomalies("Anomalies ouvertes", anomP.filter((a) => !a.resoluLe))} />
            <ChiffreBandeau libelle="Délai de résolution" valeur={h(anom.delaiMoyenH)} onClick={() => voirAnomalies("Anomalies résolues et leur délai", anomP.filter((a) => a.resoluLe))} />
          </div>
        </Bandeau>
        <Carte titre="Anomalies de la période">
          {tables.anomalies().lignes.map((l, i) => <div key={i} className={`text-xs py-1.5 px-2 my-1 rounded-xl border border-slate-200 border-l-[5px] ${l[6] ? "border-l-red-500" : l[7] ? "border-l-emerald-500" : "border-l-amber-400"}`}><span className="text-slate-500">{l[0]}</span> · <b>{l[2]}</b> ({l[1]}) · {l[3]} · {l[4]} · Maintenance : {l[5]}{l[6] ? <b className="text-red-700"> · divergence</b> : ""}{l[7] ? ` · résolue ${l[7]}` : " · ouverte"}</div>)}
          {!tables.anomalies().lignes.length && <Vide texte="Aucune anomalie sur la période." />}
        </Carte>
      </>)}

      {onglet === "chronologie" && (<>
        <Select value={materiel} onChange={(e) => setMateriel(e.target.value)} className={classeChamp}><option value="">Choisir un matériel…</option>{ENGINS.filter((e) => e.famille !== "ATTELAGES").map((e) => <option key={e.id} value={e.id}>{e.id} — {e.marque}</option>)}</Select>
        <Carte titre={materiel ? `${chrono.length} événement(s)` : "Chronologie"}>
          {chrono.length > 0 && <div className="border-l-2 border-ls-blue-100 ml-1.5 pl-3 space-y-0.5">{chrono.map((x, i) => <div key={i} className="relative text-xs py-1"><span className="absolute -left-[17px] top-2 w-2 h-2 rounded-full bg-ls-blue-500" /><span className="text-slate-500">{formatDateHeure(x.at)}</span> · <b>{x.quoi}</b> · {x.detail}{x.site ? ` · ${x.site}` : ""}{x.par ? ` · ${x.par}` : ""}</div>)}</div>}
          {materiel && !chrono.length && <Vide texte="Aucun événement." />}
        </Carte>
      </>)}

      <div className="flex justify-end gap-2">
        <button onClick={csv} className="px-3 py-2 rounded-xl border-2 border-slate-200 bg-white shadow-sm text-slate-700 text-xs font-bold flex items-center gap-1"><Download className="w-4 h-4" /> Tableur (CSV)</button>
        <BoutonPdf onExporter={pdf} onToast={onToast} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Vue Direction : anomalies OPÉRATIONS comparées (§19)
export function AnomaliesDG({ parc, onToast, dg = false, peutResoudre = () => false }) {
  const [note, setNote] = useState("");
  const [l, setL] = useState([]);
  const [voir, setVoir] = useState(null);
  useEffect(() => onSnapshot(collection(db, "ops_anomalies_materiel"), (s) => setL(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setL([])), []);
  const maintenant = Date.now();
  const ouvertes = l.filter((a) => !a.resoluLe).sort((a, b) => b.at - a.at);
  if (!ouvertes.length) return null;
  const relancer = async (a) => { try { await commandeMnt("relancerAnomalieMateriel", { id: a.id }); onToast("✅ Responsable notifié"); } catch (e) { onToast("❌ " + messageErreur(e), "err"); } };
  return (
    <Carte titre={`Anomalies signalées par les Opérations (${ouvertes.length})`}>
      <div className="text-[11px] space-y-0.5">
        {ouvertes.map((a) => {
          const m = parc.find((x) => x.cle === cleMateriel(a.immat));
          const c = comparerAnomalie(a, m, maintenant);
          return (
            <button key={a.id} onClick={() => setVoir({ a, m, c })} className={`w-full text-left flex items-center gap-1.5 py-1.5 px-2 my-1 rounded-xl border border-slate-200 border-l-[5px] bg-white ${c.niveau === "rouge" ? "border-l-red-500" : c.niveau === "a_verifier" ? "border-l-amber-400" : "border-l-emerald-500"}`}>
              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${c.niveau === "rouge" ? "bg-red-500" : c.niveau === "a_verifier" ? "bg-amber-400" : "bg-emerald-500"}`} />
              <b className="w-20 shrink-0">{a.immat}</b>
              <span className="w-20 shrink-0 truncate">{a.site}{c.siteDivergent ? ` ≠ ${m?.site}` : ""}</span>
              <span className="flex-1 mot-entier">{NATURES_ANOMALIE[a.nature]} · {a.par?.nom} · {formatDateHeure(a.at)}</span>
              <span className="shrink-0 font-bold">{ETATS[c.etat]?.nom}</span>
            </button>
          );
        })}
      </div>
      {voir && (
        <Fenetre titre={`${voir.a.immat} — Opérations / Maintenance`} onClose={() => setVoir(null)}>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-slate-50 border border-slate-200 border-t-4 border-t-ls-orange-500 p-2"><div className="font-black text-ls-blue-800 mb-1">OPÉRATIONS</div>
              <div>{NATURES_ANOMALIE[voir.a.nature]}</div><div>Gravité : {voir.a.gravite}</div><div>{voir.a.description}</div><div className="text-slate-500 mt-1">{voir.a.par?.nom} · {formatDateHeure(voir.a.at)} · {voir.a.site}</div>
              <div className="text-slate-500">Au signalement, Maintenance : {ETATS[voir.a.maintenanceAuSignalement?.etat]?.nom || "—"}</div></div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 border-t-4 border-t-ls-blue-600 p-2"><div className="font-black text-ls-blue-800 mb-1">MAINTENANCE</div>
              <div>{ETATS[voir.c.etat]?.nom}{voir.m?.motif ? ` · ${voir.m.motif}` : ""}</div><div>Depuis {formatDateHeure(voir.m?.depuis)}</div><div>Dernière confirmation : {voir.m?.confirmeLe ? formatDateHeure(voir.m.confirmeLe) : "jamais"}</div>
              <div>{voir.m?.panneActive ? "Ticket panne actif" : "Aucun ticket actif"} · site {voir.m?.site || "—"}</div></div>
          </div>
          {voir.c.divergence && <p className="text-xs text-red-700 font-bold mt-2"><AlertTriangle className="w-3.5 h-3.5 inline" /> Divergence de disponibilité entre les deux services.</p>}
          {voir.c.aVerifier && <p className="text-xs text-amber-700 mt-1">Données Maintenance anciennes ou antérieures au signalement : à vérifier.</p>}
          {dg && <button onClick={() => relancer(voir.a)} className="mt-3 w-full py-3 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">Notifier le responsable compétent</button>}
          {dg && <p className="text-[11px] text-slate-500 mt-1">La Direction consulte le constat sans le modifier ; la résolution est faite par la Maintenance ou les Opérations.</p>}
          {peutResoudre(voir.a) && (<div className="mt-3">
            <Champ label="Vérification faite et conclusion" requis><input value={note} onChange={(e) => setNote(e.target.value)} className={classeChamp} /></Champ>
            <button disabled={note.trim().length < 4} onClick={async () => { try { await commandeMnt("resoudreAnomalieMateriel", { id: voir.a.id, note }); onToast("✅ Anomalie résolue"); setVoir(null); setNote(""); } catch (e) { onToast("❌ " + messageErreur(e), "err"); } }}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 disabled:from-slate-300 disabled:to-slate-300 text-white font-black text-sm shadow-md">Marquer résolue</button>
          </div>)}
        </Fenetre>
      )}
    </Carte>
  );
}
