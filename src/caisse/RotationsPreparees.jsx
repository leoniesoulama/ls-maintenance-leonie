// =============================================================
// Rotations préparées à l'avance (Mme SOULAMA, 25/12/2026). Le superviseur prépare le transport d'une rotation (départ
// sur site, départ en repos) jusqu'à 14 jours avant le départ. Deux validations : chaque ligne (validation détaillée),
// puis l'ensemble (validation globale). La demande entre dans la Caisse la veille du départ (24 heures avant) et suit le
// circuit habituel ; aucun paiement n'est possible avant. Logique : functions/shared/caisse/rotations-preparees.js.
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { Bus, Plus, Check, X, RefreshCw, Loader2, CalendarDays, MapPin, CheckCircle2, Circle, ListChecks, Send, Ban, AlertTriangle, Pencil, Trash2, Clock, BellRing, BellOff } from "lucide-react";
import { EnTetePage, BoutonRetour } from "../habillage";
import { Carte, Champ, classeChamp, classeSaisie, Fenetre, TuileEtat } from "./ui";
import Select from "../Select";
import IconeWave from "../IconeWave";
import { commandeCaisse } from "./caisse-service";
import { messageErreur } from "../session";
import { confirmer, demanderTexte } from "../Dialogues";
import { formatF, derniersWaves, wavesAvecTelephones, cleWave, personnesTransport, waveValide } from "../../functions/shared/caisse/index.js";
import { SENS_TRAJET, sensDe } from "../../functions/shared/caisse/groupe.js";
import { STATUTS_ROTATION, controlerRotation, nettoyerRotation, lignesValidees, toutesValidees, total, dateEntreeCaisse, JOURS_AVANCE_MAX, lignesListeRotation } from "../../functions/shared/caisse/rotations-preparees.js";
import BoutonsExport from "../ExportRapport";

const fr = (iso) => (iso ? String(iso).split("-").reverse().join("/") : "");
const ligneVide = (trajet = "") => ({ nom: "", trajet, wave: "", montant: "" });
const ONGLETS = [
  { k: "a_valider", label: "À valider", Icone: ListChecks, couleur: "#ED7D31" },
  { k: "validee", label: "Validées", Icone: Clock, couleur: "#2F75B5" },
  { k: "en_caisse", label: "Dans la Caisse", Icone: CheckCircle2, couleur: "#00B050" },
  { k: "autres", label: "Annulées / à corriger", Icone: AlertTriangle, couleur: "#808080" },
];
const ongletDe = (r) => (["a_valider", "validee", "en_caisse"].includes(r.statut) ? r.statut : "autres");

export default function RotationsPreparees({ config, personnes = [], toutes = [], utilisateur, onRetour, onToast, onOuvrirDemande }) {
  const [res, setRes] = useState(null);
  const [onglet, setOnglet] = useState("a_valider");
  const [edition, setEdition] = useState(null); // { id?, r }
  const [ouverte, setOuverte] = useState(null);
  const charger = () => commandeCaisse("listerRotationsPreparees", {}).then(setRes).catch((e) => setRes({ rotations: [], erreur: messageErreur(e) }));
  useEffect(() => { charger(); }, []);
  const rotations = res?.rotations || [];
  const compte = (k) => rotations.filter((r) => ongletDe(r) === k);
  const liste = compte(onglet);
  const actuelle = ouverte ? rotations.find((r) => r.id === ouverte) : null;

  if (edition) {
    return <Formulaire config={config} personnes={personnes} toutes={toutes} edition={edition} aujourdhui={res?.aujourdhui} max={res?.max}
      onAnnuler={() => setEdition(null)} onToast={onToast} onEnregistree={(id) => { setEdition(null); setOuverte(id); setOnglet("a_valider"); charger(); }} />;
  }
  if (actuelle) {
    return <Fiche r={actuelle} utilisateur={utilisateur} onRetour={() => setOuverte(null)} onToast={onToast} onRecharger={charger}
      onModifier={() => setEdition({ id: actuelle.id, r: actuelle })} onOuvrirDemande={onOuvrirDemande} />;
  }
  return (
    <div className="space-y-4">
      <BoutonRetour onClick={onRetour}>Demandes</BoutonRetour>
      <EnTetePage Icone={Bus} titre="Rotations à l'avance" sousTitre={`Préparez le transport d'une rotation jusqu'à ${JOURS_AVANCE_MAX} jours avant le départ. Vous validez chaque ligne, puis l'ensemble. La demande entre dans la Caisse la veille du départ.`}
        action={<button onClick={() => setEdition({ r: { sens: "remontee", site: "", dateDepart: "", compagnie: "", obs: "", lignes: [ligneVide()] } })}
          className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-bold text-sm flex items-center gap-2"><Plus className="w-4 h-4" /> Préparer une rotation</button>} />
      <div className="rounded-2xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900 space-y-1">
        <div><b>1.</b> Préparez la rotation : type, site, date du départ, une ligne par personne.</div>
        <div><b>2.</b> Validation détaillée : vérifiez et validez chaque ligne, une à une.</div>
        <div><b>3.</b> Validation globale : confirmez l'ensemble de la rotation.</div>
        <div><b>4.</b> La veille du départ (24 heures avant), la demande entre dans la Caisse et suit le circuit habituel. Aucun paiement avant.</div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {ONGLETS.map((o) => <TuileEtat key={o.k} Icone={o.Icone} label={o.label} nombre={compte(o.k).length} montant={formatF(compte(o.k).reduce((s, r) => s + total(r), 0))} couleur={o.couleur} choisie={onglet === o.k} onClick={() => setOnglet(o.k)} />)}
      </div>
      <div className="flex justify-end"><button onClick={() => { setRes(null); charger(); }} className="text-xs font-bold text-ls-blue-700 flex items-center gap-1"><RefreshCw className="w-3.5 h-3.5" /> Actualiser</button></div>
      {!res && <div className="flex items-center justify-center gap-2 text-sm text-slate-500 py-6"><Loader2 className="w-4 h-4 animate-spin" /> Chargement…</div>}
      {res?.erreur && <div className="rounded-xl border-2 border-red-300 bg-red-50 p-3 text-sm text-red-800">{res.erreur}</div>}
      {res && !liste.length && (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 p-6 text-center text-sm text-slate-500 flex flex-col items-center gap-2"><Bus className="w-6 h-6 text-slate-400" /> Aucune rotation ici.</div>
      )}
      {liste.map((r) => <CarteRotation key={r.id} r={r} onClick={() => setOuverte(r.id)} />)}
    </div>
  );
}

function PastilleStatut({ r }) {
  const s = STATUTS_ROTATION[r.statut] || { libelle: r.statut, couleur: "#808080" };
  return <span className="px-2 py-0.5 rounded-full text-[11px] font-black text-white whitespace-nowrap" style={{ backgroundColor: s.couleur }}>{s.libelle}</span>;
}

function CarteRotation({ r, onClick }) {
  const s = STATUTS_ROTATION[r.statut] || { couleur: "#808080" };
  return (
    <button onClick={onClick} className="w-full text-left rounded-2xl border border-slate-200 border-l-4 bg-white shadow-sm p-3 space-y-2 hover:shadow-md" style={{ borderLeftColor: s.couleur }}>
      <div className="flex items-start gap-2">
        <span className="w-10 h-10 rounded-xl bg-ls-blue-50 text-ls-blue-700 grid place-items-center shrink-0"><Bus className="w-5 h-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="font-black text-sm text-[#0B1E45] mot-entier">{sensDe(r.sens)?.court || "Transport"} — {fr(r.dateDepart)}</div>
          <div className="text-xs text-slate-500 mot-entier">{r.site} · {r.lignes?.length || 0} personne(s) · préparée par {r.par?.nom}</div>
        </div>
        <span className="font-chiffres font-black text-sm text-[#0B1E45] whitespace-nowrap">{formatF(total(r))}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <PastilleStatut r={r} />
        {r.statut === "a_valider" && <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">Lignes validées : {lignesValidees(r)} sur {r.lignes?.length || 0}</span>}
        {r.statut === "validee" && <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[11px] font-bold">Entre dans la Caisse le {fr(r.entree || dateEntreeCaisse(r.dateDepart))}</span>}
        {r.demande?.num && <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">{r.demande.num}</span>}
      </div>
      {r.erreur?.message && r.statut === "erreur" && <div className="text-xs text-red-700">{r.erreur.message}</div>}
    </button>
  );
}

function Fiche({ r, utilisateur, onRetour, onToast, onRecharger, onModifier, onOuvrirDemande }) {
  const [enCours, setEnCours] = useState("");
  const moi = utilisateur?.support || utilisateur?.roles?.includes("DG") || r.par?.uid === utilisateur?.uid;
  const aValider = r.statut === "a_valider";
  const agir = async (cle, type, data, message) => {
    setEnCours(cle);
    try { const x = await commandeCaisse(type, { id: r.id, ...data }); if (message) onToast(typeof message === "function" ? message(x) : message); await onRecharger(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
    setEnCours("");
  };
  const globale = async () => {
    if (!(await confirmer(`Valider l'ensemble de la rotation du ${fr(r.dateDepart)} : ${r.lignes.length} personne(s), ${formatF(total(r))} ? Elle entrera dans la Caisse le ${fr(dateEntreeCaisse(r.dateDepart))} (24 heures avant le départ).`, { titre: "Validation globale", ok: "Valider l'ensemble" }))) return;
    const prev = (x) => (x.prevenus || x.sansCompte?.length ? ` ${x.prevenus || 0} personne(s) prévenue(s) dans l'application${x.sansCompte?.length ? ` ; sans compte, à prévenir vous-même : ${x.sansCompte.join(", ")}` : ""}.` : "");
    agir("globale", "validerRotationGlobale", {}, (x) => (x.statut === "en_caisse" ? `✅ Rotation validée et entrée dans la Caisse : ${x.num}.${prev(x)}` : x.statut === "erreur" ? `❌ ${x.erreur}` : `✅ Rotation validée : elle entrera dans la Caisse le ${fr(x.entree)}.${prev(x)}`));
  };
  const annuler = async () => {
    const motif = await demanderTexte("Pourquoi annuler cette rotation ?", { titre: "Annuler la rotation", ok: "Annuler la rotation", min: 4 });
    if (motif) agir("annuler", "annulerRotationPreparee", { motif }, (x) => `Rotation annulée${x.prevenus ? ` : ${x.prevenus} personne(s) prévenue(s)` : ""}`);
  };
  return (
    <div className="space-y-4">
      <BoutonRetour onClick={onRetour}>Rotations à l'avance</BoutonRetour>
      <div className="rounded-3xl bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white p-4 shadow-lg space-y-2">
        <div className="flex items-center gap-3">
          <span className="w-12 h-12 rounded-2xl bg-white/15 grid place-items-center shrink-0"><Bus className="w-6 h-6" /></span>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-white/80">{sensDe(r.sens)?.libelle || "Transport"} · {r.site}</div>
            <div className="text-xl font-black">Départ le {fr(r.dateDepart)}</div>
            <div className="text-xs text-white/80">{r.lignes.length} personne(s) · préparée par {r.par?.nom}</div>
          </div>
          <span className="font-chiffres text-xl font-black whitespace-nowrap">{formatF(total(r))}</span>
        </div>
        <div className="flex flex-wrap gap-1.5"><PastilleStatut r={r} />
          {["a_valider", "validee"].includes(r.statut) && <span className="px-2 py-0.5 rounded-full bg-white/20 text-[11px] font-bold">Entrée dans la Caisse le {fr(dateEntreeCaisse(r.dateDepart))}</span>}
        </div>
      </div>

      {/* Les deux validations du superviseur */}
      <div className="grid grid-cols-2 gap-2">
        <Etape n="1" titre="Validation détaillée" fait={toutesValidees(r) || !aValider} sous={`${lignesValidees(r)} ligne(s) sur ${r.lignes.length}`} />
        <Etape n="2" titre="Validation globale" fait={!!r.validationGlobale} sous={r.validationGlobale ? `par ${r.validationGlobale.par?.nom}` : "après chaque ligne"} />
      </div>
      {r.statut === "erreur" && <div className="rounded-xl border-2 border-red-300 bg-red-50 p-3 text-sm text-red-800"><b>Refusée à l'entrée dans la Caisse :</b> {r.erreur?.message}. Corrigez la rotation (bouton « Modifier »), puis refaites les deux validations.</div>}
      {r.statut === "en_caisse" && r.demande?.id && (
        <button onClick={() => onOuvrirDemande(r.demande.id)} className="w-full px-4 py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2"><CheckCircle2 className="w-4 h-4" /> Ouvrir la demande {r.demande.num} dans la Caisse</button>
      )}

      <Carte titre={`Personnes (${r.lignes.length})`} Icone={ListChecks}>
        {aValider && moi && <p className="text-xs text-slate-500 mb-2">Vérifiez chaque ligne (nom, trajet, numéro Wave, montant), puis touchez « Valider cette ligne ».</p>}
        <div className="space-y-2">
          {r.lignes.map((l, i) => (
            <div key={i} className={`rounded-2xl border-2 p-3 ${l.validee ? "border-emerald-300 bg-emerald-50/50" : "border-slate-200 bg-white"}`}>
              <div className="flex items-start gap-2">
                <span className={`w-7 h-7 rounded-full grid place-items-center shrink-0 text-xs font-black ${l.validee ? "bg-emerald-500 text-white" : "bg-slate-100 text-slate-600"}`}>{l.validee ? <Check className="w-4 h-4" /> : i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm text-[#0B1E45] mot-entier">{l.nom}</div>
                  <div className="text-xs text-slate-500 mot-entier">{l.trajet}</div>
                  <div className="text-xs text-slate-600 flex items-center gap-1"><IconeWave className="w-3.5 h-3.5 text-sky-600" /> {String(l.wave).replace(/(\d{2})(?=\d)/g, "$1 ")}</div>
                  {l.validee && <div className="text-[11px] text-emerald-700">Validée par {l.validee.par?.nom}</div>}
                </div>
                <span className="font-chiffres font-black text-sm whitespace-nowrap">{formatF(l.montant)}</span>
              </div>
              {aValider && moi && (
                <button disabled={!!enCours} onClick={() => agir(`l${i}`, "validerLigneRotation", { index: i, ok: !l.validee })}
                  className={`mt-2 w-full px-3 py-2 rounded-xl text-sm font-bold flex items-center justify-center gap-2 ${l.validee ? "border border-slate-300 bg-white text-slate-600" : "bg-gradient-to-r from-emerald-600 to-emerald-500 text-white"}`}>
                  {enCours === `l${i}` ? <Loader2 className="w-4 h-4 animate-spin" /> : l.validee ? <X className="w-4 h-4" /> : <Check className="w-4 h-4" />}
                  {l.validee ? "Retirer la validation" : "Valider cette ligne"}
                </button>
              )}
            </div>
          ))}
        </div>
      </Carte>
      {r.obs && <Carte titre="Observations"><p className="text-sm text-slate-700">{r.obs}</p></Carte>}
      <Prevenus r={r} />
      <Carte titre="Envoyer la liste" Icone={Send}>
        <p className="text-xs text-slate-600 mb-2">Envoyez la liste tirée de l'application dans le groupe WhatsApp, au lieu de la taper. Elle ne montre ni numéro Wave ni montant.</p>
        <BoutonsExport compact nom={`Rotation_${r.dateDepart}_${r.site}`} lignes={() => lignesListeRotation(r)} rubrique="ROTATION DU PERSONNEL" auteur={r.par?.nom || ""} onToast={onToast} />
      </Carte>

      {moi && aValider && (
        <button disabled={!toutesValidees(r) || !!enCours} onClick={globale}
          className="w-full px-4 py-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black text-sm flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300">
          {enCours === "globale" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          {toutesValidees(r) ? "Validation globale de la rotation" : `Validation globale : validez d'abord chaque ligne (${lignesValidees(r)}/${r.lignes.length})`}
        </button>
      )}
      {moi && ["a_valider", "validee", "erreur"].includes(r.statut) && (
        <div className="grid grid-cols-2 gap-2">
          <button onClick={onModifier} className="px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 font-bold text-sm flex items-center justify-center gap-2"><Pencil className="w-4 h-4" /> Modifier</button>
          <button onClick={annuler} className="px-3 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white font-bold text-sm flex items-center justify-center gap-2"><Ban className="w-4 h-4" /> Annuler</button>
        </div>
      )}
      {(r.histo || []).length > 0 && (
        <Carte titre="Historique">
          <div className="space-y-1">{[...r.histo].reverse().map((h, i) => <div key={i} className="text-xs text-slate-600"><b>{new Date(h.at).toLocaleString("fr-FR", { timeZone: "Africa/Abidjan", dateStyle: "short", timeStyle: "short" })}</b> · {h.par?.nom} — {h.action}</div>)}</div>
        </Carte>
      )}
    </div>
  );
}

/** Personnes prévenues dans l'application à la validation globale (v641) */
function Prevenus({ r }) {
  const liste = r.prevenus || [];
  if (!liste.length) {
    return r.statut === "a_valider" ? <div className="rounded-2xl border-2 border-dashed border-slate-200 p-3 text-xs text-slate-500 flex items-center gap-2"><BellRing className="w-4 h-4 text-slate-400 shrink-0" /><span>À la validation globale, chaque personne recevra une notification : <b>« Votre transport est prévu, ne faites pas de demande »</b>.</span></div> : null;
  }
  const sans = liste.filter((p) => !p.ok);
  return (
    <Carte titre={`Personnes prévenues (${liste.length - sans.length} sur ${liste.length})`} Icone={BellRing}>
      <div className="space-y-1">
        {liste.map((p) => (
          <div key={p.cle} className="flex items-center gap-2 text-xs">
            {p.ok ? <BellRing className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> : <BellOff className="w-3.5 h-3.5 text-red-500 shrink-0" />}
            <span className="font-bold text-[#0B1E45] mot-entier">{p.nom}</span>
            <span className={p.ok ? "text-emerald-700" : "text-red-700"}>{p.ok ? `prévenu(e) le ${new Date(p.at).toLocaleDateString("fr-FR", { timeZone: "Africa/Abidjan" })}` : "pas de compte : à prévenir vous-même"}</span>
          </div>
        ))}
      </div>
    </Carte>
  );
}

function Etape({ n, titre, fait, sous }) {
  return (
    <div className={`rounded-2xl border-2 p-3 text-center ${fait ? "border-emerald-300 bg-emerald-50" : "border-amber-300 bg-amber-50"}`}>
      <div className={`mx-auto w-8 h-8 rounded-full grid place-items-center font-black text-sm ${fait ? "bg-emerald-500 text-white" : "bg-amber-400 text-white"}`}>{fait ? <Check className="w-4 h-4" /> : n}</div>
      <div className="text-xs font-black text-[#0B1E45] mt-1">{titre}</div>
      <div className="text-[11px] text-slate-600">{sous}</div>
    </div>
  );
}

function Formulaire({ config, personnes, toutes, edition, aujourdhui, max, onAnnuler, onToast, onEnregistree }) {
  const [r, setR] = useState(() => ({ ...edition.r, lignes: (edition.r.lignes || []).map((l) => ({ nom: l.nom || "", trajet: l.trajet || "", wave: l.wave || "", montant: l.montant ?? "" })) }));
  const [envoi, setEnvoi] = useState(false);
  const set = (k, v) => setR((x) => ({ ...x, [k]: v }));
  const majLigne = (i, c) => setR((x) => ({ ...x, lignes: x.lignes.map((l, j) => (j === i ? { ...l, ...c } : l)) }));
  const waves = useMemo(() => wavesAvecTelephones(derniersWaves(toutes, personnes), personnes), [toutes, personnes]);
  const triees = useMemo(() => personnesTransport(personnes), [personnes]);
  const demain = aujourdhui ? new Date(Date.parse(`${aujourdhui}T00:00:00Z`) + 864e5).toISOString().slice(0, 10) : "";
  const pb = controlerRotation(nettoyerRotation(r), aujourdhui || new Date().toISOString().slice(0, 10));
  const choisirNom = (i, nom) => { const connu = waves.get(cleWave(nom)); majLigne(i, { nom, ...(connu ? { wave: connu } : {}) }); };
  const enregistrer = async () => {
    if (pb.length) { onToast("❌ " + pb[0], "err"); return; }
    setEnvoi(true);
    try { const x = await commandeCaisse("enregistrerRotationPreparee", { id: edition.id || "", r: nettoyerRotation(r) }); onToast("✅ Rotation enregistrée : validez maintenant chaque ligne"); onEnregistree(x.id); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
    setEnvoi(false);
  };
  return (
    <div className="space-y-4">
      <BoutonRetour onClick={onAnnuler}>Rotations à l'avance</BoutonRetour>
      <EnTetePage Icone={Bus} titre={edition.id ? "Modifier la rotation" : "Préparer une rotation"} sousTitre={edition.id ? "Après une modification, les deux validations sont à refaire." : "Une ligne par personne. Vous validerez ensuite chaque ligne, puis l'ensemble."} />
      <Carte titre="La rotation" Icone={CalendarDays}>
        <div className="space-y-3">
          <Champ label="Type de demande de transport" requis>
            <div className="grid grid-cols-3 gap-2">
              {SENS_TRAJET.map((s) => (
                <button key={s.k} type="button" onClick={() => set("sens", s.k)}
                  className={`px-2 py-2.5 rounded-xl border-2 text-xs font-bold ${r.sens === s.k ? "border-ls-blue-500 bg-ls-blue-50 text-ls-blue-800" : "border-slate-200 bg-white text-slate-600"}`}>{s.libelle}</button>
              ))}
            </div>
          </Champ>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Champ label="Site" requis Icone={MapPin}>
              <Select value={r.site} onChange={(e) => set("site", e.target.value)} className={classeChamp} titre="Site">
                <option value="">Choisir le site</option>
                {(config.sites || []).map((s) => <option key={s} value={s}>{s}</option>)}
              </Select>
            </Champ>
            <Champ label={`Date du départ (demain au ${fr(max)})`} requis>
              <input type="date" min={demain} max={max} value={r.dateDepart} onChange={(e) => set("dateDepart", e.target.value)} className={classeChamp} />
            </Champ>
          </div>
          {r.dateDepart && <div className="text-xs text-sky-800 bg-sky-50 rounded-xl p-2">Entrée dans la Caisse le <b>{fr(dateEntreeCaisse(r.dateDepart))}</b> (24 heures avant le départ). Pas de paiement avant.</div>}
          <Champ label="Compagnie de transport (facultatif)">
            <input value={r.compagnie || ""} onChange={(e) => set("compagnie", e.target.value)} placeholder="ex. UTB, STIF…" className={classeChamp} />
          </Champ>
        </div>
      </Carte>
      <Carte titre={`Personnes (${r.lignes.length})`} Icone={ListChecks}>
        <div className="space-y-2">
          {r.lignes.map((l, i) => (
            <div key={i} className="rounded-2xl border-2 border-slate-200 p-3 space-y-2">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-full bg-ls-blue-50 text-ls-blue-700 grid place-items-center text-xs font-black shrink-0">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <Select value={l.nom} onChange={(e) => choisirNom(i, e.target.value)} className={classeChamp} recherche titre="Personne">
                    <option value="">Choisir la personne</option>
                    {triees.map((p) => <option key={p.nom} value={p.nom}>{p.nom}{p.poste ? ` — ${p.poste}` : ""}</option>)}
                  </Select>
                </div>
                <button type="button" onClick={() => setR((x) => ({ ...x, lignes: x.lignes.length > 1 ? x.lignes.filter((_, j) => j !== i) : [ligneVide()] }))} aria-label="Retirer" className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"><Trash2 className="w-4 h-4" /></button>
              </div>
              <input value={l.trajet} onChange={(e) => majLigne(i, { trajet: e.target.value })} placeholder="Trajet (ex. Abidjan → Tongon)" className={classeChamp} />
              <div className="grid grid-cols-2 gap-2">
                <input type="tel" inputMode="numeric" value={l.wave} onChange={(e) => majLigne(i, { wave: e.target.value })} placeholder="N° Wave (10 chiffres)" className={`${classeSaisie} w-full ${waveValide(l.wave) ? "" : "!border-red-400 !bg-red-50"}`} />
                <input type="number" inputMode="numeric" min="0" value={l.montant} onChange={(e) => majLigne(i, { montant: e.target.value })} placeholder="Montant (F)" className={`${classeSaisie} w-full ${Number(l.montant) > 0 ? "" : "!border-red-400 !bg-red-50"}`} />
              </div>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => setR((x) => ({ ...x, lignes: [...x.lignes, ligneVide(x.lignes[x.lignes.length - 1]?.trajet || "")] }))}
          className="mt-2 w-full flex items-center justify-center gap-1 px-3 py-2.5 rounded-xl border-2 border-dashed border-ls-blue-200 bg-ls-blue-50/50 text-ls-blue-700 font-bold text-sm"><Plus className="w-4 h-4" /> Ajouter une personne</button>
        <div className="mt-3 flex items-center justify-between rounded-2xl px-4 py-3 bg-gradient-to-r from-ls-orange-600 to-ls-orange-400 text-white font-black">
          <span>Total</span><span className="font-chiffres">{formatF(total(nettoyerRotation(r)))}</span>
        </div>
      </Carte>
      <Champ label="Observations (facultatif)">
        <textarea value={r.obs || ""} onChange={(e) => set("obs", e.target.value)} rows={2} className={classeChamp} />
      </Champ>
      {pb.length > 0 && <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 space-y-0.5">{pb.slice(0, 6).map((m, i) => <div key={i}>• {m}</div>)}</div>}
      <button disabled={envoi || pb.length > 0} onClick={enregistrer}
        className="w-full px-4 py-3 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black text-sm flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300">
        {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Enregistrer la rotation
      </button>
    </div>
  );
}
