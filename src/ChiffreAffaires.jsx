// =============================================================
// Chiffre d'affaires estimé d'un camion / engin (module Flotte) et d'un salarié (dossier RH, M. et Mme SOULAMA seulement),
// 20/12/2026. Même calcul que le rapport d'activité du jour : chaque journée de travail chiffrée avec la quantité de ses
// convois si elle est saisie, sinon la moyenne de l'activité du site. Tout chiffre se touche et ouvre sa liste.
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { TrendingUp, CalendarDays, CalendarRange, Sun, MapPin, AlertTriangle, RefreshCw, Lock } from "lucide-react";
import BoutonsExport from "./ExportRapport";
import { Carte } from "./caisse/ui";
import { ChargementZone, ValeurAjustee } from "./habillage";
import { Tuile } from "./hse/habillageHse";
import { useDetail, fcfa } from "./DetailChiffre";
import { appeler, messageErreur } from "./session";
import { voitCaSalarie } from "../functions/shared/flotte/chiffre-affaires.js";

const iso = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "—");
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const nomMois = (m) => { const [a, b] = String(m).split("-"); return `${MOIS[Number(b) - 1] || b} ${a}`; };

/** Grand bandeau orange : montant des 12 mois, ce mois-ci, moyenne par jour */
export function BandeauCA({ ca, onClick, actif = false, libelle = "Chiffre d'affaires estimé (12 mois)" }) {
  const Balise = onClick ? "button" : "div";
  return (
    <Balise type={onClick ? "button" : undefined} onClick={onClick}
      className={`w-full text-left rounded-3xl p-4 text-white shadow-md bg-gradient-to-br from-ls-orange-500 to-ls-orange-600 ${actif ? "ring-4 ring-ls-orange-200" : ""}`}>
      <div className="flex items-center gap-3">
        <span className="w-11 h-11 rounded-2xl bg-white/20 flex items-center justify-center shrink-0"><TrendingUp className="w-6 h-6" /></span>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-white/90">{libelle}</div>
          <ValeurAjustee className="text-2xl sm:text-3xl font-black font-chiffres tabular-nums leading-tight">{ca ? fcfa(ca.total) : "…"}</ValeurAjustee>
          {ca && (
            <div className="text-[12px] text-white/90 leading-snug">
              dont <b className="font-chiffres">{fcfa(ca.ceMois)}</b> ce mois-ci · {ca.joursChiffres} jour(s) chiffré(s)
              {ca.joursChiffres ? <> · <span className="font-chiffres">{fcfa(ca.moyenneJour)}</span> par jour</> : null}
            </div>
          )}
        </div>
      </div>
    </Balise>
  );
}

/** Détail : tuiles, mois par mois (toucher = jours du mois), par site, jours non chiffrés */
export function DetailCA({ ca, sorte = "engin", nom = "", auteur = "", onToast }) {
  const dt = useDetail();
  const ceMois = new Date().toISOString().slice(0, 7);
  const [mois, setMois] = useState(ca?.mois?.[0]?.mois || ceMois);
  // 21/12/2026 : « visible par jour et par mois, et pour le mois en cours »
  const [onglet, setOnglet] = useState("courant");
  const lignesMois = useMemo(() => (ca?.lignes || []).filter((l) => !mois || l.date.startsWith(mois)), [ca, mois]);
  if (!ca) return null;
  const sousTraite = ca.partLs !== ca.total;
  const ligne = (l) => ({
    cle: `${l.date}-${l.vehicule || ""}`, titre: `${iso(l.date)}${sorte === "personne" ? ` · ${l.vehicule}` : ""} · ${l.site || "site ?"}`,
    sous: [l.libelle, l.calcul, l.source === "drive" ? "saisie des superviseurs (Drive)" : l.source === "bon" ? "d'après les bons du convoi" : "moyenne de l'activité (pas de bon saisi)",
      sorte === "personne" && l.partage > 1 ? `partagé entre ${l.partage} chauffeurs (CA du camion : ${fcfa(l.montantVehicule)})` : "",
      sorte === "engin" && l.conducteurs?.length ? `Conducteur(s) : ${l.conducteurs.join(", ")}` : ""].filter(Boolean).join(" — "),
    valeur: fcfa(l.montant), groupe: nomMois(l.date.slice(0, 7)), alerte: !!l.manque,
  });
  const ouvrir = (titre, lignes, sous = "") => dt.ouvrir({ titre, sous, lignes: lignes.map(ligne), vide: "Aucune journée chiffrée." });
  const nonChiffres = () => dt.ouvrir({
    titre: "Jours de travail non chiffrés", sous: "Activité inconnue ou quantité à saisir dans un convoi",
    lignes: (ca.nonChiffres || []).map((n, i) => ({ cle: `${n.date}-${i}`, titre: `${iso(n.date)} · ${n.site || "site ?"}${n.vehicule ? ` · ${n.vehicule}` : ""}`, sous: n.raison, alerte: true })),
    vide: "Tous les jours de travail sont chiffrés.",
  });
  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">
        Estimation, pas une facture : chaque journée de travail est chiffrée avec la grille du rapport d'activité (tonnage ou jours des bons
        du convoi s'ils sont saisis, sinon la moyenne de l'activité du site).
        {sorte === "personne" ? " Pour un salarié : CA du camion ou de l'engin qu'il a conduit ce jour-là, partagé quand plusieurs chauffeurs l'ont pointé le même jour." : ""}
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 auto-rows-fr">
        <Tuile Icone={TrendingUp} teinte="orange" libelle="12 derniers mois" valeur={fcfa(ca.total)} onClick={() => ouvrir("Toutes les journées chiffrées", ca.lignes)} />
        <Tuile Icone={CalendarDays} teinte="bleu" libelle="Ce mois-ci" valeur={fcfa(ca.ceMois)} onClick={() => ouvrir("Ce mois-ci", ca.lignes.filter((l) => l.date.startsWith(new Date().toISOString().slice(0, 7))))} />
        <Tuile Icone={TrendingUp} teinte="vert" libelle={sousTraite ? "Part de LS (sous-traitant)" : "Jours chiffrés"} valeur={sousTraite ? fcfa(ca.partLs) : String(ca.joursChiffres)}
          sous={`${ca.viaDrive ? `${ca.viaDrive} du Drive · ` : ""}${ca.viaBons} d'après les bons · ${ca.viaMoyennes} moyenne(s)`} onClick={() => ouvrir("Toutes les journées chiffrées", ca.lignes)} />
        <Tuile Icone={AlertTriangle} teinte="ambre" libelle="Jours non chiffrés" valeur={String(ca.nonChiffres?.length || 0)} alerte={(ca.nonChiffres?.length || 0) > 0} onClick={nonChiffres} />
      </div>

      <Carte titre="Par jour et par mois" Icone={CalendarDays}>
        <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-slate-100 mb-3">
          {[["courant", "Mois en cours", Sun], ["jour", "Par jour", CalendarDays], ["mois", "Par mois", CalendarRange]].map(([k, l, I]) => (
            <button key={k} type="button" onClick={() => { setOnglet(k); if (k === "courant") setMois(ceMois); }}
              className={`py-2 rounded-full text-[12px] sm:text-sm font-black flex items-center justify-center gap-1 ${onglet === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-ls-blue-900"}`}>
              <I className="w-4 h-4 shrink-0" /> <span className="mot-entier leading-tight">{l}</span>
            </button>
          ))}
        </div>
        {onglet === "courant" && (() => {
          const lc = (ca.lignes || []).filter((l) => l.date.startsWith(ceMois));
          const total = lc.reduce((x, l) => x + (l.montant || 0), 0);
          const nj = new Set(lc.map((l) => l.date)).size;
          return (
            <div className="space-y-2">
              <div className="rounded-2xl p-3 text-white bg-gradient-to-br from-ls-orange-500 to-ls-orange-600">
                <div className="text-[12px] font-bold text-white/90 first-letter:uppercase">{nomMois(ceMois)} (mois en cours)</div>
                <ValeurAjustee className="font-chiffres text-2xl font-black leading-tight">{fcfa(total)}</ValeurAjustee>
                <div className="text-[11.5px] text-white/90">{nj} jour(s) chiffré(s){nj ? <> · <span className="font-chiffres">{fcfa(Math.round(total / nj))}</span> par jour</> : null}</div>
              </div>
              <ListeJours lignes={[...lc].sort((a, b) => b.date.localeCompare(a.date))} ligne={ligne} vide="Aucune journée chiffrée ce mois-ci." />
            </div>
          );
        })()}
        {onglet === "jour" && (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {(ca.mois?.length ? ca.mois : [{ mois: ceMois }]).map((m) => (
                <button key={m.mois} type="button" onClick={() => setMois(m.mois)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold first-letter:uppercase ${m.mois === mois ? "bg-ls-orange-500 text-white" : "bg-white border border-slate-200 text-slate-700"}`}>{nomMois(m.mois)}</button>
              ))}
            </div>
            <div className="text-xs font-bold text-slate-600 first-letter:uppercase">{nomMois(mois)} : {fcfa(lignesMois.reduce((x, l) => x + (l.montant || 0), 0))} · {lignesMois.length} ligne(s)</div>
            <ListeJours lignes={lignesMois} ligne={ligne} vide="Aucune journée chiffrée ce mois-là." />
          </div>
        )}
        {onglet === "mois" && (
          ca.mois?.length ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {ca.mois.map((m) => (
                <button key={m.mois} type="button" onClick={() => { setMois(m.mois); setOnglet("jour"); }}
                  className={`rounded-2xl border-2 p-2.5 text-center ${m.mois === ceMois ? "border-ls-orange-400 bg-ls-orange-50" : "border-slate-200 bg-white"}`}>
                  <div className="text-[11px] font-bold text-slate-500 first-letter:uppercase">{nomMois(m.mois)}{m.mois === ceMois ? " · en cours" : ""}</div>
                  <ValeurAjustee className="font-chiffres text-base font-black text-[#0B1E45]">{fcfa(m.montant)}</ValeurAjustee>
                  <div className="text-[11px] text-slate-500">{String(m.jours).replace(".", ",")} jour(s)</div>
                </button>
              ))}
            </div>
          ) : <p className="rounded-2xl border-2 border-dashed border-slate-200 p-3 text-center text-sm text-slate-500">Aucun mois chiffré.</p>
        )}
        <div className="mt-3">
          <BoutonsExport whatsapp={false} compact nom={`Chiffre_affaires_${nom || sorte}`} auteur={auteur} rubrique="CHIFFRE D'AFFAIRES ESTIMÉ" onToast={onToast} lignes={() => [
            [`Chiffre d'affaires estimé${nom ? ` — ${nom}` : ""}`], ["12 derniers mois"], [],
            ["Mois", "CA estimé (F)", "Jours"], ...(ca.mois || []).map((m) => [nomMois(m.mois), Math.round(m.montant || 0), m.jours]), [],
            ["Jour", "Véhicule", "Site", "Activité", "Calcul", "Source", "CA estimé (F)"],
            ...(ca.lignes || []).map((l) => [iso(l.date), l.vehicule || "", l.site || "", l.libelle || "", l.calcul || "", l.source === "drive" ? "Saisie du Drive" : l.source === "bon" ? "Bons du convoi" : "Moyenne de l'activité", Math.round(l.montant || 0)]),
          ]} />
        </div>
      </Carte>

      {ca.sites?.length > 0 && (
        <Carte titre="Par site" Icone={MapPin}>
          <div className="space-y-1.5">
            {ca.sites.map((s) => (
              <button key={s.site} type="button" onClick={() => ouvrir(s.site, ca.lignes.filter((l) => (l.site || "Site non précisé") === s.site))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 flex items-center gap-3 text-left">
                <span className="flex-1 min-w-0 text-sm font-bold mot-entier">{s.site}</span>
                <div className="w-24 h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-ls-orange-500" style={{ width: `${ca.total ? Math.round((s.montant / ca.total) * 100) : 0}%` }} /></div>
                <span className="font-chiffres text-sm font-black whitespace-nowrap">{fcfa(s.montant)}</span>
              </button>
            ))}
          </div>
        </Carte>
      )}
      {dt.fenetre}
    </div>
  );
}

/** Liste des journées chiffrées (120 au plus à l'écran ; tout est dans le téléchargement) */
function ListeJours({ lignes, ligne, vide }) {
  if (!lignes.length) return <p className="rounded-2xl border-2 border-dashed border-slate-200 p-3 text-center text-sm text-slate-500">{vide}</p>;
  return (
    <div className="space-y-1.5">
      {lignes.slice(0, 120).map((l) => {
        const x = ligne(l);
        return (
          <div key={x.cle} className="rounded-xl border border-slate-200 bg-white px-3 py-2 flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-slate-900 mot-entier">{x.titre}</div>
              <div className="text-[11px] text-slate-500 mot-entier">{x.sous}</div>
            </div>
            <span className={`font-chiffres text-sm font-black whitespace-nowrap ${l.source === "bon" || l.source === "drive" ? "text-emerald-700" : "text-[#0B1E45]"}`}>{x.valeur}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Carte du dossier RH : réservée à M. et Mme SOULAMA (rôle Direction, jamais le compte support) */
export function ChiffreAffairesSalarie({ u, matricule }) {
  const [res, setRes] = useState(null);
  const [erreur, setErreur] = useState("");
  const [ouvert, setOuvert] = useState(false);
  const [tour, setTour] = useState(0);
  const permis = voitCaSalarie(u);
  useEffect(() => {
    if (!permis || !matricule) return undefined;
    let fini = false;
    setRes(null); setErreur("");
    appeler("chiffreAffairesSalarie", { matricule })
      .then((r) => { if (!fini) setRes(r); })
      .catch((e) => { if (!fini) setErreur(messageErreur(e)); });
    return () => { fini = true; };
  }, [permis, matricule, tour]);
  if (!permis) return null;
  return (
    <Carte titre="Chiffre d'affaires généré" Icone={TrendingUp} classe="bg-ls-orange-100 text-ls-orange-700">
      <p className="flex items-center gap-1.5 text-[11px] text-slate-500 mb-2"><Lock className="w-3.5 h-3.5" />Visible seulement par M. et Mme SOULAMA.</p>
      {erreur ? (
        <div className="text-sm text-red-600 flex items-center gap-2">{erreur}
          <button type="button" onClick={() => setTour((n) => n + 1)} className="px-2 py-1 rounded-full bg-white border border-slate-200 text-xs font-bold text-slate-700 inline-flex items-center gap-1"><RefreshCw className="w-3.5 h-3.5" />Réessayer</button>
        </div>
      ) : !res ? <ChargementZone texte="Calcul du chiffre d'affaires…" /> : !res.joursChiffres && !res.nonChiffres?.length ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">
          Aucune journée de conduite d'un camion ou d'un engin sur les 12 derniers mois.
        </div>
      ) : (
        <div className="space-y-3">
          <BandeauCA ca={res} actif={ouvert} onClick={() => setOuvert((o) => !o)} />
          {res.vehicules?.length > 0 && <p className="text-xs text-slate-500 mot-entier">Véhicules conduits : {res.vehicules.join(", ")}</p>}
          {ouvert ? <DetailCA ca={res} sorte="personne" nom={matricule} auteur={u?.nom} /> : <p className="text-xs text-slate-500">Touchez le montant pour le détail mois par mois.</p>}
        </div>
      )}
    </Carte>
  );
}
