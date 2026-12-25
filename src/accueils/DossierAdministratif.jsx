// =====================================================================
// « Mon dossier administratif » (maquette des accueils, 16/12/2026) : chauffeurs, opérateurs, débâcheurs et
// maintenanciers. D'abord la prochaine montée sur site, puis les fiches de paie (la plus récente d'abord, avec le code
// personnel), les informations personnelles et les documents. Tout est lu par le serveur pour le compte connecté.
// =====================================================================
import React, { useEffect, useState } from "react";
import {
  MapPin, CalendarClock, FileText, Lock, User, Phone, Briefcase, CalendarDays, FolderOpen, Wallet, ChevronRight, Inbox, RefreshCw, Truck, HandCoins,
} from "lucide-react";
import { ChargementZone } from "../habillage";
import VerrouModule from "../VerrouModule";
import { appeler, messageErreur } from "../session";
import { JoursTravaillesPersonne } from "../JoursTravailles";
import DemandeAvance from "./DemandeAvance";
import IconeWave from "../IconeWave";
import { ouvrirConfirmationWave } from "../wave/plusTard";

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const libelleMois = (m) => { const [a, n] = String(m || "").split("-"); return MOIS[Number(n) - 1] ? `${MOIS[Number(n) - 1][0].toUpperCase()}${MOIS[Number(n) - 1].slice(1)} ${a}` : m || "Fiche de paie"; };
const jourLong = (j) => (j ? new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "");
const jourCourt = (j) => (j ? j.split("-").reverse().join("/") : "");

async function ouvrirDocument(id) {
  const fenetre = window.open("", "_blank");
  try {
    const r = await appeler("ouvrirMonDocument", { id });
    if (fenetre) fenetre.location.href = r.url; else window.location.href = r.url;
  } catch (e) { fenetre?.close(); throw e; }
}

function Section({ Icone, teinte, titre, children, droite = null }) {
  return (
    <section className="rounded-3xl bg-white border border-slate-200 shadow-sm p-4 space-y-3">
      <h2 className="flex items-center gap-3">
        <span className={`w-10 h-10 rounded-2xl bg-gradient-to-br ${teinte} text-white flex items-center justify-center shadow-sm shrink-0`}><Icone className="w-5 h-5" /></span>
        <span className="flex-1 font-black text-[15px] text-[#0B1E45]">{titre}</span>
        {droite}
      </h2>
      {children}
    </section>
  );
}

/** Carte de la prochaine montée (aussi ouverte par la notification « Votre prochaine montée sur site est confirmée ») */
function CarteMontee({ m }) {
  const confirmee = m?.statut === "confirmee";
  const surSite = m?.statut === "sur_site";
  return (
    <section className={`rounded-3xl p-4 text-white shadow-lg bg-gradient-to-br ${confirmee ? "from-ls-orange-500 to-ls-orange-600" : surSite ? "from-emerald-600 to-emerald-500" : "from-[#0B1E45] to-ls-blue-700"}`}>
      <div className="flex items-center gap-2 text-[12px] font-bold text-white/85"><Truck className="w-4 h-4" /> {surSite ? "Vous êtes sur site" : "Prochaine montée sur site"}</div>
      {surSite ? (
        <div className="mt-1 text-2xl font-black leading-tight">{m.site}</div>
      ) : (
        <>
          <div className="mt-1 flex items-center gap-2 text-2xl font-black leading-tight first-letter:uppercase">
            <CalendarClock className="w-6 h-6 shrink-0" /> {confirmee && m.date ? jourLong(m.date) : "Date à confirmer"}
          </div>
          <div className="mt-1 flex items-center gap-2 text-base font-bold"><MapPin className="w-5 h-5 shrink-0" /> {m?.site || "Site à confirmer"}</div>
        </>
      )}
      {m?.detail && <div className="mt-2 text-[12px] text-white/85">{m.detail}</div>}
      {!surSite && !confirmee && <div className="mt-1 text-[12px] text-white/85">La date sera confirmée dès que votre transport sera payé ou que la RH l'aura planifiée.</div>}
    </section>
  );
}

export default function DossierAdministratif({ session, onToast, onJours = null, avecAvance = true }) {
  const [d, setD] = useState(null);
  const [avance, setAvance] = useState(false);
  const [erreur, setErreur] = useState("");
  const [paieOuverte, setPaieOuverte] = useState(false);
  const [demandeCode, setDemandeCode] = useState(false);
  const charger = () => {
    setErreur("");
    appeler("monDossierAdministratif", {}).then(setD).catch((e) => { setErreur(messageErreur(e)); setD(false); });
  };
  useEffect(charger, [session.uid]); // eslint-disable-line react-hooks/exhaustive-deps
  const ouvrir = (id) => ouvrirDocument(id).catch((e) => {
    if (/code personnel/i.test(messageErreur(e))) { setPaieOuverte(false); setDemandeCode(true); return; }
    onToast("❌ " + messageErreur(e), "err");
  });

  if (d === null) return <ChargementZone texte="Votre dossier…" />;
  if (d === false) {
    return (
      <div className="rounded-3xl border-2 border-dashed border-slate-200 bg-white p-6 text-center space-y-2">
        <Inbox className="w-10 h-10 mx-auto text-slate-300" />
        <p className="text-sm text-slate-600">{erreur || "Votre dossier n'a pas pu être chargé."}</p>
        <button onClick={charger} className="px-4 py-2 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold text-sm inline-flex items-center gap-1.5"><RefreshCw className="w-4 h-4" /> Réessayer</button>
      </div>
    );
  }
  const id = d.identite || {};
  return (
    <div className="space-y-4">
      <CarteMontee m={d.montee} />

      <MonNumeroWave />

      {/* Jours du mois, jour par jour (pointage, fichier superviseur du Drive, RH) : 16/12/2026 */}
      <JoursTravaillesPersonne titre="Mes jours de travail" />

      <Section Icone={Wallet} teinte="from-ls-orange-500 to-ls-orange-600" titre="Mes fiches de paie"
        droite={d.fichesPaie.length ? <span className="px-2.5 py-1 rounded-full bg-ls-orange-50 text-ls-orange-700 text-xs font-black font-chiffres">{d.fichesPaie.length}</span> : null}>
        {!d.fichesPaie.length ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">Aucune fiche de paie déposée pour le moment. La RH les dépose chaque mois.</div>
        ) : demandeCode && !paieOuverte ? (
          <VerrouModule session={session} module="dossier" titre="Mes fiches de paie" onOuvert={() => { setPaieOuverte(true); setDemandeCode(false); }} onToast={onToast} />
        ) : !paieOuverte ? (
          <button onClick={() => setDemandeCode(true)} className="w-full rounded-2xl border-2 border-ls-orange-200 bg-ls-orange-50 p-3 flex items-center gap-3 text-left">
            <span className="w-10 h-10 rounded-xl bg-white text-ls-orange-600 flex items-center justify-center shrink-0"><Lock className="w-5 h-5" /></span>
            <span className="flex-1 text-sm text-ls-orange-900"><b>Ouvrir mes fiches de paie</b><br /><span className="text-xs">Avec votre code personnel (personne d'autre ne peut les voir).</span></span>
            <ChevronRight className="w-5 h-5 text-ls-orange-500" />
          </button>
        ) : (
          <ul className="space-y-2">
            {d.fichesPaie.map((f, i) => (
              <li key={f.id}>
                <button onClick={() => ouvrir(f.id)} className="w-full rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 p-3 flex items-center gap-3 text-left">
                  <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${i === 0 ? "bg-gradient-to-br from-ls-orange-500 to-ls-orange-600 text-white" : "bg-slate-100 text-slate-500"}`}><FileText className="w-5 h-5" /></span>
                  <span className="flex-1 min-w-0"><span className="block font-black text-[#0B1E45]">{libelleMois(f.mois)}</span>
                    <span className="block text-[11px] text-slate-500">{i === 0 ? "La plus récente · " : ""}{f.pdf ? "PDF" : "Photo"}{f.deposeLe ? ` · déposée le ${new Date(f.deposeLe).toLocaleDateString("fr-FR")}` : ""}</span></span>
                  <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {/* Prêt ou avance à tout moment, même en repos ou en congé (Mme SOULAMA, 22/12/2026) */}
      {avecAvance && (
        <Section Icone={HandCoins} teinte="from-purple-700 to-purple-500" titre="Demander un prêt ou une avance"
          droite={!avance ? <button onClick={() => setAvance(true)} className="px-3 py-1.5 rounded-xl bg-purple-50 text-purple-800 text-xs font-black">Faire une demande</button> : null}>
          {!avance
            ? <p className="text-[12.5px] text-slate-500">À tout moment, même en repos ou en congé. Les règles restent les mêmes : prêt après 1 an d'ancienneté, avances payées 100 000 F au plus sur 3 mois.</p>
            : <DemandeAvance session={session} site={d.identite?.site || ""} onToast={onToast} onFini={() => setAvance(false)} sansCarte />}
        </Section>
      )}

      <Section Icone={User} teinte="from-ls-blue-700 to-ls-blue-500" titre="Mes informations">
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
          {[
            [User, "Nom", id.nom],
            [Briefcase, "Poste", id.poste],
            [MapPin, "Site", id.site],
            [Phone, "Téléphone", id.telephone],
            [FileText, "Matricule", id.matricule],
            [CalendarDays, "Date d'entrée", jourCourt(id.dateEntree)],
            [FileText, "Contrat", id.communautaire ? "Chauffeur communautaire" : id.contrat ? `${String(id.contrat.type || "").toUpperCase()}${id.contrat.fin ? ` jusqu'au ${jourCourt(id.contrat.fin)}` : ""}` : ""],
          ].filter(([, , v]) => v).map(([I, l, v]) => (
            <div key={l} className="rounded-2xl bg-slate-50 border border-slate-100 px-3 py-2 flex items-center gap-2">
              <I className="w-4 h-4 text-ls-blue-600 shrink-0" />
              <span className="min-w-0"><span className="block text-[11px] text-slate-500">{l}</span><span className="block font-bold text-slate-800 mot-entier">{v}</span></span>
            </div>
          ))}
        </dl>
        {d.sansFiche && <p className="text-[12px] text-slate-500">Votre fiche RH n'est pas encore rattachée à votre compte : adressez-vous au service RH.</p>}
      </Section>

      <Section Icone={FolderOpen} teinte="from-purple-700 to-purple-500" titre="Mes documents">
        {!d.documents.length ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">Aucun document dans votre dossier.</div>
        ) : (
          <ul className="space-y-2">
            {d.documents.map((p) => (
              <li key={p.id}>
                <button onClick={() => ouvrir(p.id)} className="w-full rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 p-3 flex items-center gap-3 text-left">
                  <span className="w-10 h-10 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center shrink-0"><FileText className="w-5 h-5" /></span>
                  <span className="flex-1 min-w-0"><span className="block font-bold text-slate-800 mot-entier">{p.libelle}</span>
                    {p.fin && <span className="block text-[11px] text-slate-500">Valable jusqu'au {jourCourt(p.fin)}</span>}</span>
                  <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {onJours && (
        <button onClick={onJours} className="w-full rounded-3xl bg-white border border-slate-200 shadow-sm p-4 flex items-center gap-3 text-left">
          <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-600 to-emerald-500 text-white flex items-center justify-center shrink-0"><CalendarDays className="w-5 h-5" /></span>
          <span className="flex-1"><span className="block font-black text-[15px] text-[#0B1E45]">Mes jours et rations</span><span className="block text-xs text-slate-500">Jours travaillés, sommes reçues, mes demandes</span></span>
          <ChevronRight className="w-5 h-5 text-slate-400" />
        </button>
      )}
    </div>
  );
}

/** Mon numéro Wave (v582) : confirmé (ne se change plus) ou à confirmer (trois confirmations) */
function MonNumeroWave() {
  const [w, setW] = useState(null);
  useEffect(() => { appeler("monNumeroWave", {}).then(setW).catch(() => setW(false)); }, []);
  if (!w) return null;
  const lisible = (t) => String(t || "").replace(/(\d{2})(?=\d)/g, "$1 ");
  return (
    <div className={`rounded-3xl border shadow-sm p-4 flex items-center gap-3 ${w.confirme ? "bg-white border-slate-200" : "bg-amber-50 border-amber-200"}`}>
      <span className="w-10 h-10 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0"><IconeWave className="w-6 h-6" /></span>
      <div className="flex-1 min-w-0">
        <p className="text-[15px] font-black text-[#0B1E45]">Mon numéro Wave</p>
        {w.confirme
          ? <p className="text-sm text-slate-600"><b className="font-chiffres tabular-nums">{lisible(w.wave)}</b> · confirmé, ne peut plus être changé</p>
          : <p className="text-sm text-amber-900">Pas encore confirmé : vos rations et paiements partent sur ce numéro.</p>}
      </div>
      {!w.confirme && w.enListe && (
        <button onClick={ouvrirConfirmationWave} className="shrink-0 px-3 py-2 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white text-sm font-bold">Confirmer</button>
      )}
    </div>
  );
}
