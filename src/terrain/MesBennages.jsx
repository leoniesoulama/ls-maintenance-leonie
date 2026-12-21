// =============================================================
// Mes bennages (benneurs, 16/12/2026) : chaque camion benné = un trajet complet = un voyage estimé sur son bon.
// Saisie : camion, heure (date et site posés d'office), photo prise dans l'application. Commandes : functions/bennages.js.
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { Truck, Clock, Camera, Plus, ChevronLeft, ChevronRight, MapPin, XCircle, Inbox, CheckCircle2 } from "lucide-react";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { storage } from "../firebase";
import { compresserImage } from "../caisse/caisse-service";
import { appeler, messageErreur } from "../session";
import { demanderTexte } from "../Dialogues";
import { Carte, Champ, classeChamp } from "../caisse/ui";
import { ChargementZone, Bandeau, ChiffreBandeau } from "../habillage";
import { defiler, useDetail } from "../DetailChiffre";
import Select from "../Select";
import { ENGINS } from "../data/parc";
import { demoActive, photoDemo } from "../demo/demo";
import { bloquerSiVoirComme } from "../voirComme";

async function envoyerPhotoBennage(fichier) {
  const blob = await compresserImage(fichier);
  if (demoActive()) return photoDemo(blob);
  const path = `photos/bennages/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const r = ref(storage, path);
  bloquerSiVoirComme(); await uploadBytes(r, blob, { contentType: "image/jpeg" });
  return { path, url: await getDownloadURL(r) };
}
const hhmm = (t) => new Date(Number(t)).toISOString().slice(11, 16);
const decaler = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const jourFr = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

function FormBennage({ sites, siteProbable, vehiculeProbable, onFait, onToast }) {
  const [immat, setImmat] = useState(vehiculeProbable || "");
  const [heure, setHeure] = useState(() => hhmm(Date.now()));
  const [site, setSite] = useState(siteProbable || "");
  const [fichier, setFichier] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const apercu = useMemo(() => (fichier ? URL.createObjectURL(fichier) : null), [fichier]);
  const engins = ENGINS.filter((e) => e.compteur);
  const enregistrer = async () => {
    setErreur("");
    if (!immat) return setErreur("Choisissez le camion benné.");
    if (!fichier) return setErreur("Prenez la photo du camion.");
    setEnvoi(true);
    try {
      const [h, m] = heure.split(":").map(Number);
      const d = new Date(); d.setUTCHours(h, m, 0, 0);
      let at = d.getTime();
      if (at > Date.now() + 5 * 60000) at -= 86400000; // heure de la nuit passée
      const photo = await envoyerPhotoBennage(fichier);
      const r = await appeler("enregistrerBennage", { immat, at, site, photo });
      onToast?.(`Bennage enregistré : ${r.immat} · ${r.site} · voyage compté sur le bon ${r.service === "nuit" ? "de nuit" : "de jour"}.`);
      onFait?.();
    } catch (e) { setErreur(messageErreur(e)); }
    setEnvoi(false);
  };
  return (
    <Carte titre="Nouveau bennage" Icone={Plus} classe="bg-emerald-100 text-emerald-700">
      <div className="space-y-3">
        <Champ label="Camion benné">
          <Select value={immat} onChange={(e) => setImmat(e.target.value)} recherche icone={Truck} aria-label="Camion benné" className={classeChamp}>
            <option value="">— Choisir le camion —</option>
            {engins.map((e) => <option key={e.id} value={e.id}>{e.id}{e.marque ? ` — ${e.marque}` : ""}</option>)}
          </Select>
        </Champ>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Champ label="Heure du bennage">
            <input type="time" value={heure} onChange={(e) => setHeure(e.target.value)} className={classeChamp} />
          </Champ>
          <Champ label="Site">
            <Select value={site} onChange={(e) => setSite(e.target.value)} icone={MapPin} aria-label="Site" className={classeChamp}>
              <option value="">— Site de mon pointage —</option>
              {sites.map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </Champ>
        </div>
        <Champ label="Photo du camion (prise maintenant)">
          <label className="flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50 py-4 text-sm font-bold text-emerald-800 cursor-pointer">
            <Camera size={18} /> {fichier ? "Reprendre la photo" : "Prendre la photo"}
            <input type="file" accept="image/*" capture="environment" data-camera-seule className="hidden" onChange={(e) => setFichier(e.target.files?.[0] || null)} />
          </label>
          {apercu && <img src={apercu} alt="Photo du camion" className="mt-2 w-full max-h-56 object-cover rounded-2xl border border-slate-200" />}
        </Champ>
        <p className="text-[11px] text-slate-500">La date et votre site du jour sont posés d'office (site de votre pointage). Chaque bennage compte un voyage sur le bon du camion.</p>
        {erreur && <div className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-sm text-red-700">{erreur}</div>}
        <button onClick={enregistrer} disabled={envoi}
          className="w-full rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 disabled:from-slate-300 disabled:to-slate-300 text-white font-black py-3.5 flex items-center justify-center gap-2 shadow-md">
          <CheckCircle2 size={18} /> {envoi ? "Envoi…" : "Enregistrer le bennage"}
        </button>
      </div>
    </Carte>
  );
}

export default function MesBennages({ sites = [], siteProbable = "", vehiculeProbable = "", onToast }) {
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(aujourdhui);
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState("");
  const [tour, setTour] = useState(0);
  const [nouveau, setNouveau] = useState(false);
  useEffect(() => {
    let vivant = true;
    setErreur("");
    appeler("listerBennages", { date }).then((r) => vivant && setDonnees(r)).catch((e) => vivant && setErreur(messageErreur(e)));
    return () => { vivant = false; };
  }, [date, tour]);
  const annuler = async (b) => {
    const motif = await demanderTexte(`Annuler le bennage de ${b.immat} à ${hhmm(b.at)} ?`, { titre: "Annuler un bennage", ok: "Annuler le bennage", min: 3, placeholder: "Motif" });
    if (!motif) return;
    try { await appeler("annulerBennage", { id: b.id, motif }); onToast?.("Bennage annulé."); setTour((t) => t + 1); } catch (e) { onToast?.(messageErreur(e), "err"); }
  };
  const liste = donnees?.bennages || [];
  const dt = useDetail();
  return (
    <div className="space-y-3">
      {dt.fenetre}
      <div className="flex items-center gap-2 rounded-2xl bg-white border border-slate-200 p-2 shadow-sm">
        <button onClick={() => setDate(decaler(date, -1))} className="w-10 h-10 rounded-full bg-ls-blue-50 text-ls-blue-700 flex items-center justify-center" aria-label="Jour précédent"><ChevronLeft size={18} /></button>
        <div className="flex-1 text-center font-black text-[#0B1E45] first-letter:uppercase">{jourFr(date)}</div>
        <button onClick={() => setDate(decaler(date, 1))} disabled={date >= aujourdhui} className="w-10 h-10 rounded-full bg-ls-blue-50 text-ls-blue-700 disabled:opacity-30 flex items-center justify-center" aria-label="Jour suivant"><ChevronRight size={18} /></button>
      </div>
      {date === aujourdhui && (nouveau
        ? <FormBennage sites={sites} siteProbable={siteProbable} vehiculeProbable={vehiculeProbable} onToast={onToast} onFait={() => { setNouveau(false); setTour((t) => t + 1); }} />
        : <button onClick={() => setNouveau(true)} className="w-full rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black py-4 flex items-center justify-center gap-2 shadow-md">
          <Plus size={20} /> Nouveau bennage
        </button>)}
      {erreur && <div className="rounded-2xl bg-red-50 border border-red-200 p-3 text-sm text-red-700">{erreur}</div>}
      {!donnees && !erreur && <ChargementZone texte="Chargement des bennages…" />}
      {donnees && (
        <>
          <Bandeau>
            <div className="grid grid-cols-2 gap-2">
              <ChiffreBandeau libelle="Bennages (voyages estimés)" valeur={donnees.recap.total} onClick={() => defiler("bennages-liste")} />
              <ChiffreBandeau libelle="Camions bennés" valeur={donnees.recap.camions.length} onClick={() => dt.ouvrir({ titre: "Camions bennés", vide: "Aucun camion.", unite: "voyage(s)", lignes: donnees.recap.camions.map((c) => ({ cle: c.immat, titre: c.immat, sous: c.dernier ? `dernier à ${hhmm(c.dernier)}` : "", valeur: `${c.voyages}` })) })} />
            </div>
          </Bandeau>
          <div id="bennages-liste" className="scroll-mt-4" />
          {!liste.length ? (
            <div className="bg-white/60 rounded-2xl p-6 text-center border-2 border-dashed border-slate-200 text-slate-500 text-sm"><Inbox className="w-7 h-7 mx-auto text-slate-300 mb-1" />Aucun bennage ce jour-là.</div>
          ) : liste.map((b) => (
            <div key={b.id} className={`rounded-2xl border bg-white p-3 flex gap-3 items-center shadow-sm ${b.annule ? "opacity-60 border-slate-200" : "border-l-4 border-l-emerald-500 border-slate-200"}`}>
              {b.photo?.url ? <a href={b.photo.url} target="_blank" rel="noreferrer"><img src={b.photo.url} alt="" className="w-16 h-16 rounded-xl object-cover shrink-0" /></a>
                : <span className="w-16 h-16 rounded-xl bg-slate-100 flex items-center justify-center shrink-0"><Truck className="text-slate-400" /></span>}
              <div className="flex-1 min-w-0">
                <div className="font-mono font-black text-[#0B1E45]">{b.immat}</div>
                <div className="text-[12px] text-slate-600 flex flex-wrap gap-x-3">
                  <span className="inline-flex items-center gap-1"><Clock size={12} />{hhmm(b.at)}</span>
                  <span className="inline-flex items-center gap-1"><MapPin size={12} />{b.site}</span>
                  <span>Bon {b.service === "nuit" ? "de nuit" : "de jour"}</span>
                </div>
                {donnees.encadrement && <div className="text-[11px] text-slate-500 mot-entier">Par {b.par?.nom}</div>}
                {b.annule && <div className="text-[11px] font-bold text-red-600">Annulé : {b.annule.motif}</div>}
              </div>
              {b.peutAnnuler && <button onClick={() => annuler(b)} className="text-red-600 p-2" aria-label="Annuler"><XCircle size={20} /></button>}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
