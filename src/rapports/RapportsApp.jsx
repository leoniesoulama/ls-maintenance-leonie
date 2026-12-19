// =====================================================================
// RAPPORTS D'ACTIVITÉ (Mme SOULAMA, 16/12/2026) : rapports journalier, hebdomadaire et mensuel.
// Nombre de camions et engins qui ont travaillé par rapport à la flotte intégrale, sur l'ensemble de la flotte et par
// site ; pareil pour les salariés sur site (au travail / présents sur le site). Toucher un site = son détail.
// Logique : functions/shared/rapports ; serveur : functions/rapports.js (commande rapportActivite).
// =====================================================================
import React, { useEffect, useState } from "react";
import { BarChart3, Truck, Users, CalendarDays, CalendarRange, Calendar, ChevronLeft, ChevronRight, Download, MapPin, RefreshCw } from "lucide-react";
import { EnTeteModule, EnTetePage, Bandeau, ChiffreBandeau, ChargementZone, BoutonRetour } from "../habillage";
import { Carte, telechargerCsv, classeChamp } from "../caisse/ui";
import Tableau, { Pastille } from "../Tableau";
import { GrilleOnglets, Tuile } from "../hse/habillageHse";
import { useVuePersistante } from "../vuePersistante";
import { appeler, messageErreur } from "../session";
import { horloge } from "../../functions/shared/pointage/index.js";
import { datePeriodeVoisine, lignesExportRapport, SANS_SITE } from "../../functions/shared/rapports/index.js";
import { useDetail } from "../DetailChiffre";

// Lignes du détail d'un chiffre (v506 : tout chiffre se touche)
const ligneCamion = (l, site, plusieurs) => ({ cle: `${site || ""}${l.cle}`, titre: l.nom, groupe: site, Icone: Truck,
  sous: [l.type, l.deLaFlotte === false ? (l.sousTraitant ? `Sous-traitant ${l.sousTraitant}` : l.siteFlotte && l.siteFlotte !== SANS_SITE ? `Flotte de ${l.siteFlotte}` : "Hors registre") : "", l.travailleAilleurs ? `A travaillé à ${l.travailleAilleurs}` : ""].filter(Boolean).join(" · "),
  valeur: plusieurs && l.jours ? `${l.jours} j` : undefined });
const ligneSalarie = (l, site, plusieurs) => ({ cle: `${site || ""}${l.cle}`, titre: l.nom, groupe: site, sous: l.fonction || "",
  valeur: plusieurs ? `${l.joursTravail} / ${l.joursSurSite} j` : l.joursTravail ? "Au travail" : "Sur site" });
/** Tout le détail, tous sites */
function toutDetail(r, cle) { return Object.entries(r?.details || {}).flatMap(([site, d]) => (d[cle] || []).map((l) => ({ ...l, _site: site }))); }

const dateFr = (d) => String(d || "").split("-").reverse().join("/");
const taux = (t) => (t == null ? "—" : `${String(t).replace(".", ",")} %`);

/** Barre « a sur b » : la part de la flotte (ou des salariés) qui a travaillé */
function Barre({ a, b, couleur = "bg-ls-blue-600" }) {
  const p = b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0;
  return (
    <span className="flex items-center gap-2 min-w-[90px]">
      <span className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden"><span className={`block h-full rounded-full ${couleur}`} style={{ width: `${p}%` }} /></span>
      <span className="font-chiffres tabular-nums text-xs font-black text-[#0B1E45] whitespace-nowrap">{a} / {b}</span>
    </span>
  );
}

/** Détail d'un site : camions qui ont travaillé, flotte du site restée sans travail, salariés */
function DetailSite({ site, ligne, detail, nbJours, onRetour }) {
  const [onglet, setOnglet] = useState("camions");
  const plusieurs = nbJours > 1;
  const dt = useDetail();
  return (
    <div className="space-y-3">
      <BoutonRetour onClick={onRetour}>Tous les sites</BoutonRetour>
      <EnTetePage Icone={MapPin} titre={site} sousTitre={`${ligne.deLaFlotte} camion(s) / engin(s) de sa flotte au travail sur ${ligne.flotte}${ligne.venusAilleurs ? `, + ${ligne.venusAilleurs} d'une autre flotte` : ""} · ${ligne.salariesTravail} salarié(s) au travail sur ${ligne.salariesSurSite} présent(s)`} />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Tuile libelle="Flotte du site" valeur={ligne.flotte} Icone={Truck} teinte="bleu"
          onClick={() => dt.ouvrir({ titre: `Flotte de ${site}`, lignes: [...detail.camions.filter((l) => l.deLaFlotte), ...detail.inactifs].map((l) => ligneCamion(l, "", plusieurs)) })} />
        <Tuile libelle="De sa flotte au travail" valeur={`${ligne.deLaFlotte} / ${ligne.flotte}`} sous={`${taux(ligne.tauxCamions)}${ligne.venusAilleurs ? ` · + ${ligne.venusAilleurs} d'une autre flotte` : ""}`} Icone={Truck} teinte="vert"
          onClick={() => setOnglet("camions")} actif={onglet === "camions"} />
        <Tuile libelle="Salariés sur site" valeur={ligne.salariesSurSite} Icone={Users} teinte="violet" onClick={() => setOnglet("salaries")} actif={onglet === "salaries"} />
        <Tuile libelle="Salariés au travail" valeur={ligne.salariesTravail} sous={taux(ligne.tauxSalaries)} Icone={Users} teinte="orange"
          onClick={() => dt.ouvrir({ titre: `Salariés au travail — ${site}`, lignes: detail.salaries.filter((l) => l.joursTravail > 0).map((l) => ligneSalarie(l, "", plusieurs)) })} />
      </div>
      {dt.fenetre}
      <GrilleOnglets colonnes={3} actif={onglet} onChange={setOnglet} onglets={[
        { id: "camions", libelle: `Au travail (${detail.camions.length})`, Icone: Truck, teinte: "vert" },
        { id: "inactifs", libelle: `Sans travail (${detail.inactifs.length})`, Icone: Truck, teinte: "rose" },
        { id: "salaries", libelle: `Salariés (${detail.salaries.length})`, Icone: Users, teinte: "violet" },
      ]} />
      {onglet === "camions" && (
        <Tableau cle={(l) => l.cle} lignes={detail.camions} largeurMin={300} vide="Aucun camion ni engin n'a travaillé sur ce site."
          colonnes={[
            { titre: "Immatriculation", rendu: (l) => <span className="font-mono font-black whitespace-nowrap">{l.nom}</span> },
            { titre: "Type", rendu: (l) => l.type },
            ...(plusieurs ? [{ titre: "Jours", classe: "text-right", rendu: (l) => <span className="font-chiffres font-black">{l.jours}</span> }] : []),
            { titre: "Flotte", rendu: (l) => (l.deLaFlotte ? <Pastille classe="bg-emerald-100 text-emerald-800">Du site</Pastille>
              : <Pastille classe="bg-amber-100 text-amber-800">{l.sousTraitant ? `Sous-traitant ${l.sousTraitant}` : l.siteFlotte && l.siteFlotte !== SANS_SITE ? `Flotte de ${l.siteFlotte}` : l.siteFlotte ? "Sans site" : "Hors registre"}</Pastille>) },
          ]} />
      )}
      {onglet === "inactifs" && (
        <Tableau cle={(l) => l.cle} lignes={detail.inactifs} largeurMin={300} vide="Toute la flotte du site a travaillé."
          colonnes={[
            { titre: "Immatriculation", rendu: (l) => <span className="font-mono font-black whitespace-nowrap">{l.nom}</span> },
            { titre: "Type", rendu: (l) => l.type },
            { titre: "Remarque", rendu: (l) => (l.travailleAilleurs ? <span className="mot-entier">A travaillé à {l.travailleAilleurs}</span> : <span className="text-slate-500">Aucune preuve de travail</span>) },
          ]} />
      )}
      {onglet === "salaries" && (
        <Tableau cle={(l) => l.cle} lignes={detail.salaries} largeurMin={300} vide="Personne n'a pointé sur ce site."
          colonnes={[
            { titre: "Nom", rendu: (l) => <span className="font-bold mot-entier">{l.nom}</span> },
            { titre: "Fonction", rendu: (l) => <span className="mot-entier text-slate-600">{l.fonction || "—"}</span> },
            plusieurs
              ? { titre: "Jours au travail", classe: "text-right", rendu: (l) => <span className="font-chiffres font-black whitespace-nowrap">{l.joursTravail} / {l.joursSurSite}</span> }
              : { titre: "Situation", rendu: (l) => (l.joursTravail ? <Pastille classe="bg-emerald-100 text-emerald-800">Au travail</Pastille> : <Pastille classe="bg-slate-100 text-slate-700">Sur site, pas au travail</Pastille>) },
          ]} />
      )}
      {plusieurs && <p className="text-xs text-slate-500">« Jours au travail » : jours au travail / jours présents sur le site pendant la période.</p>}
    </div>
  );
}

export default function RapportsApp({ session, onMenu, onToast }) {
  const aujourdhui = horloge().date;
  const [periode, setPeriode] = useVuePersistante("rapports", "jour");
  const [date, setDate] = useState(aujourdhui);
  const [r, setR] = useState(null);
  const [erreur, setErreur] = useState("");
  const [site, setSite] = useState(null);
  const [tour, setTour] = useState(0);

  useEffect(() => {
    let vivant = true;
    setR(null); setErreur("");
    appeler("rapportActivite", { periode, date }).then((res) => { if (vivant) setR(res); })
      .catch((e) => { if (vivant) setErreur(messageErreur(e)); });
    return () => { vivant = false; };
  }, [periode, date, tour]);

  const changerPeriode = (p) => { setPeriode(p); setSite(null); };
  const voisin = (sens) => { const d = datePeriodeVoisine(periode, r?.bornes?.date || date, sens); setDate(d > aujourdhui ? aujourdhui : d); setSite(null); };
  const exporter = () => {
    if (!r) return;
    telechargerCsv(`Rapport_activite_${r.bornes.periode}_${r.bornes.debut}.csv`, lignesExportRapport(r, r.bornes));
    onToast?.("Rapport téléchargé");
  };
  const e = r?.ensemble;
  const dt = useDetail();
  const plus = (r?.nbJours || 1) > 1;
  const camionsTous = (filtre) => toutDetail(r, "camions").filter(filtre || (() => true)).map((l) => ligneCamion(l, l._site, plus));
  const flotteTous = (filtre) => [...toutDetail(r, "camions").filter((l) => l.deLaFlotte), ...toutDetail(r, "inactifs")].filter(filtre || (() => true)).map((l) => ligneCamion(l, l._site, plus));
  const salariesTous = (filtre) => toutDetail(r, "salaries").filter(filtre || (() => true)).map((l) => ligneSalarie(l, l._site, plus));
  const estEngin = (l) => /engin/i.test(l.type || "");
  const voir = (titre, lignes, vide) => dt.ouvrir({ titre, sous: r?.bornes?.libelle, lignes, vide });
  const suivantPossible = r && r.bornes.fin < aujourdhui;

  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <EnTeteModule module="Rapports" session={session} onMenu={onMenu} cle="rapports" recherche={false} />
      <main className="max-w-4xl mx-auto p-4 space-y-3">
        {site && r?.details?.[site] ? (
          <DetailSite site={site} ligne={r.sites.find((s) => s.site === site) || {}} detail={r.details[site]} nbJours={r.nbJours} onRetour={() => setSite(null)} />
        ) : (
          <>
            <EnTetePage Icone={BarChart3} titre="Rapports d'activité" sousTitre="Camions et salariés au travail, par rapport à la flotte et au personnel, pour toute l'entreprise et par site"
              action={<button onClick={exporter} disabled={!r} className="py-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black flex items-center justify-center gap-1.5 disabled:from-slate-300 disabled:to-slate-300"><Download className="w-4 h-4" /> Télécharger (Excel)</button>} />
            <GrilleOnglets colonnes={3} actif={periode} onChange={changerPeriode} onglets={[
              { id: "jour", libelle: "Journalier", Icone: CalendarDays, teinte: "bleu" },
              { id: "semaine", libelle: "Hebdomadaire", Icone: CalendarRange, teinte: "orange" },
              { id: "mois", libelle: "Mensuel", Icone: Calendar, teinte: "violet" },
            ]} />
            <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-2 flex items-center gap-2">
              <button onClick={() => voisin(-1)} aria-label="Période précédente" className="w-10 h-10 rounded-full bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0"><ChevronLeft className="w-5 h-5" /></button>
              <div className="flex-1 min-w-0 text-center">
                <div className="font-black text-[#0B1E45] first-letter:uppercase mot-entier">{r?.bornes?.libelle || "…"}</div>
                {r?.bornes?.enCours && periode !== "jour" && <div className="text-[11px] text-slate-500">Jusqu'à aujourd'hui ({dateFr(r.bornes.finLue)})</div>}
              </div>
              <input type="date" value={date} max={aujourdhui} onChange={(ev) => { if (ev.target.value) { setDate(ev.target.value); setSite(null); } }}
                className={`${classeChamp} !w-auto hidden sm:block`} aria-label="Choisir une date" />
              <button onClick={() => voisin(1)} disabled={!suivantPossible} aria-label="Période suivante" className="w-10 h-10 rounded-full bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0 disabled:opacity-30"><ChevronRight className="w-5 h-5" /></button>
            </div>
            <input type="date" value={date} max={aujourdhui} onChange={(ev) => { if (ev.target.value) { setDate(ev.target.value); setSite(null); } }}
              className={`${classeChamp} sm:hidden`} aria-label="Choisir une date" />

            {erreur ? (
              <div className="rounded-2xl border-2 border-dashed border-red-200 bg-red-50 p-4 text-sm text-red-800 space-y-2">
                <p>{erreur}</p>
                <button onClick={() => setTour((x) => x + 1)} className="px-3 py-2 rounded-xl bg-white border border-red-200 font-bold flex items-center gap-1.5"><RefreshCw className="w-4 h-4" /> Réessayer</button>
              </div>
            ) : !r ? <ChargementZone texte="Calcul du rapport…" /> : (
              <>
                <Bandeau>
                  <div className="text-xs font-bold text-white/80">Toute la flotte et tout le personnel</div>
                  <div className="grid grid-cols-2 gap-2">
                    <ChiffreBandeau accent libelle="Camions et engins ayant travaillé" valeur={`${e.camionsTravail} / ${e.flotte}`} onClick={() => voir("Camions et engins ayant travaillé", camionsTous())}
                      sous={`${taux(e.tauxCamions)} de la flotte intégrale${e.horsFlotte ? ` · + ${e.horsFlotte} hors registre` : ""}`} />
                    <ChiffreBandeau libelle="Salariés au travail" valeur={`${e.salariesTravail} / ${e.salariesSurSite}`} onClick={() => voir("Salariés au travail", salariesTous((l) => l.joursTravail > 0))}
                      sous={`${taux(e.tauxSalaries)} des salariés sur site · effectif ${e.effectif}`} />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <ChiffreBandeau libelle="Camions" valeur={`${e.camionsTravailCamions} / ${e.flotteCamions}`} onClick={() => voir("Camions ayant travaillé", camionsTous((l) => !estEngin(l)))} />
                    <ChiffreBandeau libelle="Engins" valeur={`${e.camionsTravailEngins} / ${e.flotteEngins}`} onClick={() => voir("Engins ayant travaillé", camionsTous(estEngin))} />
                    {r.nbJours > 1 ? (
                      <>
                        <ChiffreBandeau libelle="Utilisation de la flotte" valeur={taux(e.tauxUtilisation)} sous={`${e.joursCamion} jours-camion sur ${e.joursPossibles}`} onClick={() => voir("Flotte : jours de travail", flotteTous())} />
                        <ChiffreBandeau libelle="Moyenne par jour" valeur={`${String(e.moyenneCamionsJour).replace(".", ",")} cam.`} sous={`${String(e.moyenneSalariesJour).replace(".", ",")} salariés au travail`}
                          onClick={() => voir("Jour par jour", [...(r.serie || [])].reverse().map((j) => ({ cle: j.date, titre: dateFr(j.date), sous: `${j.salariesTravail ?? 0} salarié(s) au travail`, valeur: `${j.camions ?? 0} cam.` })))} />
                      </>
                    ) : (
                      <>
                        <ChiffreBandeau libelle="Salariés sur site" valeur={e.salariesSurSite} sous="Pointés sur un site" onClick={() => voir("Salariés sur site", salariesTous())} />
                        <ChiffreBandeau libelle="Effectif total" valeur={e.effectif} sous="Liste du personnel" onClick={() => voir("Salariés présents sur un site", salariesTous(), "Le détail de l'effectif complet est dans Paramètres > Personnel.")} />
                      </>
                    )}
                  </div>
                </Bandeau>
                {dt.fenetre}

                <Carte titre="Par site" Icone={MapPin}>
                  <div className="space-y-2">
                    {r.sites.length === 0 && <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-sm text-slate-500 text-center">Aucune donnée pour cette période.</p>}
                    {r.sites.map((l) => (
                      <button key={l.site} onClick={() => setSite(l.site)} className="w-full text-left rounded-2xl border border-slate-200 bg-white hover:border-ls-blue-200 hover:shadow-md p-3 space-y-2">
                        <span className="flex items-center justify-between gap-2">
                          <span className={`font-black mot-entier ${l.site === SANS_SITE ? "text-slate-500" : "text-[#0B1E45]"}`}>{l.site}</span>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </span>
                        <span className="grid sm:grid-cols-2 gap-x-4 gap-y-1.5">
                          <span className="block">
                            <span className="flex items-center justify-between text-[11px] text-slate-500"><span className="flex items-center gap-1"><Truck className="w-3.5 h-3.5 text-ls-blue-600" />Camions au travail / flotte</span><b className="font-chiffres text-[#0B1E45]">{taux(l.tauxCamions)}</b></span>
                            <Barre a={l.deLaFlotte} b={l.flotte} couleur="bg-ls-blue-600" />
                          </span>
                          <span className="block">
                            <span className="flex items-center justify-between text-[11px] text-slate-500"><span className="flex items-center gap-1"><Users className="w-3.5 h-3.5 text-ls-orange-600" />Salariés au travail / sur site</span><b className="font-chiffres text-[#0B1E45]">{taux(l.tauxSalaries)}</b></span>
                            <Barre a={l.salariesTravail} b={l.salariesSurSite} couleur="bg-ls-orange-500" />
                          </span>
                        </span>
                        {l.venusAilleurs > 0 && <span className="block text-[11px] text-amber-700">+ {l.venusAilleurs} camion(s) d'une autre flotte ont aussi travaillé ici</span>}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-slate-500 mt-2">Touchez un site pour voir les camions qui ont travaillé, ceux de sa flotte restés sans travail, et les salariés.</p>
                </Carte>

                {r.nbJours > 1 && (
                  <Carte titre="Jour par jour" Icone={CalendarDays}>
                    <Tableau cle={(l) => l.date} lignes={[...r.serie].reverse()} largeurMin={280}
                      colonnes={[
                        { titre: "Jour", rendu: (l) => <span className="font-bold whitespace-nowrap">{dateFr(l.date)}</span> },
                        { titre: "Camions", classe: "text-right", rendu: (l) => <span className="font-chiffres font-black whitespace-nowrap">{l.camions} / {e.flotte}</span> },
                        { titre: "Salariés", classe: "text-right", rendu: (l) => <span className="font-chiffres font-black whitespace-nowrap">{l.salariesTravail} / {l.salariesSurSite}</span> },
                      ]} />
                    <p className="text-xs text-slate-500 mt-2">Camions : au travail / flotte intégrale. Salariés : au travail / présents sur site.</p>
                  </Carte>
                )}

                <div className="rounded-2xl border border-slate-200 bg-white p-3 text-xs text-slate-600 space-y-1">
                  <p><b>Camion ou engin au travail</b> : confirmé par le superviseur (annonce du matin, clôture du soir), sinon parti en convoi ou pointé au travail par son chauffeur ce jour-là.</p>
                  <p><b>Flotte intégrale</b> : tous les camions et engins en service du registre (hors attelages) ; flotte d'un site : ceux qui y sont rattachés.</p>
                  <p><b>Salariés sur site</b> : pointés sur un site (au travail, en repos ou malades sur place) ; ni congé, ni mission.</p>
                </div>
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
