// Mon pointage dans un autre module (v400, Mme SOULAMA, 12/12/2026) : le pointage se greffe dans la Maintenance au lieu d'être
// une application à part. Même écran « Ma journée » que le module Pointage (matin, fin de journée, panne, derniers jours).
import React, { useEffect, useState } from "react";
import { MaJournee } from "./PointageApp";
import { suivreConfigPointage } from "./pointage-service";
import { suivreSitesAjoutes } from "../session";
import { tousLesSites } from "../../functions/shared/sites.js";
import { estAdministratif } from "../../functions/shared/pointage/index.js";
import { ChargementZone } from "../habillage";

export default function MonPointage({ session, categorie = "", onToast }) {
  const [config, setConfig] = useState(null);
  const [sitesAjoutes, setSitesAjoutes] = useState([]);
  useEffect(() => suivreConfigPointage(setConfig), []);
  useEffect(() => suivreSitesAjoutes(setSitesAjoutes), []);
  if (!config) return <ChargementZone />;
  if (!config.actif) return <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500">Le pointage n’est pas encore en service.</p>;
  return <MaJournee session={session} config={config} sites={tousLesSites(sitesAjoutes)} administratif={estAdministratif({ categorie }) || estAdministratif(session)} categorie={categorie || session?.categorie} onToast={onToast} />;
}
