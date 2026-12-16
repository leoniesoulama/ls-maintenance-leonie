// =============================================================
// Image d'une étape du mode d'emploi (16/12/2026) : un téléphone dessiné, l'écran du module avec ses blocs (tuiles,
// champs, boutons, listes…) et l'endroit à toucher entouré en orange avec un doigt qui tape. Dessin vectoriel (SVG) :
// net sur tous les écrans, léger, rien à télécharger. Format des blocs : voir functions/shared/aide/contenu.js.
// =============================================================
import React from "react";

const COUL = {
  bleu: ["#2E78D0", "#EAF2FC", "#1E4D8B"], orange: ["#E97A28", "#FDF0E6", "#B45309"], vert: ["#10B981", "#E7F8F1", "#047857"],
  rouge: ["#DC2626", "#FDECEC", "#B91C1C"], gris: ["#94A3B8", "#F1F5F9", "#475569"], violet: ["#7C3AED", "#F1EAFE", "#6D28D9"],
};
const NAVY = "#0B1E45";
const L = 240; // largeur de l'écran
const M = 12; // marge
/** Texte découpé en lignes (mots entiers) : au plus `max` lignes de `n` caractères */
const lignes = (t, n, max = 3) => {
  const out = [];
  for (const m of String(t ?? "").split(/\s+/).filter(Boolean)) {
    const der = out[out.length - 1];
    if (der !== undefined && (der + " " + m).length <= n) out[out.length - 1] = der + " " + m; else out.push(m);
  }
  if (out.length > max) { out.length = max; out[max - 1] = coupe(out[max - 1] + " …", n); }
  return out.length ? out : [""];
};
const coupe = (t, n) => { const s = String(t ?? ""); return s.length > n ? `${s.slice(0, Math.max(1, n - 1))}…` : s; };
const initiales = (t) => String(t || "").split(/\s+/).filter((m) => /^[A-ZÀ-Ü]/i.test(m)).slice(0, 2).map((m) => m[0]).join("").toUpperCase();

/** Hauteur de chaque bloc */
function hauteur(b) {
  switch (b[0]) {
    case "titre": return 22;
    case "tuiles": return Math.ceil((b[1] || []).length / 3) * 34 + 4;
    case "champ": return 34;
    case "bouton": return 28;
    case "liste": return (b[1] || []).length * 24 + 2;
    case "choix": return 26;
    case "case": return 22;
    case "photo": return 54;
    case "carte": return 40;
    case "alerte": return 16 + lignes(b[1], 40).length * 10;
    case "barre": return 0; // posée en bas
    case "recherche": return 26;
    case "frise": return 36;
    case "etat": return 22;
    default: return 20;
  }
}

function Bloc({ b, y }) {
  const larg = L - 2 * M;
  switch (b[0]) {
    case "titre":
      return <text x={M} y={y + 15} fontSize="11" fontWeight="800" fill={NAVY}>{coupe(b[1], 38)}</text>;
    case "tuiles": {
      const t = b[1] || [];
      const w = (larg - 2 * 6) / 3;
      return <g>{t.map((lib, i) => {
        const x = M + (i % 3) * (w + 6); const yy = y + Math.floor(i / 3) * 34;
        const choisi = b[2] === i;
        return (<g key={i}>
          <rect x={x} y={yy} width={w} height={30} rx="7" fill={choisi ? COUL.orange[1] : "#fff"} stroke={choisi ? COUL.orange[0] : "#E2E8F0"} strokeWidth={choisi ? 1.6 : 1} />
          <circle cx={x + 10} cy={yy + 15} r="4.5" fill={choisi ? COUL.orange[0] : COUL.bleu[0]} opacity={choisi ? 1 : 0.35} />
          <text x={x + 18} y={yy + 18.5} fontSize="8" fontWeight="700" fill={NAVY}>{coupe(lib, 11)}</text>
        </g>);
      })}</g>;
    }
    case "champ":
      return (<g>
        <text x={M} y={y + 8} fontSize="7.5" fontWeight="800" fill={NAVY}>{coupe(b[1], 40)}</text>
        <rect x={M} y={y + 12} width={larg} height={20} rx="6" fill="#fff" stroke="#CBD5E1" />
        <text x={M + 7} y={y + 25.5} fontSize="8.5" fill="#334155">{coupe(b[2], 38)}</text>
      </g>);
    case "bouton": {
      const c = COUL[b[2]] || COUL.bleu;
      const plein = b[2] !== "gris";
      return (<g>
        <rect x={M} y={y + 2} width={larg} height={23} rx="8" fill={plein ? c[0] : "#fff"} stroke={plein ? "none" : "#CBD5E1"} />
        <text x={L / 2} y={y + 17} fontSize="8.5" fontWeight="800" textAnchor="middle" fill={plein ? "#fff" : c[2]}>{coupe(b[1], 40)}</text>
      </g>);
    }
    case "liste":
      return <g>{(b[1] || []).map((lib, i) => {
        const yy = y + i * 24;
        return (<g key={i}>
          <rect x={M} y={yy} width={larg} height={21} rx="6" fill="#fff" stroke="#E2E8F0" />
          <circle cx={M + 11} cy={yy + 10.5} r="7" fill={COUL.bleu[1]} />
          <text x={M + 11} y={yy + 13.5} fontSize="6.5" fontWeight="800" textAnchor="middle" fill={COUL.bleu[2]}>{initiales(lib) || "•"}</text>
          <text x={M + 23} y={yy + 13.5} fontSize="8" fontWeight="600" fill={NAVY}>{coupe(lib, b[2] ? 24 : 37)}</text>
          {b[2] && (<g>
            <rect x={L - M - 62} y={yy + 4} width={58} height={13} rx="6.5" fill={COUL.orange[1]} />
            <text x={L - M - 33} y={yy + 13} fontSize="6.5" fontWeight="800" textAnchor="middle" fill={COUL.orange[2]}>{coupe(b[2], 15)}</text>
          </g>)}
        </g>);
      })}</g>;
    case "choix": {
      const t = b[1] || [];
      const w = (larg - (t.length - 1) * 5) / Math.max(1, t.length);
      return <g>{t.map((lib, i) => {
        const x = M + i * (w + 5); const choisi = b[2] === i;
        return (<g key={i}>
          <rect x={x} y={y + 2} width={w} height={21} rx="10.5" fill={choisi ? COUL.bleu[0] : "#fff"} stroke={choisi ? "none" : "#CBD5E1"} />
          <text x={x + w / 2} y={y + 15.5} fontSize="7.5" fontWeight="800" textAnchor="middle" fill={choisi ? "#fff" : "#334155"}>{coupe(lib, Math.max(4, Math.floor(w / 4.6)))}</text>
        </g>);
      })}</g>;
    }
    case "case":
      return (<g>
        <rect x={M} y={y + 4} width={13} height={13} rx="3" fill={b[2] ? COUL.vert[0] : "#fff"} stroke={b[2] ? "none" : "#94A3B8"} />
        {b[2] && <path d={`M${M + 3} ${y + 10.5} l3 3 l5 -6`} stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" />}
        <text x={M + 19} y={y + 14} fontSize="8" fontWeight="600" fill={NAVY}>{coupe(b[1], 40)}</text>
      </g>);
    case "photo":
      return (<g>
        <rect x={M} y={y + 2} width={larg} height={48} rx="8" fill="#F8FAFC" stroke="#94A3B8" strokeDasharray="4 3" />
        <rect x={L / 2 - 13} y={y + 12} width={26} height={18} rx="4" fill={COUL.bleu[0]} />
        <circle cx={L / 2} cy={y + 21} r="5.5" fill="#fff" />
        <circle cx={L / 2} cy={y + 21} r="3" fill={COUL.bleu[0]} />
        <text x={L / 2} y={y + 43} fontSize="7.5" fontWeight="700" textAnchor="middle" fill="#475569">{coupe(b[1], 40)}</text>
      </g>);
    case "carte":
      return (<g>
        <rect x={M} y={y + 2} width={larg} height={35} rx="8" fill="#fff" stroke="#E2E8F0" />
        <rect x={M} y={y + 2} width={4} height={35} rx="2" fill={COUL.bleu[0]} />
        <text x={M + 11} y={y + 16} fontSize="8.5" fontWeight="800" fill={NAVY}>{coupe(b[1], 36)}</text>
        <text x={M + 11} y={y + 29} fontSize="7.5" fill="#64748B">{coupe(b[2], 40)}</text>
      </g>);
    case "alerte": {
      const c = COUL[b[2]] || COUL.orange;
      return (<g>
        <rect x={M} y={y + 2} width={larg} height={11 + lignes(b[1], 40).length * 10} rx="7" fill={c[1]} stroke={c[0]} strokeOpacity="0.5" />
        <circle cx={M + 11} cy={y + 12.5} r="5" fill={c[0]} />
        <text x={M + 11} y={y + 15.5} fontSize="7.5" fontWeight="900" textAnchor="middle" fill="#fff">!</text>
        {lignes(b[1], 40).map((l, i) => <text key={i} x={M + 21} y={y + 15.5 + i * 10} fontSize="7.8" fontWeight="700" fill={c[2]}>{l}</text>)}
      </g>);
    }
    case "recherche":
      return (<g>
        <rect x={M} y={y + 2} width={larg} height={21} rx="10.5" fill="#fff" stroke="#CBD5E1" />
        <circle cx={M + 12} cy={y + 11.5} r="4" fill="none" stroke="#64748B" strokeWidth="1.5" />
        <path d={`M${M + 15} ${y + 14.5} l3 3`} stroke="#64748B" strokeWidth="1.5" strokeLinecap="round" />
        <text x={M + 24} y={y + 16} fontSize="8" fill="#475569">{coupe(b[1], 36)}</text>
      </g>);
    case "frise": {
      const t = b[1] || []; const faites = b[2] || 0;
      const pas = t.length > 1 ? (larg - 30) / (t.length - 1) : 0;
      return (<g>
        <line x1={M + 15} y1={y + 11} x2={M + 15 + pas * (t.length - 1)} y2={y + 11} stroke="#CBD5E1" strokeWidth="2" />
        {t.map((lib, i) => {
          const x = M + 15 + i * pas; const fait = i < faites; const encours = i === faites;
          return (<g key={i}>
            <circle cx={x} cy={y + 11} r="7" fill={fait ? COUL.vert[0] : encours ? COUL.orange[0] : "#fff"} stroke={fait || encours ? "none" : "#94A3B8"} />
            {fait && <path d={`M${x - 3} ${y + 11} l2 2.5 l4 -4.5`} stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" />}
            <text x={x} y={y + 30} fontSize="6.8" fontWeight="700" textAnchor="middle" fill="#334155">{coupe(lib, 12)}</text>
          </g>);
        })}
      </g>);
    }
    case "etat": {
      const c = COUL[b[2]] || COUL.bleu;
      const w = Math.min(larg, 30 + String(b[1]).length * 4.6);
      return (<g>
        <rect x={M} y={y + 3} width={w} height={16} rx="8" fill={c[1]} stroke={c[0]} strokeOpacity="0.6" />
        <circle cx={M + 9} cy={y + 11} r="3" fill={c[0]} />
        <text x={M + 16} y={y + 14} fontSize="7.5" fontWeight="800" fill={c[2]}>{coupe(b[1], 40)}</text>
      </g>);
    }
    default: return null;
  }
}

function Barre({ b, y }) {
  const t = b[1] || [];
  const w = L / Math.max(1, t.length);
  return (<g>
    <rect x={6} y={y} width={L - 12} height={30} rx="15" fill="#fff" stroke="#E2E8F0" />
    {t.map((lib, i) => {
      const x = 6 + i * ((L - 12) / t.length) + (L - 12) / t.length / 2;
      const actif = b[2] === i;
      return (<g key={i}>
        <circle cx={x} cy={y + 11} r="4" fill={actif ? COUL.orange[0] : "#94A3B8"} />
        <text x={x} y={y + 24} fontSize="6.5" fontWeight={actif ? "800" : "600"} textAnchor="middle" fill={actif ? NAVY : "#64748B"}>{coupe(lib, Math.floor(w / 4.2))}</text>
      </g>);
    })}
  </g>);
}

/** Image d'une étape. `n` : numéro de l'étape (pastille). */
export default function Illustration({ img, n = null, className = "" }) {
  if (!img) return null;
  const blocs = (img.b || []).filter((b) => b[0] !== "barre");
  const barre = (img.b || []).find((b) => b[0] === "barre");
  const focus = img.f !== undefined && img.f !== null ? img.b[img.f] : null;
  const yDebut = 58;
  let y = yDebut;
  const pos = new Map();
  for (const b of blocs) { pos.set(b, y); y += hauteur(b) + 7; }
  const yBarre = Math.max(y + 4, 230);
  const H = barre ? yBarre + 38 : Math.max(y + 10, 170);
  // Endroit à toucher : un bloc, ou un élément choisi dans des tuiles / choix
  let zone = null;
  if (focus) {
    if (focus[0] === "barre") {
      const t = focus[1] || []; const i = focus[2] ?? 0; const w = (L - 12) / Math.max(1, t.length);
      zone = { x: 6 + i * w + 2, y: yBarre + 1, w: w - 4, h: 28 };
    } else {
      const yy = pos.get(focus);
      zone = { x: M - 3, y: yy - 1, w: L - 2 * M + 6, h: hauteur(focus) + 1 };
      if (focus[0] === "tuiles" && Number.isInteger(focus[2])) {
        const w = (L - 2 * M - 12) / 3; const i = focus[2];
        zone = { x: M + (i % 3) * (w + 6) - 3, y: yy + Math.floor(i / 3) * 34 - 3, w: w + 6, h: 36 };
      }
      if (focus[0] === "choix" && Number.isInteger(focus[2])) {
        const t = focus[1]; const w = (L - 2 * M - (t.length - 1) * 5) / t.length; const i = focus[2];
        zone = { x: M + i * (w + 5) - 3, y: yy - 1, w: w + 6, h: 27 };
      }
    }
  }
  const doigt = zone ? { x: Math.min(zone.x + zone.w - 14, L - 22), y: zone.y + zone.h - 4 } : null;
  return (
    <svg viewBox={`-10 -10 ${L + 20} ${H + 20}`} className={`w-full h-auto ${className}`} role="img" aria-label={img.t || "Illustration"}>
      <defs>
        <linearGradient id="aide-entete" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#0B1E45" /><stop offset="1" stopColor="#1E4D8B" /></linearGradient>
      </defs>
      {/* Téléphone */}
      <rect x={-6} y={-6} width={L + 12} height={H + 12} rx="22" fill="#0F172A" />
      <rect x={0} y={0} width={L} height={H} rx="17" fill="#F8FAFC" />
      {/* En-tête du module */}
      <path d={`M0 17 a17 17 0 0 1 17 -17 h${L - 34} a17 17 0 0 1 17 17 v14 h-${L} z`} fill="url(#aide-entete)" />
      <text x={M} y={19} fontSize="8.5" fontWeight="900" fill="#fff">LS <tspan fill="#F59E5B">LOGISTIC</tspan></text>
      <text x={M + 62} y={19} fontSize="6.5" fontWeight="700" fill="#CBD5E1" letterSpacing="1.2">{coupe(String(img.e || "").toUpperCase(), 22)}</text>
      <circle cx={L - 18} cy={15.5} r="6" fill="none" stroke="#fff" strokeOpacity="0.6" />
      {/* Titre de l'écran */}
      <rect x={M} y={36} width={L - 2 * M} height={17} rx="8" fill="#E8F0FB" />
      <text x={M + 8} y={47.5} fontSize="8.5" fontWeight="800" fill={NAVY}>{coupe(img.t, 40)}</text>
      {blocs.map((b, i) => <Bloc key={i} b={b} y={pos.get(b)} />)}
      {barre && <Barre b={barre} y={yBarre} />}
      {/* Endroit à toucher */}
      {zone && (<g>
        <rect x={zone.x} y={zone.y} width={zone.w} height={zone.h} rx="9" fill="none" stroke="#E97A28" strokeWidth="2.4">
          <animate attributeName="stroke-opacity" values="1;0.35;1" dur="1.6s" repeatCount="indefinite" />
        </rect>
        <circle cx={doigt.x} cy={doigt.y} r="9" fill="#E97A28" fillOpacity="0.25">
          <animate attributeName="r" values="6;13;6" dur="1.6s" repeatCount="indefinite" />
        </circle>
        {/* Doigt */}
        <g transform={`translate(${doigt.x - 6} ${doigt.y - 4})`}>
          <path d="M5 0 c1.6 0 2.6 1 2.6 2.6 v7.2 l1.2 -0.6 c1.4 -0.6 2.8 0.4 2.8 1.8 v0.4 c1 -0.5 2.4 0 2.6 1.2 c1.2 -0.4 2.4 0.4 2.4 1.6 v5.4 c0 3.2 -2.6 5.6 -5.8 5.6 h-2.6 c-2 0 -3.8 -1 -4.8 -2.6 l-3.8 -6 c-0.8 -1.2 0.6 -2.6 1.8 -1.8 l1.4 1 v-12.2 c0 -1.6 1 -2.6 2.2 -2.6 z"
            fill="#fff" stroke="#0F172A" strokeWidth="1.2" strokeLinejoin="round" />
        </g>
      </g>)}
      {n !== null && (<g>
        <circle cx={L - 6} cy={42} r="13" fill="#E97A28" stroke="#fff" strokeWidth="2.5" />
        <text x={L - 6} y={46.5} fontSize="12" fontWeight="900" textAnchor="middle" fill="#fff">{n}</text>
      </g>)}
    </svg>
  );
}
