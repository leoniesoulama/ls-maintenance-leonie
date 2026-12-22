// Panneau ouvert par le bouton « fin de service » de l'accueil général (22/12/2026) : le même formulaire que le Pointage.
import React, { Suspense, lazy } from "react";
import { LogOut, LogIn, Moon } from "lucide-react";
import { FormFinDeJournee } from "./PointageApp";
import { clePersonne } from "../../functions/shared/pointage/index.js";
import { BoutonRetour, EnTetePage, ChargementZone } from "../habillage";

const MonPointage = lazy(() => import("./MonPointage"));
const dateFr = (iso) => String(iso || "").split("-").reverse().join("/");

export default function FinServicePanneau({ session, etat, jour, onToast, onClose }) {
  const cle = clePersonne({ uid: session.uid });
  const deco = etat === "veille" ? { Icone: Moon, titre: "Fin de service d'hier", sous: `Service de nuit du ${dateFr(jour?.date)} : à fermer avant midi` }
    : etat === "fin" ? { Icone: LogOut, titre: "Ma fin de service", sous: `Journée du ${dateFr(jour?.date)}${jour?.site ? ` · ${jour.site}` : ""}` }
      : { Icone: LogIn, titre: "Mon pointage du jour", sous: "Pointez votre arrivée" };
  return (
    <div className="fixed inset-0 z-[80] bg-slate-50 overflow-y-auto">
      <main className="max-w-2xl mx-auto p-4 space-y-4 pb-16">
        <BoutonRetour onClick={onClose}>Accueil général</BoutonRetour>
        <EnTetePage Icone={deco.Icone} titre={deco.titre} sousTitre={deco.sous} />
        {etat === "arrivee" ? (
          <Suspense fallback={<ChargementZone />}><MonPointage session={session} onToast={onToast} /></Suspense>
        ) : (
          <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-4">
            <FormFinDeJournee uid={session.uid} jour={jour} donnees={etat === "veille" ? { cle, veille: true } : { cle }} onToast={onToast} onFini={onClose} />
          </div>
        )}
      </main>
    </div>
  );
}
