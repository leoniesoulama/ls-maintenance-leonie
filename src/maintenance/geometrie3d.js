// =============================================================
// Images en 3D pour aider le chauffeur à déclarer une panne (v564, Mme SOULAMA, 22/12/2026 : « des images 3D pour aider
// le chauffeur »). Un camion benne et une pelle dessinés en volume (projection isométrique, faces ombrées selon la
// lumière), chaque pièce rattachée à un système (moteur, freinage, pneus…). Calcul pur : aucune dépendance React.
// =============================================================
const C = Math.cos(Math.PI / 6);
const K = 26; // pixels par mètre
const LUMIERE = (() => { const l = [0.3, 0.6, 1]; const n = Math.hypot(...l); return l.map((x) => x / n); })();

/** Point du monde (x = longueur, avant vers les x positifs ; y = largeur, côté visible en y grand ; z = hauteur) → écran */
export const projeter = ([x, y, z]) => [(x - y) * C * K, (x + y) * 0.5 * K - z * K];

const chemin = (pts) => "M" + pts.map((p) => projeter(p).map((n) => n.toFixed(1)).join(",")).join("L") + "Z";
const eclairage = (n) => {
  const l = Math.hypot(...n) || 1;
  const d = (n[0] * LUMIERE[0] + n[1] * LUMIERE[1] + n[2] * LUMIERE[2]) / l;
  return 0.58 + 0.5 * Math.max(0, d);
};

/**
 * Prisme convexe extrudé le long de y (profil dans le plan x-z, de y0 à y1). Seules les faces vues sont rendues.
 * @returns faces [{ d, lum, couleur, sys }]
 */
export function prismeY(profil, y0, y1, couleur, sys = "", opts = {}) {
  const cx = profil.reduce((s, p) => s + p[0], 0) / profil.length;
  const cz = profil.reduce((s, p) => s + p[1], 0) / profil.length;
  const faces = [];
  for (let i = 0; i < profil.length; i++) {
    const p = profil[i]; const q = profil[(i + 1) % profil.length];
    let n = [q[1] - p[1], -(q[0] - p[0])];
    const m = [(p[0] + q[0]) / 2 - cx, (p[1] + q[1]) / 2 - cz];
    if (n[0] * m[0] + n[1] * m[1] < 0) n = [-n[0], -n[1]];
    if (n[0] + n[1] <= 1e-9) continue; // face tournée vers l'arrière
    faces.push({ d: chemin([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]), lum: eclairage([n[0], 0, n[1]]), couleur, sys, ...opts });
  }
  faces.push({ d: chemin(profil.map(([x, z]) => [x, y1, z])), lum: eclairage([0, 1, 0]), couleur, sys, ...opts });
  return faces;
}

/** Prisme convexe extrudé le long de x (profil dans le plan y-z) */
export function prismeX(profil, x0, x1, couleur, sys = "", opts = {}) {
  const cy = profil.reduce((s, p) => s + p[0], 0) / profil.length;
  const cz = profil.reduce((s, p) => s + p[1], 0) / profil.length;
  const faces = [];
  for (let i = 0; i < profil.length; i++) {
    const p = profil[i]; const q = profil[(i + 1) % profil.length];
    let n = [q[1] - p[1], -(q[0] - p[0])];
    const m = [(p[0] + q[0]) / 2 - cy, (p[1] + q[1]) / 2 - cz];
    if (n[0] * m[0] + n[1] * m[1] < 0) n = [-n[0], -n[1]];
    if (n[0] + n[1] <= 1e-9) continue;
    faces.push({ d: chemin([[x0, p[0], p[1]], [x0, q[0], q[1]], [x1, q[0], q[1]], [x1, p[0], p[1]]]), lum: eclairage([0, n[0], n[1]]), couleur, sys, ...opts });
  }
  faces.push({ d: chemin(profil.map(([y, z]) => [x1, y, z])), lum: eclairage([1, 0, 0]), couleur, sys, ...opts });
  return faces;
}

/** Pavé (x0, y0, z0) de dimensions (dx, dy, dz) */
export const pave = (x0, y0, z0, dx, dy, dz, couleur, sys, opts) =>
  prismeY([[x0, z0], [x0 + dx, z0], [x0 + dx, z0 + dz], [x0, z0 + dz]], y0, y0 + dy, couleur, sys, opts);

const cercle = (cx, cz, r, n = 22) => Array.from({ length: n }, (_, i) => { const t = (i / n) * 2 * Math.PI; return [cx + r * Math.cos(t), cz + r * Math.sin(t)]; });

/** Surface plate posée sur le plan y = cste (profil x-z) ou x = cste (profil y-z) */
const surY = (profil, y, couleur, sys, opts = {}) => ({ d: chemin(profil.map(([x, z]) => [x, y, z])), lum: eclairage([0, 1, 0]), couleur, sys, ...opts });
const surX = (profil, x, couleur, sys, opts = {}) => ({ d: chemin(profil.map(([y, z]) => [x, y, z])), lum: eclairage([1, 0, 0]), couleur, sys, ...opts });

/** Roue : pneu (pneumatiques), jante et tambour (freinage) ; yExt = face extérieure */
function roue(cx, yExt, R, largeur, proche = true, centre = "freinage") {
  const yInt = yExt - largeur;
  const f = prismeY(cercle(cx, R, R), yInt, yExt, "#2B2F36", "pneumatiques");
  if (!proche) return f;
  // sculptures du pneu sur la face
  f.push(surY(cercle(cx, R, R * 0.8), yExt + 0.001, "#3A3F47", "pneumatiques"));
  f.push(surY(cercle(cx, R, R * 0.62), yExt + 0.002, "#B9C2CE", centre));
  f.push(surY(cercle(cx, R, R * 0.42), yExt + 0.003, "#8E99A8", centre));
  f.push(surY(cercle(cx, R, R * 0.16), yExt + 0.004, "#5D6775", centre));
  return f;
}

/** Ressort à lames (suspension) au-dessus d'un essieu */
const ressort = (cx, y, z, long) => pave(cx - long / 2, y, z, long, 0.12, 0.12, "#4B5563", "suspension");

/** Benne basculante ouverte, légèrement levée (angle en degrés), pivot à l'arrière */
function benne(x0, x1, y0, y1, z0, h, angle, couleur) {
  const a = (angle * Math.PI) / 180; const px = x0; const pz = z0;
  const tourne = ([x, y, z]) => { const dx = x - px; const dz = z - pz; return [px + dx * Math.cos(a) - dz * Math.sin(a), y, pz + dx * Math.sin(a) + dz * Math.cos(a)]; };
  const vect = (a2, b2, c2) => { const u = [b2[0] - a2[0], b2[1] - a2[1], b2[2] - a2[2]]; const v = [c2[0] - a2[0], c2[1] - a2[1], c2[2] - a2[2]]; return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; };
  const face = (pts, coul, sens = 1) => { const p = pts.map(tourne); let n = vect(p[0], p[1], p[2]); n = n.map((x) => x * sens); return { d: chemin(p), lum: eclairage(n), couleur: coul, sys: "carrosserie" }; };
  const t = 0.12; const prof = h - 0.25; const z1 = z0 + h;
  const intC = "#5F6B7A";
  return [
    // intérieur : fond, paroi arrière, paroi du fond (côté opposé)
    face([[x0 + t, y0 + t, z1 - prof], [x1 - t, y0 + t, z1 - prof], [x1 - t, y1 - t, z1 - prof], [x0 + t, y1 - t, z1 - prof]], intC, 1),
    face([[x0 + t, y0 + t, z1 - prof], [x0 + t, y1 - t, z1 - prof], [x0 + t, y1 - t, z1], [x0 + t, y0 + t, z1]], "#6B7787", -1),
    face([[x0 + t, y0 + t, z1 - prof], [x0 + t, y0 + t, z1], [x1 - t, y0 + t, z1], [x1 - t, y0 + t, z1 - prof]], "#7A8696", -1),
    // extérieur : avant, côté visible, rebord du haut
    face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], couleur, 1),
    face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], couleur, -1),
    // nervures du côté visible
    ...[0.25, 0.5, 0.75].map((r) => face([[x0 + (x1 - x0) * r - 0.05, y1 + 0.01, z0], [x0 + (x1 - x0) * r + 0.05, y1 + 0.01, z0], [x0 + (x1 - x0) * r + 0.05, y1 + 0.01, z1], [x0 + (x1 - x0) * r - 0.05, y1 + 0.01, z1]], "#8794A6", -1)),
    { ...face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], "#C7D0DB", 1), d: chemin([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]].map(tourne)) + chemin([[x0 + t, y0 + t, z1], [x0 + t, y1 - t, z1], [x1 - t, y1 - t, z1], [x1 - t, y0 + t, z1]].map(tourne)), evenodd: true },
  ].concat([{ point: tourne([x1, (y0 + y1) / 2, z0]) }]);
}

/** Ombre au sol */
const ombre = (pts) => ({ d: chemin(pts.map(([x, y]) => [x, y, 0])), ombre: true });

// ---------------------------------------------------------------- Camion benne
const R = 0.56; const W = 2.5;
const ESSIEUX = { avant: 7.0, milieu: 3.6, arriere: 2.2 };

export function camion3D() {
  const f = [];
  f.push(ombre([[-0.3, -0.3], [9.1, -0.3], [9.1, W + 0.4], [-0.3, W + 0.4]]));
  // roues du côté opposé (à moitié cachées)
  for (const x of Object.values(ESSIEUX)) f.push(...roue(x, 0.42, R, 0.42, false));
  // essieu avant (direction) et barre de direction
  f.push(...prismeX([[0.3, R - 0.07], [2.2, R - 0.07], [2.2, R + 0.07], [0.3, R + 0.07]], ESSIEUX.avant - 0.08, ESSIEUX.avant + 0.08, "#3B4250", "direction"));
  // châssis (longerons)
  f.push(...pave(0.2, 0.55, 0.78, 8.2, 1.4, 0.3, "#30353D", ""));
  // transmission : boîte de vitesses et arbre jusqu'au pont
  f.push(...pave(5.9, 0.85, 0.5, 0.75, 0.8, 0.42, "#59616E", "transmission"));
  f.push(...prismeX([[1.15, 0.52], [1.35, 0.52], [1.35, 0.68], [1.15, 0.68]], 3.65, 5.9, "#7A8392", "transmission"));
  f.push(...pave(3.35, 0.7, 0.36, 0.55, 1.1, 0.42, "#59616E", "transmission"));
  f.push(...pave(1.95, 0.7, 0.36, 0.55, 1.1, 0.42, "#59616E", "transmission"));
  // suspension : ressorts au-dessus des essieux
  f.push(...ressort(2.9, 1.98, 1.06, 2.2));
  f.push(...ressort(ESSIEUX.avant, 1.98, 1.06, 1.4));
  // réservoir (côté visible) et caisse à batteries
  f.push(...pave(4.55, 1.95, 0.74, 0.85, 0.48, 0.48, "#9AA4B2", ""));
  f.push(...pave(5.5, 1.98, 0.74, 0.55, 0.45, 0.42, "#2F6FD0", "electricite"));
  f.push(...pave(5.56, 2.43, 0.92, 0.12, 0.02, 0.08, "#FACC15", "electricite"));
  // vérin de benne (hydraulique)
  const b = benne(0.35, 5.95, 0, W, 1.32, 1.6, 7, "#9AA6B6");
  const avantBenne = b.pop().point;
  f.push(...prismeY([[5.72, 1.05], [5.92, 1.05], [avantBenne[0] - 0.02, avantBenne[2]], [avantBenne[0] - 0.24, avantBenne[2]]], 1.05, 1.45, "#C9D2DD", "hydraulique"));
  f.push(...prismeY([[5.7, 1.05], [5.95, 1.05], [5.88, 1.6], [5.74, 1.6]], 1.0, 1.5, "#8C97A6", "hydraulique"));
  f.push(...b);
  // cabine
  f.push(...pave(6.35, 0.05, 1.08, 2.2, W - 0.1, 2.4, "#2E78D0", "carrosserie"));
  // toit arrondi
  f.push(...prismeY([[6.35, 3.48], [8.55, 3.48], [8.45, 3.62], [6.45, 3.62]], 0.1, W - 0.1, "#3A86E0", "carrosserie"));
  // pare-brise
  f.push(surX([[0.25, 2.3], [W - 0.25, 2.3], [W - 0.3, 3.3], [0.3, 3.3]], 8.551, "#1E3A5F", "carrosserie", { verre: true }));
  // vitre latérale et portière
  f.push(surY([[7.05, 2.3], [8.25, 2.3], [8.25, 3.2], [7.05, 3.2]], W - 0.049, "#1E3A5F", "carrosserie", { verre: true }));
  f.push(surY([[6.95, 1.25], [8.35, 1.25], [8.35, 3.28], [6.95, 3.28]], W - 0.05, "#2A6CBD", "carrosserie", { contour: true }));
  f.push(surY([[7.1, 2.05], [7.4, 2.05], [7.4, 2.13], [7.1, 2.13]], W - 0.045, "#D6DEE8", "carrosserie"));
  // marche-pied
  f.push(...pave(7.0, W - 0.25, 0.9, 1.2, 0.3, 0.1, "#3B4250", "carrosserie"));
  // rétroviseur
  f.push(...pave(8.35, W - 0.02, 2.55, 0.08, 0.18, 0.5, "#1F2937", "carrosserie"));
  // calandre (moteur) et phares (électricité) sur la face avant
  f.push(surX([[0.75, 1.3], [1.75, 1.3], [1.75, 2.05], [0.75, 2.05]], 8.552, "#1F2937", "moteur"));
  for (let i = 0; i < 4; i++) f.push(surX([[0.82, 1.38 + i * 0.17], [1.68, 1.38 + i * 0.17], [1.68, 1.45 + i * 0.17], [0.82, 1.45 + i * 0.17]], 8.553, "#4B5563", "moteur"));
  f.push(surX([[0.18, 1.35], [0.62, 1.35], [0.62, 1.6], [0.18, 1.6]], 8.552, "#FEF3C7", "electricite", { phare: true }));
  f.push(surX([[1.88, 1.35], [2.32, 1.35], [2.32, 1.6], [1.88, 1.6]], 8.552, "#FEF3C7", "electricite", { phare: true }));
  // pare-chocs
  f.push(...pave(8.55, 0.05, 0.82, 0.22, W - 0.1, 0.36, "#9CA3AF", "carrosserie"));
  // roues du côté visible
  for (const x of [ESSIEUX.arriere, ESSIEUX.milieu]) f.push(...roue(x, W + 0.02, R, 0.42));
  f.push(...roue(ESSIEUX.avant, W + 0.02, R, 0.42, true, "direction"));
  // garde-boue avant
  f.push(...prismeY([[6.3, 1.12], [7.75, 1.12], [7.6, 1.32], [6.45, 1.32]], W - 0.35, W + 0.05, "#1F2937", "carrosserie"));
  return {
    faces: f,
    reperes: {
      carrosserie: { p: [3.0, W, 2.4], dx: -42, dy: -80 },
      hydraulique: { p: [5.75, 1.25, 1.9], dx: 20, dy: -92 },
      suspension: { p: [2.9, 2.1, 1.12], dx: -76, dy: -14 },
      pneumatiques: { p: [ESSIEUX.arriere, W + 0.02, R - 0.45], dx: -40, dy: 36 },
      freinage: { p: [ESSIEUX.milieu, W + 0.02, R], dx: -12, dy: 64 },
      transmission: { p: [4.8, 1.25, 0.6], dx: -26, dy: 78 },
      electricite: { p: [5.78, 2.43, 0.95], dx: 22, dy: 70 },
      direction: { p: [ESSIEUX.avant, W + 0.02, R], dx: 46, dy: 42 },
      moteur: { p: [8.6, 1.25, 1.62], dx: 54, dy: -10 },
    },
  };
}

// ---------------------------------------------------------------- Pelle sur chenilles
export function pelle3D() {
  const f = [];
  f.push(ombre([[-0.4, -0.3], [7.4, -0.3], [7.4, 2.9], [-0.4, 2.9]]));
  const chenille = (y0, y1) => {
    const prof = [[0.25, 0.05], [3.95, 0.05], [4.4, 0.45], [3.95, 0.85], [0.25, 0.85], [-0.2, 0.45]];
    const r = prismeY(prof, y0, y1, "#2B2F36", "equipement");
    for (let i = 0; i < 9; i++) r.push(surY([[0.2 + i * 0.43, 0.06], [0.42 + i * 0.43, 0.06], [0.42 + i * 0.43, 0.84], [0.2 + i * 0.43, 0.84]], y1 + 0.002, "#3E444D", "equipement"));
    r.push(surY(cercle(0.25, 0.45, 0.32), y1 + 0.003, "#6B7280", "transmission")); // barbotin : moteur de translation
    r.push(surY(cercle(3.95, 0.45, 0.32), y1 + 0.003, "#6B7280", "equipement"));
    return r;
  };
  f.push(...chenille(0, 0.6));
  f.push(...pave(0.5, 0.6, 0.35, 3.2, 1.4, 0.45, "#3B4250", "equipement"));
  f.push(...chenille(2.0, 2.6));
  // tourelle et contrepoids
  f.push(...pave(0.35, 0.25, 0.95, 3.4, 2.1, 0.95, "#F2B31B", "carrosserie"));
  f.push(...prismeY([[0.0, 0.95], [0.45, 0.95], [0.45, 1.85], [0.1, 1.85]], 0.25, 2.35, "#D69A0F", "carrosserie"));
  // capot moteur et grilles
  f.push(...pave(0.35, 0.35, 1.9, 1.7, 1.5, 0.28, "#E0A512", "moteur"));
  for (let i = 0; i < 4; i++) f.push(surY([[0.55 + i * 0.35, 1.2], [0.75 + i * 0.35, 1.2], [0.75 + i * 0.35, 1.75], [0.55 + i * 0.35, 1.75]], 2.352, "#3B3F46", "moteur"));
  f.push(...pave(0.7, 0.6, 2.18, 0.14, 0.14, 0.45, "#374151", "moteur"));
  // flèche, balancier, godet (équipement) avec vérins (hydraulique)
  f.push(...prismeY([[3.3, 1.55], [3.9, 1.35], [5.35, 3.35], [5.05, 3.7]], 1.05, 1.5, "#F2B31B", "equipement"));
  f.push(...prismeY([[5.0, 3.72], [5.4, 3.32], [6.6, 1.55], [6.35, 1.35]], 1.08, 1.47, "#F2B31B", "equipement"));
  f.push(...prismeY([[6.3, 1.45], [6.75, 1.5], [7.1, 0.9], [6.85, 0.35], [6.35, 0.3]], 0.85, 1.7, "#4B5563", "equipement"));
  f.push(surY([[6.38, 0.32], [6.48, 0.12], [6.58, 0.32]], 1.705, "#9CA3AF", "equipement"));
  f.push(surY([[6.62, 0.33], [6.72, 0.13], [6.82, 0.34]], 1.705, "#9CA3AF", "equipement"));
  f.push(...prismeY([[3.45, 1.45], [3.62, 1.38], [4.75, 2.85], [4.6, 2.95]], 1.5, 1.62, "#C9D2DD", "hydraulique"));
  f.push(...prismeY([[4.95, 3.45], [5.12, 3.55], [6.15, 2.05], [6.0, 1.95]], 1.47, 1.58, "#C9D2DD", "hydraulique"));
  // cabine
  f.push(...pave(2.4, 1.45, 1.9, 1.3, 0.95, 1.55, "#E7ECF2", "carrosserie"));
  f.push(surY([[2.55, 2.1], [3.55, 2.1], [3.55, 3.3], [2.55, 3.3]], 2.401, "#1E3A5F", "carrosserie", { verre: true }));
  f.push(surX([[1.55, 2.1], [2.3, 2.1], [2.3, 3.3], [1.55, 3.3]], 3.701, "#1E3A5F", "carrosserie", { verre: true }));
  // phares de travail (électricité)
  f.push(...pave(3.72, 1.55, 3.3, 0.1, 0.25, 0.14, "#FEF3C7", "electricite", { phare: true }));
  f.push(...pave(3.72, 2.05, 3.3, 0.1, 0.25, 0.14, "#FEF3C7", "electricite", { phare: true }));
  return {
    faces: f,
    reperes: {
      moteur: { p: [1.2, 1.1, 2.18], dx: -26, dy: -46 },
      electricite: { p: [3.8, 1.8, 3.37], dx: 14, dy: -54 },
      hydraulique: { p: [4.1, 1.56, 2.2], dx: 56, dy: -44 },
      equipement: { p: [6.7, 1.3, 0.9], dx: 40, dy: 32 },
      carrosserie: { p: [3.0, 2.4, 2.6], dx: -78, dy: -2 },
      transmission: { p: [0.25, 2.6, 0.45], dx: -22, dy: 50 },
    },
  };
}

/** Cadre (viewBox) d'un dessin : le véhicule (marge 10) et ses repères (marge 22, la moitié d'un bouton) */
export function cadre(dessin, marge = 10, margeRepere = 22) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  const ajoute = (x, y, m) => { b[0] = Math.min(b[0], x - m); b[1] = Math.min(b[1], y - m); b[2] = Math.max(b[2], x + m); b[3] = Math.max(b[3], y + m); };
  for (const f of dessin.faces) if (!f.ombre) for (const m of f.d.matchAll(/(-?\d+\.?\d*),(-?\d+\.?\d*)/g)) ajoute(+m[1], +m[2], marge);
  for (const r of Object.values(dessin.reperes || {})) { const [x, y] = projeter(r.p); ajoute(x + r.dx, y + r.dy, margeRepere); }
  return { x0: b[0], y0: b[1], l: b[2] - b[0], h: b[3] - b[1] };
}

/** Couleur ombrée selon la lumière (lum 0.58 à 1.08) */
export function teinte(hex, lum) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v * lum))));
  return `rgb(${c.join(",")})`;
}

/** Prisme convexe extrudé le long de z (profil dans le plan x-y), du bas z0 au haut z1 */
export function prismeZ(profil, z0, z1, couleur, sys = "", opts = {}) {
  const cx = profil.reduce((s, p) => s + p[0], 0) / profil.length;
  const cy = profil.reduce((s, p) => s + p[1], 0) / profil.length;
  const faces = [];
  for (let i = 0; i < profil.length; i++) {
    const p = profil[i]; const q = profil[(i + 1) % profil.length];
    let n = [q[1] - p[1], -(q[0] - p[0])];
    const m = [(p[0] + q[0]) / 2 - cx, (p[1] + q[1]) / 2 - cy];
    if (n[0] * m[0] + n[1] * m[1] < 0) n = [-n[0], -n[1]];
    if (n[0] + n[1] <= 1e-9) continue;
    faces.push({ d: chemin([[p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1], [p[0], p[1], z1]]), lum: eclairage([n[0], n[1], 0]), couleur, sys, ...opts });
  }
  faces.push({ d: chemin(profil.map(([x, y]) => [x, y, z1])), lum: eclairage([0, 0, 1]), couleur, sys, ...opts });
  return faces;
}

// ---------------------------------------------------------------- Plan des pneus en 3D (v564)
// Vue de dessus, depuis l'arrière, l'avant en haut et la gauche du camion à gauche (comme le schéma des pneus), avec
// assez de relief pour voir la bande de roulement et le flanc de chaque pneu.
const KP = 52;
const MP = [[0.13, -1.15, 0], [-0.62, 0, -0.78]];
const VP = (() => { const [a, b] = MP; const v = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const sens = v[2] > 0 ? 1 : -1; return v.map((x) => x * sens); })();
const projPlan = ([x, y, z]) => [(MP[0][0] * x + MP[0][1] * y + MP[0][2] * z) * KP, (MP[1][0] * x + MP[1][1] * y + MP[1][2] * z) * KP];
const cheminPlan = (pts) => "M" + pts.map((p) => projPlan(p).map((n) => n.toFixed(1)).join(",")).join("L") + "Z";
const profondeurPlan = (p) => p[0] * VP[0] + p[1] * VP[1] + p[2] * VP[2];

/** Solide obtenu en poussant un polygone plan (points 3D) d'un vecteur dv ; seules les faces vues sont rendues */
function extruder(poly, dv, couleur, opts = {}) {
  const haut = poly.map((p) => [p[0] + dv[0], p[1] + dv[1], p[2] + dv[2]]);
  const c = poly.concat(haut).reduce((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]).map((x) => x / (poly.length * 2));
  const faces = [];
  const ajoute = (pts) => {
    const u = pts[1].map((x, k) => x - pts[0][k]); const w = pts[2].map((x, k) => x - pts[0][k]);
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const m = pts.reduce((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]).map((x) => x / pts.length);
    if ((m[0] - c[0]) * n[0] + (m[1] - c[1]) * n[1] + (m[2] - c[2]) * n[2] < 0) n = n.map((x) => -x);
    if (n[0] * VP[0] + n[1] * VP[1] + n[2] * VP[2] <= 1e-9) return;
    faces.push({ d: cheminPlan(pts), lum: eclairage(n), couleur, ...opts });
  };
  for (let i = 0; i < poly.length; i++) { const j = (i + 1) % poly.length; ajoute([poly[i], poly[j], haut[j], haut[i]]); }
  ajoute(poly); ajoute(haut);
  return faces;
}
const boite = (x0, y0, z0, dx, dy, dz, couleur, opts) => extruder([[x0, y0, z0], [x0 + dx, y0, z0], [x0 + dx, y0 + dy, z0], [x0, y0 + dy, z0]], [0, 0, dz], couleur, opts);

/**
 * Plan des pneus d'un engin en 3D, à partir du schéma vue de dessus (schemaPneus de shared/maintenance/schema-pneus.js :
 * mêmes codes de position E1G, E3GE, R1DI, RS…). Châssis et essieux, cabine en transparence pour montrer l'avant.
 * @returns { faces (pneu = code de position), etiquettes, avant, remorques }
 */
export function planPneus3D(schema) {
  const H = schema.height;
  const lx = (cy) => (H - cy) / 45; // longueur : l'avant (haut du schéma) vers les x positifs
  const ly = (x) => (300 - x) / 80; // largeur : la gauche (G) en y grand
  const RP = 0.5;
  const objets = [];
  const pneus = schema.tires.filter((t) => !t.secours).map((t) => ({ code: t.code, x: lx(t.y), y: ly(t.x), larg: /[GD][EI]$/.test(t.code) ? 0.36 : 0.42 }));
  const xs = pneus.map((p) => p.x);
  const xMin = Math.min(...xs) - 0.8; const xMax = Math.max(...schema.blocks.map((b) => lx(b.top))) + 0.3;
  const fond = [];
  fond.push({ d: cheminPlan([[xMin, -0.3, 0], [xMax, -0.3, 0], [xMax, 3.3, 0], [xMin, 3.3, 0]]), ombre: true });
  for (const cy of schema.axles) fond.push(...boite(lx(cy) - 0.07, 0.25, RP - 0.07, 0.14, 2.6, 0.14, "#4B5563"));
  for (const b of schema.blocks) {
    const x0 = lx(b.bottom) + 0.2; const x1 = lx(b.top) - (b.remorque ? 0.2 : 0);
    fond.push(...boite(x0, 0.95, RP + 0.08, x1 - x0, 0.24, 0.24, "#334155"));
    fond.push(...boite(x0, 1.81, RP + 0.08, x1 - x0, 0.24, 0.24, "#334155"));
    for (let x = x0 + 0.4; x < x1 - 0.2; x += 1.5) fond.push(...boite(x, 1.19, RP + 0.12, 0.1, 0.62, 0.14, "#475569"));
  }
  for (const p of pneus) {
    const y0 = p.y - p.larg / 2;
    const cercleXZ = cercle(p.x, RP, RP, 26).map(([x, z]) => [x, y0, z]);
    const f = extruder(cercleXZ, [0, p.larg, 0], "#2B2F36", { pneu: p.code, gomme: true });
    // sculptures sur la bande de roulement (dessus)
    for (let k = -2; k <= 2; k++) f.push({ d: cheminPlan([[p.x + k * 0.16 - 0.03, y0 + 0.04, RP + 0.995 * RP], [p.x + k * 0.16 + 0.03, y0 + 0.04, 2 * RP - 0.005], [p.x + k * 0.16 + 0.03, y0 + p.larg - 0.04, 2 * RP - 0.005], [p.x + k * 0.16 - 0.03, y0 + p.larg - 0.04, 2 * RP - 0.005]]), lum: 0.7, couleur: "#1A1D22", pneu: p.code, gomme: true });
    // jante visible sur le flanc tourné vers nous
    const yJ = VP[1] > 0 ? y0 + p.larg + 0.002 : y0 - 0.002;
    f.push({ d: cheminPlan(cercle(p.x, RP, RP * 0.58, 22).map(([x, z]) => [x, yJ, z])), lum: eclairage([0, Math.sign(VP[1]) || 1, 0]), couleur: "#B9C2CE", pneu: p.code, jante: true });
    objets.push({ prof: profondeurPlan([p.x, p.y, RP]), faces: f });
  }
  const secours = schema.tires.filter((t) => t.secours).map((t) => ({ code: t.code, x: lx(t.y), y: 1.5 }));
  for (const s of secours) {
    const f = extruder(cercle(s.x, s.y, RP * 0.92, 26).map(([x, y]) => [x, y, RP + 0.34]), [0, 0, 0.3], "#2B2F36", { pneu: s.code, gomme: true });
    f.push({ d: cheminPlan(cercle(s.x, s.y, RP * 0.52, 20).map(([x, y]) => [x, y, RP + 0.641])), lum: eclairage([0, 0, 1]), couleur: "#B9C2CE", pneu: s.code, jante: true });
    objets.push({ prof: profondeurPlan([s.x, s.y, RP + 0.5]), faces: f });
  }
  objets.sort((a, b) => a.prof - b.prof);
  const cabine = [];
  for (const b of schema.blocks) if (!b.remorque) cabine.push(...boite(lx(b.top + 30) - 0.05, 0.3, RP + 0.32, lx(b.top) - lx(b.top + 30) + 0.35, 2.4, 1.6, "#93C5FD", { fantome: true }));
  const faces = [...fond, ...objets.flatMap((o) => o.faces), ...cabine];
  const etiquettes = [
    ...pneus.map((p) => ({ code: p.code, centre: projPlan([p.x, p.y, 2 * RP + 0.02]) })),
    ...secours.map((s) => ({ code: s.code, centre: projPlan([s.x, s.y, RP + 0.66]), secours: true })),
  ];
  return { faces, etiquettes, avant: projPlan([xMax + 0.55, 1.5, 2.1]), remorques: schema.blocks.filter((b) => b.remorque).map((b) => projPlan([lx(b.top) + 0.15, 1.5, 1.1])), reperes: {} };
}
