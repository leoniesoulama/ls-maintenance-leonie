// =============================================================
// Rubrique « Autre : nouveau prestataire » (Mme SOULAMA, 28/12/2026) : un prestataire extérieur qui n'est pas encore
// dans la liste est enregistré dans l'application avant qu'on puisse valider la panne : nom, spécialité et au moins
// la région où il se trouve (ville ou quartier, téléphone et position facultatifs). Il est ensuite proposé à tous.
// Serveur : enregistrerIntervenantExterne (functions/intervenants-externes.js).
// =============================================================
import React, { useMemo, useState } from "react";
import { Plus, Building2, MapPin, Phone, Loader2, LocateFixed, Wrench, CheckCircle2 } from "lucide-react";
import Select from "../Select";
import { Fenetre, classeChamp } from "../caisse/ui";
import { Champ } from "../hse/habillageHse";
import { appeler, messageErreur } from "../session";
import {
  SPECIALITES_EXTERNES, SPECIALITE_AUTRE, REGIONS_CI, REGION_HORS_CI, libelleRegion, nettoyerPrestataire, controlerPrestataire, externesCourants,
} from "../../functions/shared/maintenance/intervenants-externes.js";

function FenetreNouveauPrestataire({ onClose, onAjoute }) {
  const [f, setF] = useState({ nom: "", specialite: "", precision: "", region: "", localisation: "", telephone: "" });
  const [gps, setGps] = useState(null);
  const [gpsEtat, setGpsEtat] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const set = (k, v) => { setF((x) => ({ ...x, [k]: v })); setErreur(""); };
  const fiche = useMemo(() => nettoyerPrestataire({ ...f, gps }), [f, gps]);
  const manque = controlerPrestataire(fiche, { existants: externesCourants() });
  const position = () => {
    if (!navigator.geolocation) { setGpsEtat("Ce téléphone ne donne pas sa position."); return; }
    setGpsEtat("Recherche de la position…");
    navigator.geolocation.getCurrentPosition(
      (p) => { setGps({ lat: p.coords.latitude, lng: p.coords.longitude, precision: p.coords.accuracy }); setGpsEtat(""); },
      () => setGpsEtat("Position refusée ou introuvable : la région suffit."),
      { enableHighAccuracy: true, timeout: 15000 });
  };
  const enregistrer = async () => {
    if (manque) { setErreur(manque); return; }
    setEnvoi(true);
    try {
      const r = await appeler("enregistrerIntervenantExterne", fiche);
      onAjoute?.(r?.prestataire?.nom || fiche.nom);
      onClose();
    } catch (er) { setErreur(messageErreur(er)); setEnvoi(false); }
  };
  return (
    <Fenetre z="z-[80]" titre="Nouveau prestataire externe" Icone={Building2} sous="Enregistré pour toute l'entreprise" onClose={onClose}>
      <div className="space-y-3">
        <p className="rounded-xl bg-ls-blue-50 border border-ls-blue-100 px-3 py-2 text-[12px] text-ls-blue-900">
          Le prestataire est gardé dans l'application : la prochaine fois, il sera dans la liste. Le nom, la spécialité et la région sont obligatoires.
        </p>
        <Champ label="Nom du garage, de l'atelier ou du prestataire" requis Icone={Building2} teinte="bleu">
          <input value={f.nom} onChange={(e) => set("nom", e.target.value)} placeholder="Ex. : Garage du Carrefour" className={classeChamp} maxLength={80} />
        </Champ>
        <Champ label="Spécialité" requis Icone={Wrench} teinte="orange">
          <Select value={f.specialite} onChange={(e) => set("specialite", e.target.value)} aria-label="Spécialité" className={classeChamp} recherche={false}>
            <option value="">Choisir la spécialité</option>
            {SPECIALITES_EXTERNES.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        </Champ>
        {f.specialite === SPECIALITE_AUTRE && (
          <Champ label="Précisez la spécialité" requis Icone={Wrench} teinte="orange">
            <input value={f.precision} onChange={(e) => set("precision", e.target.value)} placeholder="Ex. : Réparation de radiateurs" className={classeChamp} maxLength={60} />
          </Champ>
        )}
        <Champ label="Région où il se trouve" requis Icone={MapPin} teinte="vert">
          <Select value={f.region} onChange={(e) => set("region", e.target.value)} aria-label="Région" className={classeChamp} recherche icone={MapPin}>
            <option value="">Choisir la région</option>
            {REGIONS_CI.map((r) => <option key={r} value={r}>{libelleRegion(r)}</option>)}
          </Select>
        </Champ>
        <Champ label={f.region === REGION_HORS_CI ? "Pays et ville" : "Ville, quartier ou repère (facultatif)"} requis={f.region === REGION_HORS_CI} Icone={MapPin} teinte="vert">
          <input value={f.localisation} onChange={(e) => set("localisation", e.target.value)} placeholder="Ex. : Korhogo, quartier Soba, près de la gare" className={classeChamp} maxLength={120} />
        </Champ>
        <Champ label="Téléphone du prestataire (facultatif)" Icone={Phone} teinte="bleu">
          <input value={f.telephone} onChange={(e) => set("telephone", e.target.value)} inputMode="tel" placeholder="10 chiffres" className={classeChamp} maxLength={20} />
        </Champ>
        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 space-y-1.5">
          <button type="button" onClick={position}
            className="w-full py-2.5 rounded-xl border-2 border-emerald-200 bg-emerald-50 text-emerald-800 font-bold text-sm inline-flex items-center justify-center gap-1.5">
            <LocateFixed className="w-4 h-4" />{gps ? "Position enregistrée : la reprendre" : "Je suis chez le prestataire : prendre la position"}
          </button>
          {gps && <p className="text-[11.5px] text-emerald-700 inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" />Position prise (à environ {Math.round(gps.precision || 0)} m près).</p>}
          {gpsEtat && <p className="text-[11.5px] text-slate-500">{gpsEtat}</p>}
          <p className="text-[11px] text-slate-400">Facultatif : seulement si vous êtes sur place.</p>
        </div>
        {(erreur || (manque && (f.nom || f.specialite || f.region))) && (
          <p className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-[12px] font-bold text-red-800">{erreur || manque}</p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} className="py-3 rounded-xl bg-white border border-slate-200 font-bold text-sm text-slate-700">Annuler</button>
          <button type="button" onClick={enregistrer} disabled={envoi || !!manque}
            className="py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black text-sm shadow-md inline-flex items-center justify-center gap-1.5">
            {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}Enregistrer
          </button>
        </div>
      </div>
    </Fenetre>
  );
}

/** Bouton « Autre : nouveau prestataire » ; onAjoute(nom) reçoit le nom enregistré */
export default function BoutonNouveauPrestataire({ onAjoute, className = "" }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOuvert(true); }}
        className={`w-full py-2 px-3 rounded-xl border-2 border-dashed border-ls-orange-300 bg-ls-orange-50 text-ls-orange-700 font-bold text-[12.5px] inline-flex items-center justify-center gap-1.5 ${className}`}>
        <Plus className="w-4 h-4" />Autre : nouveau prestataire externe
      </button>
      {ouvert && <FenetreNouveauPrestataire onClose={() => setOuvert(false)} onAjoute={onAjoute} />}
    </>
  );
}
