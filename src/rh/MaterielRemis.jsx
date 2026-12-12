// =============================================================
// Matériel remis à un salarié (réorganisation du 12/12/2026) : les ÉPI et le matériel de sécurité sortent du stock HSE
// et s'inscrivent dans le dossier RH de la personne. Lecture des sorties du stock HSE à son matricule (ou à son nom).
// =============================================================
import React, { useEffect, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { HardHat } from "lucide-react";
import { db } from "../firebase";
import { Carte } from "../caisse/ui";
import Tableau from "../Tableau";

const jourFr = (d) => String(d || "").slice(0, 10).split("-").reverse().join("/");

export function MaterielRemis({ matricule, nom }) {
  const [parMat, setParMat] = useState([]);
  const [parNom, setParNom] = useState([]);
  useEffect(() => (matricule ? onSnapshot(query(collection(db, "hse_mouvements"), where("beneficiaire.matricule", "==", matricule)),
    (s) => setParMat(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setParMat([])) : undefined), [matricule]);
  useEffect(() => (nom ? onSnapshot(query(collection(db, "hse_mouvements"), where("beneficiaire.nom", "==", nom)),
    (s) => setParNom(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setParNom([])) : undefined), [nom]);
  const vus = new Set();
  const lignes = [...parMat, ...parNom]
    .filter((m) => m.sorte === "sortie" && !m.annule && !vus.has(m.id) && vus.add(m.id))
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  return (
    <Carte titre={`Matériel remis (${lignes.length})`} Icone={HardHat}>
      <p className="text-xs text-slate-500 mb-2">ÉPI et matériel de sécurité remis par le HSE (sorties du stock à son nom). Ordinateurs et téléphones : rappel des RH à l'arrivée.</p>
      <Tableau
        colonnes={[
          { titre: "Date", rendu: (m) => jourFr(m.date) },
          { titre: "Article", rendu: (m) => [m.designation, m.taille].filter(Boolean).join(" · ") },
          { titre: "Qté", rendu: (m) => m.quantite ?? "", classe: "text-right" },
          { titre: "Site", rendu: (m) => m.site || "" },
        ]}
        lignes={lignes} cle={(m) => m.id} vide="Aucune remise enregistrée"
      />
    </Carte>
  );
}
