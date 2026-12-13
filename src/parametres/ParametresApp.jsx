// =============================================================
// Module Paramètres (Mme SOULAMA, 12/12/2026) : un responsable désigné par la Direction fait lui-même les changements
// courants, sans passer par le support : camions et engins (registre du parc), noms du personnel, sites (ajouter,
// retirer, renommer). Commandes serveur : functions/parametres.js et parc-registre.js.
// =============================================================
import React, { useEffect, useMemo, useState } from "react";
import { Settings, Truck, Users, MapPin, UserCog, PenLine, Trash2, Plus, ChevronRight, ShieldCheck, KeyRound, Search, RotateCcw } from "lucide-react";
import { EnTeteModule, EnTetePage, BarreBas, BoutonRetour } from "../habillage";
import { Carte, Champ, Fenetre, classeChamp } from "../caisse/ui";
import Select from "../Select";
import { appeler, messageErreur, suivreSitesAjoutes, suivreUtilisateurs, suivreConfigParametres } from "../session";
import { suivrePersonnel } from "../caisse/caisse-service";
import { CartePersonnel } from "../caisse/Parametres";
import { FlotteParc } from "../maintenance/FlotteParc";
import { tousLesSites, SITES } from "../../functions/shared/sites.js";
import { peutDesignerParametres } from "../../functions/shared/parametres.js";
import { confirmer } from "../Dialogues";
import { useVuePersistante } from "../vuePersistante";

const SECTIONS = {
  vehicules: { titre: "Camions et engins", sous: "Ajouter un véhicule, corriger une immatriculation, retirer de la flotte", Icone: Truck, degrade: "from-sky-600 to-sky-500" },
  personnel: { titre: "Personnel", sous: "Ajouter une personne, corriger un nom, un poste, un site", Icone: Users, degrade: "from-purple-700 to-purple-500" },
  sites: { titre: "Sites", sous: "Ajouter, renommer ou retirer un site", Icone: MapPin, degrade: "from-emerald-600 to-emerald-500" },
  motsdepasse: { titre: "Mots de passe", sous: "Réinitialiser le mot de passe d'un collaborateur ou lui en donner un provisoire", Icone: KeyRound, degrade: "from-ls-blue-700 to-ls-blue-500" },
  responsable: { titre: "Responsable des paramètres", sous: "La personne qui gère les paramètres", Icone: UserCog, degrade: "from-ls-orange-500 to-amber-500" },
};

export default function ParametresApp({ session, onMenu, onToast }) {
  const [vue, setVue] = useVuePersistante("parametres", "accueil");
  const [cfg, setCfg] = useState(null);
  const [ajouts, setAjouts] = useState([]);
  const [personnel, setPersonnel] = useState(undefined);
  const [utilisateurs, setUtilisateurs] = useState([]);
  useEffect(() => suivreConfigParametres(setCfg), []);
  useEffect(() => suivreSitesAjoutes(setAjouts), []);
  useEffect(() => suivrePersonnel(setPersonnel), []);
  useEffect(() => suivreUtilisateurs(setUtilisateurs), []);
  const sites = useMemo(() => tousLesSites(ajouts), [ajouts]);
  const direction = peutDesignerParametres(session);
  const retour = () => { setVue("accueil"); window.scrollTo(0, 0); };
  const aller = (v) => { setVue(v); window.scrollTo(0, 0); };
  const S = SECTIONS[vue];
  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <EnTeteModule module="PARAMÈTRES" session={session} onMenu={onMenu} titreCompte={`Mon compte — ${session.nom}`} />
      <main className="max-w-3xl mx-auto px-4 py-4 space-y-4">
        {vue === "accueil" && (<>
          <EnTetePage Icone={Settings} titre="Paramètres" sousTitre="Les changements courants, faits par le responsable des paramètres" />
          <div className="rounded-3xl bg-white border border-slate-200 shadow-sm px-4 py-3 flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-ls-orange-50 text-ls-orange-600 flex items-center justify-center shrink-0"><ShieldCheck className="w-5 h-5" /></span>
            <div className="flex-1 min-w-0 text-sm">
              <div className="text-xs text-slate-500">Responsable des paramètres</div>
              <div className="font-black text-[#0B1E45] mot-entier">{cfg?.gestionnaire?.nom || "Pas encore désigné (la Direction gère)"}</div>
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.entries(SECTIONS).filter(([k]) => k !== "responsable" || direction).map(([k, s]) => (
              <button key={k} onClick={() => aller(k)} className="w-full rounded-2xl bg-white border border-slate-200 shadow-sm hover:shadow-md px-3 py-3 flex items-center gap-3 text-left active:scale-[0.99]">
                <span className={`w-11 h-11 rounded-xl bg-gradient-to-br ${s.degrade} text-white flex items-center justify-center shrink-0`}><s.Icone className="w-5 h-5" /></span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-black text-[#0B1E45] leading-tight">{s.titre}</span>
                  <span className="block text-xs text-slate-500 leading-snug mt-0.5">{s.sous}</span>
                </span>
                <ChevronRight className="w-5 h-5 text-slate-300" />
              </button>
            ))}
          </div>
        </>)}
        {S && vue !== "vehicules" && (
          <div className="space-y-2">
            <BoutonRetour onClick={retour}>Paramètres</BoutonRetour>
            <EnTetePage Icone={S.Icone} titre={S.titre} sousTitre={S.sous} />
          </div>
        )}
        {vue === "vehicules" && (
          <div className="-mx-4 -mt-4"><FlotteParc session={session} cfgOps={null} gereForce onBack={retour} libelleRetour="Paramètres" onToast={onToast} /></div>
        )}
        {vue === "personnel" && (<>
          <div className="rounded-2xl border-l-4 border-ls-blue-500 bg-ls-blue-50 p-3 text-xs text-ls-blue-900">
            Un nom corrigé ici est repris dans les listes de toute l'application. La fiche du planning et l'affectation de la personne passent au nouveau nom ;
            les saisies déjà faites gardent l'ancien nom.
          </div>
          <CartePersonnel personnel={personnel} sites={sites} onToast={onToast} lectureSeule={false}
            commandes={{ modifier: "modifierPersonneParametres", ajouter: "ajouterPersonneParametres" }} />
        </>)}
        {vue === "sites" && <SitesParametres sites={sites} ajouts={ajouts} onToast={onToast} />}
        {vue === "motsdepasse" && <MotsDePasse utilisateurs={utilisateurs} moi={session.uid} onToast={onToast} />}
        {vue === "responsable" && direction && <Responsable cfg={cfg} utilisateurs={utilisateurs} onToast={onToast} />}
      </main>
      <BarreBas items={[
        { id: "accueil", Icone: Settings, libelle: "Accueil", actif: vue === "accueil", onClick: retour },
        { id: "vehicules", Icone: Truck, libelle: "Véhicules", actif: vue === "vehicules", onClick: () => aller("vehicules") },
        { id: "personnel", Icone: Users, libelle: "Personnel", actif: vue === "personnel", onClick: () => aller("personnel") },
        { id: "sites", Icone: MapPin, libelle: "Sites", actif: vue === "sites", onClick: () => aller("sites") },
      ]} />
    </div>
  );
}

function SitesParametres({ sites, ajouts, onToast }) {
  const [nom, setNom] = useState("");
  const [renommer, setRenommer] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const agir = async (data, message) => {
    setEnvoi(true);
    try { const r = await appeler("modifierSitesParametres", data); onToast(message(r)); if (data.action === "ajouter") setNom(""); return true; }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); return false; }
    finally { setEnvoi(false); }
  };
  const retirer = async (s) => {
    if (!(await confirmer(`Retirer le site « ${s} » de la liste ? Les saisies déjà faites gardent ce site.`, { titre: "Retirer un site", ok: "Retirer", danger: true }))) return;
    agir({ action: "retirer", nom: s }, () => `Site « ${s} » retiré`);
  };
  return (<>
    <Carte titre="Ajouter un site" Icone={Plus}>
      <div className="flex gap-2">
        <input value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Nom du nouveau site" className={`${classeChamp} flex-1`}
          onKeyDown={(e) => { if (e.key === "Enter" && nom.trim()) agir({ action: "ajouter", nom }, (r) => `Site « ${r.nom} » ajouté`); }} />
        <button disabled={envoi || !nom.trim()} onClick={() => agir({ action: "ajouter", nom }, (r) => `Site « ${r.nom} » ajouté`)}
          className="px-4 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black disabled:from-slate-300 disabled:to-slate-300">Ajouter</button>
      </div>
    </Carte>
    <Carte titre={`Sites (${sites.length})`} Icone={MapPin}>
      <p className="text-xs text-slate-500">Renommer un site met à jour partout ce qui est en cours : camions, engins et personnes sur ce site, planning, superviseurs, tarifs. Les anciennes saisies s'affichent sous le nouveau nom.</p>
      <ul className="space-y-1.5">
        {sites.map((s) => (
          <li key={s} className="rounded-xl border border-slate-200 bg-white px-3 py-2 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="flex-1 min-w-0 text-sm font-bold text-[#0B1E45] mot-entier">{s}</span>
            {!SITES.includes(s) && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">ajouté</span>}
            {s !== "Hors site" && <button onClick={() => setRenommer(s)} className="p-2 rounded-lg hover:bg-slate-100 text-ls-blue-700" title="Renommer"><PenLine className="w-4 h-4" /></button>}
            {ajouts.includes(s) && <button disabled={envoi} onClick={() => retirer(s)} className="p-2 rounded-lg hover:bg-red-50 text-red-600" title="Retirer"><Trash2 className="w-4 h-4" /></button>}
          </li>
        ))}
      </ul>
    </Carte>
    {renommer && <FenetreRenommer site={renommer} envoi={envoi} onClose={() => setRenommer(null)}
      onValider={async (nouveau, motif) => { if (await agir({ action: "renommer", nom: renommer, nouveau, motif }, (r) => `« ${renommer} » renommé en « ${r.nouveau} »`)) setRenommer(null); }} />}
  </>);
}

function FenetreRenommer({ site, envoi, onClose, onValider }) {
  const [nouveau, setNouveau] = useState("");
  const [motif, setMotif] = useState("");
  return (
    <Fenetre titre="Renommer un site" sous={site} Icone={PenLine} onClose={onClose}>
      <Champ label="Nouveau nom"><input value={nouveau} onChange={(e) => setNouveau(e.target.value)} className={classeChamp} placeholder="Ex. Tongon 2" /></Champ>
      <Champ label="Motif (facultatif)"><input value={motif} onChange={(e) => setMotif(e.target.value)} className={classeChamp} /></Champ>
      <button disabled={envoi || nouveau.trim().length < 2} onClick={() => onValider(nouveau, motif)}
        className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black disabled:from-slate-300 disabled:to-slate-300">Renommer partout</button>
    </Fenetre>
  );
}

function Responsable({ cfg, utilisateurs, onToast }) {
  const [uid, setUid] = useState(cfg?.gestionnaire?.uid || "");
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => setUid(cfg?.gestionnaire?.uid || ""), [cfg?.gestionnaire?.uid]);
  const enregistrer = async () => {
    setEnvoi(true);
    const c = utilisateurs.find((x) => x.uid === uid);
    try { await appeler("enregistrerGestionnaireParametres", { gestionnaire: uid ? { uid, nom: c?.nom || "" } : null }); onToast(uid ? `✅ ${c?.nom} gère maintenant les paramètres` : "Responsable retiré"); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
    setEnvoi(false);
  };
  return (
    <Carte titre="Une seule personne gère les paramètres" Icone={UserCog}>
      <p className="text-xs text-slate-500">Elle ajoute les camions et engins, corrige les noms du personnel, gère les sites et les mots de passe des collaborateurs. La Direction garde toujours l'accès.</p>
      <Champ label="Responsable des paramètres">
        <Select value={uid} onChange={(e) => setUid(e.target.value)} className={classeChamp} recherche>
          <option value="">Personne (la Direction seulement)</option>
          {utilisateurs.filter((x) => x.actif !== false && x.nom).sort((a, b) => a.nom.localeCompare(b.nom)).map((x) => <option key={x.uid} value={x.uid}>{x.nom}{x.poste ? ` — ${x.poste}` : ""}</option>)}
        </Select>
      </Champ>
      <button disabled={envoi} onClick={enregistrer} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black disabled:from-slate-300 disabled:to-slate-300">Enregistrer</button>
    </Carte>
  );
}

// Mots de passe des collaborateurs (v407, Mme SOULAMA du 13/12/2026). Les mots de passe et les codes personnels
// ne sont jamais lisibles : on les remet à zéro (la personne en choisit un nouveau) ou on en donne un provisoire.
const estAdministratifCompte = (u) => String(u?.categorie || "").toUpperCase() === "ADMINISTRATION";
const sorteCompte = (u) => (u?.roleCaisse === "DG" || u?.motDePassePersonnel === true ? "personnel"
  : u?.roleCaisse || estAdministratifCompte(u) || (Array.isArray(u?.motDePasseRequis) && u.motDePasseRequis.length) ? "a_definir" : "aucun");
const ETIQUETTES_MDP = {
  personnel: ["Mot de passe choisi", "bg-emerald-50 text-emerald-700"],
  a_definir: ["Choisira son mot de passe", "bg-ls-orange-50 text-ls-orange-700"],
  aucun: ["Sans mot de passe (touche son nom)", "bg-slate-100 text-slate-600"],
};
const sansAccents = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function MotsDePasse({ utilisateurs, moi, onToast }) {
  const [recherche, setRecherche] = useState("");
  const [choisi, setChoisi] = useState(null);
  const comptes = useMemo(() => {
    const mots = sansAccents(recherche).split(/\s+/).filter(Boolean);
    return (utilisateurs || []).filter((u) => u.actif !== false && u.nom && u.uid !== moi && u.roleCaisse !== "DG")
      .filter((u) => mots.every((m) => sansAccents(`${u.nom} ${u.poste || ""}`).includes(m)))
      .sort((a, b) => a.nom.localeCompare(b.nom));
  }, [utilisateurs, recherche, moi]);
  return (<>
    <div className="rounded-2xl border-l-4 border-ls-blue-500 bg-ls-blue-50 p-3 text-xs text-ls-blue-900">
      Personne ne peut lire un mot de passe ni un code personnel : ils sont chiffrés. En cas d'oubli, réinitialisez : la personne en choisit
      un nouveau en touchant son nom. Les comptes de la Direction se gèrent par la Direction elle-même. Chaque changement est enregistré.
    </div>
    <div className="relative">
      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
      <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher un collaborateur…" className={`${classeChamp} pl-9`} />
    </div>
    <Carte titre={`Collaborateurs (${comptes.length})`} Icone={Users}>
      {!comptes.length ? (
        <div className="rounded-xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">Aucun collaborateur trouvé.</div>
      ) : (
        <ul className="space-y-1.5">
          {comptes.map((u) => {
            const [etiquette, teinte] = ETIQUETTES_MDP[sorteCompte(u)];
            return (
              <li key={u.uid}>
                <button onClick={() => setChoisi(u)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 flex items-center gap-2 text-left hover:border-ls-blue-300">
                  <KeyRound className="w-4 h-4 text-ls-blue-600 shrink-0" />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-bold text-[#0B1E45] mot-entier">{u.nom}</span>
                    {u.poste && <span className="block text-xs text-slate-500 mot-entier">{u.poste}</span>}
                  </span>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${teinte}`}>{etiquette}</span>
                  <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Carte>
    {choisi && <FenetreMotDePasse u={choisi} onClose={() => setChoisi(null)} onToast={onToast} />}
  </>);
}

function FenetreMotDePasse({ u, onClose, onToast }) {
  const [mdp, setMdp] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const sorte = sorteCompte(u);
  const mdpValide = !!mdp && mdp.length >= 8 && /[A-Za-z]/.test(mdp) && /\d/.test(mdp);
  const faire = async (type, data, message) => {
    setEnvoi(true);
    try { await appeler(type, data); onToast(message); onClose(); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
    setEnvoi(false);
  };
  const reinitialiser = async () => {
    if (!(await confirmer(`Réinitialiser le mot de passe de ${u.nom} ? L'ancien ne fonctionnera plus : la personne en choisira un nouveau en touchant son nom.`,
      { titre: "Réinitialiser le mot de passe", ok: "Réinitialiser" }))) return;
    faire("reinitialiserMotDePasse", { uid: u.uid }, `✅ ${u.nom} choisira un nouveau mot de passe à sa prochaine connexion.`);
  };
  return (
    <Fenetre titre="Mot de passe" sous={u.nom} Icone={KeyRound} onClose={onClose}>
      <p className="text-sm text-slate-600">
        {sorte === "aucun" ? "Ce collaborateur se connecte en touchant son nom, sans mot de passe. Rien à changer."
          : sorte === "personnel" ? "Il a choisi son mot de passe. S'il l'a oublié, réinitialisez-le."
          : "Il n'a pas encore choisi son mot de passe : il le fera à sa prochaine connexion, en touchant son nom."}
      </p>
      {sorte === "personnel" && mdp === null && (
        <button disabled={envoi} onClick={reinitialiser}
          className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black flex items-center justify-center gap-2 disabled:from-slate-300 disabled:to-slate-300">
          <RotateCcw className="w-4 h-4" /> Réinitialiser (il en choisit un nouveau)
        </button>
      )}
      {sorte !== "aucun" && (mdp === null ? (
        <button disabled={envoi} onClick={() => setMdp("")}
          className="w-full py-3 rounded-xl border-2 border-dashed border-ls-blue-200 bg-ls-blue-50/40 text-ls-blue-700 font-bold flex items-center justify-center gap-2">
          <KeyRound className="w-4 h-4" /> Donner un mot de passe provisoire
        </button>
      ) : (
        <div className="space-y-2">
          <Champ label="Mot de passe provisoire">
            <input type="text" autoComplete="off" value={mdp} onChange={(e) => setMdp(e.target.value)} className={classeChamp} placeholder="Ex. Lslogistic2026" />
          </Champ>
          <p className={`text-xs ${mdp && !mdpValide ? "text-red-600 font-bold" : "text-slate-500"}`}>8 caractères minimum, avec des lettres et des chiffres. À remettre en privé ; la personne pourra le changer depuis son menu.</p>
          <div className="flex gap-2">
            <button onClick={() => setMdp(null)} className="flex-1 py-3 rounded-xl bg-white border-2 border-slate-200 font-bold">Annuler</button>
            <button disabled={!mdpValide || envoi} onClick={() => faire("definirMotDePasseCompte", { uid: u.uid, motDePasse: mdp }, `✅ Mot de passe provisoire de ${u.nom} enregistré. Remettez-le-lui en privé.`)}
              className="flex-[2] py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black disabled:from-slate-300 disabled:to-slate-300">Enregistrer</button>
          </div>
        </div>
      ))}
    </Fenetre>
  );
}
