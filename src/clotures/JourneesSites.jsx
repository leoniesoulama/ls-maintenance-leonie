// Journées des sites clôturées le soir par les superviseurs (Mme SOULAMA, 16/12/2026) : pour la Direction, le nombre de
// camions et d'engins au travail par site ; pour le service financier, les immatriculations, chauffeurs et opérateurs en
// journée complète ou en demi-journée, de jour et de nuit ; pour la RH, les personnes au travail. Commande listerClotures.
import React, { useEffect, useMemo, useState } from "react";
import { Truck, Construction, Users, ClipboardCheck, Sun, Moon, Download, RefreshCw, MapPin, ChevronDown, X } from "lucide-react";
import { appeler } from "../session";
import Select from "../Select";
import { classeChamp, telechargerCsv } from "../caisse/ui";
import { ChargementZone } from "../habillage";
import { useDetail } from "../DetailChiffre";
import { Tuile, ChoixBoutons } from "../hse/habillageHse";
import Tableau from "../Tableau";
import { groupesFinance, lignesExportCloture, jourFrCloture, DUREES_CLOTURE } from "../../functions/shared/pointage/cloture.js";

const iso = (d) => d.toISOString().slice(0, 10);
const aujourdhui = () => iso(new Date());
const decaler = (d, n) => iso(new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000));
const PERIODES = [["hier", "Hier"], ["jour", "Aujourd'hui"], ["semaine", "7 jours"], ["mois", "Ce mois"]];
function bornes(p) {
  const a = aujourdhui();
  if (p === "jour") return [a, a];
  if (p === "semaine") return [decaler(a, -6), a];
  if (p === "mois") return [`${a.slice(0, 7)}-01`, a];
  const h = decaler(a, -1);
  return [h, h];
}
const heure = (ms) => (ms ? new Date(ms).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "");

function CarteCloture({ c, vue }) {
  const [ouvert, setOuvert] = useState(false);
  const r = c.resume || {};
  const arretes = c.vehicules.filter((v) => v.decision && !v.decision.travaille);
  return (
    <li className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <button type="button" onClick={() => setOuvert(!ouvert)} className="w-full text-left p-3 flex items-center gap-3">
        <span className="w-10 h-10 rounded-xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center shrink-0"><MapPin className="w-5 h-5" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-black text-[#0B1E45] mot-entier">{c.site} · {jourFrCloture(c.date)}</span>
          <span className="block text-xs text-slate-600">
            <b className="font-chiffres">{r.camions || 0}</b> camion(s) · <b className="font-chiffres">{r.engins || 0}</b> engin(s){(r.camionsNuit || r.enginsNuit) ? ` · nuit : ${(r.camionsNuit || 0) + (r.enginsNuit || 0)}` : ""}{r.demi ? ` · ${r.demi} demi-journée(s)` : ""} · {r.personnes || 0} personne(s)
          </span>
          <span className="block text-[11px] text-slate-500 mot-entier">Clôturée par {c.par?.nom || "?"} à {heure(c.at)}{c.version > 1 ? ` (version ${c.version})` : ""}</span>
        </span>
        <ChevronDown className={`w-5 h-5 text-slate-400 shrink-0 transition ${ouvert ? "rotate-180" : ""}`} />
      </button>
      {ouvert && (
        <div className="px-3 pb-3 space-y-2 border-t border-slate-100 pt-2">
          {vue !== "personnes" && (<>
            {groupesFinance(c.vehicules).map((g) => (
              <div key={g.libelle} className="rounded-xl bg-slate-50 px-2.5 py-2">
                <div className="text-[11px] font-black text-ls-blue-800 flex items-center gap-1">{g.service === "nuit" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}{g.libelle} · {g.vehicules.length}</div>
                <div className="text-xs text-slate-700 mot-entier">{g.vehicules.join(" · ")}</div>
              </div>
            ))}
            {arretes.length > 0 && (
              <div className="rounded-xl bg-red-50 px-2.5 py-2">
                <div className="text-[11px] font-black text-red-800 flex items-center gap-1"><X className="w-3.5 h-3.5" />N'ont pas travaillé · {arretes.length}</div>
                <div className="text-xs text-red-900 mot-entier">{arretes.map((v) => `${v.plaque} (${v.decision.motif})`).join(" · ")}</div>
              </div>
            )}
          </>)}
          <div className="rounded-xl bg-emerald-50 px-2.5 py-2">
            <div className="text-[11px] font-black text-emerald-800 flex items-center gap-1"><Users className="w-3.5 h-3.5" />Personnes au travail · {c.personnes.length}</div>
            <div className="text-xs text-emerald-900 mot-entier">{c.personnes.map((p) => `${p.nom}${p.service === "nuit" ? " (nuit)" : ""}${p.duree === "demi" ? " (demi)" : ""}`).join(" · ") || "—"}</div>
          </div>
        </div>
      )}
    </li>
  );
}

/** @param vue "finance" (véhicules d'abord) ou "personnes" (RH) */
export default function JourneesSites({ onToast, vue = "finance" }) {
  const [periode, setPeriode] = useState("hier");
  const [debut, fin] = bornes(periode);
  const [donnees, setDonnees] = useState(null);
  const [site, setSite] = useState("");
  const charger = () => {
    setDonnees(null);
    appeler("listerClotures", { debut, fin }).then(setDonnees).catch((e) => { onToast?.(e.message || "Lecture impossible", "err"); setDonnees({ clotures: [] }); });
  };
  useEffect(charger, [debut, fin]);
  const clotures = useMemo(() => (donnees?.clotures || []).filter((c) => !site || c.site === site), [donnees, site]);
  const sites = useMemo(() => [...new Set((donnees?.clotures || []).map((c) => c.site))].sort(), [donnees]);
  const total = clotures.reduce((t, c) => ({
    camions: t.camions + (c.resume?.camions || 0), engins: t.engins + (c.resume?.engins || 0), personnes: t.personnes + (c.resume?.personnes || 0),
  }), { camions: 0, engins: 0, personnes: 0 });
  const parSite = useMemo(() => {
    const m = new Map();
    for (const c of clotures) {
      const x = m.get(c.site) || { site: c.site, jours: 0, camions: 0, engins: 0, personnes: 0 };
      x.jours += 1; x.camions += c.resume?.camions || 0; x.engins += c.resume?.engins || 0; x.personnes += c.resume?.personnes || 0;
      m.set(c.site, x);
    }
    return [...m.values()].sort((a, b) => a.site.localeCompare(b.site));
  }, [clotures]);
  const dt = useDetail();
  const exporterVehicules = () => {
    const l = clotures.flatMap(lignesExportCloture);
    telechargerCsv(`vehicules-au-travail-${debut}-${fin}.csv`, [["Date", "Site", "Service", "Type", "Immatriculation", "Chauffeurs / opérateurs", "Travail", "Motif"],
      ...l.map((x) => [x.date, x.site, x.service, x.type, x.immatriculation, x.chauffeurs, x.travail, x.motif])]);
  };
  const exporterPersonnes = () => telechargerCsv(`personnes-au-travail-${debut}-${fin}.csv`, [["Date", "Site", "Nom", "Fonction", "Service", "Durée", "Véhicule", "Véhicule arrêté"],
    ...clotures.flatMap((c) => c.personnes.map((p) => [jourFrCloture(c.date), c.site, p.nom, p.fonction, p.service === "nuit" ? "Nuit" : "Jour", DUREES_CLOTURE[p.duree] || "", (p.vehicules || []).join(", "), p.nonTravail || ""]))]);
  const voirVehicules = (titre, type) => dt.ouvrir({ titre, vide: "Aucun véhicule.", lignes: clotures.flatMap((c) => (c.vehicules || [])
    .filter((v) => (type === "engin" ? v.type === "engin" : v.type !== "engin") && v.decision?.travaille)
    .map((v, i) => ({ cle: `${c.id}-${v.plaque}-${v.service}-${i}`, groupe: `${jourFrCloture(c.date)} · ${c.site}`, titre: v.plaque,
      sous: [v.service === "nuit" ? "Nuit" : "Jour", DUREES_CLOTURE[v.decision?.duree] || "", (v.chauffeurs || []).map((x) => x.nom).join(", ")].filter(Boolean).join(" · ") }))) });
  return (
    <div className="space-y-3">
      {dt.fenetre}
      <ChoixBoutons options={PERIODES} value={periode} onChange={setPeriode} colonnes={4} />
      <div className="flex gap-2">
        <Select value={site} onChange={(e) => setSite(e.target.value)} icone={MapPin} aria-label="Site" className={classeChamp}>
          <option value="">Tous les sites</option>
          {sites.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
        <button onClick={charger} aria-label="Actualiser" className="px-3 rounded-xl border-2 border-slate-200 bg-white text-slate-700"><RefreshCw className="w-4 h-4" /></button>
      </div>
      {!donnees ? <ChargementZone texte="Journées des sites…" /> : (<>
        <div className="grid grid-cols-2 min-[460px]:grid-cols-4 gap-2">
          <Tuile libelle="Camions au travail" valeur={total.camions} Icone={Truck} teinte="bleu" onClick={() => voirVehicules("Camions au travail", "camion")} />
          <Tuile libelle="Engins au travail" valeur={total.engins} Icone={Construction} teinte="orange" onClick={() => voirVehicules("Engins au travail", "engin")} />
          <Tuile libelle="Personnes" valeur={total.personnes} Icone={Users} teinte="vert" onClick={() => dt.ouvrir({ titre: "Personnes au travail", vide: "Personne.", lignes: clotures.flatMap((c) => (c.personnes || []).map((x, i) => ({ cle: `${c.id}-${i}`, groupe: `${jourFrCloture(c.date)} · ${c.site}`, titre: x.nom, sous: [x.fonction, x.service === "nuit" ? "Nuit" : "Jour", DUREES_CLOTURE[x.duree] || "", (x.vehicules || []).join(", ")].filter(Boolean).join(" · ") }))) })} />
          <Tuile libelle="Journées clôturées" valeur={clotures.length} Icone={ClipboardCheck} teinte="violet" onClick={() => dt.ouvrir({ titre: "Journées clôturées", vide: "Aucune journée clôturée.", lignes: clotures.map((c) => ({ cle: c.id, titre: `${jourFrCloture(c.date)} · ${c.site}`, sous: `${c.resume?.camions || 0} camion(s) · ${c.resume?.engins || 0} engin(s) · ${c.resume?.personnes || 0} personne(s)`, onClick: () => setSite(c.site) })) })} />
        </div>
        {parSite.length > 1 && (
          <Tableau largeurMin={320} cle={(l) => l.site} onLigne={(l) => setSite(l.site)} lignes={parSite} colonnes={[
            { titre: "Site", rendu: (l) => <b className="mot-entier">{l.site}</b> },
            { titre: "Camions", classe: "text-right", rendu: (l) => l.camions },
            { titre: "Engins", classe: "text-right", rendu: (l) => l.engins },
            { titre: "Pers.", classe: "text-right", rendu: (l) => l.personnes },
          ]} />
        )}
        <div className="grid grid-cols-2 gap-2">
          <button onClick={exporterVehicules} disabled={!clotures.length} className="py-2.5 rounded-xl border-2 border-ls-blue-200 bg-white text-ls-blue-800 font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"><Download className="w-4 h-4" />Véhicules (Excel)</button>
          <button onClick={exporterPersonnes} disabled={!clotures.length} className="py-2.5 rounded-xl border-2 border-emerald-200 bg-white text-emerald-800 font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"><Download className="w-4 h-4" />Personnes (Excel)</button>
        </div>
        {!clotures.length ? (
          <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500">Aucune journée clôturée par les superviseurs sur cette période.</p>
        ) : <ul className="space-y-2">{clotures.map((c) => <CarteCloture key={c.id} c={c} vue={vue} />)}</ul>}
      </>)}
    </div>
  );
}
