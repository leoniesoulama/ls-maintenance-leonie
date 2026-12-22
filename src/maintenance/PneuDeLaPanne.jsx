// v564 (Mme SOULAMA, 22/12/2026) : « un plan pneumatique en 3D pour qu'il touche exactement le pneu concerné, et de
// cette manière on pourra enregistrer au fur et à mesure les numéros de série des pneus ». Dans la déclaration d'une
// panne de pneus : le chauffeur touche le pneu sur le plan en 3D ; s'il lit le numéro sur le pneu, il l'écrit, et la
// Maintenance l'enregistre ensuite dans Pneus (position signalée par un point bleu).
import React, { useEffect, useState } from "react";
import { Layers } from "lucide-react";
import { subscribePneus } from "../firestore-service";
import { PlanPneus3D, LegendePneus, pneusMontes, FOND_PLAN, VOYANTS, ETATS_PNEU_COULEUR } from "./Images3D";
import { pneuConfigs } from "../../functions/shared/maintenance/schema-pneus.js";
import { getEngin } from "../data/parc.js";

export const aUnPlanPneus = (immat) => pneuConfigs(getEngin(immat)).length > 0;

export default function PneuDeLaPanne({ immat, valeur = {}, onChange }) {
  const [pneus, setPneus] = useState(null);
  useEffect(() => subscribePneus(setPneus), []);
  const montes = pneusMontes(pneus || {}, immat);
  const pos = valeur.pneu_position || "";
  const t = pos ? montes[pos] : null;
  const plan = aUnPlanPneus(immat);
  return (
    <div>
      <span className="flex items-center gap-1.5 text-xs font-bold text-[#0B1E45] mb-1">
        <Layers className="w-3.5 h-3.5 text-ls-blue-600" />3. Quel pneu ? Touchez le pneu concerné{plan && <span className="text-red-600">*</span>}
      </span>
      <div className={`rounded-2xl border p-2 ${plan && !pos ? "border-red-400" : "border-[#262C35]"}`} style={{ background: FOND_PLAN }}>
        <PlanPneus3D immat={immat} montes={montes} choisis={pos ? [pos] : []} onToucher={(c) => onChange({ ...valeur, pneu_position: c === pos ? "" : c })} />
        {plan && <LegendePneus />}
        {pos && (
          <div className="mt-2 rounded-xl border p-2.5 space-y-2" style={{ background: "#0B0E13", borderColor: VOYANTS.jaune }}>
            <div className="text-sm font-black" style={{ color: VOYANTS.jaune }}>Pneu {pos}</div>
            {t ? (
              <div className="text-[12px] text-slate-200 flex items-center gap-1.5 flex-wrap">
                <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: ETATS_PNEU_COULEUR[t.etat] || "#94A3B8" }} />
                N° enregistré : <b className="font-mono">{t.serial}</b>{t.dimension ? ` · ${t.dimension}` : ""}{t.marque ? ` · ${t.marque}` : ""}
              </div>
            ) : <div className="text-[12px] text-slate-300">Aucun numéro enregistré pour ce pneu.</div>}
            <label className="block">
              <span className="block text-[11px] font-bold text-slate-300 mb-1">{t ? "Le numéro écrit sur le pneu est différent ? Écrivez-le (facultatif)" : "Numéro écrit sur le pneu, si vous le voyez (facultatif)"}</span>
              <input value={valeur.pneu_serie_vue || ""} onChange={(e) => onChange({ ...valeur, pneu_serie_vue: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 rounded-xl border border-[#2A313B] bg-[#11151B] text-white font-mono text-sm focus:outline-none focus:border-amber-400" placeholder="Ex. DOT 2526 …" />
            </label>
            <p className="text-[11px] text-slate-400">La Maintenance enregistrera ce numéro dans le suivi des pneus.</p>
          </div>
        )}
      </div>
    </div>
  );
}
