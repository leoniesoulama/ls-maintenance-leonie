// =============================================================
// Recherche dans un module (demande de Mme SOULAMA du 16/12/2026) : la loupe de l'en-tête de chaque module.
// Cherche, dans ce module : ses écrans, les questions du mode d'emploi (celles du module d'abord), les engins, les
// personnes et les sites. Rien trouvé : « Poser ma question » (la Direction ajoute la réponse au mode d'emploi).
// =============================================================
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Search, X, ChevronRight, LayoutGrid, BookOpen, Truck, User, MapPin, MessageCirclePlus, HelpCircle } from "lucide-react";
import { contexteAide, noterAide, ouvrirAide } from "./store";
import { QUESTIONS } from "../../functions/shared/aide/contenu.js";
import { rechercherAide, ecransTrouves, moduleAide, motsRecherche, score } from "../../functions/shared/aide/index.js";
import { createPortal } from "react-dom";

const TITRES = { caisseaa: "Caisse AA", terrain: "Mon espace" };
const MODULES_ENGINS = ["maintenance", "flotte", "operations", "pointage", "hse", "caisse", "parametres", "planning"];
const MODULES_PERSONNES = ["rh", "pointage", "planning", "parametres", "operations", "caisse", "hse"];

export default function RechercheModule({ module, onClose }) {
  const ctx = contexteAide();
  const titre = moduleAide(module)?.titre || TITRES[module] || "ce module";
  const [q, setQ] = useState("");
  const [envoye, setEnvoye] = useState(false);
  const champ = useRef(null);
  useEffect(() => { champ.current?.focus(); }, []);
  useEffect(() => { const e = (ev) => ev.key === "Escape" && onClose(); window.addEventListener("keydown", e); return () => window.removeEventListener("keydown", e); }, [onClose]);

  const r = useMemo(() => {
    const mots = motsRecherche(q);
    if (!mots.length || q.trim().length < 2) return null;
    const ecrans = ecransTrouves(module, q).slice(0, 6);
    const questions = rechercherAide(q, QUESTIONS, { modules: ctx.modules, module, max: 6 });
    const engins = MODULES_ENGINS.includes(module) && ctx.modules?.includes("flotte")
      ? (ctx.engins || []).filter((e) => score(mots, [e.id, ...(e.alias || []), e.marque || "", e.modele || ""].join(" ")) > 0).slice(0, 6) : [];
    const personnes = MODULES_PERSONNES.includes(module)
      ? (ctx.personnes || []).filter((p) => score(mots, `${p.nom} ${p.poste || ""}`) > 0).slice(0, 6) : [];
    const sites = (ctx.sites || []).filter((s) => score(mots, s) > 0).slice(0, 4);
    return { ecrans, questions, engins, personnes, sites, nb: ecrans.length + questions.length + engins.length + personnes.length + sites.length };
  }, [q, module, ctx]);

  useEffect(() => {
    if (!r || q.trim().length < 3) return undefined;
    const t = setTimeout(() => noterAide({ sorte: "recherche", texte: q, nb: r.nb, module }), 1800);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const aller = (cible) => { if (ctx.ouvrir) ctx.ouvrir(cible); onClose(); };
  const groupe = (Icone, lib, couleur, items) => items.length > 0 && (
    <section className="space-y-1.5">
      <h3 className="text-[11.5px] font-black text-slate-500 flex items-center gap-1.5 px-1"><Icone className={`w-4 h-4 ${couleur}`} />{lib}</h3>
      {items}
    </section>
  );
  const ligne = (cle, Icone, fond, t, s, onClick) => (
    <button key={cle} onClick={onClick} className="w-full text-left rounded-2xl bg-white border border-slate-200 hover:border-ls-blue-200 hover:shadow px-3 py-2.5 flex items-center gap-3">
      <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${fond}`}><Icone className="w-[18px] h-[18px]" /></span>
      <span className="flex-1 min-w-0"><span className="block text-[13.5px] font-bold text-[#0B1E45] mot-entier leading-snug">{t}</span>{s && <span className="block text-[11px] text-slate-500 mot-entier">{s}</span>}</span>
      <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
    </button>
  );

  return createPortal(
    <div className="fixed inset-0 z-[75] bg-[#0B1E45]/55 backdrop-blur-[2px] flex justify-center items-start p-3 sm:p-6" onClick={onClose}>
      <div className="w-full max-w-xl rounded-3xl bg-slate-50 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Rechercher dans ${titre}`}>
        <div className="bg-gradient-to-br from-[#0B1E45] to-ls-blue-800 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-white">
            <div className="text-[13px] font-black">Rechercher dans {titre}</div>
            <button onClick={onClose} className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center" aria-label="Fermer"><X className="w-4 h-4" /></button>
          </div>
          <div className="relative">
            <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input ref={champ} value={q} onChange={(e) => { setQ(e.target.value); setEnvoye(false); }} placeholder="Écran, question, engin, nom…"
              className="w-full pl-11 pr-3 py-3 rounded-2xl bg-white text-slate-900 text-[15px] focus:outline-none focus:ring-4 focus:ring-ls-orange-400/40" />
          </div>
        </div>
        <div className="overflow-y-auto p-3 space-y-3">
          {!r && (
            <div className="space-y-2">
              <p className="text-[12.5px] text-slate-500 px-1">Tapez au moins deux lettres. Exemples : « ration », « payer », « mot de passe », une immatriculation, un nom.</p>
              {ligne("guide", BookOpen, "bg-ls-blue-50 text-ls-blue-700", "Ouvrir le mode d'emploi", `Questions sur ${titre} et sur toute l'application`, () => { onClose(); ouvrirAide({ chapitre: moduleAide(module) ? module : "" }); })}
            </div>
          )}
          {r && (<>
            {groupe(LayoutGrid, `Écrans de ${titre}`, "text-ls-blue-600", r.ecrans.map((e) => ligne(`e-${JSON.stringify(e.vue)}`, LayoutGrid, "bg-ls-blue-50 text-ls-blue-700", e.titre, "Ouvrir cet écran", () => aller({ module, vue: e.vue }))))}
            {groupe(BookOpen, "Mode d'emploi", "text-ls-orange-600", r.questions.map((x) => ligne(`q-${x.id}`, HelpCircle, "bg-ls-orange-50 text-ls-orange-700", x.q, moduleAide(x.module)?.titre, () => { onClose(); ouvrirAide({ question: x.id, module }); })))}
            {groupe(Truck, "Engins", "text-slate-600", r.engins.map((e) => ligne(`v-${e.id}`, Truck, "bg-slate-100 text-slate-700", e.id, [e.marque, e.modele].filter(Boolean).join(" ") || "Dossier de l'engin", () => aller({ module: "flotte", engin: e.id }))))}
            {groupe(User, "Personnes", "text-violet-600", r.personnes.map((p) => ligne(`p-${p.uid || p.nom}`, User, "bg-violet-50 text-violet-700", p.nom, p.poste || "",
              ctx.modules?.includes("rh") ? () => aller({ module: "rh", vue: "dossiers", nom: p.nom }) : ctx.modules?.includes("planning") ? () => aller({ module: "planning", vue: { onglet: "personnel" } }) : () => {})))}
            {groupe(MapPin, "Sites", "text-emerald-600", r.sites.map((s) => ligne(`s-${s}`, MapPin, "bg-emerald-50 text-emerald-700", s, `Afficher ${titre} sur ce site`, () => aller({ module, site: s }))))}
            {r.nb === 0 && <p className="rounded-2xl border-2 border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">Rien trouvé pour « {q.trim()} » dans {titre}.</p>}
            <div className="rounded-2xl bg-white border border-slate-200 p-3 space-y-2">
              <button onClick={() => { onClose(); ouvrirAide({ q, module }); }} className="w-full py-2.5 rounded-xl bg-ls-blue-50 text-ls-blue-800 text-[13px] font-black flex items-center justify-center gap-2"><BookOpen className="w-4 h-4" /> Chercher dans tout le mode d'emploi</button>
              {envoye ? <p className="text-center text-[13px] font-bold text-emerald-700">Merci ! La réponse sera ajoutée au mode d'emploi.</p> : (
                <button onClick={() => { noterAide({ sorte: "question", texte: q, module }); setEnvoye(true); }}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white text-[13px] font-black flex items-center justify-center gap-2"><MessageCirclePlus className="w-4 h-4" /> Poser ma question</button>
              )}
            </div>
          </>)}
        </div>
      </div>
    </div>,
    document.body,
  );
}
