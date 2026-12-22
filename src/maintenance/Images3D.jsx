// Images en 3D pour aider le chauffeur à déclarer une panne (v564, Mme SOULAMA, 22/12/2026 : « des images 3D pour aider
// le chauffeur »). 1) « Que se passe-t-il ? » : chaque symptôme est une image en relief à toucher ; 2) « Où est le
// problème ? » : un camion benne (ou une pelle pour un engin de chantier) dessiné en 3D, on touche la partie en panne,
// elle s'allume en orange. Les mêmes choix restent dans la liste des parties sous l'image.
import React, { useMemo, useState } from "react";
import {
  Cog, Zap, Disc, Waves, Spline, Droplets, Truck, Shovel, HelpCircle, Key, BatteryLow, PowerOff, TrendingDown,
  Thermometer, CloudFog, Droplet, Fuel, Wind, OctagonAlert, Footprints, Bomb, LightbulbOff, TriangleAlert,
  ArrowUpFromLine, AudioWaveform, Vibrate, DoorOpen, Siren, Construction, ChevronDown, ChevronUp, CircleDot,
} from "lucide-react";
import { camion3D, pelle3D, cadre, projeter, teinte } from "./geometrie3d.js";
import { SYMPTOMES } from "../../functions/shared/maintenance/categories-pannes.js";
import { getEngin } from "../data/parc.js";

/** Volant (direction) */
function IconeVolant({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className={className}>
      <circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2.4" /><path d="M3.5 10.5h6.2M14.3 10.5h6.2M12 14.4V21" />
    </svg>
  );
}
/** Pneu */
function IconePneu({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className={className}>
      <circle cx="12" cy="12" r="9.2" /><circle cx="12" cy="12" r="4.6" /><circle cx="12" cy="12" r="1.2" fill="currentColor" />
      <path d="M12 2.8v2.2M12 19v2.2M2.8 12H5M19 12h2.2M5.5 5.5l1.6 1.6M16.9 16.9l1.6 1.6M5.5 18.5l1.6-1.6M16.9 7.1l1.6-1.6" />
    </svg>
  );
}

/** Parties du véhicule, telles que le chauffeur les comprend */
export const PARTIES = {
  moteur: { nom: "Moteur", detail: "Le moteur, le radiateur, l'huile, le gasoil", Icone: Cog, couleur: "#DC2626" },
  freinage: { nom: "Freins", detail: "Les freins, l'air des freins", Icone: Disc, couleur: "#B91C1C" },
  pneumatiques: { nom: "Pneus", detail: "Pneus, jantes, roues", Icone: IconePneu, couleur: "#334155" },
  direction: { nom: "Direction", detail: "Le volant, la direction", Icone: IconeVolant, couleur: "#7C3AED" },
  electricite: { nom: "Électricité", detail: "Batterie, démarrage, feux, voyants", Icone: Zap, couleur: "#CA8A04" },
  transmission: { nom: "Boîte, embrayage", detail: "Boîte de vitesses, embrayage, cardan, pont", Icone: Spline, couleur: "#0F766E" },
  suspension: { nom: "Suspension", detail: "Ressorts, amortisseurs, essieux", Icone: Waves, couleur: "#0369A1" },
  hydraulique: { nom: "Hydraulique", detail: "Benne, vérins, flexibles", Icone: Droplets, couleur: "#2563EB" },
  carrosserie: { nom: "Cabine, carrosserie", detail: "Cabine, portes, vitres, benne, châssis", Icone: Truck, couleur: "#1E4D8B" },
  equipement: { nom: "Godet, bras, chenilles", detail: "Équipement d'un engin de chantier", Icone: Shovel, couleur: "#B45309" },
  autre: { nom: "Je ne sais pas", detail: "La Maintenance trouvera", Icone: HelpCircle, couleur: "#64748B" },
};

/** Image de chaque symptôme : icône et couleur de la bulle en relief */
const IMAGES_SYMPTOMES = {
  "Ne démarre pas": [Key, "#CA8A04"], "Batterie à plat": [BatteryLow, "#CA8A04"], "S'arrête en roulant": [PowerOff, "#DC2626"],
  "Perte de puissance": [TrendingDown, "#DC2626"], "Surchauffe, température haute": [Thermometer, "#EA580C"], "Fumée anormale": [CloudFog, "#475569"],
  "Fuite d'huile": [Droplet, "#78350F"], "Fuite de gasoil": [Fuel, "#B45309"], "Fuite d'eau, de liquide": [Droplets, "#0284C7"],
  "Fuite d'air": [Wind, "#0891B2"], "Freins faibles ou qui bloquent": [OctagonAlert, "#B91C1C"], "Vitesses qui ne passent pas": [Cog, "#0F766E"],
  "Embrayage qui patine": [Footprints, "#0F766E"], "Direction dure ou avec du jeu": [IconeVolant, "#7C3AED"], "Crevaison, pneu à plat": [IconePneu, "#334155"],
  "Pneu éclaté": [Bomb, "#334155"], "Phares ou feux en panne": [LightbulbOff, "#CA8A04"], "Voyant allumé au tableau de bord": [TriangleAlert, "#EA580C"],
  "Benne ou vérin qui ne fonctionne pas": [ArrowUpFromLine, "#2563EB"], "Fuite hydraulique": [Droplets, "#1D4ED8"], "Bruit anormal": [AudioWaveform, "#6D28D9"],
  "Vibrations": [Vibrate, "#6D28D9"], "Cabine, porte ou vitre cassée": [DoorOpen, "#1E4D8B"], "Choc, accident": [Siren, "#B91C1C"],
  "Godet, chenille ou bras abîmé": [Construction, "#B45309"],
};
export const imageSymptome = (nom) => IMAGES_SYMPTOMES[nom] || [HelpCircle, "#64748B"];

/** Bulle en relief (dégradé, reflet, ombre) avec une icône blanche */
export function Bulle3D({ Icone, couleur, taille = 44, choisi = false }) {
  const id = useMemo(() => "b" + Math.random().toString(36).slice(2, 8), []);
  return (
    <span className="relative inline-flex items-center justify-center shrink-0" style={{ width: taille, height: taille }}>
      <svg viewBox="0 0 48 48" className="absolute inset-0 w-full h-full" aria-hidden="true">
        <defs>
          <radialGradient id={`${id}-g`} cx="35%" cy="28%" r="78%">
            <stop offset="0" stopColor="#fff" stopOpacity="0.95" />
            <stop offset="0.18" stopColor={couleur} stopOpacity="0.55" />
            <stop offset="0.62" stopColor={couleur} />
            <stop offset="1" stopColor="#0B1E45" stopOpacity="0.85" />
          </radialGradient>
        </defs>
        <ellipse cx="24" cy="44.5" rx="15" ry="2.6" fill="#0B1E45" opacity="0.18" />
        <circle cx="24" cy="23" r="20" fill={couleur} />
        <circle cx="24" cy="23" r="20" fill={`url(#${id}-g)`} />
        <ellipse cx="18" cy="12" rx="9" ry="4.6" fill="#fff" opacity="0.38" transform="rotate(-22 18 12)" />
        {choisi && <circle cx="24" cy="23" r="21.5" fill="none" stroke="#F97316" strokeWidth="2.5" />}
      </svg>
      <Icone className="relative text-white drop-shadow" style={{ width: taille * 0.46, height: taille * 0.46, marginTop: -taille * 0.04 }} />
    </span>
  );
}

/** « Que se passe-t-il ? » : symptômes en images */
export function SymptomesImages({ valeur, onChoisir, manque }) {
  const [tout, setTout] = useState(false);
  const rang = SYMPTOMES.findIndex((s) => s.nom === valeur);
  const visibles = tout || rang >= 12 ? SYMPTOMES : SYMPTOMES.slice(0, 12);
  return (
    <div>
      <div className={`grid grid-cols-3 sm:grid-cols-4 gap-1.5 rounded-2xl ${manque ? "ring-2 ring-red-200 p-1" : ""}`}>
        {visibles.map((s) => {
          const [Icone, couleur] = imageSymptome(s.nom);
          const choisi = s.nom === valeur;
          return (
            <button key={s.nom} type="button" onClick={() => onChoisir(s.nom)} aria-pressed={choisi}
              className={`flex flex-col items-center gap-1 px-1 py-2 rounded-2xl border text-center transition ${choisi ? "border-ls-orange-500 bg-orange-50 shadow-md" : "border-slate-200 bg-white hover:bg-slate-50 shadow-sm"}`}>
              <Bulle3D Icone={Icone} couleur={couleur} taille={40} choisi={choisi} />
              <span className={`text-[10.5px] leading-tight font-bold mot-entier ${choisi ? "text-ls-orange-700" : "text-[#0B1E45]"}`}>{s.nom.replace(" (à préciser dans la description)", "")}</span>
            </button>
          );
        })}
      </div>
      {rang < 12 && (
        <button type="button" onClick={() => setTout(!tout)} className="mt-1.5 w-full py-1.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold flex items-center justify-center gap-1">
          {tout ? <><ChevronUp className="w-3.5 h-3.5" /> Moins de choix</> : <><ChevronDown className="w-3.5 h-3.5" /> Voir les autres ({SYMPTOMES.length - 12})</>}
        </button>
      )}
    </div>
  );
}

const CAMION = camion3D();
const PELLE = pelle3D();
const estEnginDeChantier = (immat) => getEngin(immat)?.famille === "CHANTIER";

/** Le véhicule en 3D : toucher une partie la choisit */
export function Vehicule3D({ dessin, choisi, onChoisir }) {
  const vb = useMemo(() => cadre(dessin), [dessin]);
  const id = useMemo(() => "v" + Math.random().toString(36).slice(2, 8), []);
  const reperes = Object.entries(dessin.reperes).map(([sys, r]) => {
    const [x, y] = projeter(r.p);
    return { sys, ax: x, ay: y, px: x + r.dx, py: y + r.dy };
  });
  const pct = (x, y) => ({ left: `${((x - vb.x0) / vb.l) * 100}%`, top: `${((y - vb.y0) / vb.h) * 100}%` });
  return (
    <div className="relative w-full select-none" style={{ aspectRatio: `${vb.l} / ${vb.h}` }}>
      <svg viewBox={`${vb.x0} ${vb.y0} ${vb.l} ${vb.h}`} className="absolute inset-0 w-full h-full" role="img" aria-label="Véhicule en 3D : touchez la partie en panne">
        <defs>
          <filter id={`${id}-o`} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9" /></filter>
          <filter id={`${id}-l`} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur in="SourceAlpha" stdDeviation="3.5" result="f" />
            <feFlood floodColor="#F97316" floodOpacity="0.9" /><feComposite in2="f" operator="in" result="h" />
            <feMerge><feMergeNode in="h" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <linearGradient id={`${id}-v`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#9CC3F0" /><stop offset="0.45" stopColor="#2E5B8F" /><stop offset="1" stopColor="#13284A" />
          </linearGradient>
        </defs>
        {dessin.faces.map((f, i) => {
          if (f.ombre) return <path key={i} d={f.d} fill="#0B1E45" opacity="0.22" filter={`url(#${id}-o)`} />;
          const allume = choisi && f.sys === choisi;
          const base = allume ? (f.verre ? "#FDBA74" : f.phare ? "#FFF7ED" : "#FB923C") : f.couleur;
          const fill = f.verre && !allume ? `url(#${id}-v)` : f.phare && !allume ? f.couleur : teinte(base, f.lum);
          return (
            <path key={i} d={f.d} fill={f.anneau ? "none" : fill} fillRule={f.evenodd ? "evenodd" : undefined}
              stroke={f.anneau ? (allume ? "#F97316" : "#0B1E45") : allume ? "#C2410C" : "rgba(11,30,69,0.35)"}
              strokeWidth={f.anneau ? 3.2 : 0.6} strokeLinejoin="round" filter={allume ? `url(#${id}-l)` : undefined}
              opacity={f.verre && !allume ? 0.92 : 1}
              style={f.sys ? { cursor: "pointer" } : undefined} onClick={f.sys ? () => onChoisir(f.sys) : undefined} />
          );
        })}
        {/* « rayon X » : la partie choisie se voit aussi à travers ce qui la cache (vérin, boîte, essieu) */}
        {choisi && (
          <g pointerEvents="none" opacity="0.5">
            {dessin.faces.filter((f) => f.sys === choisi && !f.ombre).map((f, i) => (
              <path key={i} d={f.d} fill={f.anneau ? "none" : teinte("#FB923C", f.lum)} fillRule={f.evenodd ? "evenodd" : undefined} stroke="#C2410C" strokeWidth="0.8" />
            ))}
          </g>
        )}
        {reperes.map((r) => (
          <g key={r.sys} pointerEvents="none">
            <line x1={r.ax} y1={r.ay} x2={r.px} y2={r.py} stroke={r.sys === choisi ? "#F97316" : "#0B1E45"} strokeWidth="1.4" strokeDasharray={r.sys === choisi ? "" : "3 2"} opacity="0.75" />
            <circle cx={r.ax} cy={r.ay} r="3.2" fill={r.sys === choisi ? "#F97316" : "#0B1E45"} stroke="#fff" strokeWidth="1.2" />
          </g>
        ))}
      </svg>
      {reperes.map((r) => {
        const p = PARTIES[r.sys]; const sel = r.sys === choisi;
        return (
          <button key={r.sys} type="button" onClick={() => onChoisir(r.sys)} title={p.nom} aria-label={p.nom} aria-pressed={sel}
            className={`absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full border-2 flex items-center justify-center shadow-lg transition ${sel ? "bg-gradient-to-br from-ls-orange-500 to-ls-orange-600 border-white text-white scale-110 ring-4 ring-orange-200" : "bg-white border-white text-[#0B1E45] hover:scale-105"}`}
            style={pct(r.px, r.py)}>
            <p.Icone className="w-[18px] h-[18px]" />
          </button>
        );
      })}
    </div>
  );
}

/** « Où est le problème ? » : véhicule en 3D + liste des parties */
export function OuEstLeProbleme({ valeur, onChoisir, engin, manque }) {
  const [vue, setVue] = useState(null);
  const pelle = (vue || (estEnginDeChantier(engin) ? "pelle" : "camion")) === "pelle";
  const p = PARTIES[valeur];
  return (
    <div className={`rounded-2xl border bg-gradient-to-b from-sky-50 via-white to-slate-50 p-2 ${manque ? "border-red-300" : "border-slate-200"}`}>
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-[11px] text-slate-500 font-semibold flex items-center gap-1"><CircleDot className="w-3.5 h-3.5 text-ls-orange-500" /> Touchez l'endroit</span>
        <div className="inline-flex rounded-full bg-white border border-slate-200 p-0.5 shadow-sm">
          {[["camion", "Camion", Truck], ["pelle", "Engin", Construction]].map(([k, l, I]) => (
            <button key={k} type="button" onClick={() => setVue(k)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 ${(k === "pelle") === pelle ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white" : "text-slate-600"}`}>
              <I className="w-3.5 h-3.5" />{l}
            </button>
          ))}
        </div>
      </div>
      <Vehicule3D dessin={pelle ? PELLE : CAMION} choisi={valeur} onChoisir={onChoisir} />
      <div className={`mt-1 rounded-xl px-3 py-2 flex items-center gap-2 ${p ? "bg-orange-50 border border-orange-200" : "bg-white border border-dashed border-slate-300"}`}>
        {p ? <Bulle3D Icone={p.Icone} couleur={p.couleur} taille={34} /> : <HelpCircle className="w-5 h-5 text-slate-400" />}
        <span className="min-w-0">
          <span className={`block text-sm font-black ${p ? "text-ls-orange-700" : "text-slate-500"}`}>{p ? p.nom : "Aucune partie choisie"}</span>
          <span className="block text-[11px] text-slate-500">{p ? p.detail : "Touchez le véhicule ou une partie ci-dessous"}</span>
        </span>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {Object.entries(PARTIES).map(([k, x]) => (
          <button key={k} type="button" onClick={() => onChoisir(k)} aria-pressed={k === valeur}
            className={`px-2.5 py-1.5 rounded-full text-[11px] font-bold border flex items-center gap-1 ${k === valeur ? "bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white border-transparent shadow" : "bg-white text-[#0B1E45] border-slate-200"}`}>
            <x.Icone className="w-3.5 h-3.5" />{x.nom}
          </button>
        ))}
      </div>
    </div>
  );
}
