// Clôture de la journée d'un site par le superviseur (Mme SOULAMA, 16/12/2026) : le soir, il confirme les camions et engins
// qui ont travaillé (journée complète, demi-journée, ou pas de travail avec le motif). Les bons attendus suivent, la Direction
// reçoit le nombre de camions et d'engins, le service financier les immatriculations et les chauffeurs, la RH les personnes.
// Logique : functions/shared/pointage/cloture.js ; commandes apercuCloture, cloturerJourneeSite.
import React, { useEffect, useMemo, useState } from "react";
import { Truck, Construction, Sun, Moon, Check, X, Clock, Users, Send, Loader2, RefreshCw, CircleHelp } from "lucide-react";
import { appeler } from "../session";
import Select from "../Select";
import { classeChamp } from "../caisse/ui";
import { ChargementZone } from "../habillage";
import { useDetail } from "../DetailChiffre";
import { Tuile } from "../hse/habillageHse";
import { MOTIFS_NON_TRAVAIL, AUTRE_MOTIF_CLOTURE, resumeCloture, appliquerDecisions, personnesApresCloture, jourFrCloture, decisionsDepuisAnnonce } from "../../functions/shared/pointage/cloture.js";
import { Megaphone, ListChecks } from "lucide-react";

const heure = (ms) => (ms ? new Date(ms).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "");
const decisionDepart = (v) => v.decision ? { ...v.decision } : v.service === "nuit" ? null : { travaille: v.proposition?.travaille !== false, duree: v.proposition?.duree || "journee", motif: "" };

function CarteVehicule({ v, d, onChange, lecture }) {
  const engin = v.type === "engin";
  const I = engin ? Construction : Truck;
  const etat = !d ? "attente" : d.travaille ? d.duree : "non";
  const bord = { journee: "border-l-emerald-500", demi: "border-l-amber-400", non: "border-l-red-500", attente: "border-l-slate-300" }[etat];
  const choix = [
    ["journee", "Journée complète", Check, "bg-emerald-600 border-emerald-600 text-white"],
    ["demi", "Demi-journée", Clock, "bg-amber-500 border-amber-500 text-white"],
    ["non", "N'a pas travaillé", X, "bg-red-600 border-red-600 text-white"],
    ...(v.service === "nuit" ? [["attente", "Demain", Moon, "bg-slate-600 border-slate-600 text-white"]] : []),
  ];
  const choisir = (k) => onChange(k === "attente" ? null : k === "non" ? { travaille: false, duree: null, motif: d?.motif && !d.travaille ? d.motif : "" } : { travaille: true, duree: k, motif: "" });
  return (
    <li className={`rounded-2xl border border-slate-200 border-l-4 ${bord} bg-white p-3 space-y-2 shadow-sm`}>
      <div className="flex items-start gap-2.5">
        <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${engin ? "bg-amber-100 text-amber-800" : "bg-ls-blue-50 text-ls-blue-700"}`}><I className="w-5 h-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <b className="font-mono text-[15px] text-[#0B1E45]">{v.plaque}</b>
            <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-slate-100 text-slate-700">{engin ? "Engin" : "Camion"}</span>
          </div>
          <div className="text-xs text-slate-700 mot-entier">{v.chauffeurs.map((c) => c.nom).join(", ") || "—"}</div>
          {v.annonce && (
            <div className={`mt-0.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold ${v.annonce.travail ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>
              <Megaphone className="w-3 h-3" />Annoncé ce matin : {v.annonce.travail ? "au travail" : `à l'arrêt${v.annonce.motif ? ` (${v.annonce.motif})` : ""}`}
            </div>
          )}
          {v.proposition?.note && !/ce matin/.test(v.proposition.note) && <div className="text-[11px] text-slate-500 mot-entier">{v.proposition.note}</div>}
        </div>
      </div>
      {!lecture && (
        <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${choix.length}, minmax(0, 1fr))` }}>
          {choix.map(([k, l, Ic, actif]) => (
            <button key={k} type="button" onClick={() => choisir(k)}
              className={`min-h-[40px] px-1.5 py-1.5 rounded-xl border-2 text-[11px] font-bold flex items-center justify-center gap-1 text-center leading-tight ${etat === k ? actif : "bg-white border-slate-200 text-slate-700"}`}>
              <Ic className="w-3.5 h-3.5 shrink-0" /><span className="mot-entier">{l}</span>
            </button>
          ))}
        </div>
      )}
      {lecture && <div className="text-xs font-bold text-slate-700">{!d ? "À confirmer" : d.travaille ? (d.duree === "demi" ? "Demi-journée" : "Journée complète") : `N'a pas travaillé : ${d.motif}`}</div>}
      {!lecture && d && !d.travaille && (
        <div className="space-y-1.5">
          <Select value={MOTIFS_NON_TRAVAIL.includes(d.motif) ? d.motif : d.motif ? AUTRE_MOTIF_CLOTURE : ""} onChange={(e) => onChange({ ...d, motif: e.target.value, precision: "" })} aria-label="Pourquoi il n'a pas travaillé" className={classeChamp}>
            <option value="">— Pourquoi ? —</option>
            {MOTIFS_NON_TRAVAIL.map((m) => <option key={m} value={m}>{m}</option>)}
          </Select>
          {(d.motif === AUTRE_MOTIF_CLOTURE || (d.motif && !MOTIFS_NON_TRAVAIL.includes(d.motif))) && (
            <input value={d.precision ?? (MOTIFS_NON_TRAVAIL.includes(d.motif) ? "" : d.motif.replace(/^Autre : /, ""))} onChange={(e) => onChange({ ...d, motif: AUTRE_MOTIF_CLOTURE, precision: e.target.value })}
              placeholder="Précisez" className={classeChamp} />
          )}
        </div>
      )}
    </li>
  );
}

/**
 * @param site, date  site et jour à clôturer
 * @param compact     dans la fin de journée du superviseur : sans titre
 */
export default function ClotureSite({ site, date, onToast, onFini, compact = false }) {
  const [a, setA] = useState(null);
  const [dec, setDec] = useState({});
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const charger = () => {
    setA(null); setErreur("");
    appeler("apercuCloture", { site, date }).then((r) => {
      setA(r);
      setDec(Object.fromEntries(r.vehicules.map((v) => [v.cle, decisionDepart(v)])));
    }).catch((e) => setErreur(e.message || "Lecture impossible"));
  };
  useEffect(() => { if (site) charger(); }, [site, date]);
  const calcul = useMemo(() => {
    if (!a) return null;
    const { vehicules } = appliquerDecisions(a.vehicules.map((v) => ({ ...v, decision: null })), dec);
    const personnes = personnesApresCloture(a.personnes, vehicules);
    return { vehicules, personnes, resume: resumeCloture(vehicules, personnes) };
  }, [a, dec]);
  const dt = useDetail();
  if (!site) return null;
  if (erreur) return <div className="rounded-2xl border-2 border-red-200 bg-red-50 p-3 text-sm text-red-800">{erreur} <button onClick={charger} className="underline font-bold">Réessayer</button></div>;
  if (!a || !calcul) return <ChargementZone texte="Camions du site…" />;
  const lecture = !a.peut;
  const valider = async () => {
    setEnvoi(true);
    try {
      const r = await appeler("cloturerJourneeSite", { site, date, decisions: dec });
      onToast?.(`✅ Journée de ${site} clôturée : ${r.resume.camions} camion(s), ${r.resume.engins} engin(s)${r.notifies ? " · Direction, finance et RH prévenues" : ""}`);
      charger();
      onFini?.(r);
    } catch (e) { onToast?.(e.message || "Clôture impossible", "err"); } finally { setEnvoi(false); }
  };
  const groupes = [["jour", "Service de jour", Sun], ["nuit", "Service de nuit", Moon]].map(([s, l, I]) => [s, l, I, a.vehicules.filter((v) => v.service === s)]).filter((g) => g[3].length);
  const r = calcul.resume;
  const voirVeh = (titre, type) => dt.ouvrir({ titre, vide: "Aucun véhicule confirmé au travail.", lignes: calcul.vehicules.filter((v) => v.type === type && v.decision?.travaille).map((v) => ({
    cle: v.cle, groupe: v.service === "nuit" ? "Nuit" : "Jour", titre: v.plaque, sous: [(v.chauffeurs || []).map((x) => x.nom).join(", "), v.decision?.duree === "demi" ? "Demi-journée" : "Journée complète"].filter(Boolean).join(" · ") })) });
  return (
    <div className="space-y-3">
      {dt.fenetre}
      {!compact && <p className="text-xs text-slate-600">Confirmez chaque camion et engin de <b>{site}</b> pour le <b>{jourFrCloture(date)}</b>. Les bons attendus suivent votre choix ; la Direction, le service financier et la RH sont prévenus.</p>}
      {!lecture && a.vehicules.some((v) => v.annonce) && (
        <div className="rounded-2xl border-2 border-ls-blue-200 bg-ls-blue-50/60 p-3 space-y-2">
          <p className="text-[13px] font-black text-[#0B1E45] flex items-start gap-1.5"><ListChecks className="w-4 h-4 mt-0.5 shrink-0 text-ls-blue-700" />Confirmez-vous ce que {a.annonce?.par?.nom ? <>{a.annonce.par.nom} a</> : "vous avez"} annoncé ce matin, et ces camions ont-ils pu travailler ?</p>
          <p className="text-[11.5px] text-slate-600">Touchez le bouton si tout s'est passé comme annoncé, ou corrigez camion par camion ci-dessous.</p>
          <button type="button" onClick={() => setDec((y) => ({ ...y, ...decisionsDepuisAnnonce(a.vehicules) }))}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black text-[13px] flex items-center justify-center gap-1.5 shadow-sm"><Check className="w-4 h-4" />Oui, tout s'est passé comme annoncé ce matin</button>
        </div>
      )}
      {a.cloture && <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-900 flex items-center gap-1.5"><Check className="w-4 h-4 shrink-0" /><span className="min-w-0">Déjà clôturée par <b>{a.cloture.par?.nom || "?"}</b> à {heure(a.cloture.at)}{a.cloture.version > 1 ? ` (version ${a.cloture.version})` : ""} : vous pouvez corriger.</span></div>}
      <div className="grid grid-cols-3 gap-2">
        <Tuile libelle="Camions" valeur={r.camions} Icone={Truck} teinte="bleu" sous={r.camionsNuit ? `dont ${r.camionsNuit} de nuit` : ""} onClick={() => voirVeh("Camions au travail", "camion")} />
        <Tuile libelle="Engins" valeur={r.engins} Icone={Construction} teinte="orange" sous={r.enginsNuit ? `dont ${r.enginsNuit} de nuit` : ""} onClick={() => voirVeh("Engins au travail", "engin")} />
        <Tuile libelle="Personnes" valeur={r.personnes} Icone={Users} teinte="vert" sous={r.personnesDemi ? `${r.personnesDemi} en demi-journée` : ""} onClick={() => dt.ouvrir({ titre: "Personnes au travail", vide: "Personne.", lignes: calcul.personnes.map((x, i) => ({ cle: `${x.cle || x.nom}-${i}`, titre: x.nom, sous: [x.fonction, x.service === "nuit" ? "Nuit" : "Jour", x.duree === "demi" ? "Demi-journée" : ""].filter(Boolean).join(" · ") })) })} />
      </div>
      {!a.vehicules.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><CircleHelp className="w-4 h-4 text-slate-400" />Aucun camion ni engin pointé sur {site} ce jour-là.</p>}
      {groupes.map(([s, l, I, liste]) => (
        <div key={s} className="space-y-2">
          <div className="text-xs font-black text-[#0B1E45] flex items-center gap-1.5"><I className="w-4 h-4 text-ls-blue-700" />{l} · {liste.length}</div>
          <ul className="space-y-2">{liste.map((v) => <CarteVehicule key={v.cle} v={v} d={dec[v.cle]} lecture={lecture} onChange={(x) => setDec((y) => ({ ...y, [v.cle]: x }))} />)}</ul>
        </div>
      ))}
      {a.personnes.length > 0 && (
        <details className="rounded-2xl border border-slate-200 bg-white p-3">
          <summary className="text-xs font-black text-[#0B1E45] cursor-pointer">Personnes au travail sur le site · {a.personnes.length}</summary>
          <ul className="mt-2 text-xs text-slate-700 space-y-0.5">
            {personnesApresCloture(a.personnes, calcul.vehicules).map((p) => <li key={`${p.id}${p.chemin}`} className="mot-entier"><b>{p.nom}</b> · {p.fonction || "—"} · {p.service === "nuit" ? "nuit" : "jour"}{p.duree === "demi" ? " · demi-journée" : ""}{p.etat !== "validee" ? " · à confirmer" : ""}</li>)}
          </ul>
        </details>
      )}
      {lecture ? <p className="text-xs text-slate-500">Lecture seule : la clôture est faite par les superviseurs du site.</p> : a.vehicules.length > 0 && (
        <div className="flex gap-2">
          <button onClick={charger} type="button" aria-label="Actualiser" className="px-3 rounded-xl border-2 border-slate-200 bg-white text-slate-700"><RefreshCw className="w-4 h-4" /></button>
          <button onClick={valider} disabled={envoi} className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black text-sm flex items-center justify-center gap-2 shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
            {envoi ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />} {a.cloture ? "Enregistrer la correction" : "Valider la clôture du site"}
          </button>
        </div>
      )}
    </div>
  );
}
