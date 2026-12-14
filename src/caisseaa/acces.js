// Accès léger (importé par App.jsx sans charger l'écran) : M. Ouattara (caisse LS) voit les chèques de L'Abidjanaise.
const motsNom = (n) => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().split(/[^A-Z]+/).filter(Boolean);
export const estChequesAA = (session) => !!session && !session.support && ["OUATTARA", "PATRICK"].every((m) => motsNom(session.nom).includes(m));
