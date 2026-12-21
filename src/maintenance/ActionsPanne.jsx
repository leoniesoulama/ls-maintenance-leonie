// =============================================================
// Affecter un maintenancier à une panne et fermer une panne (Mme SOULAMA, 21/12/2026) : « possibilité à Loïc
// d'ajouter un maintenancier à une panne depuis tous les modules de maintenance, et de fermer une panne en confirmant
// qui a réparé, la date de réparation définitive et si l'intégralité a été réparée ».
// Un seul hôte (monté par App) répond à ouvrirActionPanne() depuis tout écran : cartes, fiches, pannes du site, tickets.
// Serveur : functions/reparations.js (affecterPanne, declarerRepare) ; règles : shared/maintenance/reparation.js.
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { Users, CheckCircle2, Wrench, CalendarClock, Loader2, Truck, Hourglass, XCircle } from "lucide-react";
import { Fenetre, classeChamp } from "../caisse/ui";
import { Champ } from "../hse/habillageHse";
import ListeCoches from "../ListeCoches";
import { appeler, messageErreur } from "../session";
import { EVT_ACTION_PANNE, ouvrirActionPanne } from "../ouvrirPanne";
import { peutAffecterPanne, controlerFermeture, nettoyerReparateurs, TYPES_REPARABLES } from "../../functions/shared/maintenance/reparation.js";

const nomSeul = (s) => String(s || "").split(" (")[0].trim();
const msDe = (t) => (typeof t === "number" ? t : typeof t === "string" ? Date.parse(t) || 0 : t?.seconds ? t.seconds * 1000 : 0);
const maintenantLocal = () => new Date().toISOString().slice(0, 16); // Abidjan = UTC

/** Panne ou accident encore ouvert, qu'on peut affecter et fermer */
export const panneOuverte = (e) => !!e && TYPES_REPARABLES.includes(e.type) && e.statut !== "termine" && !e.doublon_de;

/** Maintenanciers proposés : la Maintenance d'abord, puis le reste du personnel des listes */
function optionsMaintenanciers(groupes = [], deja = []) {
  const vus = new Set();
  const out = [];
  const ordre = [...groupes].sort((a, b) => (/maint/i.test(b.categorie) ? 1 : 0) - (/maint/i.test(a.categorie) ? 1 : 0));
  for (const g of ordre) for (const m of g.membres || []) {
    const n = nomSeul(m);
    if (!n || vus.has(n)) continue;
    vus.add(n);
    out.push({ valeur: n, libelle: `${n} (${String(m).includes(" (") ? m.split(" (")[1].replace(/\)$/, "") : g.categorie})` });
  }
  for (const n of deja) if (n && !vus.has(n)) { vus.add(n); out.push({ valeur: n, libelle: n }); }
  return out;
}

function ChoixMaintenanciers({ groupes, valeurs, onChange, deja = [] }) {
  const options = useMemo(() => optionsMaintenanciers(groupes, deja), [groupes, deja]);
  return (
    <>
      <ListeCoches options={options} valeurs={valeurs} onChange={onChange} vide="Choisir les maintenanciers" unite="maintenancier(s) choisi(s)" titre="Maintenanciers" />
      {valeurs.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {valeurs.map((n) => (
            <button key={n} type="button" onClick={() => onChange(valeurs.filter((x) => x !== n))}
              className="inline-flex items-center gap-1 rounded-full bg-ls-blue-50 border border-ls-blue-200 text-ls-blue-800 px-2.5 py-1 text-xs font-bold mot-entier">
              {n}<XCircle className="w-3.5 h-3.5 text-ls-blue-400" />
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function EnTetePanne({ e, ligne }) {
  const immat = e?.camion || ligne?.immat || "";
  const desc = e?.description || ligne?.description || "";
  return (
    <div className="rounded-xl bg-red-50 border border-red-100 px-3 py-2 text-sm text-red-900 space-y-0.5">
      <div className="flex flex-wrap items-center gap-1.5"><Truck className="w-4 h-4" /><b className="font-mono">{String(immat).toUpperCase()}</b>
        {(e?.ticket_numero || e?.ot_numero) && <span className="font-mono text-xs font-bold text-ls-blue-700">{e.ticket_numero || e.ot_numero}</span>}
        {e?.site && <span className="text-xs">· {e.site}</span>}</div>
      {desc && <div className="mot-entier"><b>Panne : </b>{desc}</div>}
    </div>
  );
}

function FenetreAffecter({ e, groupes, onToast, onClose }) {
  const actuels = (Array.isArray(e.ot_intervenants) ? e.ot_intervenants : []).map(nomSeul).filter(Boolean);
  const [choix, setChoix] = useState(actuels);
  const [envoi, setEnvoi] = useState(false);
  const valider = async () => {
    setEnvoi(true);
    try {
      const r = await appeler("affecterPanne", { entreeId: e.id, intervenants: choix });
      onToast(`✅ ${r.intervenants.join(", ")} affecté(s) à la panne ; ${r.intervenants.length > 1 ? "ils sont prévenus" : "il est prévenu"}.`);
      onClose();
    } catch (er) { onToast("❌ " + messageErreur(er), "err"); setEnvoi(false); }
  };
  return (
    <Fenetre z="z-[70]" titre="Affecter un maintenancier" Icone={Users} sous={e.ticket_numero || e.ot_numero || "Panne"} onClose={onClose}>
      <div className="space-y-3">
        <EnTetePanne e={e} />
        <Champ label="Maintenancier(s) qui prennent la panne en charge" requis Icone={Users} teinte="bleu">
          <ChoixMaintenanciers groupes={groupes} valeurs={choix} onChange={setChoix} deja={actuels} />
        </Champ>
        <p className="text-[11.5px] text-slate-500">Chaque maintenancier ajouté reçoit une notification « Une intervention vous a été attribuée ».</p>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={onClose} className="py-3 rounded-xl bg-white border border-slate-200 font-bold text-sm text-slate-700">Annuler</button>
          <button onClick={valider} disabled={envoi || !choix.length}
            className="py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 hover:from-ls-blue-800 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md inline-flex items-center justify-center gap-1.5">
            {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Users className="w-4 h-4" />}Affecter
          </button>
        </div>
      </div>
    </Fenetre>
  );
}

function OuiNon({ valeur, onChange, oui, non }) {
  const b = (v, txt, actif) => (
    <button type="button" onClick={() => onChange(v)}
      className={`py-2.5 px-2 rounded-xl border-2 text-sm font-bold ${actif ? (v ? "border-emerald-500 bg-emerald-50 text-emerald-800" : "border-amber-500 bg-amber-50 text-amber-900") : "border-slate-200 bg-white text-slate-600"}`}>{txt}</button>
  );
  return <div className="grid grid-cols-2 gap-2">{b(true, oui, valeur === true)}{b(false, non, valeur === false)}</div>;
}

export function FenetreFermerPanne({ e, ligne, groupes, onToast, onClose, onFait }) {
  const intervenants = (Array.isArray(e?.ot_intervenants) ? e.ot_intervenants : []).map(nomSeul).filter(Boolean);
  const [reparateurs, setReparateurs] = useState(intervenants);
  const [date, setDate] = useState(maintenantLocal());
  const [note, setNote] = useState("");
  const [complete, setComplete] = useState(ligne ? true : null);
  const [reste, setReste] = useState("");
  const [roule, setRoule] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const immat = String(e?.camion || ligne?.immat || "").toUpperCase();
  const chauffeurs = ligne?.chauffeurs || [];
  const debut = msDe(e?.ts);
  const erreur = controlerFermeture({ note, reparateurs, date, complete, reste, roule: complete === false ? roule : undefined }, { debut, maintenant: Date.now() });
  const valider = async () => {
    setEnvoi(true);
    try {
      const fiche = { note, reparateurs: nettoyerReparateurs(reparateurs), date, complete, ...(complete === false ? { reste, roule } : {}) };
      const r = await appeler("declarerRepare", e ? { entreeId: e.id, ...fiche } : { immat: ligne.immat, chauffeurs, ...fiche });
      onToast(r.partielle
        ? `🔧 Réparation partielle notée : la panne reste ouverte. ${r.roule ? `${immat} travaille en attendant.` : `${immat} reste immobilisé.`}`
        : r.autrePanne ? `✅ Panne fermée. ${immat} a encore une autre panne ouverte : il reste immobilisé.`
          : `✅ ${immat} réparé et de nouveau opérationnel${r.chauffeurs?.length ? ` : ${r.chauffeurs.join(", ")} prévenu(s), il(s) peu${r.chauffeurs.length > 1 ? "vent" : "t"} reprendre le travail` : ""}.`);
      onFait?.();
      onClose();
    } catch (er) { onToast("❌ " + messageErreur(er), "err"); setEnvoi(false); }
  };
  return (
    <Fenetre z="z-[70]" titre={`Fermer la panne : ${immat}`} Icone={CheckCircle2} sous={e?.ticket_numero || e?.ot_numero || ligne?.numero || ligne?.origine || ""} onClose={onClose}>
      <div className="space-y-3">
        <EnTetePanne e={e} ligne={ligne} />
        <Champ label="Qui a réparé ?" requis Icone={Users} teinte="bleu">
          <ChoixMaintenanciers groupes={groupes} valeurs={reparateurs} onChange={setReparateurs} deja={intervenants} />
        </Champ>
        <Champ label="Date et heure de la réparation définitive" requis Icone={CalendarClock} teinte="violet">
          <input type="datetime-local" value={date} max={maintenantLocal()} onChange={(ev) => setDate(ev.target.value)} className={classeChamp} />
        </Champ>
        <Champ label="Ce qui a été réparé" requis Icone={Wrench} teinte="vert">
          <textarea value={note} onChange={(ev) => setNote(ev.target.value)} rows={3} maxLength={250} className={classeChamp} placeholder="Ex. démarreur changé, essai fait sur 5 km" />
        </Champ>
        {!ligne && (
          <Champ label="Toute la panne est-elle réparée ?" requis Icone={CheckCircle2} teinte="vert">
            <OuiNon valeur={complete} onChange={setComplete} oui="Oui, tout est réparé" non="Non, il reste à faire" />
          </Champ>
        )}
        {complete === false && (
          <>
            <Champ label="Ce qui reste à réparer" requis Icone={Hourglass} teinte="ambre">
              <textarea value={reste} onChange={(ev) => setReste(ev.target.value)} rows={2} maxLength={250} className={classeChamp} placeholder="Ex. alternateur à changer, pièce commandée" />
            </Champ>
            <Champ label="Le camion peut-il travailler en attendant ?" requis Icone={Truck} teinte="orange">
              <OuiNon valeur={roule} onChange={setRoule} oui="Oui, il travaille" non="Non, il reste immobilisé" />
            </Champ>
          </>
        )}
        <div className={`rounded-xl px-3 py-2 text-[12.5px] ${complete === false ? "bg-amber-50 border border-amber-200 text-amber-900" : "bg-emerald-50 border border-emerald-200 text-emerald-900"}`}>
          {complete === false
            ? `La panne reste ouverte avec ce qui reste à faire. ${roule === true ? "Le camion travaille en attendant (7 jours au plus, la Maintenance et les Opérations sont relancées chaque jour)." : roule === false ? "Le camion reste immobilisé." : ""}`
            : `La panne est fermée et ${immat || "le camion"} redevient opérationnel. ${chauffeurs.length || e ? "Le chauffeur est prévenu qu'il peut reprendre ; il confirmera la réparation à son pointage. " : ""}Le superviseur et le responsable des opérations confirment aussi.`}
        </div>
        {erreur && (note || reparateurs.length) ? <p className="text-xs font-bold text-red-600">{erreur}</p> : null}
        <div className="grid grid-cols-2 gap-2">
          <button onClick={onClose} className="py-3 rounded-xl bg-white border border-slate-200 font-bold text-sm text-slate-700">Annuler</button>
          <button onClick={valider} disabled={envoi || !!erreur}
            className="py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md inline-flex items-center justify-center gap-1.5">
            {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}{complete === false ? "Enregistrer" : "Fermer la panne"}
          </button>
        </div>
      </div>
    </Fenetre>
  );
}

/** Boutons « Affecter » et « Fermer la panne » d'une panne ouverte (fiches, tickets…) */
export function BoutonsPanne({ e, session, cfgOps, className = "" }) {
  if (!panneOuverte(e) || !peutAffecterPanne(session, cfgOps || {})) return null;
  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      <button onClick={() => ouvrirActionPanne({ action: "affecter", id: e.id })}
        className="flex-1 min-w-[9rem] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-sm font-black shadow-sm"><Users className="w-4 h-4" />Affecter un maintenancier</button>
      <button onClick={() => ouvrirActionPanne({ action: "fermer", id: e.id })}
        className="flex-1 min-w-[9rem] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-sm font-black shadow-sm"><CheckCircle2 className="w-4 h-4" />Fermer la panne</button>
    </div>
  );
}

/** Hôte unique : écoute ouvrirActionPanne() et montre la fenêtre */
export function HoteActionsPanne({ entries = [], groupes = [], session, cfgOps, onToast }) {
  const [demande, setDemande] = useState(null);
  useEffect(() => {
    const f = (ev) => setDemande(ev.detail || null);
    window.addEventListener(EVT_ACTION_PANNE, f);
    return () => window.removeEventListener(EVT_ACTION_PANNE, f);
  }, []);
  const fermer = () => setDemande(null);
  const e = demande?.id ? entries.find((x) => x.id === demande.id) || demande.entree || null : null;
  const probleme = !demande ? null
    : !peutAffecterPanne(session, cfgOps || {}) ? "🔒 Réservé à la Maintenance, à Loïc et à la Direction."
      : demande.id && !e ? "Panne introuvable sur ce téléphone : rechargez la page."
        : e && !panneOuverte(e) ? "Cette panne est déjà fermée." : null;
  useEffect(() => { if (probleme) { onToast(probleme, "err"); setDemande(null); } }, [probleme, onToast]);
  if (!demande || probleme) return null;
  if (demande.action === "affecter" && e) return <FenetreAffecter e={e} groupes={groupes} onToast={onToast} onClose={fermer} />;
  if (demande.action === "fermer") return <FenetreFermerPanne e={e} ligne={e ? null : demande.ligne} groupes={groupes} onToast={onToast} onClose={fermer} onFait={demande.onFait} />;
  return null;
}
