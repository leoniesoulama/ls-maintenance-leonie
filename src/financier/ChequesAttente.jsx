// =============================================================
// Chèques remis pas encore passés sur le compte (Mme SOULAMA, 22/12/2026) : compte à rebours, date prévue de passage
// (changée → la Direction est prévenue), type de paiement (chèque ↔ virement), répartition en plusieurs chèques.
// Logique : functions/shared/financier/cheques.js ; écritures : functions/financier.js (changerDatePassageFin,
// changerTypePaiementFin, repartirChequesFin).
// =============================================================
import React, { useState } from "react";
import {
  Hourglass, CalendarClock, AlertTriangle, ArrowDownRight, ArrowUpRight, Repeat, Split, Plus, Trash2, Bell, Inbox, ChevronRight, CalendarX,
} from "lucide-react";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import { EnTetePage, Bandeau, ChiffreBandeau } from "../habillage";
import { IllustrationFinancier } from "../IllustrationsModules";
import { useDetail } from "../DetailChiffre";
import BoutonsExport from "../ExportRapport";
import { formatF } from "../../functions/shared/caisse/outils.js";
import {
  compteARebours, enAttenteDePassage, syntheseChequesEnAttente, dateMinPassage, TYPES_PAIEMENT_OPERATION, MAX_CHEQUES_REPARTITION,
} from "../../functions/shared/financier/cheques.js";

const pad = (n) => String(n).padStart(2, "0");
export const aujourdhuiIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const jourFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "—");
const BOUTON = "w-full py-3 rounded-2xl text-white font-black text-sm shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none";
const tiers = (o) => (o.categorie === "client" ? o.client : o.fournisseur) || "—";

/** Petite pastille du compte à rebours (liste) */
export function Rebours({ op, jour = aujourdhuiIso(), className = "" }) {
  if (!enAttenteDePassage(op)) return null;
  const r = compteARebours(op, jour);
  const sombre = r.etat === "bientot";
  return (
    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-black whitespace-nowrap ${className}`}
      style={{ background: `${r.couleur}1F`, color: sombre ? "#8A6500" : r.couleur }} title={r.texte}>
      {r.etat === "sans_date" ? <CalendarX className="w-3 h-3" /> : <Hourglass className="w-3 h-3" />}{r.court}
    </span>
  );
}

/** Grand bloc du compte à rebours (fiche d'une opération) */
export function BlocRebours({ op, onDate, jour = aujourdhuiIso() }) {
  if (!enAttenteDePassage(op)) return null;
  const r = compteARebours(op, jour);
  const sortie = op.categorie !== "client";
  return (
    <div className="rounded-2xl border-2 p-3 space-y-2" style={{ borderColor: `${r.couleur}66`, background: `${r.couleur}10` }}>
      <div className="flex items-center gap-3">
        <span className="w-12 h-12 rounded-2xl flex flex-col items-center justify-center shrink-0 text-white shadow-sm" style={{ background: r.couleur }}>
          {r.jours == null ? <CalendarX className="w-5 h-5" /> : r.jours < 0 ? <AlertTriangle className="w-5 h-5" /> : (<><span className="text-lg font-black leading-none font-chiffres">{r.jours}</span><span className="text-[9px] font-bold leading-none">jour{r.jours > 1 ? "s" : ""}</span></>)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1">{sortie ? <ArrowUpRight className="w-3.5 h-3.5 text-red-600" /> : <ArrowDownRight className="w-3.5 h-3.5 text-emerald-600" />}{sortie ? "Chèque remis, pas encore débité" : "Chèque reçu, pas encore encaissé"}</div>
          <div className="font-black text-[#0B1E45] leading-tight">{r.texte}</div>
          <div className="text-[11px] text-slate-500">La comptabilité et la Direction sont prévenues 3 jours avant, la veille, le jour même et si la date est dépassée.</div>
        </div>
      </div>
      {onDate && (
        <button onClick={onDate} className="w-full py-2.5 rounded-xl text-sm font-black text-white bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 shadow-sm flex items-center justify-center gap-1.5">
          <CalendarClock className="w-4 h-4" /> {r.etat === "sans_date" ? "Indiquer la date de passage" : "Changer la date de passage"}
        </button>
      )}
      {(op.reports || []).length > 1 && (
        <div className="text-[11.5px] text-slate-600 space-y-0.5">
          <div className="font-bold text-slate-500">Dates successives</div>
          {op.reports.map((x, i) => <div key={i}>• {x.avant ? `${jourFr(x.avant)} → ` : ""}{jourFr(x.apres)}{x.par?.nom ? ` par ${x.par.nom}` : ""}{x.motif ? ` : ${x.motif}` : ""}</div>)}
        </div>
      )}
    </div>
  );
}

/** Date prévue de passage sur le compte ; `envoyer(type, data, message)` renvoie un résultat ou false */
export function FenetreDatePassage({ op, envoyer, onClose }) {
  const [date, setDate] = useState(op.encaissementPrevu || "");
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const change = !!op.encaissementPrevu;
  const ok = date && date !== op.encaissementPrevu && date >= (dateMinPassage(op) || "") && (!change || motif.trim().length >= 4);
  return (
    <Fenetre titre={change ? "Changer la date de passage" : "Date de passage sur le compte"} Icone={CalendarClock} sous={`${tiers(op)}${op.numero ? ` · n° ${op.numero}` : ""} · ${formatF(op.montant)}`} onClose={onClose}>
      <div className="space-y-2.5">
        <Champ label={op.categorie === "client" ? "Date prévue d'encaissement" : "Date prévue du débit (passage sur le compte)"} requis>
          <input type="date" value={date} min={dateMinPassage(op) || undefined} onChange={(e) => setDate(e.target.value)} className={classeChamp} />
        </Champ>
        {change && (<>
          <p className="text-[12px] text-slate-600">Prévu jusqu'ici le <b>{jourFr(op.encaissementPrevu)}</b>.</p>
          <Champ label="Motif du changement" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Le fournisseur déposera le chèque plus tard…" className={classeChamp} /></Champ>
          <p className="flex gap-1.5 rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-2 text-xs text-amber-900"><Bell className="w-4 h-4 shrink-0" />La Direction reçoit une notification de ce changement.</p>
        </>)}
        <button disabled={!ok || envoi} onClick={async () => { setEnvoi(true); if (await envoyer("changerDatePassageFin", { id: op.id, date, motif }, change ? "Date changée : la Direction est prévenue" : "Date de passage enregistrée")) onClose(); else setEnvoi(false); }}
          className={`${BOUTON} bg-gradient-to-r from-ls-blue-800 to-ls-blue-600`}>{envoi ? "Envoi…" : "Enregistrer"}</button>
      </div>
    </Fenetre>
  );
}

/** Type de paiement d'un paiement fournisseur pas encore débité (chèque ↔ virement) */
export function FenetreTypePaiement({ op, envoyer, onClose }) {
  const actuel = op.mode || "cheque";
  const [mode, setMode] = useState(actuel === "cheque" ? "virement" : "cheque");
  const [numero, setNumero] = useState("");
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const ok = mode !== actuel && motif.trim().length >= 4 && (mode !== "cheque" || numero.trim());
  return (
    <Fenetre titre="Changer le type de paiement" Icone={Repeat} sous={`${tiers(op)} · ${formatF(op.montant)} · aujourd'hui : ${TYPES_PAIEMENT_OPERATION[actuel]}`} onClose={onClose}>
      <div className="space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(TYPES_PAIEMENT_OPERATION).map(([k, l]) => (
            <button key={k} disabled={k === actuel} onClick={() => setMode(k)}
              className={`py-3 rounded-2xl border-2 text-sm font-black ${mode === k && k !== actuel ? "border-ls-blue-600 bg-ls-blue-50 text-ls-blue-800" : "border-slate-200 bg-white text-slate-700"} disabled:opacity-40`}>{l}{k === actuel ? " (actuel)" : ""}</button>
          ))}
        </div>
        {mode === "cheque" && <Champ label="N° du chèque" requis><input value={numero} onChange={(e) => setNumero(e.target.value)} className={classeChamp} /></Champ>}
        {mode === "virement" && <Champ label="Référence du virement (si connue)"><input value={numero} onChange={(e) => setNumero(e.target.value)} className={classeChamp} /></Champ>}
        <Champ label="Motif du changement" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
        <p className="flex gap-1.5 rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-2 text-xs text-amber-900"><Bell className="w-4 h-4 shrink-0" />La Direction reçoit une notification de ce changement.</p>
        <button disabled={!ok || envoi} onClick={async () => { setEnvoi(true); if (await envoyer("changerTypePaiementFin", { id: op.id, mode, numero, motif }, "Type de paiement changé : la Direction est prévenue")) onClose(); else setEnvoi(false); }}
          className={`${BOUTON} bg-gradient-to-r from-ls-blue-800 to-ls-blue-600`}>{envoi ? "Envoi…" : "Changer le type de paiement"}</button>
      </div>
    </Fenetre>
  );
}

const montantDe = (v) => Number(String(v ?? "").replace(/[\s\u00a0\u202f]/g, "").replace(",", ".")) || 0;
/** Lignes de chèques à saisir (numéro, montant, date prévue de passage) */
export function LignesCheques({ lignes, setLignes, total = null, plafond = null, dateMin = "" }) {
  const maj = (i, x) => setLignes(lignes.map((l, j) => (j === i ? { ...l, ...x } : l)));
  const somme = lignes.reduce((s, l) => s + montantDe(l.montant), 0);
  const cible = total ?? plafond;
  const ecart = cible != null ? cible - somme : null;
  return (
    <div className="space-y-2">
      {lignes.map((l, i) => (
        <div key={i} className="rounded-2xl border border-slate-200 border-l-4 border-l-ls-blue-500 bg-white p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-black text-ls-blue-800">Chèque {i + 1}</span>
            {lignes.length > 1 && <button onClick={() => setLignes(lignes.filter((_, j) => j !== i))} className="p-1.5 rounded-lg text-red-600 hover:bg-red-50" aria-label="Retirer ce chèque"><Trash2 className="w-4 h-4" /></button>}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Champ label="N° du chèque" requis><input value={l.numero || ""} onChange={(e) => maj(i, { numero: e.target.value })} className={classeChamp} /></Champ>
            <Champ label="Montant" requis><input inputMode="numeric" value={l.montant ?? ""} onChange={(e) => maj(i, { montant: e.target.value })} className={`${classeChamp} font-chiffres`} /></Champ>
            <Champ label="Passage prévu le"><input type="date" value={l.encaissementPrevu || ""} min={dateMin || undefined} onChange={(e) => maj(i, { encaissementPrevu: e.target.value })} className={classeChamp} /></Champ>
          </div>
        </div>
      ))}
      {lignes.length < MAX_CHEQUES_REPARTITION && (
        <button onClick={() => setLignes([...lignes, { numero: "", montant: ecart > 0 ? String(ecart) : "", encaissementPrevu: "" }])}
          className="w-full py-2.5 rounded-xl border-2 border-dashed border-ls-blue-200 text-ls-blue-700 text-sm font-black flex items-center justify-center gap-1.5 hover:bg-ls-blue-50"><Plus className="w-4 h-4" /> Ajouter un chèque</button>
      )}
      <div className={`rounded-xl px-3 py-2 text-[12.5px] font-bold flex items-center justify-between gap-2 ${ecart == null || ecart === 0 || (total == null && ecart > 0) ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
        <span>Total des chèques : <span className="font-chiffres">{formatF(somme)}</span></span>
        {cible != null && <span className="text-right">{total != null ? (ecart === 0 ? "= montant ✓" : `écart ${formatF(ecart)}`) : ecart >= 0 ? `reste ${formatF(ecart)}` : `dépasse de ${formatF(-ecart)}`}</span>}
      </div>
    </div>
  );
}

/** Un chèque fournisseur émis réparti en plusieurs chèques (même total) */
export function FenetreRepartir({ op, envoyer, onClose }) {
  const [lignes, setLignes] = useState([{ numero: op.numero || "", montant: "", encaissementPrevu: op.encaissementPrevu || "" }, { numero: "", montant: "", encaissementPrevu: "" }]);
  const [envoi, setEnvoi] = useState(false);
  const somme = lignes.reduce((s, l) => s + montantDe(l.montant), 0);
  const ok = lignes.length >= 2 && somme === op.montant && lignes.every((l) => l.numero?.trim() && montantDe(l.montant) > 0);
  return (
    <Fenetre titre="Répartir en plusieurs chèques" Icone={Split} sous={`${tiers(op)} · total ${formatF(op.montant)}`} onClose={onClose}>
      <div className="space-y-2.5">
        <p className="text-[12.5px] text-slate-600">Le paiement est fait en plusieurs chèques : indiquez chacun avec son montant et sa date prévue de passage sur le compte. Le total doit rester {formatF(op.montant)}.</p>
        <LignesCheques lignes={lignes} setLignes={setLignes} total={op.montant} dateMin={op.dateEmission} />
        <button disabled={!ok || envoi} onClick={async () => { setEnvoi(true); if (await envoyer("repartirChequesFin", { id: op.id, cheques: lignes }, `${lignes.length} chèques enregistrés`)) onClose(); else setEnvoi(false); }}
          className={`${BOUTON} bg-gradient-to-r from-ls-blue-800 to-ls-blue-600`}>{envoi ? "Envoi…" : `Enregistrer les ${lignes.length} chèques`}</button>
      </div>
    </Fenetre>
  );
}

const GROUPES = [
  ["retard", "Date dépassée : toujours pas passés", AlertTriangle],
  ["aujourdhui", "Aujourd'hui", Hourglass],
  ["semaine", "Dans les 7 jours", Hourglass],
  ["plusTard", "Plus tard", CalendarClock],
  ["sansDate", "Sans date prévue : à indiquer", CalendarX],
];
/** Écran « Chèques en attente de passage » : compte à rebours de tous les chèques remis pas encore sur le compte */
export function ChequesEnAttente({ ops, cfg, ouvrirFiche, onToast }) {
  const jour = aujourdhuiIso();
  const s = syntheseChequesEnAttente(ops, jour);
  const dt = useDetail();
  const banque = (o) => (cfg?.banques || []).find((b) => b.id === o.banque)?.nom || "";
  const ligne = (o) => ({ cle: o.id, titre: `${tiers(o)}${o.numero ? ` · n° ${o.numero}` : ""}`, sous: o.rebours.texte, valeur: `${o.sens > 0 ? "+" : "−"} ${formatF(o.montant)}`, alerte: o.rebours.etat === "retard", onClick: () => { dt.fermer(); ouvrirFiche(o.id); } });
  const voir = (titre, l, sens) => dt.ouvrir({ titre, sens, lignes: l.map(ligne) });
  const lignesExport = () => {
    const l = [["Chèques en attente de passage sur le compte"], [`Au ${jourFr(jour)}`], [], ["Sens", "Tiers", "N°", "Banque", "Montant", "Passage prévu", "Compte à rebours"]];
    for (const o of s.lignes) l.push([o.sens > 0 ? "Entrée (client)" : "Sortie (fournisseur)", tiers(o), o.numero || "", banque(o), o.montant, o.encaissementPrevu ? jourFr(o.encaissementPrevu) : "", o.rebours.texte]);
    l.push([], ["Sorties dans les 7 jours", "", "", "", s.sorties7], ["Entrées dans les 7 jours", "", "", "", s.entrees7]);
    return l;
  };
  return (
    <div className="space-y-4">
      <EnTetePage Icone={Hourglass} decor={<IllustrationFinancier />} titre="Chèques en attente de passage" sousTitre="Remis ou reçus, pas encore passés sur le compte : compte à rebours" />
      <Bandeau>
        <div className="grid grid-cols-2 gap-2">
          <ChiffreBandeau libelle="Sorties dans 7 jours" valeur={formatF(s.sorties7)} sous="chèques fournisseurs" accent onClick={() => voir("Sorties prévues dans les 7 jours", [...s.retard, ...s.aujourdhui, ...s.semaine].filter((o) => o.sens < 0), "Prévoir le solde en banque.")} />
          <ChiffreBandeau libelle="Entrées dans 7 jours" valeur={formatF(s.entrees7)} sous="chèques clients" onClick={() => voir("Entrées prévues dans les 7 jours", [...s.retard, ...s.aujourdhui, ...s.semaine].filter((o) => o.sens > 0))} />
          <ChiffreBandeau libelle="Date dépassée" valeur={String(s.retard.length)} alerte={s.retard.length > 0} sous={formatF(s.retard.reduce((x, o) => x + o.montant, 0))} onClick={() => voir("Date dépassée", s.retard, "Le chèque n'est pas encore passé : confirmer le débit ou l'encaissement, ou changer la date.")} />
          <ChiffreBandeau libelle="Sans date" valeur={String(s.sansDate.length)} sous="à indiquer" onClick={() => voir("Sans date prévue", s.sansDate, "Indiquez la date prévue pour que le compte à rebours démarre.")} />
        </div>
      </Bandeau>
      {GROUPES.map(([k, titre, Icone]) => s[k].length > 0 && (
        <Carte key={k} titre={`${titre} · ${s[k].length}`} Icone={Icone}>
          <div className="space-y-2">
            {s[k].map((o) => (
              <button key={o.id} onClick={() => ouvrirFiche(o.id)} style={{ borderLeftColor: o.rebours.couleur }}
                className="w-full text-left p-3 rounded-2xl border border-slate-200 border-l-[5px] bg-white hover:bg-slate-50 flex items-center gap-3">
                <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${o.sens > 0 ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{o.sens > 0 ? <ArrowDownRight className="w-5 h-5" /> : <ArrowUpRight className="w-5 h-5" />}</span>
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-sm text-slate-900 mot-entier leading-tight">{tiers(o)}{o.numero ? <span className="text-slate-500 font-normal"> · n° {o.numero}</span> : null}</div>
                  <div className="text-[11.5px] text-slate-500 mot-entier">{o.rebours.texte}{banque(o) ? ` · ${banque(o)}` : ""}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className={`text-sm font-black font-chiffres whitespace-nowrap ${o.sens > 0 ? "text-emerald-700" : "text-slate-900"}`}>{o.sens > 0 ? "+" : "−"} {formatF(o.montant)}</div>
                  <Rebours op={o} jour={jour} />
                </div>
                <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
              </button>
            ))}
          </div>
        </Carte>
      ))}
      {!s.lignes.length && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-6 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox aria-hidden className="w-4 h-4 text-slate-400 shrink-0" />Aucun chèque en attente de passage.</p>}
      <BoutonsExport whatsapp={false} nom={`Cheques_en_attente_${jour}`} lignes={lignesExport} rubrique="CHÈQUES EN ATTENTE" onToast={onToast} />
      {dt.fenetre}
    </div>
  );
}

/** Résumé pour l'onglet Banque : nombre de chèques en attente et les 3 prochains */
export function ResumeChequesAttente({ ops, onVoir }) {
  const jour = aujourdhuiIso();
  const s = syntheseChequesEnAttente(ops, jour);
  if (!s.lignes.length) return null;
  const prochains = s.lignes.filter((o) => o.rebours.etat !== "sans_date").slice(0, 3);
  return (
    <button onClick={onVoir} className="w-full text-left rounded-2xl bg-white border border-slate-200 shadow-sm p-3 space-y-2 hover:shadow-md">
      <div className="flex items-center gap-2">
        <span className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0"><Hourglass className="w-5 h-5" /></span>
        <div className="flex-1 min-w-0">
          <div className="font-black text-[15px] text-[#0B1E45]">Chèques en attente de passage · {s.lignes.length}</div>
          <div className="text-[11.5px] text-slate-500">7 jours : sorties {formatF(s.sorties7)} · entrées {formatF(s.entrees7)}{s.retard.length ? ` · ${s.retard.length} en retard` : ""}{s.sansDate.length ? ` · ${s.sansDate.length} sans date` : ""}</div>
        </div>
        <ChevronRight className="w-5 h-5 text-slate-300 shrink-0" />
      </div>
      {prochains.map((o) => (
        <div key={o.id} className="flex items-center gap-2 text-[12.5px]">
          <Rebours op={o} jour={jour} />
          <span className="flex-1 min-w-0 mot-entier text-slate-700">{tiers(o)}</span>
          <span className="font-chiffres font-black whitespace-nowrap">{o.sens > 0 ? "+" : "−"} {formatF(o.montant)}</span>
        </div>
      ))}
    </button>
  );
}
