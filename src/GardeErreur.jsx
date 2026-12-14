// Garde contre l'écran blanc : si un écran plante (donnée inattendue), on affiche un message
// et un bouton de retour au lieu de bloquer toute l'application (v429, 14/12/2026).
import React from "react";
import { AlertTriangle } from "lucide-react";

export default class GardeErreur extends React.Component {
  constructor(props) { super(props); this.state = { erreur: null }; }
  static getDerivedStateFromError(erreur) { return { erreur }; }
  componentDidCatch(erreur, info) { console.error("Écran en erreur :", erreur, info?.componentStack); }
  render() {
    if (!this.state.erreur) return this.props.children;
    const { onRetour, libelleRetour = "Retour" } = this.props;
    return (
      <div className="m-4 rounded-2xl border-2 border-red-200 bg-red-50 p-4 space-y-3 text-sm text-red-900">
        <div className="flex items-center gap-2 font-black text-base"><AlertTriangle className="w-5 h-5 shrink-0" />Cet écran n'a pas pu s'afficher</div>
        <p>Une information de cette page est dans un format inattendu. Le reste de l'application fonctionne : revenez en arrière et prévenez le support si cela se répète.</p>
        <div className="flex flex-wrap gap-2">
          {onRetour && <button onClick={() => { this.setState({ erreur: null }); onRetour(); }} className="px-4 py-2 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold">{libelleRetour}</button>}
          <button onClick={() => window.location.reload()} className="px-4 py-2 rounded-xl bg-white border-2 border-slate-200 text-slate-700 font-bold">Recharger</button>
        </div>
        <p className="text-[11px] text-red-700/70 break-words">Détail pour le support : {String(this.state.erreur?.message || this.state.erreur).slice(0, 300)}</p>
      </div>
    );
  }
}
