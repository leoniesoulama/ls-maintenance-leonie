// Qui est intervenu sur une panne et le détail de la panne, affichés de la même façon partout où la panne apparaît
// (dossier du camion, tâches, pannes du site, tickets, Opérations, rapports). Demande de Mme SOULAMA du 21/12/2026.
import { EtatBonPanne } from "./BonIntervention";
import { Users, CheckCircle2, Wrench, MapPin, User, Megaphone, CalendarClock, Truck, Lock } from "lucide-react";
import { texteIntervention, detailsPanne } from "../../functions/shared/maintenance/intervention.js";
import { declarantDe } from "../../functions/shared/maintenance/reparation.js";
import { etatPanne, dateHeure } from "../../functions/shared/maintenance/rapport-pannes.js";
import { msDe } from "../../functions/shared/maintenance/tickets.js";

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
    <span className={`block ${className}`}>
      <span className={`flex items-start gap-1 text-[11px] mot-entier ${couleur}`}>
        <Icone className="w-3 h-3 shrink-0 mt-0.5" />{t.texte}
      </span>
      {/* Bon d'intervention (22/12/2026) : attribué, reçu, temps restant, retard */}
      <EtatBonPanne e={e} compact />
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

/**
 * En tête d'une carte de panne, tout ce qu'on cherche sans ouvrir la fiche (22/12/2026) : quand, où, état (immobilisé
 * depuis / roule encore / fermée), qui l'a déclarée, chauffeur présent.
 */
export function ResumePanne({ e, className = "" }) {
  if (!estPanneAffichable(e)) return null;
  const etat = etatPanne(e);
  const d = declarantDe(e);
  const site = [e.site, e.lieu].filter(Boolean).join(" · ");
  const pastille = "inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full border mot-entier";
  const couleurEtat = !etat.ouverte ? "bg-emerald-50 text-emerald-800 border-emerald-200" : etat.roule ? "bg-amber-50 text-amber-900 border-amber-300" : "bg-red-50 text-red-800 border-red-300";
  const IconeEtat = !etat.ouverte ? CheckCircle2 : etat.roule ? Truck : Lock;
  return (
    <span className={`flex flex-wrap gap-1 mt-1.5 ${className}`}>
      <span className={`${pastille} ${couleurEtat}`}><IconeEtat className="w-3 h-3 shrink-0" />{etat.texte}</span>
      {msDe(e.ts) && <span className={`${pastille} bg-slate-50 text-slate-700 border-slate-200`}><CalendarClock className="w-3 h-3 shrink-0" />{dateHeure(msDe(e.ts))}</span>}
      {site && <span className={`${pastille} bg-ls-blue-50 text-ls-blue-800 border-ls-blue-100`}><MapPin className="w-3 h-3 shrink-0" />{site}</span>}
      {e.chauffeur_nom && <span className={`${pastille} bg-violet-50 text-violet-800 border-violet-200`}><User className="w-3 h-3 shrink-0" />Chauffeur : {String(e.chauffeur_nom).split(" (")[0]}</span>}
      {(d.origine || d.nom) && <span className={`${pastille} bg-slate-50 text-slate-600 border-slate-200`}><Megaphone className="w-3 h-3 shrink-0" />{[d.origine, d.nom].filter(Boolean).join(" : ")}</span>}
    </span>
  );
}
