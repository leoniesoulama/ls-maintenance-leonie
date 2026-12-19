// =============================================================
// Comportement au volant (19/12/2026, réponse « Oui » de Mme SOULAMA) : observations de l'agent de suivi des convois aux
// caméras intérieures (ÉPI, téléphone, fatigue…), dans le dossier RH du chauffeur. Lecture seule par la commande
// comportementSalarieRH ; chaque chiffre se touche et ouvre la liste des observations concernées.
// =============================================================
import React, { useEffect, useState } from "react";
import { Video, RefreshCw } from "lucide-react";
import { Carte } from "../caisse/ui";
import { ChargementZone, ValeurAjustee } from "../habillage";
import { appeler, messageErreur } from "../session";
import { useDetail } from "../DetailChiffre";
import { APPRECIATIONS, dateHeure } from "../../functions/shared/suivi-convois/index.js";
import { POINTS_COMPORTEMENT } from "../../functions/shared/classements.js";

const CHIFFRES = ["bon", "ameliorer", "risque", "danger"];

export function ComportementRH({ matricule, titre = "Comportement au volant (caméras)" }) {
  const [res, setRes] = useState(null);
  const [erreur, setErreur] = useState("");
  const [tour, setTour] = useState(0);
  const dt = useDetail();
  useEffect(() => {
    let fini = false;
    setRes(null); setErreur("");
    appeler("comportementSalarieRH", matricule ? { matricule } : {})
      .then((r) => { if (!fini) setRes(r); })
      .catch((e) => { if (!fini) setErreur(messageErreur(e)); });
    return () => { fini = true; };
  }, [matricule, tour]);

  const b = res?.bilan;
  const ligne = (o) => ({
    cle: o.id, titre: `${dateHeure(o.at)} · ${o.plaque || "véhicule ?"}${o.ref ? ` · ${o.ref}` : ""}`,
    sous: [o.resume, o.mesures?.length ? `Mesures : ${o.mesures.join(", ")}` : ""].filter(Boolean).join(" — "),
    valeur: APPRECIATIONS[o.appreciation]?.court || "", alerte: ["risque", "danger"].includes(o.appreciation),
  });
  const ouvrir = (cle) => dt.ouvrir({
    titre: cle ? APPRECIATIONS[cle].libelle : "Toutes les observations",
    sous: res?.nom, lignes: (b?.observations || []).filter((o) => !cle || o.appreciation === cle).map(ligne),
    vide: "Aucune observation de ce type.",
  });

  return (
    <Carte titre={titre} Icone={Video}>
      <p className="text-xs text-slate-500 mb-2">
        Observations de l'agent de suivi des convois aux caméras intérieures. Dans le classement du soir, chaque observation
        retire des points : à améliorer {POINTS_COMPORTEMENT.ameliorer}, à risque {POINTS_COMPORTEMENT.risque}, danger {POINTS_COMPORTEMENT.danger}.
      </p>
      {erreur ? <p className="text-sm text-red-600">{erreur}</p>
        : !res ? <ChargementZone texte="Lecture des observations…" />
        : !b ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">
            Aucune observation aux caméras pour cette personne.
          </div>
        ) : (
          <>
            <button type="button" onClick={() => ouvrir(null)} className="w-full mb-2 rounded-2xl bg-slate-50 border border-slate-200 px-3 py-2 text-left">
              <span className="text-xs text-slate-500">Observations</span>
              <span className="block text-xl font-black text-slate-900 font-chiffres tabular-nums"><ValeurAjustee>{b.total}</ValeurAjustee></span>
              {b.plaques?.length ? <span className="text-xs text-slate-500 mot-entier">Véhicules : {b.plaques.join(", ")}</span> : null}
            </button>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 auto-rows-fr">
              {CHIFFRES.map((k) => (
                <button key={k} type="button" onClick={() => ouvrir(k)}
                  className="rounded-2xl border px-2 py-2 text-center flex flex-col items-center justify-center"
                  style={{ borderColor: APPRECIATIONS[k].couleur, background: `${APPRECIATIONS[k].couleur}14` }}>
                  <span className="text-xl font-black font-chiffres tabular-nums" style={{ color: APPRECIATIONS[k].couleur }}>{b[k] || 0}</span>
                  <span className="text-[11px] font-bold text-slate-700">{APPRECIATIONS[k].court}</span>
                </button>
              ))}
            </div>
            {Object.keys(b.epi || {}).length || Object.keys(b.risques || {}).length ? (
              <div className="mt-2 text-xs text-slate-600 space-y-1">
                {Object.keys(b.epi || {}).length ? <p className="mot-entier"><b>ÉPI manquants :</b> {Object.entries(b.epi).map(([l, n]) => `${l} (${n})`).join(", ")}</p> : null}
                {Object.keys(b.risques || {}).length ? <p className="mot-entier"><b>Comportements relevés :</b> {Object.entries(b.risques).map(([l, n]) => `${l} (${n})`).join(", ")}</p> : null}
              </div>
            ) : null}
          </>
        )}
      <div className="mt-2 text-right">
        <button type="button" onClick={() => setTour((t) => t + 1)} className="inline-flex items-center gap-1 text-xs font-bold text-ls-blue-700">
          <RefreshCw size={13} /> Actualiser
        </button>
      </div>
      {dt.fenetre}
    </Carte>
  );
}
