/**
 * « Mon travail du jour » (v649, demande de Stone, accord de Mme SOULAMA du 02/01/2027) :
 * le maintenancier enregistre lui-même son travail en 30 secondes : engin, ce qu'il a fait, photo prise maintenant.
 * C'est une saisie de la Maintenance à son nom : elle compte pour sa ration du jour (règle du 26/12/2026).
 */
import React, { useMemo, useRef, useState } from "react";
import { Camera, CheckCircle2, ClipboardCheck, Cog, Droplets, Flame, Gauge, Hammer, HelpCircle, MapPin, Plug, RefreshCw, Save, Truck, Wrench, AlertTriangle, CircleDot, Paintbrush } from "lucide-react";
import Select from "../Select";
import { ENGINS, getEngin, enginId } from "../data/parc";
import { sitePrefere } from "../sitePrefere";
import { estPhotoDirecte } from "../cameraDirecte.js";
import { TRAVAUX, controlerTravail, entreeTravail, mesTravauxDuJour, travailDe } from "../../functions/shared/maintenance/mon-travail.js";

const ICONES = { mecanique: Wrench, electricite: Plug, soudure: Flame, pneu: CircleDot, hydraulique: Droplets, carrosserie: Paintbrush,
  vidange: Gauge, graissage: Cog, entretien: ClipboardCheck, autre: HelpCircle };

const heure = (ts) => { const d = new Date(typeof ts === "string" ? ts : ts?.toDate?.() || 0); return isNaN(d) ? "" : d.toTimeString().slice(0, 5); };

function Etape({ n, titre, children }) {
  return (
    <section className="bg-white rounded-3xl border border-slate-100 shadow-[0_4px_18px_rgba(15,40,90,0.08)] p-4 space-y-3">
      <h2 className="flex items-center gap-2.5 text-[15px] font-black text-[#0B1E45]">
        <span className="w-8 h-8 rounded-full bg-gradient-to-br from-emerald-600 to-emerald-500 text-white flex items-center justify-center text-sm font-chiffres shrink-0">{n}</span>
        {titre}
      </h2>
      {children}
    </section>
  );
}

export default function MonTravail({ session, entries, sites = [], onEnregistrer, onToast }) {
  const nom = session?.nom || "";
  const du = useMemo(() => mesTravauxDuJour(entries || [], nom), [entries, nom]);
  const dernierSite = useMemo(() => du.find((e) => e.site)?.site || "", [du]);
  const vide = () => ({ engin: "", travail: "", site: dernierSite || sitePrefere() || "", note: "", compteur: "", panne: "" });
  const [f, setF] = useState(vide);
  const [photo, setPhoto] = useState(null);
  const [vus, setVus] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [fait, setFait] = useState(null);
  const entree = useRef(null);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  const engin = getEngin(f.engin);
  const unite = engin ? (engin.compteur === "h" ? "h" : engin.compteur === "km" ? "km" : null) : null;
  const pannes = useMemo(() => (f.engin ? (entries || []).filter((e) => ["panne", "accident"].includes(e.type) && e.statut !== "termine"
    && !e.doublon_de && !e._supprime && enginId(e.camion) === enginId(f.engin)) : []), [entries, f.engin]);
  const panne = pannes.find((p) => p.id === f.panne) || null;
  const t = travailDe(f.travail);
  const manque = controlerTravail({ ...f, photo, unite });

  const choisirPhoto = (file) => {
    if (!file) return;
    if (!estPhotoDirecte(file)) { onToast?.("La photo doit être prise maintenant avec l'appareil photo de l'application (pas la galerie).", "err"); return; }
    setPhoto({ file, url: URL.createObjectURL(file) });
  };

  const enregistrer = async () => {
    setVus(true);
    if (manque.length || envoi) return;
    setEnvoi(true);
    try {
      const e = entreeTravail({ ...f, unite, nom, panne: panne ? { id: panne.id, numero: panne.ticket_numero || panne.ot_numero } : null });
      await onEnregistrer(e, photo.file);
      setFait({ libelle: t.libelle, engin: f.engin });
      setF({ ...vide(), site: f.site }); setPhoto(null); setVus(false);
    } catch { /* message déjà affiché */ }
    setEnvoi(false);
  };

  return (
    <div className="space-y-4">
      <h1 className="flex items-center gap-3 text-2xl font-black text-[#0B1E45]">
        <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-600 to-emerald-500 text-white flex items-center justify-center"><Hammer className="w-7 h-7" /></span>
        Mon travail du jour
      </h1>

      {du.length > 0 ? (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 flex items-start gap-2.5">
          <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
          <div className="text-sm text-emerald-900 min-w-0">
            <p className="font-black">Aujourd'hui : {du.length} travail{du.length > 1 ? "x" : ""} enregistré{du.length > 1 ? "s" : ""}. Il compte pour votre ration.</p>
            <ul className="mt-1 space-y-0.5">{du.slice(0, 6).map((e) => <li key={e.id} className="mot-entier">{heure(e.ts)} · {e.camion || "—"} · {e.description || e.type}</li>)}</ul>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 flex items-start gap-2.5">
          <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0" />
          <p className="text-sm text-amber-900"><span className="font-black">Aucun travail enregistré aujourd'hui.</span> Sans travail enregistré par vous-même dans la journée, pas de ration. Enregistrez chaque travail dès qu'il est fini.</p>
        </div>
      )}

      {fait && (
        <div className="rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white p-4 shadow-md">
          <p className="font-black text-lg flex items-center gap-2"><CheckCircle2 className="w-6 h-6" /> C'est enregistré</p>
          <p className="text-sm mt-1">{fait.libelle} · {fait.engin}. Vous pouvez enregistrer un autre travail ci-dessous.</p>
        </div>
      )}

      <Etape n={1} titre="Le camion ou l'engin">
        <Select value={f.engin} onChange={(e) => { set("engin", e.target.value); set("panne", ""); }} recherche titre="Camion ou engin" icone={Truck}
          className={`w-full px-3 py-3 rounded-xl border bg-white ${vus && !f.engin ? "border-red-400" : "border-slate-200"}`}>
          <option value="">— Choisir —</option>
          {ENGINS.map((x) => <option key={x.id} value={x.id}>{x.id}{x.marque ? ` — ${x.marque}` : ""}</option>)}
        </Select>
        {pannes.length > 0 && (
          <div>
            <p className="text-xs font-bold text-slate-600 mb-1">Ce travail est sur une panne en cours ? (facultatif)</p>
            <Select value={f.panne} onChange={(e) => set("panne", e.target.value)} titre="Panne en cours" className="w-full px-3 py-3 rounded-xl border border-slate-200 bg-white">
              <option value="">Non, autre travail</option>
              {pannes.map((p) => <option key={p.id} value={p.id}>{p.ticket_numero || p.ot_numero || "Panne"} — {String(p.description || "").slice(0, 60)}</option>)}
            </Select>
            {panne && <p className="text-[11px] text-slate-500 mt-1">La panne reste ouverte : c'est votre chef qui la ferme avec « Fermer la panne ».</p>}
          </div>
        )}
        <div>
          <p className="text-xs font-bold text-slate-600 mb-1">Site</p>
          <Select value={f.site} onChange={(e) => set("site", e.target.value)} titre="Site" icone={MapPin}
            className={`w-full px-3 py-3 rounded-xl border bg-white ${vus && !f.site ? "border-red-400" : "border-slate-200"}`}>
            <option value="">— Choisir —</option>
            {sites.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        </div>
      </Etape>

      <Etape n={2} titre="Ce que j'ai fait">
        <div className="grid grid-cols-2 gap-2 auto-rows-fr">
          {TRAVAUX.map((x) => {
            const I = ICONES[x.k] || Wrench; const pris = f.travail === x.k;
            return (
              <button key={x.k} type="button" onClick={() => set("travail", x.k)}
                className={`rounded-2xl border-2 p-3 flex flex-col items-center justify-center gap-1.5 text-center font-black text-sm ${pris ? "border-emerald-500 bg-emerald-50 text-emerald-800" : vus && !f.travail ? "border-red-300 bg-white text-slate-700" : "border-slate-200 bg-white text-slate-700"}`}>
                <I className={`w-7 h-7 ${pris ? "text-emerald-600" : "text-slate-400"}`} />{x.libelle}
              </button>
            );
          })}
        </div>
        {t?.type === "vidange" && unite && (
          <div>
            <p className="text-xs font-bold text-slate-600 mb-1">Compteur ({unite === "h" ? "heures" : "km"})</p>
            <input inputMode="decimal" value={f.compteur} onChange={(e) => set("compteur", e.target.value)} placeholder={unite === "h" ? "ex. 12 450" : "ex. 152 300"}
              className={`w-full px-3 py-3 rounded-xl border bg-white font-chiffres ${vus && !f.compteur ? "border-red-400" : "border-slate-200"}`} />
          </div>
        )}
      </Etape>

      <Etape n={3} titre="La photo du travail">
        <input ref={entree} type="file" accept="image/*" capture="environment" data-camera-seule="" className="hidden"
          onChange={(e) => { choisirPhoto(e.target.files?.[0]); e.target.value = ""; }} />
        {photo ? (
          <div className="flex items-center gap-3">
            <img src={photo.url} alt="Photo du travail" className="w-24 h-24 rounded-2xl object-cover border" />
            <button type="button" onClick={() => entree.current?.click()} className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white font-bold text-sm flex items-center gap-2"><RefreshCw className="w-4 h-4" /> Reprendre</button>
          </div>
        ) : (
          <button type="button" onClick={() => entree.current?.click()}
            className={`w-full py-6 rounded-2xl border-2 border-dashed flex flex-col items-center gap-1.5 font-black ${vus ? "border-red-300 text-red-600" : "border-emerald-300 text-emerald-700"} bg-emerald-50/40`}>
            <Camera className="w-9 h-9" /> Prendre la photo maintenant
          </button>
        )}
      </Etape>

      <Etape n={4} titre={t?.k === "autre" ? "Ce que j'ai fait (obligatoire)" : "Quelques mots (facultatif)"}>
        <textarea value={f.note} onChange={(e) => set("note", e.target.value)} rows={2} maxLength={300} placeholder="Ex. : soudure du support de benne arrière"
          className={`w-full px-3 py-3 rounded-xl border bg-white ${vus && t?.k === "autre" && f.note.trim().length < 4 ? "border-red-400" : "border-slate-200"}`} />
      </Etape>

      {vus && manque.length > 0 && (
        <ul className="rounded-2xl bg-red-50 border border-red-200 p-3 text-sm text-red-800 space-y-0.5">{manque.map((m) => <li key={m}>• {m}</li>)}</ul>
      )}
      <button type="button" onClick={enregistrer} disabled={envoi}
        className="w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black text-lg shadow-lg flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
        <Save className="w-6 h-6" /> {envoi ? "Enregistrement…" : "Enregistrer mon travail"}
      </button>
    </div>
  );
}
