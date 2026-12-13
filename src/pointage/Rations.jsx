// =============================================================
// Rations du Pointage (cahier V1.1, §15 à §17) : calcul d'un site sur une période, exceptions « sans camion », envoi du lot en Caisse.
// Logique : functions/shared/rations/index.js ; commandes : functions/rations.js. L'argent reste à la Caisse.
// =============================================================
import { useVuePersistante } from "../vuePersistante";
import Select from "../Select";
import React, { useEffect, useState } from "react";
import { Calculator, Loader2, Send, Check, X, FilePlus2, Layers } from "lucide-react";
import { messageErreur } from "../session";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import { commandePointage } from "./pointage-service";
import Tableau from "../Tableau";
import RemiseRations from "./RemiseRations";
import Bareme from "./Bareme";
import { suivreAttente } from "./attente-service";
import { ETATS_EXCEPTION, baremeDu } from "../../functions/shared/rations/index.js";
import { estMobileMoney } from "../../functions/shared/caisse/index.js";

const jourFr = (d) => String(d || "").split("-").reverse().join("/");
const f = (n) => `${Number(n || 0).toLocaleString("fr-FR")} F`;
const LIBELLES = { justifier: "Justifier", transmettre: "Transmettre à la Direction", valider: "Valider", refuser: "Refuser" };

function Lignes({ titre, lignes, montant, baremes, onAction }) {
  if (!lignes.length) return null;
  const colonnes = [
    { titre: "Date", rendu: (l) => jourFr(l.date) }, { titre: "Nom", rendu: (l) => l.nom }, { titre: "Camion", rendu: (l) => l.engin },
    { titre: montant ? "Montant" : "Raison", rendu: (l) => (montant ? f(l.montant) : l.raison) },
  ];
  return (
    <Carte titre={`${titre} (${lignes.length})`}>
      <Tableau colonnes={colonnes} lignes={lignes} cle={(l) => l.id} />
      {lignes.filter((l) => l.exception || l.actions?.length).map((l) => (
        <div key={l.id} className="py-2 border-t border-slate-100">
          <div className="text-sm font-bold">{l.nom} · {jourFr(l.date)}</div>
          {l.exception && <div className="text-xs text-slate-600">{ETATS_EXCEPTION[l.exception.etat]} : {l.exception.motif}</div>}
          <div className="flex flex-wrap gap-2 mt-1">
            {(l.actions || []).map((a) => <button key={a} onClick={() => onAction(l, a)} className="px-3 py-1.5 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-xs font-bold shadow-sm">{a === "valider" ? `Valider (${f(baremeDu(l.date, baremes)?.reduit)})` : LIBELLES[a]}</button>)}
          </div>
        </div>
      ))}
    </Carte>
  );
}

/**
 * Rations du jour par oui / non (réorganisation du 12/12/2026) : seules les personnes pointées et confirmées sur le site
 * sont proposées ; le superviseur répond « Oui » ou « Non » (ex. nourri par le client) ; seules les « Oui » partent en Caisse.
 */
function ChoixOuiNon({ lignes, non, basculer, toutOui }) {
  if (!lignes.length) return null;
  return (
    <Carte titre={`Ration pour chaque personne ? (${lignes.length - non.size} oui sur ${lignes.length})`}>
      <div className="flex justify-end -mt-1 mb-1">
        <button onClick={toutOui} className="text-xs font-bold text-ls-blue-700">Tout « Oui »</button>
      </div>
      <ul className="divide-y divide-slate-100">
        {lignes.map((l) => {
          const oui = !non.has(String(l.id));
          return (
            <li key={l.id} className="py-2 flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-bold mot-entier">{l.nom}</div>
                <div className="text-xs text-slate-500">{jourFr(l.date)}{l.poste ? ` · ${l.poste}` : ""}{l.engin ? ` · ${l.engin}` : ""}</div>
              </div>
              <span className={`text-sm font-black font-chiffres tabular-nums ${oui ? "text-slate-800" : "text-slate-300 line-through"}`}>{f(l.montant)}</span>
              <div className="grid grid-cols-2 gap-1 bg-slate-100 rounded-full p-1 shrink-0" role="group" aria-label={`Ration pour ${l.nom}`}>
                <button onClick={() => basculer(l.id, true)} aria-pressed={oui} className={`px-3 py-1.5 rounded-full text-xs font-black flex items-center gap-1 ${oui ? "bg-gradient-to-r from-emerald-600 to-emerald-500 text-white shadow" : "text-slate-500"}`}><Check className="w-3.5 h-3.5" />Oui</button>
                <button onClick={() => basculer(l.id, false)} aria-pressed={!oui} className={`px-3 py-1.5 rounded-full text-xs font-black flex items-center gap-1 ${!oui ? "bg-gradient-to-r from-red-600 to-red-500 text-white shadow" : "text-slate-500"}`}><X className="w-3.5 h-3.5" />Non</button>
              </div>
            </li>
          );
        })}
      </ul>
    </Carte>
  );
}

export default function Rations({ session, sites, sitesPilotes, preset = null, onToast }) {
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const [site, setSite] = useState(sitesPilotes?.[0] || "");
  const [du, setDu] = useState(aujourdhui);
  const [au, setAu] = useState(aujourdhui);
  const [r, setR] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const [mode, setMode] = useState("");
  const [wave, setWave] = useState("");
  const [fenetre, setFenetre] = useState(null);
  const [motif, setMotif] = useState("");
  const [non, setNon] = useState(() => new Set());
  const basculer = (id, oui) => setNon((x) => { const y = new Set(x); if (oui) y.delete(String(id)); else y.add(String(id)); return y; });
  const [onglet, setOnglet] = useVuePersistante("pointage-rations", "calcul");
  const [attente, setAttente] = useState([]);
  useEffect(() => suivreAttente(session.uid, setAttente), [session.uid]);
  const enAttente = attente.filter((e) => e.remise).length;

  // Regroupement (13/12/2026) : « » = nouvelle demande, sinon l'identifiant de la demande du site à compléter
  const [cible, setCible] = useState("");
  const calculer = async (p = { site, du, au }) => {
    setEnCours(true);
    try { const x = await commandePointage("apercuRations", p); setR(x); setNon(new Set()); setCible(x?.regroupables?.[0]?.id || ""); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnCours(false); }
  };
  // Venu de « J'ai terminé le pointage » : site et jour pointés, calcul lancé tout de suite
  useEffect(() => {
    if (!preset?.n || !preset.site) return;
    setOnglet("calcul"); setSite(preset.site); setDu(preset.date); setAu(preset.date);
    calculer({ site: preset.site, du: preset.date, au: preset.date });
  }, [preset?.n]);
  const agir = async (l, action, m = "") => {
    try { await commandePointage("exceptionRation", { id: l.id, action, motif: m }); setFenetre(null); setMotif(""); onToast("Exception enregistrée"); await calculer(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
  };
  const envoyer = async () => {
    setEnCours(true);
    try {
      const x = await commandePointage("soumettreLotRations", { site, du, au, exclus: [...non], ...(cible ? { ajouterA: cible } : { mode: mode || r?.modes?.[0] || "", wave }) });
      onToast(x.regroupe ? `✅ ${x.ajoutees} ration(s) ajoutée(s) à la demande ${x.num} : ${x.lignes} rations, ${f(x.total)}` : `✅ Demande envoyée en Caisse : ${x.num}, ${f(x.total)}`);
      const y = await commandePointage("apercuRations", { site, du, au }); setR(y); setNon(new Set()); setCible(y?.regroupables?.[0]?.id || "");
    } catch (e) { onToast("❌ " + messageErreur(e), "err"); } finally { setEnCours(false); }
  };
  const avecMotif = (l, a) => (["justifier", "refuser"].includes(a) ? setFenetre({ l, a }) : agir(l, a));

  const onglets = (
    <div className="grid grid-cols-3 gap-1 bg-white border border-slate-200 shadow-sm p-1 rounded-full">
      {[["calcul", "Calcul"], ["remise", `Remise sur site${enAttente ? ` (${enAttente} à envoyer)` : ""}`], ["bareme", "Barème"]].map(([k, l]) => (
        <button key={k} onClick={() => setOnglet(k)} className={`py-2 rounded-full text-sm font-bold transition ${onglet === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-slate-600"}`}>{l}</button>
      ))}
    </div>
  );
  if (onglet === "bareme") return <div className="space-y-4">{onglets}<Bareme onToast={onToast} /></div>;
  if (onglet === "remise") return <div className="space-y-4">{onglets}<RemiseRations session={session} enLigne sites={sites} sitesPilotes={sitesPilotes} onToast={onToast} /></div>;

  return (
    <div className="space-y-4">
      {onglets}
      <Carte titre="Calcul des rations">
        <Champ label="Site" requis>
          <Select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp}>
            <option value="">Choisir…</option>
            {sites.map((s) => <option key={s}>{s}</option>)}
          </Select>
        </Champ>
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Du"><input type="date" value={du} onChange={(e) => setDu(e.target.value)} className={classeChamp} /></Champ>
          <Champ label="Au"><input type="date" value={au} onChange={(e) => setAu(e.target.value)} className={classeChamp} /></Champ>
        </div>
        <button onClick={() => calculer()} disabled={!site || enCours} className="w-full flex items-center justify-center gap-2 py-3 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
          {enCours ? <Loader2 className="w-5 h-5 animate-spin" /> : <Calculator className="w-5 h-5" />} Calculer
        </button>
      </Carte>
      {r && (() => {
        const gardees = r.droits.filter((l) => !non.has(String(l.id)));
        const totalOui = gardees.reduce((t, l) => t + (Number(l.montant) || 0), 0);
        return (
        <>
          <div className="rounded-2xl bg-gradient-to-r from-ls-blue-800 to-ls-blue-600 text-white shadow-md px-4 py-3 flex items-center justify-between gap-2">
            <span className="text-sm text-white/90"><b className="text-white">{gardees.length}</b> ration{gardees.length > 1 ? "s" : ""} à demander sur {r.droits.length} pointée{r.droits.length > 1 ? "s" : ""} et confirmée{r.droits.length > 1 ? "s" : ""}</span>
            <b className="text-xl font-black whitespace-nowrap font-chiffres tabular-nums">{f(totalOui)}</b>
          </div>
          <ChoixOuiNon lignes={r.droits} non={non} basculer={basculer} toutOui={() => setNon(new Set())} />
          {r.droits.some((l) => l.exception || l.actions?.length) && <Lignes titre="Exceptions à traiter" lignes={r.droits.filter((l) => l.exception || l.actions?.length)} montant baremes={r.baremes} onAction={avecMotif} />}
          <p className="text-xs text-slate-600 px-1">Seules les personnes <b>pointées et confirmées</b> sur le site ont droit à une ration. Celles qui ne sont pas encore pointées sont listées dessous : pointez-les d'abord (le transport reste possible sans pointage).</p>
          <Lignes titre="Pas encore pointées ou confirmées (pas de ration)" lignes={r.aConfirmer} baremes={r.baremes} onAction={avecMotif} />
          <Lignes titre="Sans droit" lignes={r.sansDroit} baremes={r.baremes} onAction={avecMotif} />
          <Lignes titre="Déjà dans un lot" lignes={r.dejaEngages} montant baremes={r.baremes} onAction={avecMotif} />
          {r.peutEnvoyer && gardees.length > 0 && (
            <Carte titre="Envoyer en Caisse">
              {(r.regroupables || []).length > 0 && (
                <div className="space-y-1.5">
                  <span className="block text-xs font-bold text-[#0B1E45]">Nouvelle demande, ou ajout à une demande de {site} pas encore validée</span>
                  <div className="space-y-1.5" role="radiogroup" aria-label="Où envoyer les rations">
                    {[{ id: "", titre: "Nouvelle demande", detail: "Une demande séparée, à votre nom", Icone: FilePlus2 },
                      ...r.regroupables.map((d) => ({ id: d.id, titre: `Ajouter à la demande ${d.num}`, detail: `${d.nb} ration(s), ${f(d.total)} · fonds remis à ${d.benef || d.demandeur}${d.demandeur && d.demandeur !== d.benef ? ` (demandée par ${d.demandeur})` : ""}`, Icone: Layers }))].map((o) => {
                      const pris = cible === o.id;
                      return (
                        <button key={o.id || "nouvelle"} type="button" role="radio" aria-checked={pris} onClick={() => setCible(o.id)}
                          className={`w-full text-left px-3 py-2.5 rounded-2xl border-2 flex items-center gap-3 transition ${pris ? "border-ls-orange-500 bg-ls-orange-50 shadow-sm" : "border-slate-200 bg-white"}`}>
                          <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${pris ? "bg-gradient-to-br from-ls-orange-500 to-ls-orange-600 text-white" : "bg-slate-100 text-slate-500"}`}><o.Icone className="w-4 h-4" /></span>
                          <span className="min-w-0 flex-1"><span className="block text-sm font-black text-slate-900">{o.titre}</span><span className="block text-xs text-slate-500 mot-entier">{o.detail}</span></span>
                          {pris && <Check className="w-5 h-5 text-ls-orange-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-slate-500">Possible seulement tant que la demande n'a reçu aucune validation. Après une validation, faites une nouvelle demande.</p>
                </div>
              )}
              {!cible && <>
              <Champ label="Mode de paiement" requis>
                {/* Rations : Wave seulement (décision de David du 10/11/2026) */}
                <Select value={mode || r.modes[0] || ""} onChange={(e) => setMode(e.target.value)} className={classeChamp}>
                  {r.modes.map((m) => <option key={m}>{m}</option>)}
                </Select>
              </Champ>
              {estMobileMoney(mode || r.modes[0] || "") && <Champ label="Numéro Wave du superviseur" requis><input value={wave} inputMode="numeric" onChange={(e) => setWave(e.target.value)} className={classeChamp} /></Champ>}
              <p className="text-xs text-slate-600">La demande de ration part à votre nom : validation N1 (M. TRAORE), RH (Mme SORO), RAF, puis Direction. Vous recevez les fonds et les remettez sur site.</p>
              </>}
              <button onClick={envoyer} disabled={(!cible && !(mode || r.modes[0])) || enCours} className="w-full flex items-center justify-center gap-2 py-3 rounded-full bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
                {enCours ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />} {cible ? `Ajouter à la demande ${r.regroupables.find((d) => d.id === cible)?.num || ""} : ${f(totalOui)}` : `Envoyer la demande à la Caisse : ${f(totalOui)}`}
              </button>
            </Carte>
          )}
        </>
        );
      })()}
      {fenetre && (
        <Fenetre titre={`${LIBELLES[fenetre.a]} — ${fenetre.l.nom}`} onClose={() => setFenetre(null)}>
          <Champ label="Motif" requis><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
          <button disabled={motif.trim().length < 4} onClick={() => agir(fenetre.l, fenetre.a, motif)} className="w-full py-3 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{LIBELLES[fenetre.a]}</button>
        </Fenetre>
      )}
    </div>
  );
}
