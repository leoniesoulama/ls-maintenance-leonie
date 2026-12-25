// =====================================================================
// Plan complet de maintenance préventive, engin par engin (v575, Mme SOULAMA, 23/12/2026 : fichier
// « Plan_maintenance_preventive_LS.xlsx », choix « Plan complet par engin »).
// Liste de la flotte : pour chaque engin, ce qui est en retard, à faire cette semaine, dans le mois, jamais noté.
// Plan d'un engin : chaque point du fichier (organe, ce qu'il faut faire, quand, qui, produit) rangé par système,
// avec l'état de chaque travail (fait le…, à refaire dans… ou à … km) ; la Maintenance coche les travaux faits et les
// note en une fois (date, compteur). Export PDF, Excel, WhatsApp.
// Logique : functions/shared/maintenance/plan-preventif.js (chargée à la demande avec le plan) ; commandes
// planEnginsPreventif, noterPreventif, historiquePreventif (functions/plan-preventif.js).
// =====================================================================
import React, { useEffect, useMemo, useState } from "react";
import {
  ClipboardList, Truck, MapPin, RefreshCw, ChevronRight, ChevronDown, AlertTriangle, CheckCircle2, Clock, CalendarClock, HelpCircle, Gauge,
  Droplets, User, Info, History, Check, Wrench, Filter,
} from "lucide-react";
import { EnTetePage, BoutonRetour, Bandeau, ChiffreBandeau, ChargementZone } from "../habillage";
import { Carte, Fenetre, Champ, classeChamp } from "../caisse/ui";
import { Recherche } from "../hse/habillageHse";
import Select from "../Select";
import BoutonsExport from "../ExportRapport";
import { appeler, messageErreur } from "../session";
import { ENGINS, REGISTRE, FAMILLES } from "../data/parc";
import { sitePrefere, retenirSite } from "../sitePrefere";
import { useDetail } from "../DetailChiffre";

const fr = (d) => String(d || "").split("-").reverse().join("/");
const nombre = (n) => Math.round(Number(n) || 0).toLocaleString("fr-FR").replace(/[\u202F\u00A0]/g, " ");
const cle = (x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const travaux = (n) => `${n} ${n > 1 ? "travaux" : "travail"}`;
const PLURIEL = { retard: "en retard", semaine: "cette semaine", mois: "dans le mois", a_noter: "jamais noté" };
const pastille = (k, n) => `${n} ${PLURIEL[k]}${k === "a_noter" && n > 1 ? "s" : ""}`;
const sansAccent = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Couleurs des états : fond et texte de la pastille, liseré */
const STYLE = {
  retard: ["bg-red-100 text-red-700", "border-l-red-500", AlertTriangle],
  semaine: ["bg-orange-100 text-orange-700", "border-l-orange-500", Clock],
  mois: ["bg-amber-100 text-amber-800", "border-l-amber-400", CalendarClock],
  a_noter: ["bg-slate-200 text-slate-700", "border-l-slate-400", HelpCircle],
  a_completer: ["bg-slate-100 text-slate-600", "border-l-slate-300", Gauge],
  a_jour: ["bg-emerald-100 text-emerald-700", "border-l-emerald-500", CheckCircle2],
  condition: ["bg-sky-50 text-sky-700", "border-l-sky-300", Info],
  routine: ["bg-slate-50 text-slate-500", "border-l-slate-200", Check],
};

let modulePlan = null;
const chargerPlan = () => (modulePlan ||= import("../../functions/shared/maintenance/plan-preventif.js"));

export default function PlanEngins({ onBack, libelleRetour = "Accueil", enginDepart = "", onDossier, onToast, sansEnTete = false }) {
  const [M, setM] = useState(null);
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState("");
  const [tour, setTour] = useState(0);
  const [engin, setEngin] = useState(enginDepart || "");
  const [q, setQ] = useState("");
  const [site, setSite] = useState(() => sitePrefere() || "");
  const [famille, setFamille] = useState("");
  const [filtre, setFiltre] = useState("");
  const dt = useDetail();

  useEffect(() => { chargerPlan().then(setM).catch((e) => setErreur(messageErreur(e))); }, []);
  useEffect(() => {
    let vivant = true;
    setErreur("");
    appeler("planEnginsPreventif", {}).then((r) => { if (vivant) setD(r); }).catch((e) => { if (vivant) setErreur(messageErreur(e)); });
    return () => { vivant = false; };
  }, [tour]);
  useEffect(() => { if (enginDepart) setEngin(enginDepart); }, [enginDepart]);

  // Plans de toute la flotte en service (et l'engin demandé, même retiré)
  const plans = useMemo(() => {
    if (!M || !d) return [];
    const base = new Map((d.engins || []).map((e) => [cle(e.id), e]));
    const liste = ENGINS;
    const extra = engin && !liste.some((e) => cle(e.id) === cle(engin)) ? REGISTRE.filter((e) => cle(e.id) === cle(engin)) : [];
    return [...liste, ...extra].map((e) => {
      const b = base.get(cle(e.id)) || {};
      const p = M.planAvecEtats(e, { faits: b.faits, vidanges: b.vidanges, compteur: b.compteur, moyenne: b.moyenne, site: b.site }, d.maintenant);
      return { ...p, resume: M.resumeEngin(p) };
    });
  }, [M, d, engin]);

  const sites = useMemo(() => [...new Set(plans.map((p) => p.site).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [plans]);
  const siteVu = site && sites.includes(site) ? site : "";
  const vus = useMemo(() => {
    const t = sansAccent(q);
    return plans.filter((p) => (!siteVu || p.site === siteVu) && (!famille || p.engin.famille === famille)
      && (!t || sansAccent(`${p.engin.id} ${(p.engin.alias || []).join(" ")} ${p.engin.marque} ${p.fiche?.modele || ""}`).includes(t)));
  }, [plans, siteVu, famille, q]);
  const ordre = M ? M.STATUTS_ACTION : {};
  const tries = useMemo(() => vus.filter((p) => !filtre || p.compte[filtre] > 0)
    .sort((a, b) => (ordre[a.resume.pire]?.ordre ?? 9) - (ordre[b.resume.pire]?.ordre ?? 9) || (b.compte.retard - a.compte.retard) || String(a.engin.id).localeCompare(String(b.engin.id))),
  [vus, filtre, ordre]);

  const total = (k) => vus.reduce((n, p) => n + (p.compte[k] || 0), 0);
  const avec = (k) => vus.filter((p) => p.compte[k] > 0).length;
  const choisi = engin ? plans.find((p) => cle(p.engin.id) === cle(engin)) : null;

  const enTete = (
    <>
      {sansEnTete ? (choisi && !enginDepart && <BoutonRetour onClick={() => setEngin("")}>Tous les engins</BoutonRetour>)
        : onBack && <BoutonRetour onClick={choisi && !enginDepart ? () => setEngin("") : onBack}>{choisi && !enginDepart ? "Tous les engins" : libelleRetour}</BoutonRetour>}
      {!sansEnTete && <EnTetePage Icone={ClipboardList} titre="Plan de maintenance par engin" sousTitre="Quoi contrôler, quoi changer, quand et par qui, pour chaque camion et engin" />}
    </>
  );

  if (erreur) {
    return (
      <div className="space-y-3">
        {enTete}
        <div className="rounded-2xl border-2 border-dashed border-red-200 bg-red-50 p-4 text-sm text-red-800 space-y-2">
          <p>{erreur}</p>
          <button onClick={() => setTour((x) => x + 1)} className="px-3 py-2 rounded-xl bg-white border border-red-200 font-bold flex items-center gap-1.5"><RefreshCw className="w-4 h-4" /> Réessayer</button>
        </div>
      </div>
    );
  }
  if (!M || !d) return <div className="space-y-3">{enTete}<ChargementZone texte="Chargement du plan de maintenance…" /></div>;

  if (choisi) {
    return (
      <div className="space-y-3">
        {enTete}
        <PlanUnEngin p={choisi} M={M} peutNoter={d.peutNoter} aujourdhui={d.aujourdhui} onDossier={onDossier} onToast={onToast} onNote={() => setTour((x) => x + 1)} />
      </div>
    );
  }

  const voir = (titre, k) => dt.ouvrir({
    titre, sous: siteVu || "Toute la flotte", vide: "Aucun engin.",
    lignes: vus.filter((p) => p.compte[k] > 0).map((p) => ({ cle: p.engin.id, titre: p.engin.id, sous: `${p.engin.marque || ""}${p.site ? ` · ${p.site}` : ""}`,
      valeur: `${p.compte[k]}`, alerte: k === "retard", Icone: Truck, onClick: () => { dt.fermer?.(); setEngin(p.engin.id); } })),
  });

  return (
    <div className="space-y-3">
      {enTete}
      <Bandeau>
        <div className="flex items-center gap-2">
          <ClipboardList className="w-5 h-5 text-ls-orange-300" />
          <h3 className="flex-1 text-[15px] font-black">{vus.length} engin(s) · plan du {M.DONNEES_PLAN.version}</h3>
          <button onClick={() => { setD(null); setTour((x) => x + 1); }} className="rounded-full bg-white/10 px-2.5 py-1.5 text-[11.5px] font-bold flex items-center gap-1"><RefreshCw className="w-3.5 h-3.5" /> Actualiser</button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <ChiffreBandeau libelle="Engins avec du retard" valeur={avec("retard")} sous={travaux(total("retard"))} alerte={avec("retard") > 0} onClick={() => setFiltre(filtre === "retard" ? "" : "retard")} />
          <ChiffreBandeau libelle="À faire cette semaine" valeur={avec("semaine")} sous={travaux(total("semaine"))} onClick={() => setFiltre(filtre === "semaine" ? "" : "semaine")} />
          <ChiffreBandeau libelle="Dans le mois" valeur={avec("mois")} sous={travaux(total("mois"))} onClick={() => setFiltre(filtre === "mois" ? "" : "mois")} />
          <ChiffreBandeau libelle="Jamais notés" valeur={total("a_noter")} sous="travaux à faire puis noter" onClick={() => voir("Engins avec des travaux jamais notés", "a_noter")} />
        </div>
      </Bandeau>
      {dt.fenetre}

      <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-3 space-y-2">
        <Recherche value={q} onChange={setQ} placeholder="Rechercher un engin (plaque, marque)…" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Select value={siteVu} onChange={(e) => { retenirSite(e.target.value); setSite(e.target.value); }} aria-label="Site" titre="Site" icone={MapPin} className="w-full">
            <option value="">Tous les sites</option>
            {sites.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
          <Select value={famille} onChange={(e) => setFamille(e.target.value)} aria-label="Famille" titre="Famille" icone={Truck} className="w-full">
            <option value="">Toutes les familles</option>
            {FAMILLES.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </Select>
        </div>
        {filtre && (
          <button onClick={() => setFiltre("")} className="w-full rounded-xl bg-ls-blue-50 border border-ls-blue-100 py-2 text-[12.5px] font-bold text-ls-blue-800 flex items-center justify-center gap-1.5">
            <Filter className="w-4 h-4" /> Seulement : {M.STATUTS_ACTION[filtre].nom} · Tout afficher
          </button>
        )}
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {tries.map((p) => {
          const [pas, lis, I] = STYLE[p.resume.pire] || STYLE.a_jour;
          return (
            <button key={p.engin.id} onClick={() => setEngin(p.engin.id)} className={`rounded-2xl border border-slate-200 border-l-4 ${lis} bg-white p-3 text-left shadow-sm min-w-0 space-y-1.5`}>
              <span className="flex items-center gap-2">
                <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${pas}`}><I className="w-4 h-4" /></span>
                <span className="flex-1 min-w-0">
                  <b className="block font-mono text-[13.5px] text-slate-900">{p.engin.id}</b>
                  <span className="block text-[11.5px] text-slate-500 mot-entier">{p.fiche?.modele || p.engin.marque}{p.site ? ` · ${p.site}` : ""}</span>
                </span>
                <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
              </span>
              <span className="flex flex-wrap gap-1">
                {["retard", "semaine", "mois", "a_noter"].filter((k) => p.compte[k]).map((k) => (
                  <span key={k} className={`rounded-full px-2 py-0.5 text-[10.5px] font-black ${STYLE[k][0]}`}>{pastille(k, p.compte[k])}</span>
                ))}
                {!["retard", "semaine", "mois", "a_noter"].some((k) => p.compte[k]) && <span className="rounded-full px-2 py-0.5 text-[10.5px] font-black bg-emerald-100 text-emerald-700">À jour</span>}
              </span>
              {p.resume.prochaine && <span className="block text-[11.5px] text-slate-600 leading-snug mot-entier"><b>{p.resume.prochaine.lib}</b> · {M.texteEtat(p.resume.prochaine.e, p.unite)}</span>}
            </button>
          );
        })}
      </div>
      {!tries.length && (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          <Truck className="w-8 h-8 mx-auto mb-2 text-slate-300" /> Aucun engin pour ce choix.
        </div>
      )}
      {/* v583 : le plan de toute la flotte affichée se télécharge aussi (chaque engin a son export dans sa fiche) */}
      {tries.length > 0 && (
        <BoutonsExport nom={`Plan_maintenance_flotte_${d.aujourdhui || ""}`} rubrique="MAINTENANCE" onToast={onToast}
          lignes={() => [
            [`Plan de maintenance préventive — ${siteVu || "Toute la flotte"}${filtre ? ` · ${M.STATUTS_ACTION[filtre].nom}` : ""}`], [],
            ["Engin", "Modèle", "Site", "En retard", "Cette semaine", "Dans le mois", "Jamais notés", "Prochain travail", "État du prochain travail"],
            ...tries.map((p) => [p.engin.id, p.fiche?.modele || p.engin.marque || "", p.site || "", p.compte.retard || 0, p.compte.semaine || 0, p.compte.mois || 0, p.compte.a_noter || 0,
              p.resume.prochaine?.lib || "", p.resume.prochaine ? M.texteEtat(p.resume.prochaine.e, p.unite) : "À jour"]),
          ]} />
      )}
      <Regles M={M} />
    </div>
  );
}

function Regles({ M }) {
  const [ouvert, setOuvert] = useState(false);
  const r = M.DONNEES_PLAN.regles;
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 text-xs text-slate-600 space-y-2">
      <button onClick={() => setOuvert(!ouvert)} className="w-full flex items-center gap-2 text-left font-bold text-ls-blue-800">
        <Info className="w-4 h-4 shrink-0" /> <span className="flex-1">Règle d'or, gravité et limites du plan</span> {ouvert ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
      </button>
      <p><b>Règle d'or :</b> {r.regleOr}</p>
      {ouvert && <>
        <p><b>Gravité :</b> {r.gravite}</p>
        <p><b>Limites :</b> {r.limites}</p>
        <p>Les contrôles de chaque jour et de chaque semaine sont ceux de la check-list du chauffeur et du contrôle avant départ : ils sont affichés mais ne se notent pas ici. Les autres travaux se notent « faits » pour calculer la prochaine fois. Vidange : celle notée ici ou la saisie « vidange » de la Maintenance, la plus récente.</p>
      </>}
    </div>
  );
}

const ONGLETS = [["a_faire", "À faire"], ["tout", "Tout le plan"], ["routine", "Routine"]];

function PlanUnEngin({ p, M, peutNoter, aujourdhui, onDossier, onToast, onNote }) {
  const [onglet, setOnglet] = useState("a_faire");
  const [coches, setCoches] = useState(() => new Set());
  const [fenetre, setFenetre] = useState(false);
  const [histo, setHisto] = useState(null);
  const [ouverts, setOuverts] = useState({});
  const [marqueOuverte, setMarqueOuverte] = useState(false);
  const u = p.unite || "";

  const garder = (e) => (onglet === "tout" ? true : onglet === "routine" ? e.statut === "routine"
    : ["retard", "semaine", "mois", "a_noter", "a_completer"].includes(e.statut));
  const sections = p.sections.map((s) => ({ ...s, systemes: s.systemes.map((y) => ({ ...y, points: y.points.filter((pt) => pt.etats.some(garder)) })).filter((y) => y.points.length) }))
    .filter((s) => s.systemes.length);
  const basculer = (id) => setCoches((c) => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const libelles = useMemo(() => Object.fromEntries(M.actionsDuPlan(p).map((a) => [a.id, M.libelleAction(a.point, a)])), [p, M]);

  const ouvrirHisto = async () => {
    setHisto({ chargement: true });
    try { setHisto({ liste: (await appeler("historiquePreventif", { engin: p.engin.id }))?.histo || [] }); } catch (e) { setHisto({ erreur: messageErreur(e) }); }
  };

  return (
    <div className="space-y-3 pb-24">
      <section className="rounded-3xl bg-gradient-to-br from-[#0F2A4D] to-ls-blue-700 p-4 text-white shadow-lg space-y-3">
        <div className="flex items-start gap-3">
          <span className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0"><Truck className="w-6 h-6 text-ls-orange-300" /></span>
          <div className="flex-1 min-w-0">
            <div className="font-mono text-lg font-black">{p.engin.id}</div>
            <div className="text-[12.5px] text-blue-100 mot-entier">{p.fiche?.modele || p.engin.marque}{p.site ? ` · ${p.site}` : ""}</div>
            <div className="flex flex-wrap gap-1 mt-1.5">
              {p.sections.map((s) => <span key={s.k} className="rounded-full bg-white/15 px-2 py-0.5 text-[10.5px] font-bold">{s.titre}</span>)}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <ChiffreBandeau libelle="Vidange" valeur={p.vidange ? `${nombre(p.vidange.intervalle)} ${p.vidange.unite}` : "—"} sous={p.vidange?.jours ? `ou ${M.texteIntervalle({ jours: p.vidange.jours })} au plus` : "intervalle maximum"} />
          <ChiffreBandeau libelle="Dernier compteur" valeur={p.compteur ? `${nombre(p.compteur.valeur)} ${u}` : "—"} sous={p.compteur?.date ? `le ${fr(p.compteur.date)}` : "aucun relevé récent"} />
          <ChiffreBandeau libelle="Par jour (30 j)" valeur={p.moyenne ? `${nombre(p.moyenne)} ${u}` : "—"} sous="moyenne des relevés" />
          <ChiffreBandeau libelle="En retard" valeur={p.compte.retard} sous={`${p.compte.semaine} cette semaine · ${pastille("a_noter", p.compte.a_noter)}`} alerte={p.compte.retard > 0} />
        </div>
        <div className="flex flex-wrap gap-2">
          {onDossier && <button onClick={() => onDossier(p.engin.id)} className="rounded-xl bg-white/10 px-3 py-2 text-[12px] font-bold flex items-center gap-1.5"><Truck className="w-4 h-4" /> Dossier de l'engin</button>}
          <button onClick={ouvrirHisto} className="rounded-xl bg-white/10 px-3 py-2 text-[12px] font-bold flex items-center gap-1.5"><History className="w-4 h-4" /> Travaux notés</button>
        </div>
      </section>

      {p.fiche?.constat && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-[12.5px] text-amber-900 flex gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span><b className="block">Constat du 30/11/2026 (fichier du plan)</b>{p.fiche.constat}</span>
        </div>
      )}
      {p.marque && (
        <div className="rounded-2xl border border-slate-200 bg-white p-3 text-[12.5px] text-slate-700 space-y-1.5">
          <button onClick={() => setMarqueOuverte(!marqueOuverte)} className="w-full flex items-center gap-2 text-left font-black text-[#0B1E45]">
            <Wrench className="w-4 h-4 text-ls-blue-600" /> <span className="flex-1">Intervalles de la marque : {p.marque.modele}</span> {marqueOuverte ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
          <p><b>Vidange moteur :</b> {p.marque.vidange}</p>
          {marqueOuverte && <>
            {[["Moteur", "moteur"], ["Filtres à gasoil", "gasoil"], ["Filtre à air", "air"], ["Boîte de vitesses", "boite"], ["Ponts", "ponts"], ["Refroidissement", "refroidissement"], ["À surveiller", "surveiller"], ["Origine", "origine"]]
              .filter(([, k]) => p.marque[k]).map(([l, k]) => <p key={k}><b>{l} :</b> {p.marque[k]}</p>)}
          </>}
        </div>
      )}

      <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-white border border-slate-200 shadow-sm">
        {ONGLETS.map(([k, l]) => (
          <button key={k} onClick={() => setOnglet(k)} className={`py-2 rounded-full text-[12.5px] font-black ${onglet === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-ls-blue-900"}`}>{l}</button>
        ))}
      </div>
      {onglet === "routine" && <p className="text-[12px] text-slate-500 px-1">Contrôles de chaque jour ou de chaque semaine : la check-list du chauffeur et le contrôle avant départ. Ils ne se notent pas ici.</p>}

      {sections.map((s) => (
        <Carte key={s.k} titre={s.titre} Icone={ClipboardList} classe="bg-ls-blue-50 text-ls-blue-700">
          {s.systemes.map((y) => {
            const k = `${s.k}-${y.sys}`;
            const urgent = y.points.some((pt) => pt.etats.some((e) => ["retard", "semaine"].includes(e.statut)));
            const ouvert = ouverts[k] ?? (onglet !== "tout" || urgent);
            const nb = y.points.reduce((n, pt) => n + pt.etats.filter((e) => ["retard", "semaine", "mois", "a_noter"].includes(e.statut)).length, 0);
            return (
              <div key={k} className="rounded-2xl border border-slate-200 overflow-visible">
                <button onClick={() => setOuverts((o) => ({ ...o, [k]: !ouvert }))} className="w-full flex items-center gap-2 px-3 py-2.5 text-left bg-slate-50 rounded-2xl">
                  <span className="flex-1 font-black text-[13px] text-[#0B1E45]">{y.sys}</span>
                  {nb > 0 && <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-black ${urgent ? "bg-red-100 text-red-700" : "bg-slate-200 text-slate-700"}`}>{nb} à faire</span>}
                  {ouvert ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
                </button>
                {ouvert && (
                  <div className="divide-y divide-slate-100">
                    {y.points.map((pt) => (
                      <div key={pt.id} className="p-3 space-y-1.5">
                        <div className="flex items-start gap-2">
                          <b className="flex-1 text-[13px] text-slate-900 mot-entier">{pt.org}</b>
                          {pt.qui && <span className="shrink-0 rounded-full bg-ls-blue-50 text-ls-blue-700 px-2 py-0.5 text-[10.5px] font-bold flex items-center gap-1"><User className="w-3 h-3" />{pt.qui}</span>}
                        </div>
                        <p className="text-[12.5px] text-slate-700 leading-snug">{pt.faire}</p>
                        {pt.repere && <p className="text-[11.5px] text-slate-500 leading-snug flex gap-1"><Droplets className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" /><span>{pt.repere}</span></p>}
                        <p className="text-[11.5px] text-slate-500 flex gap-1"><CalendarClock className="w-3.5 h-3.5 shrink-0 mt-0.5" /><span><b>Quand :</b> {pt.quand}</span></p>
                        {pt.actions.map((a, i) => {
                          const e = pt.etats[i];
                          if (!garder(e)) return null;
                          const [pas, lis, I] = STYLE[e.statut];
                          const cochable = peutNoter && !["routine"].includes(e.statut) && !a.unique;
                          return (
                            <label key={a.id} className={`flex items-start gap-2 rounded-xl border border-slate-200 border-l-4 ${lis} px-2.5 py-2 ${cochable ? "cursor-pointer" : ""} ${coches.has(a.id) ? "bg-ls-orange-50" : "bg-white"}`}>
                              {cochable && <input type="checkbox" checked={coches.has(a.id)} onChange={() => basculer(a.id)} className="mt-0.5 w-4 h-4" />}
                              <span className="flex-1 min-w-0">
                                <span className="flex flex-wrap items-center gap-1.5">
                                  {a.lib && <b className="text-[12px] text-slate-800">{a.lib}</b>}
                                  <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-black flex items-center gap-1 ${pas}`}><I className="w-3 h-3" />{M.STATUTS_ACTION[e.statut].nom}</span>
                                  {e.iv && <span className="text-[10.5px] text-slate-500">{M.texteIntervalle(e.iv)}</span>}
                                </span>
                                <span className="block text-[11.5px] text-slate-600 leading-snug mt-0.5 mot-entier">
                                  {M.texteEtat(e, e.unite || u)}{e.derniere?.par ? ` · par ${e.derniere.par}` : ""}{e.derniere?.source === "vidange" ? " (saisie vidange)" : ""}
                                </span>
                                {(a.premiere || a.note || a.condition) && e.statut !== "condition" && <span className="block text-[11px] text-slate-500 italic">{[a.premiere, a.note, a.condition].filter(Boolean).join(" · ")}</span>}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </Carte>
      ))}
      {!sections.length && (
        <div className="rounded-2xl border-2 border-dashed border-emerald-200 bg-emerald-50 p-6 text-center text-sm text-emerald-800">
          <CheckCircle2 className="w-8 h-8 mx-auto mb-2 text-emerald-400" /> Rien à faire pour le moment sur cet engin.
        </div>
      )}

      <BoutonsExport nom={`Plan_maintenance_${p.engin.id}`} lignes={() => M.lignesExportPlan(p)} rubrique="MAINTENANCE" onToast={onToast} />

      {coches.size > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 p-3 bg-white/95 border-t border-slate-200 shadow-[0_-6px_20px_rgba(0,0,0,0.08)]">
          <div className="max-w-5xl mx-auto flex gap-2">
            <button onClick={() => setCoches(new Set())} className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-600">Annuler</button>
            <button onClick={() => setFenetre(true)} className="flex-1 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 py-3 text-sm font-black text-white shadow flex items-center justify-center gap-2">
              <Check className="w-4 h-4" /> Noter {travaux(coches.size)} comme fait{coches.size > 1 ? "s" : ""}
            </button>
          </div>
        </div>
      )}
      {fenetre && (
        <FenetreNoter p={p} ids={[...coches]} libelles={libelles} aujourdhui={aujourdhui} onClose={() => setFenetre(false)}
          onFait={(n) => { setFenetre(false); setCoches(new Set()); onToast?.(`${travaux(n)} noté${n > 1 ? "s" : ""}.`); onNote?.(); }} />
      )}
      {histo && (
        <Fenetre titre={`Travaux notés — ${p.engin.id}`} Icone={History} onClose={() => setHisto(null)}>
          {histo.chargement ? <ChargementZone /> : histo.erreur ? <p className="text-sm text-red-700">{histo.erreur}</p> : !histo.liste.length ? (
            <div className="rounded-2xl border-2 border-dashed border-slate-200 p-6 text-center text-sm text-slate-500"><History className="w-7 h-7 mx-auto mb-2 text-slate-300" />Aucun travail noté pour cet engin.</div>
          ) : (
            <div className="space-y-2">
              {histo.liste.map((h, i) => (
                <div key={i} className="rounded-xl border border-slate-200 p-2.5 text-[12.5px]">
                  <div className="font-black text-slate-800">{fr(h.date)}{h.compteur != null ? ` · ${nombre(h.compteur)} ${u}` : ""} · {h.par}</div>
                  <ul className="list-disc pl-4 text-slate-600">{(h.libelles || h.actions || []).map((l, j) => <li key={j}>{l}</li>)}</ul>
                  {h.note && <p className="text-slate-500 italic">{h.note}</p>}
                </div>
              ))}
            </div>
          )}
        </Fenetre>
      )}
    </div>
  );
}

function FenetreNoter({ p, ids, libelles, aujourdhui, onClose, onFait }) {
  const [date, setDate] = useState(aujourdhui);
  const [compteur, setCompteur] = useState(p.compteur ? String(Math.round(p.compteur.valeur)) : "");
  const [note, setNote] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [err, setErr] = useState("");
  const enregistrer = async () => {
    setEnvoi(true); setErr("");
    try {
      const r = await appeler("noterPreventif", { engin: p.engin.id, actions: ids, date, compteur: compteur === "" ? null : compteur, note });
      onFait(r?.notes || ids.length);
    } catch (e) { setErr(messageErreur(e)); setEnvoi(false); }
  };
  return (
    <Fenetre titre="Noter les travaux faits" sous={p.engin.id} Icone={Check} onClose={onClose}>
      <div className="space-y-3">
        <ul className="rounded-2xl bg-slate-50 border border-slate-200 p-3 text-[12.5px] text-slate-700 list-disc pl-6 space-y-0.5 max-h-48 overflow-y-auto">
          {ids.map((id) => <li key={id}>{libelles[id] || id}</li>)}
        </ul>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Champ label="Date du travail" requis><input type="date" value={date} max={aujourdhui} onChange={(e) => setDate(e.target.value)} className={classeChamp} /></Champ>
          {p.unite && <Champ label={`Compteur (${p.unite}) le jour du travail`} Icone={Gauge}><input inputMode="numeric" value={compteur} onChange={(e) => setCompteur(e.target.value.replace(/[^\d]/g, ""))} placeholder="ex. 61000" className={classeChamp} /></Champ>}
        </div>
        {p.unite && <p className="text-[11.5px] text-slate-500 -mt-1">Sans compteur, seuls les travaux à durée (chaque mois, 6 mois, 1 an…) peuvent se recalculer.</p>}
        <Champ label="Observation (facultatif)"><textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} rows={2} className={classeChamp} placeholder="Pièce changée, produit utilisé…" /></Champ>
        {err && <p className="text-sm text-red-700">{err}</p>}
        <div className="flex gap-2">
          <button onClick={onClose} className="flex-1 rounded-xl border border-slate-200 bg-white py-3 text-sm font-bold text-slate-600">Annuler</button>
          <button onClick={enregistrer} disabled={envoi || !date} className="flex-1 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 py-3 text-sm font-black text-white shadow disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
            {envoi ? "Enregistrement…" : "Enregistrer"}
          </button>
        </div>
      </div>
    </Fenetre>
  );
}
