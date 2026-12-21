// =====================================================================
// RAPPORT DU MOIS (v514, Mme SOULAMA, 19/12/2026 : « l'appli d'Adama s'ouvrira toujours sur ce rapport, avec aussi la
// possibilité de voir le rapport journalier mensuel »). Additionne les rapports quotidiens du mois (bilan de 8 h du
// lendemain, sinon point de 20 h) ; les journées pas encore calculées le sont une par une à l'ouverture, avec l'avancement.
// Logique : rapportMensuel (functions/shared/rapports/quotidien.js) ; serveur : rapportMensuelActivite, preparerJourRapport.
// Tout chiffre se touche.
// =====================================================================
import { ouvrirPanne } from "../ouvrirPanne";
import React, { useEffect, useRef, useState } from "react";
import { Truck, Users, Wrench, Wallet, MapPin, Banknote, ChevronRight, CalendarDays, HardHat, Lightbulb, TrendingUp, RefreshCw, Trophy } from "lucide-react";
import { ChargementZone, ValeurAjustee } from "../habillage";
import { Carte } from "../caisse/ui";
import { Tuile } from "../hse/habillageHse";
import Select from "../Select";
import Tableau from "../Tableau";
import { appeler, messageErreur } from "../session";
import { useDetail } from "../DetailChiffre";
import { titreMois } from "../../functions/shared/rapports/quotidien.js";

const F = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR").replace(/[\u202F\u00A0]/g, " ")} F`;
const fr = (d) => String(d || "").split("-").reverse().join("/");
const JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const jourCourt = (d) => `${JOURS[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${d.slice(8, 10)}`;
const virgule = (n) => String(n ?? 0).replace(".", ",");

export default function RapportMois({ onOuvrirJour, onToast, onRapport }) {
  const [mois, setMois] = useState("");
  const [proposes, setProposes] = useState([]);
  const [r, setR] = useState(null);
  const [erreur, setErreur] = useState("");
  const [site, setSite] = useState("");
  const [tour, setTour] = useState(0);
  const [avance, setAvance] = useState(null); // { fait, total } pendant le calcul des journées manquantes
  const enCours = useRef(false);
  const dt = useDetail();

  useEffect(() => {
    let vivant = true;
    setErreur("");
    appeler("rapportMensuelActivite", mois ? { mois } : {}).then((res) => {
      if (!vivant) return;
      setR(res.rapport); setProposes(res.moisProposes || []);
      if (!mois) setMois(res.mois);
    }).catch((e) => { if (vivant) setErreur(messageErreur(e)); });
    return () => { vivant = false; };
  }, [mois, tour]);

  // Journées pas encore calculées : une par une, puis le mois est relu (tous les 5 jours et à la fin)
  const manquants = r?.manquants || [];
  useEffect(() => {
    if (!r || !manquants.length || enCours.current) return;
    enCours.current = true;
    let arrete = false;
    (async () => {
      const liste = [...manquants].reverse(); // les plus récentes d'abord
      setAvance({ fait: 0, total: liste.length });
      let erreurs = 0;
      for (let i = 0; i < liste.length && !arrete; i++) {
        try { await appeler("preparerJourRapport", { date: liste[i] }); } catch { erreurs++; }
        setAvance({ fait: i + 1, total: liste.length });
        if ((i + 1) % 5 === 0 && i + 1 < liste.length && !arrete) {
          try { const res = await appeler("rapportMensuelActivite", { mois: r.mois }); if (!arrete) setR({ ...res.rapport, manquants: [] }); } catch { /* relu à la fin */ }
        }
      }
      if (arrete) return;
      setAvance(null); enCours.current = false;
      if (erreurs) onToast?.(`${erreurs} journée(s) n'ont pas pu être calculées : réessayez plus tard.`, "err");
      setTour((x) => x + 1);
    })();
    return () => { arrete = true; enCours.current = false; setAvance(null); };
  }, [r?.mois]); // eslint-disable-line react-hooks/exhaustive-deps

  // Rapport affiché remonté à l'écran parent (téléchargement PDF / Excel, 21/12/2026)
  useEffect(() => { onRapport?.(r); }, [r]); // eslint-disable-line react-hooks/exhaustive-deps

  if (erreur) {
    return (
      <div className="rounded-2xl border-2 border-dashed border-red-200 bg-red-50 p-4 text-sm text-red-800 space-y-2">
        <p>{erreur}</p>
        <button onClick={() => setTour((x) => x + 1)} className="px-3 py-2 rounded-xl bg-white border border-red-200 font-bold flex items-center gap-1.5"><RefreshCw className="w-4 h-4" /> Réessayer</button>
      </div>
    );
  }
  if (!r) return <ChargementZone texte="Préparation du rapport du mois…" />;

  const t = r.totaux;
  const ligneSite = site ? r.sites.find((s) => s.site === site) : null;
  const v = ligneSite ? {
    ca: ligneSite.ca, caLs: ligneSite.caLs, caJour: t.jours ? Math.round(ligneSite.ca / t.jours) : 0, joursVeh: ligneSite.joursVehicules, moyVeh: ligneSite.moyVehicules, flotte: ligneSite.flotte,
    moyPers: ligneSite.moyPersonnes, panne: ligneSite.enPanne, payees: ligneSite.depensesPayees, engagees: ligneSite.depensesEngagees,
  } : {
    ca: t.ca, caLs: t.caLs, caJour: t.caMoyenJour, joursVeh: t.joursVehicules, moyVeh: t.moyVehicules, flotte: t.flotte,
    moyPers: t.moyPersonnes, moyChauff: t.moyChauffeurs, panne: t.enPanne, payees: t.depensesPayees, engagees: t.depensesEngagees,
  };
  const duSite = (l) => !site || l.site === site;
  const sous = `${r.titre}${site ? ` · ${site}` : " · tous les sites"}`;
  const voir = (titre, lignes, vide) => dt.ouvrir({ titre, sous, lignes, vide });
  const lignesVeh = () => r.vehicules.filter(duSite).map((x, i) => ({ cle: `v${i}`, titre: x.nom, groupe: x.site, Icone: x.type === "Engin" ? HardHat : Truck, alerte: !x.ca,
    sous: [x.libelle, `${x.jours} jour(s) au travail`, x.ca ? `${F(x.caJour)} par jour` : "sans chiffre d'affaires estimé", x.sousTraitant ? `sous-traitant ${x.sousTraitant} : part LS ${F(x.caLs)}` : ""].filter(Boolean).join(" · "), valeur: F(x.ca) }));
  const lignesJours = (cle) => r.jours.map((j) => ({ cle: j.date, titre: `${jourCourt(j.date)} ${fr(j.date).slice(3)}`, Icone: CalendarDays,
    sous: cle === "ca" ? `${j.vehicules} camion(s) / engin(s) au travail${j.prevu100 ? ` · budget ${F(j.prevu100)}` : ""}` : cle === "veh" ? `sur ${j.flotte} · ${F(j.ca)}` : `${F(j.depensesEngagees)} demandées`,
    valeur: cle === "ca" ? F(j.ca) : cle === "veh" ? String(j.vehicules) : cle === "pers" ? String(j.personnes) : F(j.depensesPayees),
    onClick: () => onOuvrirJour?.(j.id) }));
  const lignesPannes = () => (r.pannes || []).filter(duSite).map((x, i) => ({ cle: `n${i}`, titre: x.immat, groupe: x.site, Icone: Wrench, alerte: (x.jours || 0) > 7,
    sous: [x.cause, x.source === "pointage" ? "Vu au pointage" : "", x.maintenancier].filter(Boolean).join(" · "), valeur: x.jours ? `${x.jours} j` : undefined,
    onClick: () => ouvrirPanne({ id: x.panne, immat: x.immat, info: { site: x.site, cause: x.cause, depuis: x.depuis, jours: x.jours, chauffeur: x.chauffeur } })}));
  const lignesDepenses = () => (r.depenses || []).filter(duSite).map((x, i) => ({ cle: `d${i}`, titre: x.libelle, groupe: fr(x.date),
    sous: [x.num, x.site, x.benef, x.objet].filter(Boolean).join(" · "), valeur: F(x.montant) }));
  const lignesCentres = () => (r.centres || []).map((c) => ({ cle: c.centre, titre: c.libelle, Icone: Banknote, alerte: c.prevu100 > 0 && c.estime < c.prevu70,
    sous: c.prevu100 ? `Prévu sur les jours comptés ${F(c.prevu100)} (100 %) · ${F(c.prevu70)} (70 %)` : "Hors budget prévisionnel", valeur: F(c.estime) }));
  const top = r.vehicules.filter(duSite).slice(0, 5);

  return (
    <div className="space-y-3">
      <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-3 space-y-2">
        <div className="grid sm:grid-cols-2 gap-2">
          <Select value={mois} onChange={(e) => { setMois(e.target.value); setSite(""); setR(null); }} aria-label="Mois" titre="Mois" icone={CalendarDays} className="w-full">
            {proposes.map((m) => <option key={m} value={m}>{titreMois(m).replace(/^./, (c) => c.toUpperCase())}</option>)}
          </Select>
          <Select value={site} onChange={(e) => setSite(e.target.value)} aria-label="Site" titre="Site" icone={MapPin} className="w-full">
            <option value="">Tous les sites</option>
            {r.sites.map((s) => <option key={s.site} value={s.site}>{s.site}</option>)}
          </Select>
        </div>
        <p className="text-[11px] text-slate-500 flex items-center gap-1"><CalendarDays className="w-3.5 h-3.5 shrink-0" />
          {t.jours ? `${t.jours} journée(s) comptée(s) sur ${t.joursDuMois}, jusqu'au ${fr(t.dernierJour)}` : "Aucune journée comptée pour l'instant"}
        </p>
        {avance && (
          <div className="rounded-2xl bg-ls-blue-50 border border-ls-blue-100 p-2.5 text-xs text-ls-blue-900 space-y-1.5">
            <p className="font-bold flex items-center gap-1.5"><RefreshCw className="w-3.5 h-3.5 animate-spin" /> Calcul des journées manquantes : {avance.fait} / {avance.total}</p>
            <span className="block h-2 rounded-full bg-white overflow-hidden"><span className="block h-full rounded-full bg-ls-blue-500" style={{ width: `${Math.round((avance.fait / Math.max(1, avance.total)) * 100)}%` }} /></span>
            <p className="text-ls-blue-800/80">Une seule fois par journée : ensuite le mois s'affiche tout de suite.</p>
          </div>
        )}
      </div>

      <button onClick={() => voir("Chiffre d'affaires estimé par camion et engin (mois)", lignesVeh(), "Aucun camion ni engin au travail ce mois-ci.")}
        className="w-full text-left rounded-3xl bg-gradient-to-br from-ls-orange-500 to-ls-orange-600 text-white p-4 sm:p-5 shadow-lg">
        <span className="flex items-center gap-2 text-sm font-bold text-white/90"><Banknote className="w-5 h-5" /> Chiffre d'affaires estimé du mois{site ? ` · ${site}` : ""}</span>
        <ValeurAjustee className="font-chiffres tabular-nums text-4xl sm:text-5xl font-black leading-tight mt-1">{F(v.ca)}</ValeurAjustee>
        <span className="block text-xs text-white/90 mt-1 space-y-0.5">
          <span className="block">En moyenne <b className="font-chiffres">{F(v.caJour)}</b> par jour compté</span>
          {v.caLs < v.ca && <span className="block">Part revenant à LS : <b className="font-chiffres">{F(v.caLs)}</b></span>}
          {!site && t.projection > 0 && t.jours < t.joursDuMois && <span className="block">Au même rythme, fin de mois vers <b className="font-chiffres">{F(t.projection)}</b></span>}
          {r.joursDrive > 0 && <span className="block text-white/80">{r.joursDrive} journée(s) d'après la saisie des superviseurs dans le Drive</span>}
        </span>
      </button>

      {!site && r.facture && (
        <div className="rounded-3xl bg-emerald-50 border border-emerald-200 p-3 sm:p-4 flex items-center justify-between gap-3">
          <span className="text-sm text-emerald-900">
            <b className="block">Facturé ce mois (comptabilité)</b>
            <span className="text-[11.5px]">{r.facture.factures} facture(s){r.facture.avoirs ? `, ${r.facture.avoirs} avoir(s)` : ""} · une facture peut porter sur un mois précédent</span>
          </span>
          <span className="text-right shrink-0"><ValeurAjustee className="font-chiffres text-xl font-black text-emerald-800">{F(r.facture.ht)}</ValeurAjustee><span className="block text-[11px] text-emerald-700">HT · <span className="font-chiffres">{F(r.facture.ttc)}</span> TTC</span></span>
        </div>
      )}

      {!site && t.caPrevu100 > 0 && (
        <button onClick={() => voir("CA estimé et budget du mois, par centre de profit", lignesCentres(), "Pas de budget pour ce mois.")}
          className="w-full text-left rounded-3xl bg-white border border-slate-200 shadow-sm p-3 sm:p-4">
          <span className="flex items-center justify-between gap-2 text-sm font-bold text-ls-blue-900"><span className="flex items-center gap-2"><TrendingUp className="w-5 h-5 text-ls-orange-500" /> Budget du mois</span><ChevronRight className="w-4 h-4 text-slate-400" /></span>
          <span className="block text-xs text-slate-600 mt-1">Budget des {t.jours} jour(s) comptés : <b className="font-chiffres">{F(t.caPrevu100)}</b> (100 %) · <b className="font-chiffres">{F(t.caPrevu70)}</b> (70 %)</span>
          {t.budgetMois100 > 0 && <span className="block text-xs text-slate-600">Budget du mois entier : <b className="font-chiffres">{F(t.budgetMois100)}</b> (100 %) · <b className="font-chiffres">{F(t.budgetMois70)}</b> (70 %)</span>}
          <span className="block mt-2 h-2.5 rounded-full bg-slate-100 overflow-hidden"><span className={`block h-full rounded-full ${t.tauxRealisation >= 70 ? "bg-emerald-500" : "bg-ls-orange-500"}`} style={{ width: `${Math.min(100, t.tauxRealisation || 0)}%` }} /></span>
          <span className="block text-xs font-bold mt-1 text-ls-blue-900"><span className="font-chiffres">{virgule(t.tauxRealisation)} %</span> du budget à 100 % (activités prévues au budget)</span>
        </button>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <Tuile libelle="Camions et engins au travail" valeur={`${virgule(v.moyVeh)} / ${v.flotte || 0}`} sous={`par jour en moyenne · ${v.joursVeh} jours-camion`} Icone={Truck} teinte="bleu"
          onClick={() => voir("Camions et engins au travail, jour par jour", lignesJours("veh"), "Aucune journée comptée.")} />
        <Tuile libelle="Personnes au travail" valeur={virgule(v.moyPers)} sous={site ? "par jour en moyenne" : `par jour · ${virgule(v.moyChauff)} chauffeurs`} Icone={Users} teinte="violet"
          onClick={() => voir("Personnes au travail, jour par jour", lignesJours("pers"), "Aucune journée comptée.")} />
        <Tuile libelle="En panne" valeur={v.panne || 0} sous={r.pannesLe ? `au rapport du ${fr(r.pannesLe)}` : "Camions et engins"} Icone={Wrench} teinte="rose" alerte={(v.panne || 0) > 0}
          onClick={() => voir("Camions et engins en panne (dernier rapport)", lignesPannes(), "Aucun camion en panne.")} />
        <Tuile libelle="Dépenses payées" valeur={F(v.payees)} sous="Sorties de la caisse du mois" Icone={Wallet} teinte="vert"
          onClick={() => voir("Dépenses payées par la caisse (les plus grosses)", lignesDepenses(), "Aucune dépense payée ce mois-ci.")} />
        <Tuile libelle="Dépenses demandées" valeur={F(v.engagees)} sous="Demandes du mois" Icone={Wallet} teinte="ambre"
          onClick={() => voir("Dépenses jour par jour", lignesJours("dep"), "Aucune journée comptée.")} />
        <Tuile libelle="Journées comptées" valeur={`${t.jours} / ${t.joursDuMois}`} sous="Touchez pour voir chaque jour" Icone={CalendarDays} teinte="orange"
          onClick={() => voir("Chiffre d'affaires jour par jour", lignesJours("ca"), "Aucune journée comptée.")} />
      </div>
      {dt.fenetre}

      {!site && r.points?.length > 0 && (
        <Carte titre="Les points à retenir du mois" Icone={Lightbulb}>
          <ul className="space-y-1.5 text-sm text-slate-700">
            {r.points.map((p, i) => <li key={i} className="flex gap-2"><span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-ls-orange-500 shrink-0" /><span>{p}</span></li>)}
          </ul>
        </Carte>
      )}

      <Carte titre="Jour par jour" Icone={CalendarDays}>
        {r.jours.length ? (
          <>
            <Tableau cle={(l) => l.date} lignes={[...r.jours].reverse()} largeurMin={520} onLigne={(l) => onOuvrirJour?.(l.id)}
              colonnes={[
                { titre: "Jour", rendu: (l) => <span className="font-black text-[#0B1E45] whitespace-nowrap">{jourCourt(l.date)}</span> },
                { titre: "CA estimé", classe: "text-right", rendu: (l) => <span className="font-chiffres font-black whitespace-nowrap">{F(l.ca)}</span> },
                { titre: "Budget", classe: "text-right", rendu: (l) => <span className="font-chiffres whitespace-nowrap text-slate-500">{l.prevu100 ? F(l.prevu100) : "—"}</span> },
                { titre: "Camions / engins", classe: "text-right", rendu: (l) => <span className="font-chiffres whitespace-nowrap">{l.vehicules} / {l.flotte}</span> },
                { titre: "Personnes", classe: "text-right", rendu: (l) => <span className="font-chiffres">{l.personnes}</span> },
                { titre: "Dépenses payées", classe: "text-right", rendu: (l) => <span className="font-chiffres whitespace-nowrap">{F(l.depensesPayees)}</span> },
              ]} />
            <p className="text-xs text-slate-500 mt-2 flex items-center gap-1"><ChevronRight className="w-3.5 h-3.5" /> Touchez un jour pour ouvrir son rapport complet.</p>
          </>
        ) : <p className="text-sm text-slate-500">Aucune journée comptée.</p>}
      </Carte>

      <Carte titre="Par site" Icone={MapPin}>
        <Tableau cle={(l) => l.site} lignes={r.sites} largeurMin={520} onLigne={(l) => setSite(l.site === site ? "" : l.site)}
          colonnes={[
            { titre: "Site", rendu: (l) => <span className={`font-black mot-entier ${l.site === site ? "text-ls-orange-600" : "text-[#0B1E45]"}`}>{l.site}</span> },
            { titre: "CA estimé", classe: "text-right", rendu: (l) => <span className="font-chiffres font-black whitespace-nowrap">{F(l.ca)}</span> },
            { titre: "Camions / jour", classe: "text-right", rendu: (l) => <span className="font-chiffres whitespace-nowrap">{virgule(l.moyVehicules)} / {l.flotte}</span> },
            { titre: "Jours-camion", classe: "text-right", rendu: (l) => <span className="font-chiffres">{l.joursVehicules}</span> },
            { titre: "Personnes / jour", classe: "text-right", rendu: (l) => <span className="font-chiffres">{virgule(l.moyPersonnes)}</span> },
            { titre: "Dépenses payées", classe: "text-right", rendu: (l) => <span className="font-chiffres whitespace-nowrap">{F(l.depensesPayees)}</span> },
          ]} />
        <p className="text-xs text-slate-500 mt-2 flex items-center gap-1"><ChevronRight className="w-3.5 h-3.5" /> Touchez un site pour n'afficher que ses chiffres.</p>
      </Carte>

      {top.length > 0 && (
        <Carte titre="Les camions et engins qui ont le plus rapporté" Icone={Trophy}>
          <div className="space-y-1.5">
            {top.map((x, i) => (
              <div key={x.nom} className="flex items-center gap-2 rounded-2xl border border-slate-100 bg-slate-50 px-3 py-2">
                <span className="w-7 h-7 rounded-full bg-ls-orange-100 text-ls-orange-700 font-black text-xs flex items-center justify-center shrink-0">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-black text-sm text-[#0B1E45] mot-entier">{x.nom}</span>
                  <span className="block text-[11px] text-slate-500 mot-entier">{x.site} · {x.jours} jour(s) · {F(x.caJour)} par jour</span>
                </span>
                <span className="font-chiffres font-black text-sm whitespace-nowrap">{F(x.ca)}</span>
              </div>
            ))}
          </div>
          <button onClick={() => voir("Chiffre d'affaires estimé par camion et engin (mois)", lignesVeh(), "Aucun camion ni engin au travail ce mois-ci.")}
            className="mt-2 w-full py-2 rounded-xl bg-ls-blue-50 text-ls-blue-700 font-bold text-sm flex items-center justify-center gap-1">Voir tous les camions et engins <ChevronRight className="w-4 h-4" /></button>
        </Carte>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-3 text-xs text-slate-600 space-y-1">
        <p><b>Rapport du mois</b> : somme des rapports de chaque journée (bilan de 8 h du lendemain, sinon point de 20 h). Moyennes = par journée comptée.</p>
        <p><b>En panne</b> : état au dernier rapport du mois (la Maintenance ne garde pas l'état d'un jour passé).</p>
      </div>
    </div>
  );
}
