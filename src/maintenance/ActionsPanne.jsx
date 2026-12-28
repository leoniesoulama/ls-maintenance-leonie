// =============================================================
// Affecter un maintenancier à une panne et fermer une panne (Mme SOULAMA, 21/12/2026) : « possibilité à Loïc
// d'ajouter un maintenancier à une panne depuis tous les modules de maintenance, et de fermer une panne en confirmant
// qui a réparé, la date de réparation définitive et si l'intégralité a été réparée ».
// Un seul hôte (monté par App) répond à ouvrirActionPanne() depuis tout écran : cartes, fiches, pannes du site, tickets.
// Serveur : functions/reparations.js (affecterPanne, declarerRepare) ; règles : shared/maintenance/reparation.js.
// =============================================================
import ClassementPanne from "./ClassementPanne";
import { manquesCategoriePanne, messageCategoriePanne } from "../../functions/shared/maintenance/categories-pannes.js";
import React, { useEffect, useMemo, useState } from "react";
import { Users, CheckCircle2, Wrench, CalendarClock, Loader2, Truck, Hourglass, XCircle, Package, Plus, Trash2, Recycle } from "lucide-react";
import Select from "../Select";
import { Fenetre, classeChamp } from "../caisse/ui";
import { Champ } from "../hse/habillageHse";
import ListeCoches from "../ListeCoches";
import { appeler, messageErreur } from "../session";
import { EVT_ACTION_PANNE, ouvrirActionPanne } from "../ouvrirPanne";
import { peutAffecterPanne, controlerFermeture, nettoyerReparateurs, TYPES_REPARABLES } from "../../functions/shared/maintenance/reparation.js";
import { DUREES_PROPOSEES, dureeLisible } from "../../functions/shared/maintenance/bons-intervention.js";
import { externesCourants, libellePrestataire, tousExternes } from "../../functions/shared/maintenance/intervenants-externes.js";
import BoutonNouveauPrestataire from "./NouveauPrestataire";
import { surChangementExternes } from "../data/externes";
import { QUESTION_PIECES, DEVENIR_NOUVELLE, DEVENIR_ANCIENNE, controlerPiecesFermeture } from "../../functions/shared/maintenance/pieces-fermeture.js";

const nomSeul = (s) => String(s || "").split(" (")[0].trim();
const msDe = (t) => (typeof t === "number" ? t : typeof t === "string" ? Date.parse(t) || 0 : t?.seconds ? t.seconds * 1000 : 0);
const maintenantLocal = () => new Date().toISOString().slice(0, 16); // Abidjan = UTC

/** Panne ou accident encore ouvert, qu'on peut affecter et fermer */
export const panneOuverte = (e) => !!e && TYPES_REPARABLES.includes(e.type) && e.statut !== "termine" && !e.doublon_de;

/**
 * Maintenanciers proposés (21/12/2026 : jamais un superviseur ni un responsable comme réparateur) : la Maintenance
 * de la liste du personnel (avec le poste), puis les comptes de la Maintenance ; superviseurs, responsables et
 * coordinateurs retirés. Les noms déjà choisis restent proposés.
 */
function optionsMaintenanciers(groupes = [], deja = [], { maintenanciers = [], exclus = [] } = {}) {
  const vus = new Set(exclus.map(nomSeul));
  const exclusNoms = new Set(exclus.map(nomSeul)); // un superviseur n'est jamais proposé, même déjà choisi (26/12/2026)
  const out = [];
  for (const p of maintenanciers) {
    const n = nomSeul(p.nom);
    if (!n || vus.has(n)) continue;
    vus.add(n);
    out.push({ valeur: n, libelle: p.poste ? `${n} (${p.poste.charAt(0)}${p.poste.slice(1).toLowerCase()})` : n });
  }
  const maint = groupes.filter((g) => /maint/i.test(g.categorie));
  const sources = maint.length || out.length ? maint : groupes.filter((g) => !/superv|direct|assist|admin|coordin|respons/i.test(g.categorie));
  for (const g of sources) for (const m of g.membres || []) {
    const n = nomSeul(m);
    const role = String(m).includes(" (") ? m.split(" (")[1].replace(/\)$/, "") : "";
    if (!n || vus.has(n) || /superv|respons|coordin|direct|chef/i.test(role)) continue;
    vus.add(n);
    out.push({ valeur: n, libelle: `${n} (${role || g.categorie})` });
  }
  const pris = new Set(out.map((o) => o.valeur));
  // Prestataires extérieurs (28/12/2026) : garage, atelier, soudeurs, tôliers hors de la mine, avec leur spécialité
  for (const x of externesCourants()) if (!pris.has(x.nom)) { pris.add(x.nom); out.push({ valeur: x.nom, libelle: `${libellePrestataire(x)} · externe` }); }
  for (const n of deja) if (n && !pris.has(n) && !exclusNoms.has(nomSeul(n))) { pris.add(n); out.push({ valeur: n, libelle: n }); }
  return out;
}

function ChoixMaintenanciers({ groupes, valeurs, onChange, deja = [], personnes }) {
  const [versionExt, setVersionExt] = useState(0);
  useEffect(() => surChangementExternes(() => setVersionExt((v) => v + 1)), []);
  const options = useMemo(() => optionsMaintenanciers(groupes, deja, personnes), [groupes, deja, personnes, versionExt]);
  return (
    <>
      <ListeCoches options={options} valeurs={valeurs} onChange={onChange} vide="Choisir les maintenanciers ou un intervenant externe" unite="maintenancier(s) choisi(s)" titre="Maintenanciers" />
      {/* Rubrique « Autre » (28/12/2026) : un prestataire absent de la liste s'enregistre d'abord (nom, spécialité, région) */}
      <BoutonNouveauPrestataire className="mt-2" onAjoute={(nom) => { setVersionExt((v) => v + 1); if (!valeurs.includes(nom)) onChange([...valeurs, nom]); }} />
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

function FenetreAffecter({ e, groupes, personnes, onToast, onClose, onFait }) {
  const actuels = (Array.isArray(e.ot_intervenants) ? e.ot_intervenants : []).map(nomSeul).filter(Boolean);
  const [choix, setChoix] = useState(() => actuels.filter((n) => !(personnes?.exclus || []).map(nomSeul).includes(n)));
  // Bon d'intervention (22/12/2026) : le superviseur donne le temps que le maintenancier doit mettre sur la panne
  const [duree, setDuree] = useState(e.bon_intervention?.dureeMin ? String(e.bon_intervention.dureeMin) : "");
  const [envoi, setEnvoi] = useState(false);
  const proposees = DUREES_PROPOSEES.some(([m]) => String(m) === duree) || !duree ? DUREES_PROPOSEES : [[Number(duree), dureeLisible(duree)], ...DUREES_PROPOSEES];
  const valider = async () => {
    setEnvoi(true);
    try {
      const r = await appeler("affecterPanne", { entreeId: e.id, intervenants: choix, dureeMin: Number(duree) });
      onToast(tousExternes(r.intervenants)
        ? `✅ Panne confiée à ${r.intervenants.join(", ")} (intervenant externe) : ${dureeLisible(r.dureeMin)} prévus, le temps commence maintenant.`
        : r.statut === "en_cours"
        ? `✅ Temps prévu changé : ${dureeLisible(r.dureeMin)}.`
        : `✅ Bon attribué à ${r.intervenants.join(", ")} (${dureeLisible(r.dureeMin)} prévus) : il doit toucher « Avoir reçu ».`);
      onFait?.();
      onClose();
    } catch (er) { onToast("❌ " + messageErreur(er), "err"); setEnvoi(false); }
  };
  return (
    <Fenetre z="z-[70]" titre="Attribuer la panne à un maintenancier" Icone={Users} sous={e.ticket_numero || e.ot_numero || "Panne"} onClose={onClose}>
      <div className="space-y-3">
        <EnTetePanne e={e} />
        <Champ label="Maintenancier(s) qui prennent la panne en charge" requis Icone={Users} teinte="bleu">
          <ChoixMaintenanciers groupes={groupes} valeurs={choix} onChange={setChoix} deja={actuels} personnes={personnes} />
        </Champ>
        <Champ label="Temps que le maintenancier doit mettre sur la panne" requis Icone={Hourglass} teinte="orange">
          <Select value={duree} onChange={(ev) => setDuree(ev.target.value)} aria-label="Temps prévu" className={classeChamp} icone={Hourglass}>
            <option value="">Choisir le temps prévu</option>
            {proposees.map(([m, txt]) => <option key={m} value={String(m)}>{txt}</option>)}
          </Select>
        </Champ>
        <p className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-[12px] font-bold text-red-800">🚨 Le maintenancier reçoit une alerte URGENTE. Le temps commence quand il touche « Avoir reçu » ; Loïc, la Direction et le responsable du site en sont informés.</p>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={onClose} className="py-3 rounded-xl bg-white border border-slate-200 font-bold text-sm text-slate-700">Annuler</button>
          <button onClick={valider} disabled={envoi || !choix.length || !duree}
            className="py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 hover:from-ls-blue-800 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md inline-flex items-center justify-center gap-1.5">
            {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Users className="w-4 h-4" />}Attribuer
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

// ---------------------------------------------------------------- Pièces (21/12/2026)
// « Si pièce achetée : placée ou remise en stock ? Qu'en est-il de l'ancienne pièce et de la nouvelle ? »
const cleLigne = (l) => `${l.pdr}#${l.index}`;
function ChoixNouvelle({ valeur, onChange, complete }) {
  const options = Object.entries(DEVENIR_NOUVELLE).filter(([k]) => k !== "attente" || complete === false);
  const teinte = { posee: "border-emerald-500 bg-emerald-50 text-emerald-800", stock: "border-ls-blue-500 bg-ls-blue-50 text-ls-blue-800", attente: "border-amber-500 bg-amber-50 text-amber-900" };
  return (
    <div className={`grid gap-1.5 ${options.length > 2 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-2"}`}>
      {options.map(([k, txt]) => (
        <button key={k} type="button" onClick={() => onChange(k)}
          className={`py-2 px-2 rounded-xl border-2 text-[12.5px] font-bold leading-tight ${valeur === k ? teinte[k] : "border-slate-200 bg-white text-slate-600"}`}>{txt}</button>
      ))}
    </div>
  );
}
function ChoixAncienne({ valeur, onChange }) {
  return (
    <Select value={valeur || ""} onChange={(ev) => onChange(ev.target.value)} aria-label="L'ancienne pièce" className={classeChamp}>
      <option value="">Qu'est devenue l'ancienne pièce ?</option>
      {Object.entries(DEVENIR_ANCIENNE).map(([k, txt]) => <option key={k} value={k}>{txt}</option>)}
    </Select>
  );
}
function Quantite({ valeur, onChange, max }) {
  return (
    <input type="number" inputMode="decimal" min="0" step="1" max={max || undefined} value={valeur} onChange={(ev) => onChange(ev.target.value)}
      className={`${classeChamp} w-24 text-center`} aria-label="Quantité" />
  );
}

/** Bloc « Pièces » de la fermeture : renvoie { achat, pieces } par onChange */
function BlocPieces({ e, complete, valeur, onChange }) {
  const [lignes, setLignes] = useState(e ? null : []);
  const [erreurLecture, setErreurLecture] = useState("");
  useEffect(() => {
    if (!e?.id) return;
    let vivant = true;
    appeler("piecesDeLaPanne", { entreeId: e.id })
      .then((r) => { if (vivant) setLignes(r?.lignes || []); })
      .catch((er) => { if (vivant) { setLignes([]); setErreurLecture(messageErreur(er)); } });
    return () => { vivant = false; };
  }, [e?.id]);
  const { achat = null, choix = {}, libres = [] } = valeur || {};
  const maj = (x) => onChange({ achat, choix, libres, ...x });
  const majChoix = (k, x) => maj({ choix: { ...choix, [k]: { ...(choix[k] || {}), ...x } } });
  const majLibre = (i, x) => maj({ libres: libres.map((l, j) => (j === i ? { ...l, ...x } : l)) });
  return (
    <Champ label={QUESTION_PIECES} requis Icone={Package} teinte="orange">
      <OuiNon valeur={achat} onChange={(v) => maj({ achat: v })} oui="Oui" non="Non, aucune pièce" />
      {achat && (
        <div className="mt-3 space-y-2.5">
          {lignes === null && <div className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="w-4 h-4 animate-spin" />Recherche des pièces achetées pour cette panne…</div>}
          {erreurLecture && <p className="text-xs text-red-600">Pièces achetées illisibles : {erreurLecture}</p>}
          {lignes && lignes.length > 0 && (
            <p className="text-[12px] font-bold text-slate-700">Pièces achetées pour cette panne (demandes d'achat) : cochez celles qui concernent cette réparation.</p>
          )}
          {lignes && lignes.length === 0 && !erreurLecture && e && (
            <p className="text-[12px] text-slate-500 rounded-xl border border-dashed border-slate-300 px-3 py-2">Aucune demande d'achat de pièces n'est liée à cette panne. Si une pièce a été prise dans le stock, ajoutez-la ci-dessous.</p>
          )}
          {(lignes || []).map((l) => {
            const k = cleLigne(l);
            const c = choix[k] || {};
            return (
              <div key={k} className={`rounded-2xl border px-3 py-2.5 space-y-2 ${c.coche ? "border-ls-orange-300 bg-ls-orange-50/40" : "border-slate-200 bg-white"}`}>
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input type="checkbox" checked={!!c.coche} onChange={(ev) => majChoix(k, { coche: ev.target.checked, designation: l.designation, qte: c.qte ?? String(l.reste) })} className="mt-1 w-4 h-4" />
                  <span className="min-w-0">
                    <span className="block text-sm font-black text-slate-900 mot-entier">{l.designation}{l.ref ? <span className="font-mono text-[11px] text-slate-500"> · {l.ref}</span> : null}</span>
                    <span className="block text-[11.5px] text-slate-500"><span className="font-mono">{l.pdr}</span> · commandé {l.qte} · reçu {l.recue} · déjà posé {l.montee}</span>
                  </span>
                </label>
                {c.coche && (
                  <>
                    <div className="flex items-center gap-2 text-[12.5px] font-bold text-slate-700">Quantité <Quantite valeur={c.qte ?? ""} onChange={(q) => majChoix(k, { qte: q })} max={l.reste} /><span className="text-[11px] font-normal text-slate-500">({l.reste} au plus)</span></div>
                    <div className="text-[12.5px] font-bold text-slate-700">La nouvelle pièce :</div>
                    <ChoixNouvelle valeur={c.nouvelle} onChange={(v) => majChoix(k, { nouvelle: v })} complete={complete} />
                    {c.nouvelle === "posee" && (
                      <>
                        <div className="text-[12.5px] font-bold text-slate-700">L'ancienne pièce :</div>
                        <ChoixAncienne valeur={c.ancienne} onChange={(v) => majChoix(k, { ancienne: v })} />
                        {l.recuNonPose < (Number(c.qte) || 0) && <p className="text-[11.5px] text-amber-800">Pas encore reçue dans la demande : la pose sera aussi à confirmer dans le suivi des pièces à son arrivée.</p>}
                      </>
                    )}
                  </>
                )}
              </div>
            );
          })}
          {libres.map((l, i) => (
            <div key={i} className="rounded-2xl border border-ls-blue-200 bg-ls-blue-50/40 px-3 py-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-black text-ls-blue-800">Pièce prise dans le stock du site et posée</span>
                <button type="button" onClick={() => maj({ libres: libres.filter((_, j) => j !== i) })} className="p-1.5 rounded-lg text-red-500 hover:bg-red-50" aria-label="Retirer"><Trash2 className="w-4 h-4" /></button>
              </div>
              <input value={l.designation || ""} onChange={(ev) => majLibre(i, { designation: ev.target.value })} maxLength={120} className={classeChamp} placeholder="Nom de la pièce (ex. joint de culasse)" />
              <div className="flex items-center gap-2 text-[12.5px] font-bold text-slate-700">Quantité <Quantite valeur={l.qte ?? ""} onChange={(q) => majLibre(i, { qte: q })} /></div>
              <div className="text-[12.5px] font-bold text-slate-700">L'ancienne pièce :</div>
              <ChoixAncienne valeur={l.ancienne} onChange={(v) => majLibre(i, { ancienne: v })} />
            </div>
          ))}
          <button type="button" onClick={() => maj({ libres: [...libres, { designation: "", qte: "1", ancienne: "" }] })}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border-2 border-dashed border-ls-blue-300 text-ls-blue-700 text-sm font-bold bg-white"><Plus className="w-4 h-4" />Ajouter une pièce prise dans le stock</button>
          <p className="text-[11px] text-slate-500 flex items-start gap-1.5"><Recycle className="w-3.5 h-3.5 mt-0.5 shrink-0" />Pièce posée : elle sort du stock du site. Remise en stock : elle reste dans le magasin du site. Pièce prise dans le stock : la sortie passe par la validation habituelle (Contrôle).</p>
        </div>
      )}
    </Champ>
  );
}
/** Ce que la fenêtre envoie au serveur */
function piecesAEnvoyer(v) {
  if (!v || v.achat !== true) return { achat: v?.achat ?? null, pieces: [] };
  const pieces = [];
  for (const [k, c] of Object.entries(v.choix || {})) {
    if (!c.coche) continue;
    const [pdr, index] = k.split("#");
    pieces.push({ source: "demande", pdr, index: Number(index), designation: c.designation || "", qte: c.qte, nouvelle: c.nouvelle || "", ancienne: c.ancienne || "" });
  }
  for (const l of v.libres || []) pieces.push({ source: "stock", designation: l.designation, qte: l.qte, ancienne: l.ancienne || "" });
  return { achat: true, pieces };
}

export function FenetreFermerPanne({ e, ligne, groupes, personnes, onToast, onClose, onFait }) {
  const intervenants = (Array.isArray(e?.ot_intervenants) ? e.ot_intervenants : []).map(nomSeul).filter(Boolean);
  const [reparateurs, setReparateurs] = useState(() => intervenants.filter((n) => !(personnes?.exclus || []).map(nomSeul).includes(n)));
  const [date, setDate] = useState(maintenantLocal());
  const [note, setNote] = useState("");
  const [complete, setComplete] = useState(ligne ? true : null);
  const [reste, setReste] = useState("");
  const [roule, setRoule] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [pieces, setPieces] = useState({ achat: null, choix: {}, libres: [] });
  // Classement de la panne (v563) : ce qui était vraiment en panne et pourquoi, obligatoire pour une panne entièrement réparée
  const [classement, setClassement] = useState(() => ({ diag_systeme: e?.diag_systeme || "", diag_sous_systeme: e?.diag_sous_systeme || "",
    diag_composant: e?.diag_composant || "", diag_cause_cat: e?.diag_cause_cat || "" }));
  const manquesClassement = e && complete !== false ? manquesCategoriePanne(classement, "fermeture") : [];
  const immat = String(e?.camion || ligne?.immat || "").toUpperCase();
  const chauffeurs = ligne?.chauffeurs || [];
  const debut = msDe(e?.ts);
  const piecesEnvoi = piecesAEnvoyer(pieces);
  const erreurPieces = controlerPiecesFermeture(piecesEnvoi, { complete: complete !== false });
  const erreur = controlerFermeture({ note, reparateurs, date, complete, reste, roule: complete === false ? roule : undefined }, { debut, maintenant: Date.now() }) || erreurPieces || messageCategoriePanne(manquesClassement);
  const valider = async () => {
    setEnvoi(true);
    try {
      const fiche = { note, reparateurs: nettoyerReparateurs(reparateurs), date, complete, ...(complete === false ? { reste, roule } : {}), pieces: piecesEnvoi,
        ...(e ? { classement } : {}) };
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
          <ChoixMaintenanciers groupes={groupes} valeurs={reparateurs} onChange={setReparateurs} deja={intervenants} personnes={personnes} />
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
        {e && (
          <Champ label={complete === false ? "Ce qui est en panne (facultatif pour l'instant)" : "Ce qui était en panne et pourquoi"} requis={complete !== false}>
            <ClassementPanne valeur={classement} onChange={setClassement} etape="fermeture" />
          </Champ>
        )}
        <BlocPieces e={e} complete={complete} valeur={pieces} onChange={setPieces} />
        <div className={`rounded-xl px-3 py-2 text-[12.5px] ${complete === false ? "bg-amber-50 border border-amber-200 text-amber-900" : "bg-emerald-50 border border-emerald-200 text-emerald-900"}`}>
          {complete === false
            ? `La panne reste ouverte avec ce qui reste à faire. ${roule === true ? "Le camion travaille en attendant (7 jours au plus, la Maintenance et les Opérations sont relancées chaque jour)." : roule === false ? "Le camion reste immobilisé." : ""}`
            : `La panne est fermée et ${immat || "le camion"} redevient opérationnel. ${chauffeurs.length || e ? "Le chauffeur est prévenu qu'il peut reprendre ; il confirmera la réparation à son pointage. " : ""}Le superviseur et le responsable des opérations confirment aussi.`}
        </div>
        {erreur && (note || reparateurs.length || pieces.achat !== null) ? <p className="text-xs font-bold text-red-600">{erreur}</p> : null}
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

/** Corriger « qui a réparé » sur une panne fermée (anciennes pannes : le nom de la personne qui a fermé apparaissait) */
function FenetreReparateurs({ e, groupes, personnes, onToast, onClose }) {
  const actuels = (Array.isArray(e.reparateurs) && e.reparateurs.length ? e.reparateurs : Array.isArray(e.repare?.reparateurs) ? e.repare.reparateurs : []).map(nomSeul).filter(Boolean);
  const affectes = (Array.isArray(e.ot_intervenants) ? e.ot_intervenants : []).map(nomSeul).filter(Boolean);
  const [choix, setChoix] = useState(() => actuels.filter((n) => !(personnes?.exclus || []).map(nomSeul).includes(n)));
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const valider = async () => {
    setEnvoi(true);
    try {
      const r = await appeler("corrigerReparateurs", { entreeId: e.id, reparateurs: choix, motif });
      onToast(`✅ Réparée par ${r.reparateurs.join(", ")} : corrigé.`);
      onClose();
    } catch (er) { onToast("❌ " + messageErreur(er), "err"); setEnvoi(false); }
  };
  return (
    <Fenetre z="z-[70]" titre="Corriger qui a réparé" Icone={Wrench} sous={e.ticket_numero || e.ot_numero || "Panne fermée"} onClose={onClose}>
      <div className="space-y-3">
        <EnTetePanne e={e} />
        {e.closed_by && <p className="text-[12px] text-slate-600">Fermée par <b>{nomSeul(e.closed_by)}</b> : la personne qui ferme n'est pas forcément celle qui a réparé.</p>}
        <Champ label="Qui a réparé ?" requis Icone={Users} teinte="bleu">
          <ChoixMaintenanciers groupes={groupes} valeurs={choix} onChange={setChoix} deja={[...actuels, ...affectes]} personnes={personnes} />
        </Champ>
        <Champ label="Motif de la correction" requis Icone={Wrench} teinte="violet">
          <input value={motif} onChange={(ev) => setMotif(ev.target.value)} maxLength={200} className={classeChamp} placeholder="Ex. le superviseur avait fermé la panne à la place du mécanicien" />
        </Champ>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={onClose} className="py-3 rounded-xl bg-white border border-slate-200 font-bold text-sm text-slate-700">Annuler</button>
          <button onClick={valider} disabled={envoi || !choix.length || motif.trim().length < 4}
            className="py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 hover:from-ls-blue-800 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md inline-flex items-center justify-center gap-1.5">
            {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}Corriger
          </button>
        </div>
      </div>
    </Fenetre>
  );
}

const panneFermee = (e) => !!e && TYPES_REPARABLES.includes(e.type) && (e.statut === "termine" || !!e.closed_at) && !e.doublon_de;

/** Boutons « Affecter » et « Fermer la panne » d'une panne ouverte ; « Corriger qui a réparé » sur une panne fermée */
export function BoutonsPanne({ e, session, cfgOps, className = "" }) {
  if (!peutAffecterPanne(session, cfgOps || {})) return null;
  if (panneFermee(e)) return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      <button onClick={() => ouvrirActionPanne({ action: "reparateurs", id: e.id })}
        className="flex-1 min-w-[9rem] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-white border-2 border-ls-blue-200 text-ls-blue-800 text-sm font-black"><Wrench className="w-4 h-4" />Corriger qui a réparé</button>
    </div>
  );
  if (!panneOuverte(e)) return null;
  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      <button onClick={() => ouvrirActionPanne({ action: "affecter", id: e.id })}
        className="flex-1 min-w-[9rem] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-sm font-black shadow-sm"><Users className="w-4 h-4" />Attribuer à un maintenancier</button>
      <button onClick={() => ouvrirActionPanne({ action: "fermer", id: e.id })}
        className="flex-1 min-w-[9rem] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-sm font-black shadow-sm"><CheckCircle2 className="w-4 h-4" />Fermer la panne</button>
    </div>
  );
}

/** Hôte unique : écoute ouvrirActionPanne() et montre la fenêtre */
export function HoteActionsPanne({ entries = [], groupes = [], session, cfgOps, onToast, maintenanciers = [], exclus = [] }) {
  const personnes = useMemo(() => ({ maintenanciers, exclus }), [maintenanciers, exclus]);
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
        : demande.action === "reparateurs" ? (e && panneFermee(e) ? null : "Cette panne n'est pas fermée.")
          : e && !panneOuverte(e) ? "Cette panne est déjà fermée." : null;
  useEffect(() => { if (probleme) { onToast(probleme, "err"); setDemande(null); } }, [probleme, onToast]);
  if (!demande || probleme) return null;
  if (demande.action === "affecter" && e) return <FenetreAffecter e={e} groupes={groupes} personnes={personnes} onToast={onToast} onClose={fermer} onFait={demande.onFait} />;
  if (demande.action === "reparateurs" && e) return <FenetreReparateurs e={e} groupes={groupes} personnes={personnes} onToast={onToast} onClose={fermer} />;
  if (demande.action === "fermer") return <FenetreFermerPanne e={e} ligne={e ? null : demande.ligne} groupes={groupes} personnes={personnes} onToast={onToast} onClose={fermer} onFait={demande.onFait} />;
  return null;
}
