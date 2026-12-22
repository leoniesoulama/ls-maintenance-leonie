// Bon d'intervention ouvert par une notification (/?module=maintenance&vue=bons_intervention&bon=ID) : lu une fois
import { consommerLien } from "../lienEntrant";
export const lireLien = () => consommerLien("bon");
