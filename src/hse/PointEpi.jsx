// =============================================================
// Point des ÉPI (Mme SOULAMA, 20/12/2026) : réponses du mois au pointage comparées aux remises enregistrées dans le stock
// HSE et au stock disponible. Chaque chiffre se touche et ouvre sa liste. Serveur : commande pointEpi
// (functions/pointage-epi.js).
// =============================================================
import React, { useEffect, useState } from "react";
import { HardHat, Users, MessageSquareText, UserX, AlertTriangle, PackageX, RefreshCw, Download, Package } from "lucide-react";
import { Carte, telechargerCsv } from "../caisse/ui";
import { appeler, messageErreur } from "../session";
import { Tuile } from "./habillageHse";
import { useDetail } from "../DetailChiffre";
import { ChargementZone } from "../habillage";

const moisFr = (m) => { const [a, mm] = String(m || "").split("-"); return new Date(Number(a), Number(mm) - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" }); };
const COURT = { ok: "Bon état", use: "Usé", non: "Pas reçu" };

export default function PointEpi({ onToast }) {
  const [p, setP] = useState(null);
  const [erreur, setErreur] = useState("");
  const dt = useDetail();
  const charger = () => { setP(null); setErreur(""); appeler("pointEpi", {}).then(setP).catch((e) => setErreur(messageErreur(e))); };
  useEffect(() => { charger(); }, []);
  if (erreur) return <Carte titre="Point des ÉPI" Icone={HardHat}><p className="text-sm text-slate-600">{erreur}</p></Carte>;
  if (!p) return <Carte titre="Point des ÉPI" Icone={HardHat}><ChargementZone texte="Calcul du point…" /></Carte>;
  const personnes = (liste, groupe = (x) => x.site) => liste.map((x, i) => ({ cle: `${x.nom}-${i}`, titre: x.nom, sous: x.site, groupe: groupe(x) }));
  const exporter = () => {
    const l = [["Nom", "Site", "Date", ...p.questions, "Taille", "À fournir"]];
    for (const r of p.reponses) l.push([r.nom, r.site, r.date, ...p.questions.map((e) => COURT[r.reponses?.[e]] || ""), r.taille, (p.aFournir.find((x) => x.nom === r.nom)?.articles || []).join(", ")]);
    l.push([]); l.push(["Écarts avec le stock HSE"]); l.push(["Nom", "Site", "ÉPI", "Constat"]);
    for (const e of p.ecarts) l.push([e.nom, e.site, e.epi, e.texte]);
    l.push([]); l.push(["Au travail ce mois, aucune remise d'ÉPI enregistrée"]);
    for (const x of p.jamaisDotes) l.push([x.nom, x.site]);
    telechargerCsv(`Point_EPI_${p.mois}.csv`, l);
  };
  const aFournirLignes = p.aFournir.map((x, i) => ({ cle: `${x.nom}-${i}`, titre: x.nom, sous: x.articles.join(", "), groupe: x.site, alerte: x.non.length > 0 }));
  return (
    <Carte titre={`Point des ÉPI — ${moisFr(p.mois)}`} Icone={HardHat}>
      <p className="text-xs text-slate-600">Réponses données au pointage (une fois par mois), comparées aux remises enregistrées dans le stock HSE.</p>
      <div className="grid grid-cols-2 sm:grid-cols-3 auto-rows-fr gap-2">
        <Tuile libelle="Au travail ce mois" valeur={p.presents} sous="hors siège" Icone={Users} teinte="bleu" />
        <Tuile libelle="Ont répondu" valeur={p.synthese.personnes} sous={`sur ${p.presents}`} Icone={MessageSquareText} teinte="vert"
          onClick={() => dt.ouvrir({ titre: "Ont répondu", lignes: p.reponses.map((r, i) => ({ cle: `${r.nom}-${i}`, titre: r.nom, sous: `${r.date.split("-").reverse().join("/")}${r.assiste ? " · avec le superviseur" : ""}`, groupe: r.site })) })} />
        <Tuile libelle="Pas encore répondu" valeur={p.sansReponse.length} Icone={MessageSquareText} teinte="ambre"
          onClick={() => dt.ouvrir({ titre: "Pas encore répondu", sous: "La question leur sera posée à leur prochain pointage", lignes: personnes(p.sansReponse) })} />
        <Tuile libelle="ÉPI à fournir" valeur={p.aFournir.length} sous="personnes" Icone={PackageX} teinte="orange" alerte={p.aFournir.length > 0}
          onClick={() => dt.ouvrir({ titre: "ÉPI à fournir", lignes: aFournirLignes })} />
        <Tuile libelle="Jamais dotés" valeur={p.jamaisDotes.length} sous="aucune remise enregistrée" Icone={UserX} teinte="rose" alerte={p.jamaisDotes.length > 0}
          onClick={() => dt.ouvrir({ titre: "Au travail ce mois, aucune remise d'ÉPI enregistrée", lignes: personnes(p.jamaisDotes) })} />
        <Tuile libelle="Écarts avec le stock" valeur={p.ecarts.length} Icone={AlertTriangle} teinte="violet" alerte={p.ecarts.length > 0}
          onClick={() => dt.ouvrir({ titre: "Écarts entre les réponses et les remises enregistrées", lignes: p.ecarts.map((e, i) => ({ cle: i, titre: `${e.nom} — ${e.epi}`, sous: e.texte, groupe: e.site, alerte: e.sorte === "non_recu_mais_sorti" })) })} />
      </div>
      <div className="rounded-2xl border border-slate-200 overflow-hidden">
        <div className="grid grid-cols-[1fr_3.75rem_2.5rem_3.75rem] gap-x-3 px-3 py-2 bg-ls-blue-50 text-[11px] font-black text-[#0B1E45]">
          <span>ÉPI</span><span className="text-right">Pas reçu</span><span className="text-right">Usé</span><span className="text-right">En stock</span>
        </div>
        {p.questions.map((e, i) => {
          const b = p.besoins[e];
          const court = b.manque + b.use > b.stock;
          return (
            <button key={e} type="button" onClick={() => dt.ouvrir({ titre: e, sous: `${b.stock} en stock`, lignes: [
              ...p.reponses.filter((r) => ["non", "use"].includes(r.reponses?.[e])).map((r, k) => ({ cle: `r${k}`, titre: r.nom, sous: COURT[r.reponses[e]], groupe: r.site, alerte: r.reponses[e] === "non" })),
              ...Object.entries(p.stockParEpi[e]?.sites || {}).map(([s, q]) => ({ cle: `s${s}`, titre: s, valeur: q, groupe: "Stock par site", Icone: Package })),
            ] })}
              className={`w-full grid grid-cols-[1fr_3.75rem_2.5rem_3.75rem] gap-x-3 px-3 py-2 text-sm text-left ${i % 2 ? "bg-slate-50" : "bg-white"}`}>
              <span className="font-bold text-slate-800 mot-entier">{e}</span>
              <span className={`text-right font-chiffres tabular-nums ${b.manque ? "text-red-700 font-black" : "text-slate-500"}`}>{b.manque}</span>
              <span className={`text-right font-chiffres tabular-nums ${b.use ? "text-amber-700 font-black" : "text-slate-500"}`}>{b.use}</span>
              <span className={`text-right font-chiffres tabular-nums ${court ? "text-red-700 font-black" : "text-slate-700"}`}>{b.stock}</span>
            </button>
          );
        })}
      </div>
      <p className="text-[11px] text-slate-500">En rouge dans « En stock » : le stock ne suffit pas pour ce qui manque et ce qui est usé.</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={charger} className="py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-black text-slate-700 flex items-center justify-center gap-2"><RefreshCw className="w-4 h-4" />Actualiser</button>
        <button type="button" onClick={exporter} className="py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white text-sm font-black flex items-center justify-center gap-2"><Download className="w-4 h-4" />Excel</button>
      </div>
      {dt.fenetre}
    </Carte>
  );
}
