/*
 * Appareil photo dans l'application (v443, 14/12/2026).
 *
 * Constat de l'équipe (M. Ouattara et les autres) : sur leurs téléphones, « prendre une photo »
 * ouvre l'application Appareil photo du téléphone ; au retour, la page de l'appli LS a souvent
 * été fermée par le téléphone (mémoire) et la photo est perdue. Ils devaient d'abord prendre la
 * photo, puis l'importer depuis la galerie.
 *
 * Solution, valable pour tous les modules sans toucher à chaque écran : tout champ photo
 * (<input type="file"> qui accepte des images) est intercepté sur téléphone. La photo se prend
 * DANS la page (getUserMedia), sans quitter l'application, puis elle est remise au champ comme
 * si elle venait du téléphone (même traitement, même envoi).
 *  - champ avec l'attribut capture → appareil photo intégré directement ;
 *  - champ sans capture → petit choix « Prendre une photo maintenant » / « Galerie ou fichiers » ;
 *  - champ marqué data-galerie → galerie directement (bouton « Galerie » d'un écran) ;
 *  - appareil photo refusé ou absent → message et galerie.
 * Sur ordinateur (pointeur fin), rien ne change.
 *
 * v450 (15/12/2026, carburant) : champ marqué data-camera-seule → appareil photo de l'application obligatoire, sur
 * téléphone comme sur ordinateur, sans bouton « Galerie ». Les photos prises ici sont reconnues par estPhotoDirecte().
 *
 * Écrit sans React ni import : le même code est recopié dans l'appli de L'Abidjanaise.
 */

const STYLE_ID = "ls-camera-style";
const CSS = `
.lscam-fond{position:fixed;inset:0;z-index:2147483000;background:rgba(15,23,42,.55);display:flex;align-items:flex-end;justify-content:center;font-family:inherit}
.lscam-feuille{background:#fff;width:100%;max-width:480px;border-radius:22px 22px 0 0;padding:18px 16px calc(16px + env(safe-area-inset-bottom));box-shadow:0 -8px 30px rgba(0,0,0,.25)}
.lscam-titre{font-weight:800;color:#1E3A6B;font-size:16px;margin:0 0 4px}
.lscam-sous{color:#64748b;font-size:12.5px;margin:0 0 12px}
.lscam-btn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;padding:14px;border-radius:14px;border:0;font-weight:800;font-size:15px;margin-top:8px;cursor:pointer}
.lscam-bleu{background:linear-gradient(90deg,#1E4D8B,#2E78D0);color:#fff}
.lscam-blanc{background:#fff;color:#1e293b;border:1px solid #e2e8f0}
.lscam-gris{background:transparent;color:#64748b}
.lscam-ecran{position:fixed;inset:0;z-index:2147483000;background:#000;display:flex;flex-direction:column}
.lscam-ecran video,.lscam-ecran img{flex:1;min-height:0;width:100%;object-fit:contain;background:#000}
.lscam-barre{display:flex;align-items:center;justify-content:space-around;gap:10px;padding:14px 12px calc(14px + env(safe-area-inset-bottom));background:#000}
.lscam-rond{width:72px;height:72px;border-radius:50%;border:5px solid #fff;background:#E97A28;cursor:pointer}
.lscam-rond:disabled{opacity:.4}
.lscam-petit{min-width:92px;padding:11px 12px;border-radius:12px;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.12);color:#fff;font-weight:700;font-size:14px;cursor:pointer}
.lscam-ok{background:#16a34a;border-color:#16a34a}
.lscam-msg{color:#fff;text-align:center;padding:10px 16px;font-size:13.5px;background:#0f172a}
`;

const telephone = () => {
  try { return window.matchMedia("(pointer: coarse)").matches; } catch { return false; }
};

/** Le champ accepte-t-il des images ? (sans « accept » : oui) */
export function accepteImages(accept) {
  const a = String(accept || "").trim().toLowerCase();
  if (!a) return true;
  return a.split(",").some((x) => {
    const t = x.trim();
    return t.startsWith("image/") || /^\.(jpe?g|png|webp|heic|heif)$/.test(t);
  });
}

/** Photos prises avec l'appareil photo de l'application (jamais une photo de la galerie) */
const photosDirectes = typeof WeakSet !== "undefined" ? new WeakSet() : null;
// Le navigateur peut recréer l'objet fichier en le remettant au champ : nom unique et taille gardés aussi
const nomsDirects = new Map();
export const estPhotoDirecte = (fichier) => !!(fichier && ((photosDirectes && photosDirectes.has(fichier))
  || (nomsDirects.has(fichier.name) && nomsDirects.get(fichier.name) === fichier.size)));

/** Que faire d'un clic sur ce champ fichier ? "seule" | "camera" | "choix" | "natif" */
export function decision(input, estTelephone) {
  if (!input || input.tagName !== "INPUT" || input.type !== "file") return "natif";
  if (!input.disabled && input.dataset && "cameraSeule" in input.dataset) return "seule";
  if (!estTelephone || input.disabled) return "natif";
  if (input.dataset && (input.dataset.lsPasser === "1" || "galerie" in input.dataset || "sansCamera" in input.dataset)) return "natif";
  if (!accepteImages(input.getAttribute("accept"))) return "natif";
  return input.hasAttribute("capture") ? "camera" : "choix";
}

function styles() {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement("style");
  s.id = STYLE_ID;
  s.textContent = CSS;
  document.head.appendChild(s);
}

function el(tag, cls, texte) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (texte != null) n.textContent = texte;
  return n;
}

/** Ouvre le sélecteur du téléphone (galerie / fichiers), sans repasser par l'interception */
function ouvrirGalerie(input) {
  const capture = input.getAttribute("capture");
  if (capture != null) input.removeAttribute("capture");
  input.dataset.lsPasser = "1";
  try { input.click(); } finally {
    setTimeout(() => {
      delete input.dataset.lsPasser;
      if (capture != null) input.setAttribute("capture", capture);
    }, 1500);
  }
}

/** Remet la photo au champ comme si elle venait du téléphone (les écrans lisent e.target.files) */
function remettre(input, fichier) {
  const dt = new DataTransfer();
  dt.items.add(fichier);
  input.files = dt.files;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function choix(input) {
  styles();
  const fond = el("div", "lscam-fond");
  const f = el("div", "lscam-feuille");
  f.appendChild(el("p", "lscam-titre", "Ajouter une photo"));
  f.appendChild(el("p", "lscam-sous", "La photo se prend dans l'application, sans la quitter."));
  const b1 = el("button", "lscam-btn lscam-bleu", "📷  Prendre une photo maintenant");
  const b2 = el("button", "lscam-btn lscam-blanc", "🖼  Choisir dans la galerie ou les fichiers");
  const b3 = el("button", "lscam-btn lscam-gris", "Annuler");
  [b1, b2, b3].forEach((b) => { b.type = "button"; f.appendChild(b); });
  fond.appendChild(f);
  const fermer = () => fond.remove();
  fond.addEventListener("click", (e) => { if (e.target === fond) fermer(); });
  b1.onclick = () => { fermer(); camera(input); };
  b2.onclick = () => { fermer(); ouvrirGalerie(input); };
  b3.onclick = fermer;
  document.body.appendChild(fond);
}

function camera(input, seule = false) {
  styles();
  const ecran = el("div", "lscam-ecran");
  const msg = el("div", "lscam-msg", "Ouverture de l'appareil photo…");
  const video = el("video");
  video.setAttribute("playsinline", "");
  video.muted = true;
  video.autoplay = true;
  const barre = el("div", "lscam-barre");
  const annuler = el("button", "lscam-petit", "Annuler");
  const declencher = el("button", "lscam-rond");
  declencher.setAttribute("aria-label", "Prendre la photo");
  declencher.disabled = true;
  const galerie = el("button", "lscam-petit", "Galerie");
  // Photo obligatoire en direct : pas de galerie
  const boutons = seule ? [annuler, declencher] : [annuler, declencher, galerie];
  boutons.forEach((b) => { b.type = "button"; barre.appendChild(b); });
  ecran.append(msg, video, barre);
  document.body.appendChild(ecran);

  let flux = null;
  const arreter = () => { try { flux && flux.getTracks().forEach((t) => t.stop()); } catch { /* rien */ } flux = null; };
  const fermer = () => { arreter(); ecran.remove(); };
  annuler.onclick = fermer;
  galerie.onclick = () => { fermer(); ouvrirGalerie(input); };

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof DataTransfer === "undefined") {
    msg.textContent = seule
      ? "Cet appareil ne permet pas de prendre la photo dans l'application. Faites la demande depuis un téléphone récent (Chrome)."
      : "Ce téléphone ne permet pas de prendre la photo dans l'application. Touchez « Galerie ».";
    return;
  }
  navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: input.getAttribute("capture") === "user" ? "user" : "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    audio: false,
  }).then((s) => {
    flux = s;
    if (!ecran.isConnected) { arreter(); return; }
    video.srcObject = s;
    video.play().catch(() => {});
    msg.textContent = "Cadrez puis touchez le rond orange.";
    declencher.disabled = false;
  }).catch((e) => {
    const refus = e && (e.name === "NotAllowedError" || e.name === "SecurityError");
    msg.textContent = seule
      ? (refus ? "L'appareil photo n'est pas autorisé pour l'application. Autorisez-le dans les réglages du navigateur, puis réessayez."
        : "L'appareil photo ne s'ouvre pas. Cette photo doit être prise en direct : réessayez depuis un téléphone.")
      : refus
        ? "L'appareil photo n'est pas autorisé pour l'application. Autorisez-le dans les réglages du navigateur, ou touchez « Galerie »."
        : "L'appareil photo ne s'ouvre pas. Touchez « Galerie ».";
  });

  declencher.onclick = () => {
    const w = video.videoWidth, h = video.videoHeight;
    if (!w || !h) return;
    const toile = document.createElement("canvas");
    toile.width = w; toile.height = h;
    toile.getContext("2d").drawImage(video, 0, 0, w, h);
    declencher.disabled = true;
    toile.toBlob((blob) => {
      if (!blob) { declencher.disabled = false; return; }
      apercu(blob);
    }, "image/jpeg", 0.88);
  };

  function apercu(blob) {
    const url = URL.createObjectURL(blob);
    const img = el("img");
    img.src = url;
    img.alt = "Photo prise";
    video.replaceWith(img);
    msg.textContent = "La photo vous convient ?";
    barre.innerHTML = "";
    const reprendre = el("button", "lscam-petit", "Reprendre");
    const garder = el("button", "lscam-petit lscam-ok", "✔ Utiliser");
    [reprendre, garder].forEach((b) => { b.type = "button"; barre.appendChild(b); });
    reprendre.onclick = () => {
      URL.revokeObjectURL(url);
      img.replaceWith(video);
      barre.innerHTML = "";
      boutons.forEach((b) => barre.appendChild(b));
      declencher.disabled = false;
      msg.textContent = "Cadrez puis touchez le rond orange.";
    };
    garder.onclick = () => {
      const fichier = new File([blob], `photo-${Date.now()}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
      if (photosDirectes) photosDirectes.add(fichier);
      nomsDirects.set(fichier.name, fichier.size);
      fermer();
      URL.revokeObjectURL(url);
      remettre(input, fichier);
    };
  }
}

let installe = false;
/** À appeler une fois au démarrage (main.jsx) */
export function installerCameraDirecte() {
  if (installe || typeof document === "undefined") return;
  installe = true;
  document.addEventListener("click", (e) => {
    const input = e.target;
    const d = decision(input, telephone());
    if (d === "natif") return;
    e.preventDefault();
    e.stopPropagation();
    if (d === "seule") camera(input, true);
    else if (d === "camera") camera(input);
    else choix(input);
  }, true);
}
