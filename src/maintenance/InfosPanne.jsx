// Qui est intervenu sur une panne et le détail de la panne, affichés de la même façon partout où la panne apparaît
// (dossier du camion, tâches, pannes du site, tickets, Opérations, rapports). Demande de Mme SOULAMA du 21/12/2026.
import { Users, CheckCircle2, Wrench } from "lucide-react";
import { texteIntervention, detailsPanne } from "../../functions/shared/maintenance/intervention.js";

const TYPES_PANNE = ["panne", "accident", "incident_pneu"];
export const estPanneAffichable = (e) => !!e && TYPES_PANNE.includes(e.type);

/** Ligne « Maintenancier : … » / « Réparée par … » / « Aucun maintenancier affecté » */
export function MaintenancierPanne({ e, className = "", masquerAucun = false }) {
  if (!e) return null;
  const t = texteIntervention(e);
  if (t.aucun && masquerAucun) return null;
  const Icone = t.ferme ? CheckCircle2 : t.partielle ? Wrench : Users;
  const couleur = t.aucun ? "text-red-700 font-bold" : t.aCompleter ? "text-amber-700 font-bold" : t.ferme ? "text-emerald-700 font-bold" : t.partielle ? "text-amber-700 font-bold" : "text-ls-blue-700 font-bold";
  return (
    <span className={`flex items-start gap-1 text-[11px] mot-entier ${couleur} ${className}`}>
      <Icone className="w-3 h-3 shrink-0 mt-0.5" />{t.texte}
    </span>
  );
}

/** Détail de la panne : constat, diagnostic, cause, travaux, reste à faire (sans le constat si déjà affiché) */
export function DetailsPanne({ e, sansConstat = false, sans = [], max = 8, className = "" }) {
  const lignes = detailsPanne(e).filter((l) => !(sansConstat && l.cle === "constat") && !sans.includes(l.cle)).slice(0, max);
  if (!lignes.length) return null;
  return (
    <span className={`block mt-1 rounded-xl bg-slate-50 border border-slate-200 px-2 py-1.5 space-y-0.5 ${className}`}>
      {lignes.map((l) => (
        <span key={l.cle} className={`block text-[11px] leading-snug mot-entier ${l.cle === "reste" ? "text-amber-800" : "text-slate-700"}`}>
          <b className={l.cle === "reste" ? "text-amber-800" : "text-[#0B1E45]"}>{l.libelle} :</b> {l.valeur}
        </span>
      ))}
    </span>
  );
}
