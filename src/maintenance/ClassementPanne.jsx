// Classement d'une panne (v563, « affiner de la même manière pour l'enregistrement des pannes ») : symptôme, système,
// sous-système, organe précis, cause. Utilisé par la saisie de la Maintenance, la déclaration d'un chauffeur (Pointage,
// Opérations), la fiche panne et la fermeture d'une panne.
import React from "react";
import Select from "../Select";
import { Activity, Layers, Wrench, Cog, HelpCircle } from "lucide-react";
import { SYSTEMES, NOMS_SYSTEMES } from "../../functions/shared/maintenance/etats.js";
import { SymptomesImages, OuEstLeProbleme } from "./Images3D";
import { organesDe, SYMPTOMES, systemeDuSymptome, CAUSES_PANNE, ORIGINES_CAUSE, manquesCategoriePanne } from "../../functions/shared/maintenance/categories-pannes.js";

const champ = "w-full px-3 py-2.5 rounded-xl border bg-white text-sm shadow-sm focus:border-ls-blue-500 focus:ring-2 focus:ring-ls-blue-100 focus:outline-none";
const bord = (manque) => (manque ? "border-red-300" : "border-slate-200");

function Libelle({ Icone, children, requis }) {
  return (
    <span className="flex items-center gap-1.5 text-xs font-bold text-[#0B1E45] mb-1">
      <Icone className="w-3.5 h-3.5 text-ls-blue-600" />{children}{requis && <span className="text-red-600">*</span>}
    </span>
  );
}

/**
 * @param etape "terrain" (chauffeur : symptôme + système), "maintenance" (+ sous-système, organe ; cause facultative),
 *              "fermeture" (système, sous-système, organe, cause connue)
 */
export default function ClassementPanne({ valeur, onChange, etape = "maintenance", engin = "" }) {
  const v = valeur || {};
  const set = (x) => onChange({ ...v, ...x });
  const terrain = etape === "terrain";
  const fermeture = etape === "fermeture";
  const manques = manquesCategoriePanne(v, etape);
  const manque = (mot) => manques.some((m) => m.includes(mot));
  const organes = organesDe(v.diag_systeme, v.diag_sous_systeme);
  const causes = Object.entries(CAUSES_PANNE).filter(([k]) => !fermeture || k !== "inconnue");
  const parOrigine = Object.keys(ORIGINES_CAUSE).map((o) => [o, causes.filter(([, c]) => c.origine === o)]).filter(([, l]) => l.length);
  // v564 : pour le chauffeur, des images en 3D à toucher au lieu des listes
  if (terrain) {
    return (
      <div className="space-y-3">
        <div>
          <Libelle Icone={Activity} requis>1. Que se passe-t-il ? Touchez l'image</Libelle>
          <SymptomesImages valeur={v.diag_symptome || ""} manque={manque("symptôme")}
            onChoisir={(s) => { const sys = systemeDuSymptome(s); set({ diag_symptome: s, ...(sys ? { diag_systeme: sys, diag_sous_systeme: "", diag_composant: "" } : {}) }); }} />
        </div>
        <div>
          <Libelle Icone={Layers} requis>2. Où est le problème ? Touchez le camion</Libelle>
          <OuEstLeProbleme valeur={v.diag_systeme || ""} engin={engin} manque={manque("système en panne")}
            onChoisir={(k) => set({ diag_systeme: k, diag_sous_systeme: "", diag_composant: "" })} />
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {!fermeture && (
          <label className="block min-w-0">
            <Libelle Icone={Activity} requis>{terrain ? "Que se passe-t-il ?" : "Symptôme"}</Libelle>
            <Select value={v.diag_symptome || ""} titre="Symptôme" className={`${champ} ${bord(manque("symptôme"))}`}
              onChange={(e) => { const s = e.target.value; const sys = systemeDuSymptome(s); set({ diag_symptome: s, ...(sys && !v.diag_systeme ? { diag_systeme: sys, diag_sous_systeme: "", diag_composant: "" } : {}) }); }}>
              <option value="">— Choisir —</option>
              {SYMPTOMES.map((s) => <option key={s.nom} value={s.nom}>{s.nom}</option>)}
            </Select>
          </label>
        )}
        <label className="block min-w-0">
          <Libelle Icone={Layers} requis>{terrain ? "Où est le problème ?" : "Système"}</Libelle>
          <Select value={v.diag_systeme || ""} titre="Système en panne" className={`${champ} ${bord(manque("système en panne"))}`}
            onChange={(e) => set({ diag_systeme: e.target.value, diag_sous_systeme: "", diag_composant: "" })}>
            <option value="">— Choisir —</option>
            {Object.keys(SYSTEMES).map((k) => <option key={k} value={k}>{k === "autre" ? "Autre, je ne sais pas" : NOMS_SYSTEMES[k]}</option>)}
          </Select>
        </label>
        {!terrain && (<>
          <label className="block min-w-0">
            <Libelle Icone={Cog} requis>Sous-système</Libelle>
            <Select value={v.diag_sous_systeme || ""} titre="Sous-système" disabled={!v.diag_systeme} className={`${champ} ${bord(manque("sous-système"))}`}
              onChange={(e) => set({ diag_sous_systeme: e.target.value, diag_composant: "" })}>
              <option value="">— Choisir —</option>
              {(SYSTEMES[v.diag_systeme] || []).map((x) => <option key={x} value={x}>{x}</option>)}
            </Select>
          </label>
          <label className="block min-w-0">
            <Libelle Icone={Wrench} requis={organes.length > 1}>Organe précis</Libelle>
            <Select value={v.diag_composant || ""} titre="Organe précis" disabled={!organes.length} className={`${champ} ${bord(manque("organe"))}`}
              onChange={(e) => set({ diag_composant: e.target.value })}>
              <option value="">— Choisir —</option>
              {organes.map((x) => <option key={x} value={x}>{x}</option>)}
              {v.diag_composant && !organes.includes(v.diag_composant) && <option value={v.diag_composant}>{v.diag_composant}</option>}
            </Select>
          </label>
          <label className="block min-w-0 sm:col-span-2">
            <Libelle Icone={HelpCircle} requis={fermeture}>{fermeture ? "Cause de la panne" : "Cause (si elle est connue)"}</Libelle>
            <Select value={v.diag_cause_cat || ""} titre="Cause de la panne" className={`${champ} ${bord(fermeture && manque("cause"))}`}
              onChange={(e) => set({ diag_cause_cat: e.target.value })}>
              <option value="">— Choisir —</option>
              {parOrigine.map(([o, l]) => (
                <optgroup key={o} label={ORIGINES_CAUSE[o]}>
                  {l.map(([k, c]) => <option key={k} value={k}>{c.nom}</option>)}
                </optgroup>
              ))}
            </Select>
          </label>
        </>)}
      </div>
      {v.diag_composant && /^Autre/.test(v.diag_composant) && <p className="text-[11px] text-slate-500">Précisez l'organe dans la description.</p>}
    </div>
  );
}
