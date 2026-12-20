// =====================================================================
// ESPACE CHAUFFEUR ET OPÉRATEUR (v400, demande de Mme SOULAMA du 12/12/2026) : le pointage n'est plus une application à part,
// il est ici avec les services du chauffeur : déclarer une panne, signaler un ÉPI manquant, demander son transport,
// voir ses jours et rations, demander un prêt ou une avance. Les demandes partent dans la Caisse à son nom.
// =====================================================================
import React, { useEffect, useState } from "react";
import {
  Home, CalendarCheck, AlertTriangle, HardHat, Bus, HandCoins, Wallet, CheckCircle2, Send, Inbox, ArrowRight, Bike, Clock, FolderOpen, Truck,
} from "lucide-react";
import { EnTeteAccueil, Banniere, GrandBouton, PetitBouton, CarteModeEmploi } from "../accueils/Accueils";
import DossierAdministratif from "../accueils/DossierAdministratif";
import MesBennages from "./MesBennages";
import { consommerLien } from "../lienEntrant";
import { EnTeteModule, EnTetePage, BarreBas, BoutonRetour, ChargementZone, ValeurAjustee } from "../habillage";
import { IllustrationOperations } from "../IllustrationsModules";
import { Carte, Champ, classeChamp } from "../caisse/ui";
import Select from "../Select";
import { MaJournee } from "../pointage/PointageApp";
import { JoursTravaillesPersonne } from "../JoursTravailles";
import { suivreConfigPointage, suivreMesJours } from "../pointage/pointage-service";
import { FenetrePanne } from "../maintenance/DeclarerPanne";
import { useVuePersistante } from "../vuePersistante";
import { appeler, messageErreur, suivreSitesAjoutes } from "../session";
import { tousLesSites } from "../../functions/shared/sites.js";
import { situationDe, MOTIF_BENNAGE } from "../../functions/shared/pointage/index.js";
import { EPI_SIGNALABLES, SORTES_AVANCE, MONTANT_MAX_TERRAIN } from "../../functions/shared/terrain.js";
import { SENS_TRAJET } from "../../functions/shared/caisse/groupe.js";

const F = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR")} F`;
const dateFr = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "UTC" }) : "");
const CLE_WAVE = (uid) => `ls-wave-${uid}`;
const waveConnu = (uid) => { try { return localStorage.getItem(CLE_WAVE(uid)) || ""; } catch { return ""; } };
const garderWave = (uid, w) => { try { localStorage.setItem(CLE_WAVE(uid), String(w || "").replace(/\D/g, "")); } catch { /* sans effet */ } };

const SERVICES = [
  { k: "pointage", titre: "Mon pointage", sous: "Matin et fin de journée", Icone: CalendarCheck, teinte: "from-ls-blue-700 to-ls-blue-500" },
  { k: "panne", titre: "Déclarer une panne", sous: "Mon camion ou mon engin", Icone: AlertTriangle, teinte: "from-red-600 to-red-500" },
  { k: "epi", titre: "ÉPI manquant", sous: "Casque, gants, chaussures…", Icone: HardHat, teinte: "from-amber-500 to-amber-400" },
  { k: "transport", titre: "Mon transport", sous: "Aller ou retour de repos", Icone: Bus, teinte: "from-sky-600 to-sky-500" },
  { k: "jours", titre: "Mes jours et rations", sous: "Ce mois et mes demandes", Icone: Wallet, teinte: "from-emerald-600 to-emerald-500" },
  { k: "avance", titre: "Prêt ou avance", sous: "Sur mon salaire", Icone: HandCoins, teinte: "from-purple-700 to-purple-500" },
  { k: "courses", titre: "Courses", sous: "Demander une course, voir celles en cours", Icone: Bike, teinte: "from-ls-orange-500 to-ls-orange-600" },
];

export default function EspaceTerrain({ session, onMenu, onToast, onCourses, onCloche, onRegul = null, benneur = false }) {
  // Lien d'une notification (« /?espace=dossier » : montée confirmée, fiche de paie) : ouvre le dossier
  const [lien] = useState(() => consommerLien("espace"));
  const [vue, setVue] = useVuePersistante("terrain", "accueil", { exclure: ["panne"], impose: lien === "dossier" ? "dossier" : null });
  const [config, setConfig] = useState(null);
  const [sitesAjoutes, setSitesAjoutes] = useState([]);
  useEffect(() => suivreConfigPointage(setConfig), []);
  useEffect(() => suivreSitesAjoutes(setSitesAjoutes), []);
  const sites = tousLesSites(sitesAjoutes);
  // Dernier pointage : site et camion proposés dans les formulaires
  const [jours, setJours] = useState([]);
  useEffect(() => suivreMesJours(session.uid, (l) => setJours(l || [])), [session.uid]);
  const dernier = jours[0] || null;
  const aujourdhui = new Date().toISOString().slice(0, 10);
  // Rations à rétablir (20/12/2026) : journées sans camion à cocher pour que la ration soit payée
  const aCocher = jours.filter((j) => j.regulRation?.etat === "a_remplir").length;
  const finAPointer = dernier?.date === aujourdhui && dernier?.situation === "en_fonction_camion" && dernier?.soir?.etat !== "declaree";
  const site = dernier?.site || "";
  const vehicule = dernier?.details?.vehicule || "";
  const [panne, setPanne] = useState(false);
  // Chauffeur pointé « agent de bennage » aujourd'hui (16/12/2026) : il enregistre aussi les bennages
  const agentBennage = !benneur && dernier?.date === aujourdhui && dernier?.situation === "sans_camion" && dernier?.details?.motif === MOTIF_BENNAGE && dernier?.etat !== "retournee";
  const nomEspace = benneur ? "Mon espace benneur" : "Mon espace terrain";
  const retour = <BoutonRetour onClick={() => setVue("accueil")}>{nomEspace}</BoutonRetour>;

  const ouvrir = (k) => (k === "panne" ? setPanne(true) : k === "courses" ? onCourses?.() : setVue(k));
  // Accueil (maquette du 16/12/2026) : deux grands boutons, puis les quatre services du chauffeur
  if (vue === "accueil") {
    return (
      <div className="min-h-screen bg-slate-50 pb-10">
        <EnTeteAccueil session={session} onMenu={onMenu} onCloche={onCloche} />
        <div className="max-w-3xl mx-auto"><Banniere titre={<>Mon espace<br />{benneur ? "benneur" : "terrain"}</>} photo="/banniere-terrain.jpg" coupe={36} haut="h-[170px] sm:h-[190px]" /></div>
        <main className="max-w-3xl mx-auto px-3 sm:px-4 py-5 space-y-4">
          {finAPointer && (
            <button onClick={() => setVue("pointage")} className="w-full rounded-2xl border-2 border-ls-orange-300 bg-ls-orange-50 p-3 text-left flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-ls-orange-500 to-ls-orange-600 text-white flex items-center justify-center shrink-0"><CalendarCheck className="w-5 h-5" /></span>
              <span className="flex-1 text-sm text-ls-orange-900"><b>Ce soir, pointez votre fin de journée.</b> Sans elle, pas de ration.</span>
            </button>
          )}
          {onRegul && aCocher > 0 && (
            <button onClick={onRegul} className="w-full rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-3 text-left flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-600 to-emerald-500 text-white flex items-center justify-center shrink-0"><Wallet className="w-5 h-5" /></span>
              <span className="flex-1 text-sm text-emerald-900"><b>Rations à rétablir : {aCocher} jour{aCocher > 1 ? "s" : ""}.</b> Touchez ici et cochez ce que vous faisiez ; votre superviseur confirmera.</span>
              <ArrowRight className="w-5 h-5 text-emerald-700 shrink-0" />
            </button>
          )}
          <GrandBouton couleur="bleu" Icone={Clock} titre="Pointage" grand onClick={() => setVue("pointage")} />
          {(benneur || agentBennage) && <GrandBouton couleur="vert" Icone={Truck} titre="Mes bennages" sous="Chaque camion benné = un voyage sur son bon" grand onClick={() => setVue("bennages")} />}
          <GrandBouton couleur="orange" Icone={FolderOpen} titre={<>Mon dossier<br />administratif</>} sous="Fiches de paie · Prochaine montée sur site" grand onClick={() => setVue("dossier")} />
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            {SERVICES.filter((x) => ["panne", "epi", "transport", "avance"].includes(x.k)).map(({ k, titre, sous, Icone, teinte }) => (
              <PetitBouton key={k} Icone={Icone} titre={titre} sous={sous} teinte={teinte} onClick={() => ouvrir(k)} />
            ))}
          </div>
          {onCourses && (
            <button onClick={onCourses} className="w-full text-center text-sm font-bold text-ls-blue-700 underline underline-offset-4 flex items-center justify-center gap-1.5 pt-1"><Bike className="w-4 h-4" /> Demander une course</button>
          )}
          <CarteModeEmploi compact />
        </main>
        {panne && <FenetrePanne vehicule={vehicule} site={site} chauffeurDefaut={session.nom || ""} onToast={onToast} onClose={() => setPanne(false)} />}
      </div>
    );
  }
  return (
    <div className="min-h-screen bg-slate-50 pb-28">
      <EnTeteAccueil session={session} onMenu={onMenu} onCloche={onCloche} />
      <main className="max-w-3xl mx-auto px-4 py-4 space-y-4">
        {vue === "pointage" && (
          <>
            {retour}
            {!config ? <ChargementZone /> : <MaJournee session={session} config={config} sites={sites} onToast={onToast} onTransport={() => { try { sessionStorage.setItem("ls-transport-sens", "repos"); } catch { /* */ } setVue("transport"); }} />}
          </>
        )}
        {vue === "dossier" && <>{retour}<DossierAdministratif session={session} onToast={onToast} onJours={() => setVue("jours")} /></>}
        {vue === "epi" && <><>{retour}</><FormEpi sites={sites} site={site} onToast={onToast} onFini={() => setVue("accueil")} /></>}
        {vue === "transport" && <><>{retour}</><FormTransport session={session} sites={sites} site={site} onToast={onToast} onFini={() => setVue("jours")} /></>}
        {vue === "avance" && <><>{retour}</><FormAvance session={session} site={site} onToast={onToast} onFini={() => setVue("jours")} /></>}
        {vue === "jours" && <><>{retour}</><MesJours onToast={onToast} /></>}
        {vue === "bennages" && <>{retour}<MesBennages sites={sites} siteProbable={dernier?.date === aujourdhui ? site : ""} onToast={onToast} /></>}
      </main>
      {panne && <FenetrePanne vehicule={vehicule} site={site} chauffeurDefaut={session.nom || ""} onToast={onToast} onClose={() => setPanne(false)} />}
      <BarreBas items={[
        { id: "accueil", Icone: Home, libelle: "Mon espace", actif: false, onClick: () => setVue("accueil") },
        { id: "pointage", Icone: CalendarCheck, libelle: "Pointage", actif: vue === "pointage", onClick: () => setVue("pointage") },
        benneur ? { id: "bennages", Icone: Truck, libelle: "Bennages", central: true, onClick: () => setVue("bennages") }
          : { id: "panne", Icone: AlertTriangle, libelle: "Panne", central: true, onClick: () => setPanne(true) },
        { id: "dossier", Icone: FolderOpen, libelle: "Mon dossier", actif: vue === "dossier" || vue === "jours", onClick: () => setVue("dossier") },
      ]} />
    </div>
  );
}

/** Bouton d'envoi commun */
function BoutonEnvoi({ enCours, disabled, children, onClick }) {
  return (
    <button onClick={onClick} disabled={enCours || disabled}
      className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-black flex items-center justify-center gap-2">
      <Send className="w-5 h-5" /> {enCours ? "Envoi…" : children}
    </button>
  );
}

function useEnvoi(onToast) {
  const [enCours, setEnCours] = useState(false);
  const envoyer = async (type, data, succes) => {
    if (enCours) return null;
    setEnCours(true);
    try { const r = await appeler(type, data); onToast(succes); return r || true; } catch (e) { onToast("❌ " + messageErreur(e), "err"); return null; } finally { setEnCours(false); }
  };
  return { enCours, envoyer };
}

function ChoixSite({ sites, value, onChange }) {
  return (
    <Champ label="Site" requis>
      <Select value={value} onChange={(e) => onChange(e.target.value)} aria-label="site">
        <option value="">— Choisir —</option>
        {sites.map((s) => <option key={s} value={s}>{s}</option>)}
      </Select>
    </Champ>
  );
}

function ChampWave({ value, onChange }) {
  return (
    <Champ label="Mon numéro Wave" requis>
      <input inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value)} placeholder="07 00 00 00 00" className={classeChamp} />
    </Champ>
  );
}

function ChampMontant({ value, onChange }) {
  return (
    <Champ label="Montant (F CFA)" requis>
      <input inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} placeholder="15000" className={`${classeChamp} font-chiffres`} />
      <span className="text-[11px] text-slate-500">Au plus {F(MONTANT_MAX_TERRAIN)}.</span>
    </Champ>
  );
}

function FormEpi({ sites, site: siteDefaut, onToast, onFini }) {
  const [articles, setArticles] = useState([]);
  const [autre, setAutre] = useState("");
  const [taille, setTaille] = useState("");
  const [site, setSite] = useState(siteDefaut);
  const [note, setNote] = useState("");
  const { enCours, envoyer } = useEnvoi(onToast);
  const basculer = (a) => setArticles((l) => (l.includes(a) ? l.filter((x) => x !== a) : [...l, a]));
  return (
    <Carte titre="Signaler un ÉPI manquant" Icone={HardHat}>
      <p className="text-sm text-slate-600">Le service HSE est prévenu tout de suite.</p>
      <div className="grid grid-cols-2 auto-rows-fr gap-2">
        {EPI_SIGNALABLES.map((a) => (
          <button key={a} onClick={() => basculer(a)}
            className={`rounded-2xl border-2 px-2 py-3 text-sm font-bold flex items-center justify-center text-center ${articles.includes(a) ? "border-amber-500 bg-amber-50 text-amber-900" : "border-slate-200 bg-white text-slate-700"}`}>
            {articles.includes(a) && <CheckCircle2 className="w-4 h-4 mr-1 shrink-0" />}{a}
          </button>
        ))}
      </div>
      <Champ label="Autre équipement (facultatif)"><input value={autre} onChange={(e) => setAutre(e.target.value)} className={classeChamp} /></Champ>
      <Champ label="Taille ou pointure (facultatif)"><input value={taille} onChange={(e) => setTaille(e.target.value)} placeholder="Ex. 42, XL" className={classeChamp} /></Champ>
      <ChoixSite sites={sites} value={site} onChange={setSite} />
      <Champ label="Précision (facultatif)"><textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className={classeChamp} /></Champ>
      <BoutonEnvoi enCours={enCours} disabled={!articles.length && !autre.trim()}
        onClick={async () => { if (await envoyer("signalerEpiManquant", { articles, autre, taille, site, note }, "✅ Le service HSE est prévenu")) onFini(); }}>
        Prévenir le service HSE
      </BoutonEnvoi>
    </Carte>
  );
}

function FormTransport({ session, sites, site: siteDefaut, onToast, onFini }) {
  const [trajet, setTrajet] = useState("");
  // Tongon (17/12/2026) : depuis la fin du 12e jour, « Départ en repos » est déjà choisi
  const [sens, setSens] = useState(() => { try { const x = sessionStorage.getItem("ls-transport-sens") || ""; sessionStorage.removeItem("ls-transport-sens"); return x; } catch { return ""; } });
  const [site, setSite] = useState(siteDefaut);
  const [montant, setMontant] = useState("");
  const [wave, setWave] = useState(() => waveConnu(session.uid));
  const [motif, setMotif] = useState("");
  const { enCours, envoyer } = useEnvoi(onToast);
  return (
    <Carte titre="Demander mon transport" Icone={Bus}>
      <p className="text-sm text-slate-600">La demande part dans la Caisse à votre nom : validation par les responsables, puis paiement sur votre Wave.</p>
      <Champ label="Type de demande de transport" requis>
        <div className="grid grid-cols-3 gap-2">
          {SENS_TRAJET.map((x) => (
            <button key={x.k} type="button" onClick={() => setSens(x.k)}
              className={`rounded-2xl border-2 py-2.5 text-xs font-black ${sens === x.k ? "border-ls-blue-500 bg-ls-blue-50 text-ls-blue-900" : "border-slate-200 bg-white text-slate-700"}`}>{x.libelle}</button>
          ))}
        </div>
      </Champ>
      <Champ label="Trajet" requis><input value={trajet} onChange={(e) => setTrajet(e.target.value)} placeholder="Ex. Tongon → Abidjan (repos)" className={classeChamp} /></Champ>
      <ChoixSite sites={sites} value={site} onChange={setSite} />
      <ChampMontant value={montant} onChange={setMontant} />
      <ChampWave value={wave} onChange={setWave} />
      <Champ label="Précision (facultatif)"><textarea value={motif} onChange={(e) => setMotif(e.target.value)} rows={2} className={classeChamp} /></Champ>
      <BoutonEnvoi enCours={enCours}
        onClick={async () => {
          const r = await envoyer("demanderTransportTerrain", { trajet, sens, site, montant, wave, motif }, "✅ Demande de transport envoyée");
          if (r) { garderWave(session.uid, wave); onFini(); }
        }}>
        Envoyer ma demande
      </BoutonEnvoi>
    </Carte>
  );
}

function FormAvance({ session, site, onToast, onFini }) {
  const [sorte, setSorte] = useState("avance");
  const [motif, setMotif] = useState("");
  const [montant, setMontant] = useState("");
  const [wave, setWave] = useState(() => waveConnu(session.uid));
  const { enCours, envoyer } = useEnvoi(onToast);
  return (
    <Carte titre="Demander un prêt ou une avance" Icone={HandCoins}>
      <div className="grid grid-cols-2 gap-2">
        {Object.entries(SORTES_AVANCE).map(([k, l]) => (
          <button key={k} onClick={() => setSorte(k)}
            className={`rounded-2xl border-2 py-3 text-sm font-black ${sorte === k ? "border-purple-500 bg-purple-50 text-purple-900" : "border-slate-200 bg-white text-slate-700"}`}>{l}</button>
        ))}
      </div>
      <Champ label="Pourquoi en avez-vous besoin ?" requis><textarea value={motif} onChange={(e) => setMotif(e.target.value)} rows={2} className={classeChamp} /></Champ>
      <ChampMontant value={montant} onChange={setMontant} />
      <ChampWave value={wave} onChange={setWave} />
      <p className="text-xs text-slate-500">La demande est étudiée par la RAF puis par la Direction. Vous recevez la réponse dans « Mes jours et rations ».</p>
      <p className="text-xs font-bold text-purple-800">{sorte === "pret" ? "Prêt : au moins 1 an d’ancienneté (date d’embauche du dossier RH)." : "Avance : 100 000 F au plus d’avances payées sur 3 mois ; une fois ce plafond atteint, plus de demande pendant 3 mois."}</p>
      <BoutonEnvoi enCours={enCours}
        onClick={async () => {
          const r = await envoyer("demanderAvanceTerrain", { sorte, motif, montant, wave, site }, "✅ Demande envoyée");
          if (r) { garderWave(session.uid, wave); onFini(); }
        }}>
        Envoyer ma demande
      </BoutonEnvoi>
    </Carte>
  );
}

function MesJours({ onToast }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    appeler("monEspaceTerrain", {}).then(setD).catch((e) => { onToast("❌ " + messageErreur(e), "err"); setD({ erreur: true }); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <ChargementZone texte="Lecture de vos jours et rations…" />;
  if (d.erreur) return <p className="text-sm text-slate-500 text-center">Lecture impossible pour l’instant. Réessayez plus tard.</p>;
  const r = d.resume || {};
  const mois = new Date(`${d.mois}-15T12:00:00Z`).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
  const vide = (t) => <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 p-4 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Inbox className="w-4 h-4 text-slate-400" />{t}</p>;
  return (
    <div className="space-y-4">
      <div className="rounded-3xl bg-gradient-to-br from-ls-blue-800 to-ls-blue-600 text-white p-4 shadow-md">
        <p className="text-xs font-black text-white/80 first-letter:uppercase">{mois}</p>
        <div className="grid grid-cols-3 gap-2 mt-2 text-center">
          {[["Jours pointés", r.jours], ["Confirmés", r.confirmes], ["Rations reçues", F(r.rations)]].map(([l, v]) => (
            <div key={l} className="rounded-2xl bg-white/10 py-2 px-1">
              <ValeurAjustee className="font-chiffres font-black text-lg">{v ?? 0}</ValeurAjustee>
              <p className="text-[10.5px] text-white/80 leading-tight">{l}</p>
            </div>
          ))}
        </div>
      </div>
      <Carte titre="Mes demandes" Icone={Send}>
        {!d.demandes?.length ? vide("Aucune demande pour l’instant.") : (
          <ul className="space-y-2">
            {d.demandes.map((x) => (
              <li key={x.id} className="rounded-2xl border border-slate-200 bg-white p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-sm text-[#0B1E45] mot-entier">{x.typeNom}</span>
                  <span className="font-chiffres font-black text-sm">{F(x.total)}</span>
                </div>
                <p className="text-xs text-slate-500">{x.num} · {dateFr(x.date)}</p>
                <p className="text-xs font-bold text-ls-blue-700 mt-1 flex items-center gap-1"><ArrowRight className="w-3.5 h-3.5" />{x.libelle}</p>
              </li>
            ))}
          </ul>
        )}
      </Carte>
      <Carte titre="Sommes reçues" Icone={Wallet}>
        {!d.versements?.length ? vide("Aucune somme reçue ces deux derniers mois.") : (
          <ul className="space-y-1.5">
            {d.versements.map((v) => (
              <li key={v.id} className="rounded-xl border border-slate-200 bg-white px-3 py-2 flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0"><b>{dateFr(v.date)}</b> <span className="text-slate-600 mot-entier">{v.libelle || v.nature}</span></span>
                <span className="font-chiffres font-black shrink-0">{F(v.montant)}</span>
              </li>
            ))}
          </ul>
        )}
      </Carte>
      <Carte titre="Mes jours" Icone={CalendarCheck}>
        {!d.pointages?.length ? vide("Aucun pointage ces deux derniers mois.") : (
          <ul className="space-y-1.5">
            {d.pointages.map((p) => (
              <li key={p.id} className="rounded-xl border border-slate-200 bg-white px-3 py-2 flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0"><b>{dateFr(p.date)}</b> <span className="text-slate-600">{situationDe(p.situation)?.libelle || p.situation}{p.site ? ` · ${p.site}` : ""}</span></span>
                <span className={`shrink-0 text-[11px] font-black px-2 py-0.5 rounded-full ${p.etat === "validee" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{p.etat === "validee" ? "Confirmé" : "À confirmer"}</span>
              </li>
            ))}
          </ul>
        )}
      </Carte>
      <JoursTravaillesPersonne titre="Mes jours travaillés" />
      <p className="text-center text-[11px] text-slate-400">Une erreur sur vos jours ? Voyez votre superviseur.</p>
    </div>
  );
}

