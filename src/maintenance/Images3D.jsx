// Images en 3D pour aider le chauffeur à déclarer une panne (v564, Mme SOULAMA, 22/12/2026 : « des images 3D pour aider
// le chauffeur »). 1) « Que se passe-t-il ? » : chaque symptôme est un voyant à toucher ; 2) « Où est le problème ? » :
// un camion benne (ou une pelle pour un engin de chantier) dessiné en 3D, on touche la partie en panne, elle s'allume.
// Couleurs du tableau de bord d'un camion (Mme SOULAMA, même jour) : fond noir, voyant rouge (danger, arrêt), jaune
// (attention) ou bleu (information), toujours la même couleur pour une même partie. 3) Plan des pneus en 3D.
import React, { useMemo, useState } from "react";
import {
  Cog, Zap, Disc, Waves, Spline, Droplets, Truck, Shovel, HelpCircle, Key, BatteryLow, PowerOff, TrendingDown,
  Thermometer, CloudFog, Droplet, Fuel, Wind, OctagonAlert, Footprints, Bomb, LightbulbOff, TriangleAlert,
  ArrowUpFromLine, AudioWaveform, Vibrate, DoorOpen, Siren, Construction, ChevronDown, ChevronUp, CircleDot,
} from "lucide-react";
import { camion3D, pelle3D, planPneus3D, cadre, projeter, teinte } from "./geometrie3d.js";
import { pneuConfigs, schemaPneus } from "../../functions/shared/maintenance/schema-pneus.js";
import { SYMPTOMES } from "../../functions/shared/maintenance/categories-pannes.js";
import { getEngin, enginId } from "../data/parc.js";

/** Volant (direction) */
function IconeVolant({ className, style }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className={className} style={style}>
      <circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2.4" /><path d="M3.5 10.5h6.2M14.3 10.5h6.2M12 14.4V21" />
    </svg>
  );
}
/** Pneu */
function IconePneu({ className, style }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className={className} style={style}>
      <circle cx="12" cy="12" r="9.2" /><circle cx="12" cy="12" r="4.6" /><circle cx="12" cy="12" r="1.2" fill="currentColor" />
      <path d="M12 2.8v2.2M12 19v2.2M2.8 12H5M19 12h2.2M5.5 5.5l1.6 1.6M16.9 16.9l1.6 1.6M5.5 18.5l1.6-1.6M16.9 7.1l1.6-1.6" />
    </svg>
  );
}

/** Couleurs des voyants du tableau de bord : rouge = danger, jaune = attention, bleu = information */
export const VOYANTS = { rouge: "#FF3B30", jaune: "#FFC21A", bleu: "#3D9BFF" };

/** Parties du véhicule, telles que le chauffeur les comprend, avec la couleur de leur voyant */
export const PARTIES = {
  moteur: { nom: "Moteur", detail: "Le moteur, le radiateur, l'huile, le gasoil", Icone: Cog, voyant: "jaune" },
  freinage: { nom: "Freins", detail: "Les freins, l'air des freins", Icone: Disc, voyant: "rouge" },
  pneumatiques: { nom: "Pneus", detail: "Pneus, jantes, roues", Icone: IconePneu, voyant: "jaune" },
  direction: { nom: "Direction", detail: "Le volant, la direction", Icone: IconeVolant, voyant: "rouge" },
  electricite: { nom: "Électricité", detail: "Batterie, démarrage, feux, voyants", Icone: Zap, voyant: "rouge" },
  transmission: { nom: "Boîte, embrayage", detail: "Boîte de vitesses, embrayage, cardan, pont", Icone: Spline, voyant: "jaune" },
  suspension: { nom: "Suspension", detail: "Ressorts, amortisseurs, essieux", Icone: Waves, voyant: "jaune" },
  hydraulique: { nom: "Hydraulique", detail: "Benne, vérins, flexibles", Icone: Droplets, voyant: "rouge" },
  carrosserie: { nom: "Cabine, carrosserie", detail: "Cabine, portes, vitres, benne, châssis", Icone: Truck, voyant: "bleu" },
  equipement: { nom: "Godet, bras, chenilles", detail: "Équipement d'un engin de chantier", Icone: Shovel, voyant: "jaune" },
  autre: { nom: "Je ne sais pas", detail: "La Maintenance trouvera", Icone: HelpCircle, voyant: "bleu" },
};
export const couleurPartie = (k) => VOYANTS[PARTIES[k]?.voyant] || VOYANTS.bleu;

/** Voyant de chaque symptôme : icône et couleur */
const IMAGES_SYMPTOMES = {
  "Ne démarre pas": [Key, "jaune"], "Batterie à plat": [BatteryLow, "rouge"], "S'arrête en roulant": [PowerOff, "rouge"],
  "Perte de puissance": [TrendingDown, "jaune"], "Surchauffe, température haute": [Thermometer, "rouge"], "Fumée anormale": [CloudFog, "jaune"],
  "Fuite d'huile": [Droplet, "rouge"], "Fuite de gasoil": [Fuel, "jaune"], "Fuite d'eau, de liquide": [Droplets, "rouge"],
  "Fuite d'air": [Wind, "rouge"], "Freins faibles ou qui bloquent": [OctagonAlert, "rouge"], "Vitesses qui ne passent pas": [Cog, "jaune"],
  "Embrayage qui patine": [Footprints, "jaune"], "Direction dure ou avec du jeu": [IconeVolant, "rouge"], "Crevaison, pneu à plat": [IconePneu, "jaune"],
  "Pneu éclaté": [Bomb, "rouge"], "Phares ou feux en panne": [LightbulbOff, "bleu"], "Voyant allumé au tableau de bord": [TriangleAlert, "jaune"],
  "Benne ou vérin qui ne fonctionne pas": [ArrowUpFromLine, "jaune"], "Fuite hydraulique": [Droplets, "rouge"], "Bruit anormal": [AudioWaveform, "jaune"],
  "Vibrations": [Vibrate, "jaune"], "Cabine, porte ou vitre cassée": [DoorOpen, "bleu"], "Choc, accident": [Siren, "rouge"],
  "Godet, chenille ou bras abîmé": [Construction, "jaune"],
};
export const imageSymptome = (nom) => { const [I, v] = IMAGES_SYMPTOMES[nom] || [HelpCircle, "bleu"]; return [I, VOYANTS[v]]; };

/** Voyant du tableau de bord : fond noir, signe allumé dans sa couleur */
export function Voyant({ Icone, couleur, taille = 44, allume = true }) {
  return (
    <span className="relative inline-flex items-center justify-center shrink-0 rounded-xl border"
      style={{ width: taille, height: taille, background: "radial-gradient(circle at 50% 35%, #1F2530 0%, #07090C 75%)", borderColor: allume ? couleur : "#2A313B",
        boxShadow: allume ? `0 0 10px ${couleur}66, inset 0 0 8px ${couleur}33` : "inset 0 1px 0 #ffffff10" }}>
      <Icone style={{ width: taille * 0.54, height: taille * 0.54, color: couleur, filter: `drop-shadow(0 0 ${allume ? 5 : 2}px ${couleur})`, opacity: allume ? 1 : 0.85 }} />
    </span>
  );
}

/** « Que se passe-t-il ? » : symptômes en voyants */
export function SymptomesImages({ valeur, onChoisir, manque }) {
  const [tout, setTout] = useState(false);
  const rang = SYMPTOMES.findIndex((s) => s.nom === valeur);
  const visibles = tout || rang >= 12 ? SYMPTOMES : SYMPTOMES.slice(0, 12);
  return (
    <div className={`rounded-2xl p-1.5 bg-[#0B0E13] ${manque ? "ring-2 ring-red-400" : ""}`}>
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
        {visibles.map((s) => {
          const [Icone, couleur] = imageSymptome(s.nom);
          const choisi = s.nom === valeur;
          return (
            <button key={s.nom} type="button" onClick={() => onChoisir(s.nom)} aria-pressed={choisi}
              className="flex flex-col items-center gap-1 px-1 py-2 rounded-xl border text-center transition"
              style={{ background: choisi ? `linear-gradient(180deg, ${couleur}26, #11151B)` : "linear-gradient(180deg, #171B22, #0E1116)", borderColor: choisi ? couleur : "#262C35",
                boxShadow: choisi ? `0 0 14px ${couleur}55` : "none" }}>
              <Voyant Icone={Icone} couleur={couleur} taille={38} allume={choisi} />
              <span className="text-[10.5px] leading-tight font-bold mot-entier" style={{ color: choisi ? couleur : "#E5E7EB" }}>{s.nom.replace(" (à préciser dans la description)", "")}</span>
            </button>
          );
        })}
      </div>
      {rang < 12 && (
        <button type="button" onClick={() => setTout(!tout)} className="mt-1.5 w-full py-1.5 rounded-xl bg-[#171B22] border border-[#262C35] text-slate-300 text-xs font-bold flex items-center justify-center gap-1">
          {tout ? <><ChevronUp className="w-3.5 h-3.5" /> Moins de choix</> : <><ChevronDown className="w-3.5 h-3.5" /> Voir les autres ({SYMPTOMES.length - 12})</>}
        </button>
      )}
    </div>
  );
}

const CAMION = camion3D();
const PELLE = pelle3D();
const estEnginDeChantier = (immat) => getEngin(immat)?.famille === "CHANTIER";
const FOND_TABLEAU = "radial-gradient(ellipse at 50% 45%, #26303D 0%, #121820 60%, #07090C 100%)";

function Defs({ id, couleur }) {
  return (
    <defs>
      <filter id={`${id}-o`} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9" /></filter>
      <filter id={`${id}-l`} x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur in="SourceAlpha" stdDeviation="3.5" result="f" />
        <feFlood floodColor={couleur} floodOpacity="0.95" /><feComposite in2="f" operator="in" result="h" />
        <feMerge><feMergeNode in="h" /><feMergeNode in="SourceGraphic" /></feMerge>
      </filter>
      <linearGradient id={`${id}-v`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#9CC3F0" /><stop offset="0.45" stopColor="#2E5B8F" /><stop offset="1" stopColor="#13284A" />
      </linearGradient>
    </defs>
  );
}

/** Le véhicule en 3D : toucher une partie la choisit ; elle s'allume dans la couleur de son voyant */
export function Vehicule3D({ dessin, choisi, onChoisir }) {
  const vb = useMemo(() => cadre(dessin), [dessin]);
  const id = useMemo(() => "v" + Math.random().toString(36).slice(2, 8), []);
  const couleur = couleurPartie(choisi);
  const reperes = Object.entries(dessin.reperes).map(([sys, r]) => {
    const [x, y] = projeter(r.p);
    return { sys, ax: x, ay: y, px: x + r.dx, py: y + r.dy };
  });
  const pct = (x, y) => ({ left: `${((x - vb.x0) / vb.l) * 100}%`, top: `${((y - vb.y0) / vb.h) * 100}%` });
  return (
    <div className="relative w-full select-none" style={{ aspectRatio: `${vb.l} / ${vb.h}` }}>
      <svg viewBox={`${vb.x0} ${vb.y0} ${vb.l} ${vb.h}`} className="absolute inset-0 w-full h-full" role="img" aria-label="Véhicule en 3D : touchez la partie en panne">
        <Defs id={id} couleur={couleur} />
        {dessin.faces.map((f, i) => {
          if (f.ombre) return <path key={i} d={f.d} fill="#000" opacity="0.55" filter={`url(#${id}-o)`} />;
          const allume = choisi && f.sys === choisi;
          const fill = allume ? teinte(couleur, f.lum) : f.verre ? `url(#${id}-v)` : f.phare ? f.couleur : teinte(f.couleur, f.lum);
          return (
            <path key={i} d={f.d} fill={f.anneau ? "none" : fill} fillRule={f.evenodd ? "evenodd" : undefined}
              stroke={allume ? teinte(couleur, 0.55) : "rgba(0,0,0,0.45)"} strokeWidth={0.6} strokeLinejoin="round"
              filter={allume ? `url(#${id}-l)` : undefined} opacity={f.verre && !allume ? 0.92 : 1}
              style={f.sys ? { cursor: "pointer" } : undefined} onClick={f.sys ? () => onChoisir(f.sys) : undefined} />
          );
        })}
        {/* « rayon X » : la partie choisie se voit aussi à travers ce qui la cache (vérin, boîte, essieu) */}
        {choisi && (
          <g pointerEvents="none" opacity="0.5">
            {dessin.faces.filter((f) => f.sys === choisi && !f.ombre).map((f, i) => (
              <path key={i} d={f.d} fill={teinte(couleur, f.lum)} fillRule={f.evenodd ? "evenodd" : undefined} stroke={teinte(couleur, 0.55)} strokeWidth="0.8" />
            ))}
          </g>
        )}
        {reperes.map((r) => {
          const c = r.sys === choisi ? couleurPartie(r.sys) : "#94A3B8";
          return (
            <g key={r.sys} pointerEvents="none">
              <line x1={r.ax} y1={r.ay} x2={r.px} y2={r.py} stroke={c} strokeWidth="1.4" strokeDasharray={r.sys === choisi ? "" : "3 2"} opacity="0.85" />
              <circle cx={r.ax} cy={r.ay} r="3.2" fill={c} stroke="#07090C" strokeWidth="1.2" />
            </g>
          );
        })}
      </svg>
      {reperes.map((r) => {
        const p = PARTIES[r.sys]; const sel = r.sys === choisi; const c = couleurPartie(r.sys);
        return (
          <button key={r.sys} type="button" onClick={() => onChoisir(r.sys)} title={p.nom} aria-label={p.nom} aria-pressed={sel}
            className={`absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full border-2 flex items-center justify-center transition ${sel ? "scale-125" : "hover:scale-105"}`}
            style={{ ...pct(r.px, r.py), background: "radial-gradient(circle at 50% 35%, #232A35, #07090C 80%)", borderColor: sel ? c : "#3A4350",
              boxShadow: sel ? `0 0 14px ${c}, 0 0 4px ${c}` : "0 2px 6px #0008" }}>
            <p.Icone className="w-[17px] h-[17px]" style={{ color: c, filter: `drop-shadow(0 0 ${sel ? 5 : 2}px ${c})` }} />
          </button>
        );
      })}
    </div>
  );
}

/** « Où est le problème ? » : véhicule en 3D sur fond de tableau de bord + liste des parties */
export function OuEstLeProbleme({ valeur, onChoisir, engin, manque }) {
  const [vue, setVue] = useState(null);
  const pelle = (vue || (estEnginDeChantier(engin) ? "pelle" : "camion")) === "pelle";
  const p = PARTIES[valeur];
  return (
    <div className={`rounded-2xl border p-2 ${manque ? "border-red-400" : "border-[#262C35]"}`} style={{ background: FOND_TABLEAU }}>
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-[11px] text-slate-300 font-semibold flex items-center gap-1"><CircleDot className="w-3.5 h-3.5" style={{ color: VOYANTS.jaune }} /> Touchez l'endroit</span>
        <div className="inline-flex rounded-full bg-[#0B0E13] border border-[#2A313B] p-0.5">
          {[["camion", "Camion", Truck], ["pelle", "Engin", Construction]].map(([k, l, I]) => (
            <button key={k} type="button" onClick={() => setVue(k)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 ${(k === "pelle") === pelle ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white" : "text-slate-400"}`}>
              <I className="w-3.5 h-3.5" />{l}
            </button>
          ))}
        </div>
      </div>
      <Vehicule3D dessin={pelle ? PELLE : CAMION} choisi={valeur} onChoisir={onChoisir} />
      <div className="mt-1 rounded-xl px-3 py-2 flex items-center gap-2 border" style={{ background: "#0B0E13", borderColor: p ? couleurPartie(valeur) : "#2A313B" }}>
        {p ? <Voyant Icone={p.Icone} couleur={couleurPartie(valeur)} taille={34} /> : <HelpCircle className="w-5 h-5 text-slate-500" />}
        <span className="min-w-0">
          <span className="block text-sm font-black" style={{ color: p ? couleurPartie(valeur) : "#94A3B8" }}>{p ? p.nom : "Aucune partie choisie"}</span>
          <span className="block text-[11px] text-slate-400">{p ? p.detail : "Touchez le véhicule ou une partie ci-dessous"}</span>
        </span>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {Object.entries(PARTIES).map(([k, x]) => {
          const sel = k === valeur; const c = couleurPartie(k);
          return (
            <button key={k} type="button" onClick={() => onChoisir(k)} aria-pressed={sel}
              className="px-2.5 py-1.5 rounded-full text-[11px] font-bold border flex items-center gap-1"
              style={{ background: sel ? `${c}22` : "#0B0E13", borderColor: sel ? c : "#2A313B", color: sel ? c : "#E5E7EB", boxShadow: sel ? `0 0 8px ${c}66` : "none" }}>
              <x.Icone className="w-3.5 h-3.5" style={{ color: c }} />{x.nom}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Plan des pneus en 3D
export const ETATS_PNEU_COULEUR = { NEUF: "#10b981", RECHAPE: "#3b82f6", OCCASION: "#f59e0b", REPARE: "#8b5cf6" };
export const SCULPTURE_ALERTE = 3;

/** Pneus montés sur un engin, par position */
export function pneusMontes(pneus, immat) {
  const m = {};
  for (const t of Object.values(pneus || {})) if (t.location === "CAMION" && immat && enginId(t.immat) === enginId(immat)) m[t.position] = t;
  return m;
}

/**
 * Plan des pneus d'un engin en 3D : chaque pneu se touche (codes E1G, E3GE…, RS).
 * @param choisis codes sélectionnés (1 : un pneu ; 2 : une rotation)
 * @param vus { code: n° vu par un chauffeur } (positions où un numéro a été signalé)
 */
export function PlanPneus3D({ immat, montes = {}, choisis = [], onToucher, vus = {} }) {
  const engin = getEngin(immat);
  const configs = pneuConfigs(engin);
  const plan = useMemo(() => (configs.length ? planPneus3D(schemaPneus(configs)) : null), [configs.join("+")]);
  const vb = useMemo(() => (plan ? cadre({ faces: plan.faces, reperes: {} }, 26) : null), [plan]);
  const id = useMemo(() => "p" + Math.random().toString(36).slice(2, 8), []);
  if (!immat) return <p className="text-xs text-slate-400 p-3 text-center">Choisissez d'abord le camion.</p>;
  if (!plan) return <p className="text-xs text-slate-400 p-3 text-center">Pas de plan des pneus pour ce véhicule ({engin?.famille === "CHANTIER" ? "engin de chantier" : "à définir"}).</p>;
  const jaune = VOYANTS.jaune;
  return (
    <div className="relative w-full select-none" style={{ aspectRatio: `${vb.l} / ${vb.h}` }}>
      <svg viewBox={`${vb.x0} ${vb.y0} ${vb.l} ${vb.h}`} className="absolute inset-0 w-full h-full" role="img" aria-label="Plan des pneus en 3D : touchez un pneu">
        <Defs id={id} couleur={jaune} />
        {plan.faces.map((f, i) => {
          if (f.ombre) return <path key={i} d={f.d} fill="#000" opacity="0.55" filter={`url(#${id}-o)`} />;
          if (f.fantome) return <path key={i} d={f.d} fill="#93C5FD" opacity="0.08" stroke="rgba(147,197,253,0.55)" strokeWidth="0.7" pointerEvents="none" />;
          const code = f.pneu; const t = code ? montes[code] : null; const sel = code && choisis.includes(code);
          const use = t?.sculpture != null && t.sculpture < SCULPTURE_ALERTE;
          const vide = code && !t;
          let fill = teinte(f.couleur, f.lum);
          if (sel) fill = teinte(f.gomme ? "#6B5208" : jaune, f.lum);
          else if (f.jante && t) fill = teinte(use ? VOYANTS.rouge : ETATS_PNEU_COULEUR[t.etat] || "#94A3B8", f.lum);
          return (
            <path key={i} d={f.d} fill={fill} opacity={vide && !sel ? 0.38 : 1}
              stroke={sel ? jaune : vide ? "#94A3B8" : "rgba(0,0,0,0.5)"} strokeWidth={sel ? 1 : vide ? 0.9 : 0.6} strokeDasharray={vide && !sel ? "3 2" : undefined}
              filter={sel ? `url(#${id}-l)` : undefined} style={code ? { cursor: "pointer" } : undefined} onClick={code ? () => onToucher?.(code) : undefined} />
          );
        })}
        <g pointerEvents="none">
          <text x={plan.avant[0]} y={plan.avant[1]} fontSize="10" fontWeight="900" fill="#93C5FD" textAnchor="middle">▲ AVANT</text>
          {plan.remorques.map((r, i) => <text key={i} x={r[0]} y={r[1]} fontSize="9" fontWeight="800" fill="#94A3B8" textAnchor="middle">REMORQUE</text>)}
        </g>
        {plan.etiquettes.map((e) => {
          const sel = choisis.includes(e.code); const t = montes[e.code];
          const use = t?.sculpture != null && t.sculpture < SCULPTURE_ALERTE;
          const fond = sel ? jaune : t ? (use ? VOYANTS.rouge : ETATS_PNEU_COULEUR[t.etat] || "#64748B") : "#07090C";
          const l = e.code.length * 6.2 + 8;
          return (
            <g key={e.code} style={{ cursor: "pointer" }} onClick={() => onToucher?.(e.code)}>
              <circle cx={e.centre[0]} cy={e.centre[1]} r="17" fill="transparent" />
              <rect x={e.centre[0] - l / 2} y={e.centre[1] - 7.5} width={l} height="15" rx="7.5" fill={fond} opacity={t || sel ? 0.95 : 0.75}
                stroke={sel ? "#fff" : t ? "#07090C" : "#94A3B8"} strokeWidth={sel ? 1.4 : 1} strokeDasharray={!t && !sel ? "2.5 2" : undefined} />
              <text x={e.centre[0]} y={e.centre[1] + 3.3} fontSize="9" fontWeight="900" textAnchor="middle" fill={sel ? "#07090C" : "#fff"}>{e.code}</text>
              {!t && vus[e.code] && <circle cx={e.centre[0] + l / 2} cy={e.centre[1] - 7} r="4" fill={VOYANTS.bleu} stroke="#07090C" strokeWidth="1.2" />}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Légende des couleurs du plan des pneus */
export function LegendePneus() {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 justify-center text-[11px] text-slate-300 mt-1">
      {Object.entries(ETATS_PNEU_COULEUR).map(([e, c]) => (
        <span key={e} className="flex items-center gap-1"><span className="w-3 h-3 rounded-full inline-block" style={{ background: c }} />{e === "RECHAPE" ? "RECHAPÉ" : e === "REPARE" ? "RÉPARÉ" : e}</span>
      ))}
      <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full inline-block" style={{ background: VOYANTS.rouge }} />Usé (&lt; {SCULPTURE_ALERTE} mm)</span>
      <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full inline-block border-2 border-dashed border-slate-400" />Vide</span>
      <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full inline-block" style={{ background: VOYANTS.bleu }} />N° vu par un chauffeur</span>
    </div>
  );
}

export const FOND_PLAN = FOND_TABLEAU;
