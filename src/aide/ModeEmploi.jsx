// =============================================================
// Mode d'emploi (demande de Mme SOULAMA du 16/12/2026). Écran plein : recherche (« posez votre question »), chapitres
// par module, questions avec une image par étape, nouveautés, questions les plus consultées. La Direction et le
// responsable des paramètres voient « À améliorer » : les recherches restées sans réponse et les réponses jugées pas
// utiles ; ils écrivent la réponse, qui s'ajoute tout de suite au mode d'emploi de tout le monde.
// =============================================================
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Search, X, ChevronRight, ThumbsUp, ThumbsDown, Sparkles, BookOpen, HelpCircle, Compass, CalendarCheck, Truck, Wallet,
  Wrench, MapPin, Users, CalendarDays, HardHat, Send, Landmark, Settings, FolderOpen, ExternalLink, MessageCirclePlus,
  Flame, Lightbulb, PenLine, Trash2, Plus, Ban, Inbox,
} from "lucide-react";
import Illustration from "./Illustration";
import { contexteAide, noterAide } from "./store";
import { QUESTIONS, NOUVEAUTES } from "../../functions/shared/aide/contenu.js";
import {
  MODULES_AIDE, moduleAide, rechercherAide, questionsDuModule, chapitresVisibles, versQuestion, ECRANS_MODULES,
  nettoyerQuestionAjoutee, controlerQuestionAjoutee,
} from "../../functions/shared/aide/index.js";
import { appeler } from "../session";
import Select from "../Select";
import { Fenetre } from "../caisse/ui";
import { BoutonRetour, BoutonAccueilTexte } from "../habillage";
import { confirmer } from "../Dialogues";

const ICONES = { Compass, CalendarCheck, Truck, Wallet, Wrench, MapPin, Users, CalendarDays, HardHat, Send, Landmark, Settings, FolderOpen };
const IconeModule = ({ k, className = "w-5 h-5" }) => { const I = ICONES[moduleAide(k)?.icone] || BookOpen; return <I className={className} />; };
const dateFr = (j) => (j ? `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}` : "");

// Réponses de la Direction, gardées pendant la session
let cache = null;

export default function ModeEmploi({ onClose, chapitre: chapitreDepart = "", question: questionDepart = "", module: moduleDepart = "", q: qDepart = "" }) {
  const ctx = contexteAide();
  const modules = ctx.modules || [];
  const [donnees, setDonnees] = useState(cache);
  const [recharge, setRecharge] = useState(0);
  const [q, setQ] = useState(qDepart);
  const [chapitre, setChapitre] = useState(chapitreDepart);
  const [ouverte, setOuverte] = useState(questionDepart);
  const [onglet, setOnglet] = useState("chapitres");
  const [ecrire, setEcrire] = useState(null);
  const [toast, setToast] = useState("");
  const haut = useRef(null);

  useEffect(() => {
    let vivant = true;
    appeler("lireAide").then((r) => { cache = r; if (vivant) setDonnees(r); }).catch(() => { /* hors ligne : le contenu de base suffit */ });
    return () => { vivant = false; };
  }, [recharge]);
  useEffect(() => { haut.current?.scrollTo?.(0, 0); }, [chapitre, ouverte, onglet]);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(""), 3500); return () => clearTimeout(t); }, [toast]);

  const ajoutees = useMemo(() => (donnees?.questions || []).map(versQuestion), [donnees]);
  const toutes = useMemo(() => [...QUESTIONS, ...ajoutees], [ajoutees]);
  const parId = useMemo(() => new Map(toutes.map((x) => [x.id, x])), [toutes]);
  const resultats = useMemo(() => rechercherAide(q, toutes, { modules, module: moduleDepart }), [q, toutes, modules, moduleDepart]);
  const chapitres = chapitresVisibles(modules, !!donnees?.gestion);

  // Journal : recherche notée quand on arrête de taper (sans nom)
  useEffect(() => {
    if (q.trim().length < 3) return undefined;
    const t = setTimeout(() => noterAide({ sorte: "recherche", texte: q, nb: resultats.length, module: moduleDepart }), 1800);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const ouvrirQuestion = (id) => { setOuverte(id); noterAide({ sorte: "consultee", question: id }); };
  useEffect(() => { if (questionDepart) noterAide({ sorte: "consultee", question: questionDepart }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const qOuverte = ouverte ? parId.get(ouverte) : null;

  const poser = () => {
    noterAide({ sorte: "question", texte: q, module: moduleDepart });
    setToast("Merci ! Votre question est transmise : la réponse sera ajoutée au mode d'emploi.");
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-50 flex flex-col" role="dialog" aria-label="Mode d'emploi">
      <header className="relative overflow-clip bg-gradient-to-br from-[#0B1E45] via-ls-blue-900 to-ls-blue-800 text-white rounded-b-[1.75rem] shadow-lg shrink-0">
        <div className="max-w-3xl mx-auto px-4 pt-3 pb-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center shrink-0"><BookOpen className="w-5 h-5" /></span>
              <div className="min-w-0">
                <div className="font-black text-lg leading-tight">Mode d'emploi</div>
                <div className="text-[11px] text-white/75 leading-tight">Toutes les questions sur l'application, avec des images</div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <BoutonAccueilTexte avant={onClose} />
              <button onClick={onClose} className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0" aria-label="Fermer"><X className="w-5 h-5" /></button>
            </div>
          </div>
          <div className="relative">
            <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input value={q} onChange={(e) => { setQ(e.target.value); setOuverte(""); }} placeholder="Posez votre question…"
              className="w-full pl-11 pr-10 py-3 rounded-2xl bg-white text-slate-900 text-[15px] placeholder:text-slate-400 shadow-inner focus:outline-none focus:ring-4 focus:ring-ls-orange-400/40" />
            {q && <button onClick={() => setQ("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" aria-label="Effacer"><X className="w-4 h-4" /></button>}
          </div>
        </div>
        <span aria-hidden className="pointer-events-none absolute -bottom-4 -right-6 w-1/2 h-8 rounded-[100%] border-t-[3px] border-ls-orange-500 -rotate-[4deg]" />
      </header>

      <main ref={haut} className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto p-4 space-y-4 pb-16">
          {qOuverte ? (
            <VueQuestion x={qOuverte} parId={parId} toutes={toutes} modules={modules} onRetour={() => setOuverte("")} onOuvrir={ouvrirQuestion} onClose={onClose}
              gestion={!!donnees?.gestion} onModifier={qOuverte.ajoutee ? () => setEcrire({ doc: (donnees?.questions || []).find((d) => `ajout-${d.id}` === qOuverte.id) }) : null} />
          ) : q.trim().length >= 2 ? (
            <Resultats q={q} resultats={resultats} onOuvrir={ouvrirQuestion} onPoser={poser} />
          ) : chapitre ? (
            <Chapitre k={chapitre} questions={questionsDuModule(toutes, chapitre)} onRetour={() => setChapitre("")} onOuvrir={ouvrirQuestion} />
          ) : (<>
            <div className="grid grid-cols-3 gap-2">
              {[["chapitres", "Chapitres", BookOpen], ["nouveautes", "Nouveautés", Sparkles], ...(donnees?.gestion ? [["ameliorer", "À améliorer", Lightbulb]] : [])].map(([id, lib, I]) => (
                <button key={id} onClick={() => setOnglet(id)}
                  className={`flex flex-col items-center justify-center gap-1 py-2.5 rounded-2xl border text-[12px] font-black ${onglet === id ? "bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white border-transparent shadow" : "bg-white text-[#0B1E45] border-slate-200"}`}>
                  <I className="w-5 h-5" />{lib}
                  {id === "ameliorer" && donnees?.sansReponse?.length > 0 && <span className="text-[10px] font-black px-1.5 rounded-full bg-ls-orange-500 text-white">{donnees.sansReponse.length}</span>}
                </button>
              ))}
            </div>
            {onglet === "chapitres" && <Chapitres chapitres={chapitres} toutes={toutes} populaires={(donnees?.populaires || []).map((p) => parId.get(p.question)).filter(Boolean)}
              onChapitre={setChapitre} onOuvrir={ouvrirQuestion} />}
            {onglet === "nouveautes" && <Nouveautes onOuvrir={ouvrirQuestion} ajoutees={ajoutees} />}
            {onglet === "ameliorer" && donnees?.gestion && <Ameliorer donnees={donnees} parId={parId} onEcrire={(x) => setEcrire(x)} onOuvrir={ouvrirQuestion}
              onIgnorer={async (texte) => { try { await appeler("ignorerRechercheAide", { texte }); setRecharge((n) => n + 1); } catch (e) { setToast(e.message); } }} />}
          </>)}
        </div>
      </main>
      {ecrire && <FenetreEcrire depart={ecrire} onClose={() => setEcrire(null)} onFini={(msg) => { setEcrire(null); setToast(msg); setRecharge((n) => n + 1); }} />}
      {toast && <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[80] max-w-sm w-[92%] rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-sm font-bold px-4 py-3 shadow-xl text-center">{toast}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- Accueil du mode d'emploi
function Chapitres({ chapitres, toutes, populaires, onChapitre, onOuvrir }) {
  return (<>
    {populaires.length > 0 && (
      <section className="space-y-2">
        <h2 className="text-[15px] font-black text-[#0B1E45] flex items-center gap-2"><Flame className="w-5 h-5 text-ls-orange-500" /> Les plus consultées</h2>
        <div className="space-y-2">{populaires.slice(0, 5).map((x) => <LigneQuestion key={x.id} x={x} onClick={() => onOuvrir(x.id)} />)}</div>
      </section>
    )}
    <section className="space-y-2">
      <h2 className="text-[15px] font-black text-[#0B1E45] flex items-center gap-2"><BookOpen className="w-5 h-5 text-ls-blue-600" /> Chapitres</h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 auto-rows-fr">
        {chapitres.map((m) => {
          const n = toutes.filter((x) => x.module === m.k).length;
          return (
            <button key={m.k} onClick={() => onChapitre(m.k)} className="text-left rounded-3xl bg-white border border-slate-200 shadow-sm hover:shadow-md p-3 flex flex-col gap-2 h-full">
              <span className="w-11 h-11 rounded-2xl text-white flex items-center justify-center shadow" style={{ background: `linear-gradient(135deg, ${m.couleur}, ${m.couleur}cc)` }}>
                <IconeModule k={m.k} className="w-6 h-6" />
              </span>
              <span className="font-black text-[14px] text-[#0B1E45] leading-tight">{m.titre}</span>
              <span className="text-[11.5px] text-slate-500 leading-snug flex-1">{m.sous}</span>
              <span className="text-[11px] font-black text-ls-blue-700">{n} question{n > 1 ? "s" : ""}</span>
            </button>
          );
        })}
      </div>
    </section>
  </>);
}

function LigneQuestion({ x, onClick, extrait = "" }) {
  const m = moduleAide(x.module);
  return (
    <button onClick={onClick} className="w-full text-left rounded-2xl bg-white border border-slate-200 shadow-sm hover:shadow-md px-3 py-2.5 flex items-center gap-3">
      <span className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white" style={{ background: m?.couleur || "#2E78D0" }}><IconeModule k={x.module} className="w-[18px] h-[18px]" /></span>
      <span className="flex-1 min-w-0">
        <span className="block text-[13.5px] font-bold text-[#0B1E45] leading-snug mot-entier">{x.q}</span>
        <span className="block text-[11px] text-slate-500 mot-entier">{m?.titre}{x.etapes?.length ? ` · ${x.etapes.length} étape${x.etapes.length > 1 ? "s" : ""}` : ""}{x.ajoutee ? " · réponse de la Direction" : ""}{extrait ? ` · ${extrait}` : ""}</span>
      </span>
      <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
    </button>
  );
}

function Resultats({ q, resultats, onOuvrir, onPoser }) {
  return (
    <section className="space-y-2">
      <h2 className="text-[13px] font-black text-slate-500">{resultats.length ? `${resultats.length} réponse${resultats.length > 1 ? "s" : ""} pour « ${q.trim()} »` : `Aucune réponse pour « ${q.trim()} »`}</h2>
      {resultats.map((x) => <LigneQuestion key={x.id} x={x} onClick={() => onOuvrir(x.id)} />)}
      <div className={`rounded-3xl p-4 space-y-2 ${resultats.length ? "bg-white border border-slate-200" : "bg-ls-orange-50 border border-ls-orange-200"}`}>
        <div className="flex items-start gap-2">
          <HelpCircle className="w-5 h-5 text-ls-orange-600 shrink-0 mt-0.5" />
          <p className="text-[13px] text-slate-700">{resultats.length ? "Ce n'est pas ce que vous cherchez ?" : "Votre question n'a pas encore de réponse dans le mode d'emploi."} Envoyez-la : la réponse sera ajoutée pour tout le monde.</p>
        </div>
        <button onClick={onPoser} className="w-full py-3 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black flex items-center justify-center gap-2">
          <MessageCirclePlus className="w-5 h-5" /> Poser ma question
        </button>
      </div>
    </section>
  );
}

function Chapitre({ k, questions, onRetour, onOuvrir }) {
  const m = moduleAide(k);
  return (
    <section className="space-y-3">
      <BoutonRetour onClick={onRetour}>Chapitres</BoutonRetour>
      <div className="rounded-3xl p-4 text-white flex items-center gap-3 shadow" style={{ background: `linear-gradient(135deg, ${m?.couleur || "#2E78D0"}, #0B1E45)` }}>
        <span className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0"><IconeModule k={k} className="w-7 h-7" /></span>
        <div className="min-w-0"><div className="font-black text-lg leading-tight">{m?.titre}</div><div className="text-[12px] text-white/80">{m?.sous}</div></div>
      </div>
      {questions.length ? questions.map((x) => <LigneQuestion key={x.id} x={x} onClick={() => onOuvrir(x.id)} />)
        : <p className="rounded-2xl border-2 border-dashed border-slate-300 p-5 text-center text-sm text-slate-500 flex flex-col items-center gap-2"><Inbox className="w-6 h-6" />Pas encore de question dans ce chapitre.</p>}
    </section>
  );
}

// ---------------------------------------------------------------- Une question
function VueQuestion({ x, parId, toutes, modules, onRetour, onOuvrir, onClose, gestion, onModifier }) {
  const m = moduleAide(x.module);
  const [avis, setAvis] = useState("");
  useEffect(() => setAvis(""), [x.id]);
  const ctx = contexteAide();
  const peutOuvrir = x.cible && ctx.ouvrir && (modules.includes(x.cible.module) || ctx.modules?.includes(x.cible.module));
  const liees = toutes.filter((y) => y.module === x.module && y.id !== x.id).slice(0, 4);
  const donnerAvis = (utile) => { setAvis(utile ? "oui" : "non"); noterAide({ sorte: utile ? "utile" : "pas_utile", question: x.id }); };
  return (
    <article className="space-y-4">
      <BoutonRetour onClick={onRetour}>Retour</BoutonRetour>
      <div className="rounded-3xl p-4 text-white shadow" style={{ background: `linear-gradient(135deg, ${m?.couleur || "#2E78D0"}, #0B1E45)` }}>
        <div className="flex items-center gap-2 text-[11px] font-black text-white/80"><IconeModule k={x.module} className="w-4 h-4" />{m?.titre}{x.ajoutee ? " · réponse de la Direction" : ""}</div>
        <h2 className="text-xl font-black leading-snug mt-1">{x.q}</h2>
        {x.etapes?.length > 1 && <div className="text-[12px] text-white/80 mt-1">{x.etapes.length} étapes</div>}
      </div>
      <ol className="space-y-4">
        {(x.etapes || []).map((e, i) => (
          <li key={i} className="rounded-3xl bg-white border border-slate-200 shadow-sm overflow-hidden">
            <div className="flex items-start gap-3 p-4">
              <span className="w-8 h-8 rounded-full bg-gradient-to-br from-ls-orange-500 to-ls-orange-600 text-white font-black flex items-center justify-center shrink-0 shadow">{i + 1}</span>
              <p className="text-[14.5px] text-slate-800 leading-relaxed pt-1">{e.t}</p>
            </div>
            {e.img && (
              <div className="bg-gradient-to-b from-slate-50 to-slate-100 border-t border-slate-100 px-6 py-4 flex justify-center">
                <div className="w-full max-w-[290px]"><Illustration img={e.img} n={x.etapes.length > 1 ? i + 1 : null} /></div>
              </div>
            )}
          </li>
        ))}
      </ol>
      {peutOuvrir && (
        <button onClick={() => { ctx.ouvrir(x.cible); onClose(); }}
          className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black flex items-center justify-center gap-2 shadow">
          <ExternalLink className="w-5 h-5" /> Ouvrir cet écran
        </button>
      )}
      {gestion && onModifier && (
        <button onClick={onModifier} className="w-full py-3 rounded-2xl bg-white border border-slate-200 text-[#0B1E45] font-black flex items-center justify-center gap-2"><PenLine className="w-5 h-5" /> Modifier cette réponse</button>
      )}
      <div className="rounded-3xl bg-white border border-slate-200 p-4 space-y-2 text-center">
        {avis ? <p className="text-sm font-bold text-emerald-700">Merci pour votre avis !{avis === "non" ? " La réponse sera améliorée." : ""}</p> : (<>
          <p className="text-[13.5px] font-black text-[#0B1E45]">Cette réponse vous a-t-elle aidé ?</p>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => donnerAvis(true)} className="py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black flex items-center justify-center gap-2"><ThumbsUp className="w-4 h-4" /> Oui</button>
            <button onClick={() => donnerAvis(false)} className="py-2.5 rounded-xl bg-white border-2 border-red-200 text-red-700 font-black flex items-center justify-center gap-2"><ThumbsDown className="w-4 h-4" /> Non</button>
          </div>
        </>)}
      </div>
      {liees.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-[14px] font-black text-[#0B1E45]">Autres questions : {m?.titre}</h3>
          {liees.map((y) => <LigneQuestion key={y.id} x={y} onClick={() => onOuvrir(y.id)} />)}
        </section>
      )}
    </article>
  );
}

// ---------------------------------------------------------------- Nouveautés
function Nouveautes({ onOuvrir, ajoutees }) {
  const recentes = [...ajoutees].filter((x) => x.maj).sort((a, b) => b.maj - a.maj).slice(0, 5);
  return (
    <section className="space-y-3">
      {recentes.length > 0 && (<>
        <h2 className="text-[15px] font-black text-[#0B1E45] flex items-center gap-2"><Plus className="w-5 h-5 text-emerald-600" /> Nouvelles réponses</h2>
        {recentes.map((x) => <LigneQuestion key={x.id} x={x} onClick={() => onOuvrir(x.id)} extrait={new Date(x.maj).toLocaleDateString("fr-FR")} />)}
      </>)}
      <h2 className="text-[15px] font-black text-[#0B1E45] flex items-center gap-2"><Sparkles className="w-5 h-5 text-ls-orange-500" /> Ce qui a changé dans l'application</h2>
      <ol className="relative border-l-2 border-ls-blue-100 ml-3 space-y-3">
        {NOUVEAUTES.map((n, i) => (
          <li key={i} className="ml-4">
            <span className="absolute -left-[9px] w-4 h-4 rounded-full bg-ls-orange-500 border-2 border-white" />
            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-3 space-y-1">
              <div className="text-[11px] font-black text-slate-500">{dateFr(n.date)} · version {n.version}</div>
              <div className="text-[14px] font-black text-[#0B1E45]">{n.titre}</div>
              <p className="text-[13px] text-slate-700 leading-relaxed">{n.texte}</p>
              {n.question && <button onClick={() => onOuvrir(n.question)} className="text-[12.5px] font-black text-ls-blue-700 inline-flex items-center gap-1">Voir comment faire <ChevronRight className="w-4 h-4" /></button>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ---------------------------------------------------------------- À améliorer (Direction, responsable des paramètres)
function Ameliorer({ donnees, parId, onEcrire, onIgnorer, onOuvrir }) {
  const sans = donnees.sansReponse || [];
  const pas = (donnees.pasUtiles || []).filter((p) => parId.get(p.question));
  const ecrites = donnees.questions || [];
  return (
    <section className="space-y-4">
      <div className="rounded-3xl bg-gradient-to-br from-ls-blue-800 to-ls-blue-600 text-white p-4 space-y-1">
        <div className="font-black text-[15px] flex items-center gap-2"><Lightbulb className="w-5 h-5" /> Améliorer le mode d'emploi chaque jour</div>
        <p className="text-[12.5px] text-white/85">Ce que les collaborateurs ont cherché sans trouver (30 derniers jours) et les réponses jugées pas utiles. Écrivez la réponse : elle s'ajoute tout de suite pour tout le monde.</p>
      </div>
      <button onClick={() => onEcrire({})} className="w-full py-3 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black flex items-center justify-center gap-2"><Plus className="w-5 h-5" /> Écrire une nouvelle question</button>
      <div className="space-y-2">
        <h2 className="text-[15px] font-black text-[#0B1E45]">Recherches sans réponse ({sans.length})</h2>
        {sans.length ? sans.map((x) => (
          <div key={x.cle} className="rounded-2xl bg-white border border-slate-200 shadow-sm p-3 space-y-2">
            <div className="flex items-start gap-2">
              <HelpCircle className={`w-5 h-5 shrink-0 mt-0.5 ${x.posee ? "text-ls-orange-600" : "text-slate-400"}`} />
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-bold text-[#0B1E45] mot-entier">« {x.texte} »</div>
                <div className="text-[11.5px] text-slate-500">{x.nb} fois{x.posee ? " · question posée" : ""}{x.modules?.length ? ` · ${x.modules.map((k) => moduleAide(k)?.titre || k).join(", ")}` : ""}</div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => onEcrire({ source: x.texte, module: x.modules?.[0] || "general" })} className="py-2 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-[12.5px] font-black flex items-center justify-center gap-1.5"><PenLine className="w-4 h-4" /> Écrire la réponse</button>
              <button onClick={async () => { if (await confirmer(`Ignorer « ${x.texte} » ?`, { titre: "Ignorer cette recherche", ok: "Ignorer" })) onIgnorer(x.texte); }}
                className="py-2 rounded-xl bg-white border border-slate-200 text-slate-600 text-[12.5px] font-black flex items-center justify-center gap-1.5"><Ban className="w-4 h-4" /> Ignorer</button>
            </div>
          </div>
        )) : <p className="rounded-2xl border-2 border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">Toutes les recherches ont trouvé une réponse.</p>}
      </div>
      {pas.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-[15px] font-black text-[#0B1E45]">Réponses jugées pas utiles</h2>
          {pas.map((p) => <LigneQuestion key={p.question} x={parId.get(p.question)} onClick={() => onOuvrir(p.question)} extrait={`${p.nb} « non » · ${p.utiles} « oui »`} />)}
        </div>
      )}
      <div className="space-y-2">
        <h2 className="text-[15px] font-black text-[#0B1E45]">Réponses écrites dans l'application ({ecrites.length})</h2>
        {ecrites.map((d) => (
          <div key={d.id} className="rounded-2xl bg-white border border-slate-200 p-3 flex items-center gap-2">
            <button onClick={() => onOuvrir(`ajout-${d.id}`)} className="flex-1 min-w-0 text-left text-[13.5px] font-bold text-[#0B1E45] mot-entier">{d.q}</button>
            <button onClick={() => onEcrire({ doc: d })} className="w-9 h-9 rounded-xl bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center" aria-label="Modifier"><PenLine className="w-4 h-4" /></button>
          </div>
        ))}
      </div>
    </section>
  );
}

function FenetreEcrire({ depart, onClose, onFini }) {
  const d = depart.doc || null;
  const [f, setF] = useState({
    q: d?.q || (depart.source ? `${depart.source.charAt(0).toUpperCase()}${depart.source.slice(1)}${/[?]$/.test(depart.source) ? "" : " ?"}` : ""),
    module: d?.module || depart.module || "general",
    etapes: (d?.etapes || []).join("\n"), mots: (d?.mots || []).join(", "), vue: d?.vue || "",
  });
  const [envoi, setEnvoi] = useState(false);
  const [err, setErr] = useState("");
  const maj = (p) => setF((o) => ({ ...o, ...p }));
  const ecrans = (ECRANS_MODULES[f.module] || []).filter(([v]) => typeof v === "string");
  const enregistrer = async () => {
    const x = nettoyerQuestionAjoutee({ ...f, source: depart.source || "" });
    const e = controlerQuestionAjoutee(x);
    if (e) { setErr(e); return; }
    setEnvoi(true);
    try {
      await appeler("enregistrerQuestionAide", { ...x, id: d?.id || "" });
      onFini(d ? "Réponse modifiée." : "Réponse ajoutée au mode d'emploi.");
    } catch (e2) { setErr(e2.message); setEnvoi(false); }
  };
  const retirer = async () => {
    if (!(await confirmer("Retirer cette question du mode d'emploi ?", { titre: "Retirer", ok: "Retirer", danger: true }))) return;
    try { await appeler("retirerQuestionAide", { id: d.id }); onFini("Question retirée."); } catch (e) { setErr(e.message); }
  };
  const champ = "w-full px-3 py-2.5 rounded-xl border border-slate-200 shadow-sm text-[14px] focus:outline-none focus:ring-2 focus:ring-ls-blue-300";
  return (
    <Fenetre titre={d ? "Modifier la réponse" : "Écrire une réponse"} Icone={PenLine} onClose={onClose} z="z-[85]">
      <div className="space-y-3">
        {depart.source && <p className="text-[12.5px] rounded-xl bg-ls-orange-50 border border-ls-orange-200 text-ls-orange-900 p-2">Recherche d'origine : « {depart.source} »</p>}
        <label className="block space-y-1"><span className="text-[12.5px] font-black text-[#0B1E45]">Question</span>
          <input value={f.q} onChange={(e) => maj({ q: e.target.value })} className={champ} placeholder="Comment … ?" /></label>
        <label className="block space-y-1"><span className="text-[12.5px] font-black text-[#0B1E45]">Chapitre</span>
          <Select value={f.module} onChange={(e) => maj({ module: e.target.value, vue: "" })} recherche={false}>
            {MODULES_AIDE.map((m) => <option key={m.k} value={m.k}>{m.titre}</option>)}
          </Select></label>
        <label className="block space-y-1"><span className="text-[12.5px] font-black text-[#0B1E45]">Réponse : une étape par ligne</span>
          <textarea value={f.etapes} onChange={(e) => maj({ etapes: e.target.value })} rows={6} className={champ} placeholder={"Ouvrez …\nTouchez …\nEnregistrez."} /></label>
        <label className="block space-y-1"><span className="text-[12.5px] font-black text-[#0B1E45]">Mots de recherche (séparés par des virgules)</span>
          <input value={f.mots} onChange={(e) => maj({ mots: e.target.value })} className={champ} placeholder="attestation, travail" /></label>
        {ecrans.length > 0 && (
          <label className="block space-y-1"><span className="text-[12.5px] font-black text-[#0B1E45]">Écran à ouvrir (facultatif)</span>
            <Select value={f.vue} onChange={(e) => maj({ vue: e.target.value })}>
              <option value="">— Aucun —</option>
              {ecrans.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </Select></label>
        )}
        {err && <p className="text-[13px] font-bold text-red-700 rounded-xl bg-red-50 border border-red-200 p-2">{err}</p>}
        <button disabled={envoi} onClick={enregistrer} className="w-full py-3 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 disabled:from-slate-300 disabled:to-slate-300 text-white font-black">{envoi ? "Enregistrement…" : "Enregistrer la réponse"}</button>
        {d && <button onClick={retirer} className="w-full py-2.5 rounded-2xl bg-white border-2 border-red-200 text-red-700 font-black flex items-center justify-center gap-2"><Trash2 className="w-4 h-4" /> Retirer cette question</button>}
      </div>
    </Fenetre>
  );
}
