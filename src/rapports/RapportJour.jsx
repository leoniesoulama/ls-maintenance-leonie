// =====================================================================
// RAPPORT D'ACTIVITÉ QUOTIDIEN (Mme SOULAMA, 19/12/2026) : chaque jour à 8 h (bilan d'hier) et à 20 h (point du jour) :
// camions et engins au travail, chauffeurs, personnes au travail, chiffre d'affaires estimé (en grand), camions en panne
// et dépenses, par site et sur l'ensemble. Réservé à la Direction, au service financier, au responsable des opérations
// et au coordinateur (contrôle côté serveur). Logique : functions/shared/rapports/quotidien.js ; serveur :
// functions/rapports-quotidiens.js. Tout chiffre se touche (liste du détail).
// =====================================================================
import React, { useEffect, useMemo, useState } from "react";
import { BarChart3, Truck, Users, Wrench, Wallet, MapPin, RefreshCw, Radio, Lightbulb, Clock, HardHat, Banknote, ChevronRight, Sun, Moon, CalendarDays } from "lucide-react";
import { EnTeteModule, EnTetePage, ChargementZone, ValeurAjustee } from "../habillage";
import { ouvrirPanne } from "../ouvrirPanne";
import { Carte } from "../caisse/ui";
import { Tuile } from "../hse/habillageHse";
import Select from "../Select";
import Tableau from "../Tableau";
import { appeler, messageErreur } from "../session";
import { useDetail } from "../DetailChiffre";
import { lignesExportQuotidien, lignesExportMensuel, titreRapport } from "../../functions/shared/rapports/quotidien.js";
import BoutonsExport from "../ExportRapport";
import CaPeriodes from "./CaPeriodes";
import RapportMois from "./RapportMois";

const F = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR").replace(/[\u202F\u00A0]/g, " ")} F`;
const heureDe = (ms) => (ms ? new Date(ms).toISOString().slice(11, 16).replace(":", " h ") : "");
const TOUS = "";

export default function RapportJour({ session, onMenu, onToast }) {
  const [liste, setListe] = useState(null);
  // Ouvre toujours sur le dernier rapport (notification « rapport prêt ») ; le mode d'emploi peut demander « direct »
  // Vue demandée (mode d'emploi, recherche) : « direct » ou « mois » (rapport du mois)
  const [vueDemandee] = useState(() => {
    try { const v = JSON.parse(sessionStorage.getItem("ls-vue-rapport_jour") || "null"); sessionStorage.removeItem("ls-vue-rapport_jour"); return v; }
    catch { return null; }
  });
  const [choix, setChoix] = useState(vueDemandee === "direct" ? "direct" : "");
  const [r, setR] = useState(null);
  const [erreur, setErreur] = useState("");
  const [site, setSite] = useState(TOUS);
  const [tour, setTour] = useState(0);
  const dt = useDetail();
  // Journalier / Mensuel (v514) : le rapport du mois additionne les rapports de chaque journée
  const [onglet, setOnglet] = useState(vueDemandee === "mois" ? "mois" : "jour");
  const [rMois, setRMois] = useState(null);
  const direction = session?.roleCaisse === "DG" || session?.support;

  // Liste des rapports gardés (le bilan d'hier est calculé tout de suite s'il manque)
  useEffect(() => {
    let vivant = true;
    appeler("listerRapportsQuotidiens", {}).then((res) => {
      if (!vivant) return;
      setListe(res.liste || []);
      if (!choix) setChoix(res.liste?.[0]?.id || "direct");
    }).catch((e) => { if (vivant) setErreur(messageErreur(e)); });
    return () => { vivant = false; };
  }, [tour]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!choix) return undefined;
    let vivant = true;
    setR(null); setErreur("");
    const [date, moment] = choix === "direct" ? ["", "soir"] : choix.split("_");
    appeler("rapportQuotidien", choix === "direct" ? { direct: true } : { date, moment })
      .then((res) => { if (vivant) setR(res.rapport); })
      .catch((e) => { if (vivant) setErreur(messageErreur(e)); });
    return () => { vivant = false; };
  }, [choix, tour]);

  const recalculer = async () => {
    if (!r || r.direct) { setTour((x) => x + 1); return; }
    try { const res = await appeler("genererRapportQuotidien", { date: r.date, moment: r.moment }); setR(res.rapport); onToast?.("Rapport recalculé"); }
    catch (e) { onToast?.(messageErreur(e), "err"); }
  };
  // Téléchargement PDF ou Excel (21/12/2026) : le rapport affiché, journalier ou du mois
  const exportLignes = onglet === "mois" ? (rMois ? () => lignesExportMensuel(rMois) : null) : (r ? () => lignesExportQuotidien(r) : null);
  const exportNom = onglet === "mois" ? `Rapport_activite_${rMois?.mois || ""}` : `Rapport_activite_${r?.date || ""}_${r?.moment || ""}`;

  const ligne = site ? r?.sites?.find((s) => s.site === site) : null;
  const t = r?.totaux || {};
  const v = ligne ? {
    ca: ligne.ca, caLs: ligne.caLs, caIncomplet: ligne.caIncomplet, vehicules: ligne.camionsTravail + ligne.enginsTravail, camions: ligne.camionsTravail, engins: ligne.enginsTravail, flotte: ligne.flotte,
    chauffeurs: ligne.chauffeurs, personnes: ligne.personnes, surSite: ligne.surSite, panne: ligne.enPanne, payees: ligne.depensesPayees, engagees: ligne.depensesEngagees, convois: ligne.convois, tonnage: ligne.tonnage,
  } : {
    ca: t.ca, caLs: t.caLs, prevu: t.caPrevu100, prevu70: t.caPrevu70, taux: t.tauxRealisation, caIncomplet: t.caIncomplet, vehicules: t.vehiculesTravail, camions: t.camionsTravail, engins: t.enginsTravail, flotte: t.flotte,
    chauffeurs: t.chauffeurs, personnes: t.personnes, surSite: t.surSite, panne: t.enPanne, payees: t.depensesPayees, engagees: t.depensesEngagees, convois: t.convois, tonnage: t.tonnage,
  };
  const duSite = (l) => !site || l.site === site;
  const sous = r ? `${r.titre}${site ? ` · ${site}` : " · tous les sites"}` : "";
  const voir = (titre, lignes, vide) => dt.ouvrir({ titre, sous, lignes, vide });
  const lignesVehicules = () => (r?.vehicules || []).filter(duSite).map((x, i) => ({ cle: `v${i}`, titre: x.nom, groupe: x.site, Icone: x.type === "Engin" ? HardHat : Truck,
    sous: [x.type, x.sousTraitant ? `Sous-traitant ${x.sousTraitant}` : x.horsFlotte ? "Hors registre" : ""].filter(Boolean).join(" · ") }));
  const lignesPersonnes = (src) => (src || []).filter(duSite).map((x, i) => ({ cle: `p${i}`, titre: x.nom, groupe: x.site, sous: x.fonction }));
  const lignesPannes = () => (r?.pannes || []).filter(duSite).map((x, i) => ({ cle: `n${i}`, titre: x.immat, groupe: x.site, Icone: Wrench, alerte: (x.jours || 0) > 7,
    sous: [x.cause, x.source === "pointage" ? "Vu au pointage" : "", x.maintenancier].filter(Boolean).join(" · "), valeur: x.jours ? `${x.jours} j` : undefined,
    onClick: () => ouvrirPanne({ id: x.panne, immat: x.immat, info: { site: x.site, cause: x.cause, depuis: x.depuis, jours: x.jours, chauffeur: x.chauffeur, source: x.source === "pointage" ? "Pointage du chauffeur" : "Maintenance" } }) }));
  const lignesDepenses = (src) => (src || []).filter(duSite).map((x, i) => ({ cle: `d${i}`, titre: x.libelle, groupe: x.site,
    sous: [x.num, x.benef, x.objet].filter(Boolean).join(" · "), valeur: F(x.montant) }));
  const lignesCa = () => r?.ca ? [
    ...(r.ca.lignes || []).filter(duSite).map((x, i) => ({ cle: `ca${i}`, titre: x.nom, groupe: x.site, Icone: x.type === "Engin" ? HardHat : Truck, alerte: x.manque,
      sous: [x.libelle, x.calcul, x.source === "drive" ? `saisie du Drive${x.tonnage ? ` : ${String(x.tonnage).replace(".", ",")} t` : ""}` : x.source === "bon" ? "quantité du convoi" : "moyenne de l'activité", x.sousTraitant ? `sous-traitant ${x.sousTraitant} : part LS ${F(x.partLs)}` : ""].filter(Boolean).join(" · "), valeur: F(x.montant) })),
    ...(r.ca.nonChiffres || []).filter(duSite).map((x, i) => ({ cle: `nc${i}`, titre: x.nom, groupe: "Non chiffrés", Icone: Truck, alerte: true, sous: `${x.site} · ${x.raison}` })),
  ] : (r?.sites || []).filter((s) => duSite(s) && (s.ca || s.convois)).map((s) => ({ cle: s.site, titre: s.site, Icone: MapPin,
    sous: `${s.convois} convoi(s) / journée(s) de production${s.tonnage ? ` · ${String(s.tonnage).replace(".", ",")} t` : ""}${s.caIncomplet ? " · tarif manquant" : ""}`, valeur: F(s.ca), onClick: () => setSite(s.site) }));
  const lignesPrevu = () => (r?.ca?.prevu?.centres || []).map((c) => ({ cle: c.centre, titre: c.libelle, Icone: Banknote, alerte: c.prevu100 > 0 && c.estime < c.prevu70,
    sous: c.prevu100 ? `Prévu ${F(c.prevu100)} (100 %) · ${F(c.prevu70)} (70 %)` : "Hors budget prévisionnel", valeur: F(c.estime) }));

  const options = useMemo(() => {
    const l = (liste || []).map((x) => ({ id: x.id, titre: x.titre }));
    // Journée ouverte depuis le rapport du mois et pas encore dans la liste
    if (choix && choix !== "direct" && !l.some((x) => x.id === choix)) { const [date, moment] = choix.split("_"); l.unshift({ id: choix, titre: titreRapport({ date, moment }) }); }
    return l;
  }, [liste, choix]);

  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <EnTeteModule module="Rapport d'activité" session={session} onMenu={onMenu} cle="rapport_jour" recherche={false} />
      <main className="max-w-4xl mx-auto p-4 space-y-3">
        <EnTetePage Icone={BarChart3} titre="Rapport d'activité" sousTitre="Chaque jour à 8 h (bilan d'hier) et à 20 h (point du jour), et le cumul du mois : production, flotte, personnel, pannes et dépenses"
          action={<BoutonsExport nom={exportNom} lignes={exportLignes} auteur={session?.nom} rubrique="RAPPORT D'ACTIVITÉ" onToast={onToast} />} />

        <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-white border border-slate-200 shadow-sm">
          {[["jour", "Journalier", Sun], ["mois", "Mensuel", CalendarDays]].map(([k, l, I]) => (
            <button key={k} onClick={() => setOnglet(k)} className={`py-2.5 rounded-full text-sm font-black flex items-center justify-center gap-1.5 ${onglet === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-ls-blue-900"}`}>
              <I className="w-4 h-4" /> {l}
            </button>
          ))}
        </div>

        {onglet === "mois" ? <RapportMois onToast={onToast} onRapport={setRMois} onOuvrirJour={(id) => { setChoix(id); setSite(TOUS); setOnglet("jour"); window.scrollTo(0, 0); }} /> : <>
        <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-3 space-y-2">
          <div className="grid sm:grid-cols-2 gap-2">
            <Select value={choix || ""} onChange={(e) => { setChoix(e.target.value); setSite(TOUS); }} aria-label="Rapport" titre="Rapport" icone={Clock} className="w-full">
              <option value="direct">En direct — aujourd'hui</option>
              {options.map((o) => <option key={o.id} value={o.id}>{o.titre}</option>)}
            </Select>
            <Select value={site} onChange={(e) => setSite(e.target.value)} aria-label="Site" titre="Site" icone={MapPin} className="w-full">
              <option value="">Tous les sites</option>
              {(r?.sites || []).map((s) => <option key={s.site} value={s.site}>{s.site}</option>)}
            </Select>
          </div>
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="flex items-center gap-1 min-w-0">
              {r?.direct ? <><Radio className="w-3.5 h-3.5 text-red-500 shrink-0" /> Calculé à l'instant, pas encore le rapport de 20 h</>
                : r ? <>{r.moment === "matin" ? <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" /> : <Moon className="w-3.5 h-3.5 text-ls-blue-600 shrink-0" />} Préparé à {heureDe(r.genereLe)}</> : null}
            </span>
            {(r?.direct || direction) && <button onClick={recalculer} className="px-2.5 py-1.5 rounded-full bg-ls-blue-50 text-ls-blue-700 font-bold flex items-center gap-1 shrink-0"><RefreshCw className="w-3.5 h-3.5" />{r?.direct ? "Actualiser" : "Recalculer"}</button>}
          </div>
        </div>

        {erreur ? (
          <div className="rounded-2xl border-2 border-dashed border-red-200 bg-red-50 p-4 text-sm text-red-800 space-y-2">
            <p>{erreur}</p>
            <button onClick={() => setTour((x) => x + 1)} className="px-3 py-2 rounded-xl bg-white border border-red-200 font-bold flex items-center gap-1.5"><RefreshCw className="w-4 h-4" /> Réessayer</button>
          </div>
        ) : !r ? <ChargementZone texte="Préparation du rapport…" /> : (
          <>
            {/* Chiffre d'affaires, en grand */}
            <button onClick={() => voir(r.ca ? "Chiffre d'affaires estimé par camion et engin" : "Chiffre d'affaires estimé par site", lignesCa(), r.ca ? "Aucun camion ni engin au travail." : "Aucune production saisie (convois, journées de production).")}
              className="w-full text-left rounded-3xl bg-gradient-to-br from-ls-orange-500 to-ls-orange-600 text-white p-4 sm:p-5 shadow-lg">
              <span className="flex items-center gap-2 text-sm font-bold text-white/90"><Banknote className="w-5 h-5" /> Chiffre d'affaires estimé{site ? ` · ${site}` : ""}</span>
              <ValeurAjustee className="font-chiffres tabular-nums text-4xl sm:text-5xl font-black leading-tight mt-1">{F(v.ca)}</ValeurAjustee>
              {r.ca ? (
                <span className="block text-xs text-white/90 mt-1 space-y-0.5">
                  {r.drive ? (<>
                    {v.caLs != null && v.caLs < v.ca && <span className="block">Part revenant à LS : <b className="font-chiffres">{F(v.caLs)}</b> (part des sous-traitants déduite, comme dans le Drive)</span>}
                    <span className="block">{r.ca.viaDrive || 0} camion(s) / engin(s) d'après la saisie des superviseurs dans le Drive (tableau de bord du mois)</span>
                    {r.totaux?.caApplication > 0 && <span className="block text-white/75">Calcul de l'application ce jour-là : <span className="font-chiffres">{F(r.totaux.caApplication)}</span> (remplacé par le Drive)</span>}
                  </>) : (<>
                    {v.caLs != null && v.caLs < v.ca && <span className="block">Part revenant à LS : <b className="font-chiffres">{F(v.caLs)}</b> (camions des sous-traitants à 31 %)</span>}
                    <span className="block">{r.ca.viaMoyennes || 0} camion(s) / engin(s) à la moyenne de leur activité · {r.ca.viaBons || 0} d'après les quantités des convois{r.ca.nonChiffres?.length ? ` · ${r.ca.nonChiffres.length} non chiffré(s)` : ""}</span>
                    <span className="block text-white/75">Tarifs : grille du tableau de bord de décembre (Drive), sauf tarif réglé dans Opérations &gt; Paramètres. Montants hors taxes.</span>
                  </>)}
                </span>
              ) : (
                <span className="block text-xs text-white/85 mt-1">
                  {v.convois || 0} convoi(s) / journée(s) de production{v.tonnage ? ` · ${String(v.tonnage).replace(".", ",")} t` : ""}{v.caIncomplet ? " · incomplet : tarif manquant sur un site" : ""}
                </span>
              )}
            </button>
            {!site && v.prevu > 0 && (
              <button onClick={() => voir("CA estimé et budget du jour, par centre de profit", lignesPrevu(), "Pas de budget pour ce mois.")}
                className="w-full text-left rounded-3xl bg-white border border-slate-200 shadow-sm p-3 sm:p-4">
                <span className="flex items-center justify-between gap-2 text-sm font-bold text-ls-blue-900"><span className="flex items-center gap-2"><Banknote className="w-5 h-5 text-ls-orange-500" /> Budget du jour</span><ChevronRight className="w-4 h-4 text-slate-400" /></span>
                <span className="block text-xs text-slate-600 mt-1">Prévu : <b className="font-chiffres">{F(v.prevu)}</b> (100 %) · <b className="font-chiffres">{F(v.prevu70)}</b> (70 %)</span>
                <span className="block mt-2 h-2.5 rounded-full bg-slate-100 overflow-hidden"><span className={`block h-full rounded-full ${v.taux >= 70 ? "bg-emerald-500" : "bg-ls-orange-500"}`} style={{ width: `${Math.min(100, v.taux || 0)}%` }} /></span>
                <span className="block text-xs font-bold mt-1 text-ls-blue-900"><span className="font-chiffres">{String(v.taux ?? 0).replace(".", ",")} %</span> du budget à 100 % (activités prévues au budget)</span>
              </button>
            )}

            {/* Chiffre d'affaires par jour, par mois et pour le mois en cours (21/12/2026) */}
            <CaPeriodes site={site} auteur={session?.nom} onToast={onToast}
              onOuvrirJour={(j) => { setChoix(j.direct ? "direct" : `${j.date}_${j.moment === "soir" ? "soir" : "matin"}`); window.scrollTo(0, 0); }} />

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <Tuile libelle="Camions et engins au travail" valeur={`${v.vehicules || 0} / ${v.flotte || 0}`} sous={`${v.camions || 0} camion(s) · ${v.engins || 0} engin(s)`} Icone={Truck} teinte="bleu"
                onClick={() => voir("Camions et engins au travail", lignesVehicules(), "Aucun camion ni engin au travail.")} />
              <Tuile libelle="Chauffeurs et opérateurs" valeur={v.chauffeurs || 0} sous="au travail" Icone={HardHat} teinte="orange"
                onClick={() => voir("Chauffeurs et opérateurs au travail", lignesPersonnes(r.chauffeursListe), "Aucun chauffeur au travail.")} />
              <Tuile libelle="Personnes au travail" valeur={v.personnes || 0} sous={`${v.surSite || 0} sur site`} Icone={Users} teinte="violet"
                onClick={() => voir("Personnes au travail", lignesPersonnes(r.personnesListe), "Personne au travail.")} />
              <Tuile libelle="En panne" valeur={v.panne || 0} sous={r.pannesAuMoment ? "État au moment du rapport" : "Camions et engins"} Icone={Wrench} teinte="rose" alerte={(v.panne || 0) > 0}
                onClick={() => voir("Camions et engins en panne", lignesPannes(), "Aucun camion en panne.")} />
              <Tuile libelle="Dépenses payées" valeur={F(v.payees)} sous="Sorties de la caisse" Icone={Wallet} teinte="vert"
                onClick={() => voir("Dépenses payées par la caisse", lignesDepenses(r.depenses?.payees), "Aucune dépense payée ce jour-là.")} />
              <Tuile libelle="Dépenses demandées" valeur={F(v.engagees)} sous="Demandes du jour" Icone={Wallet} teinte="ambre"
                onClick={() => voir("Demandes de paiement du jour", lignesDepenses(r.depenses?.engagees), "Aucune demande ce jour-là.")} />
            </div>
            {dt.fenetre}

            {!site && r.points?.length > 0 && (
              <Carte titre="Les points à retenir" Icone={Lightbulb}>
                <ul className="space-y-1.5 text-sm text-slate-700">
                  {r.points.map((p, i) => <li key={i} className="flex gap-2"><span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-ls-orange-500 shrink-0" /><span>{p}</span></li>)}
                </ul>
              </Carte>
            )}

            <Carte titre="Par site" Icone={MapPin}>
              <Tableau cle={(l) => l.site} lignes={r.sites} largeurMin={520} onLigne={(l) => setSite(l.site === site ? TOUS : l.site)}
                colonnes={[
                  { titre: "Site", rendu: (l) => <span className={`font-black mot-entier ${l.site === site ? "text-ls-orange-600" : "text-[#0B1E45]"}`}>{l.site}</span> },
                  { titre: "CA estimé", classe: "text-right", rendu: (l) => <span className="font-chiffres font-black whitespace-nowrap">{F(l.ca)}</span> },
                  { titre: "Camions / engins", classe: "text-right", rendu: (l) => <span className="font-chiffres whitespace-nowrap">{l.camionsTravail + l.enginsTravail} / {l.flotte}</span> },
                  { titre: "Chauffeurs", classe: "text-right", rendu: (l) => <span className="font-chiffres">{l.chauffeurs}</span> },
                  { titre: "Personnes", classe: "text-right", rendu: (l) => <span className="font-chiffres">{l.personnes}</span> },
                  { titre: "En panne", classe: "text-right", rendu: (l) => <span className={`font-chiffres font-black ${l.enPanne ? "text-red-600" : ""}`}>{l.enPanne}</span> },
                  { titre: "Dépenses payées", classe: "text-right", rendu: (l) => <span className="font-chiffres whitespace-nowrap">{F(l.depensesPayees)}</span> },
                ]} />
              <p className="text-xs text-slate-500 mt-2 flex items-center gap-1"><ChevronRight className="w-3.5 h-3.5" /> Touchez un site pour n'afficher que ses chiffres ; touchez-le encore pour revenir à tous les sites.</p>
            </Carte>

            {r.aVerifier?.length > 0 && !site && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                {r.aVerifier.length} camion(s) en panne à la Maintenance mais vu(s) au travail : non comptés en panne, états à mettre à jour dans la Maintenance.
              </div>
            )}
            <div className="rounded-2xl border border-slate-200 bg-white p-3 text-xs text-slate-600 space-y-1">
              <p><b>Chiffre d'affaires estimé</b> : production saisie dans les convois et journées de production × tarif du site (Opérations &gt; Paramètres).</p>
              <p><b>Au travail</b> : camion ou engin confirmé par le superviseur, parti en convoi ou pointé au travail ; personne pointée au travail sur un site.</p>
              <p><b>En panne</b> : immobilisés à la Maintenance ou vus en panne au pointage, au moment où le rapport est préparé.</p>
              <p><b>Dépenses</b> : payées = sorties de la caisse ce jour-là ; demandées = demandes de paiement créées ce jour-là (refusées et annulées exclues).</p>
            </div>
          </>
        )}
        </>}
      </main>
    </div>
  );
}
