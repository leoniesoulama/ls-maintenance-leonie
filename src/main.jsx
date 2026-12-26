import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import { HoteDialogues } from "./Dialogues";
import BandeauVision from "./vision/BandeauVision";
import HoteAide from "./aide/HoteAide";
import { HoteMessagePointage } from "./pointage/MessagePointage";
import MiseAJour, { MessageMiseAJourFaite } from "./MiseAJour";
import SonNotifications from "./SonNotifications";
import "@fontsource-variable/montserrat";
import "./index.css";
import { ENVIRONNEMENT } from "./firebase";
import { installerCameraDirecte } from "./cameraDirecte";
import { installerVoixClics } from "./voixClic";

// Photo prise dans l'application, sans ouvrir l'appareil photo du téléphone (v443)
installerCameraDirecte();
installerVoixClics();

// Service worker : l'application installée sur un téléphone peut rester ouverte
// des jours. On vérifie régulièrement s'il existe une nouvelle version ; quand
// elle est prête, la fenêtre MiseAJour propose « Mettre à jour » sur tous les écrans
// (pas de rechargement automatique, pour ne pas perdre une saisie en cours).
// Ancien cache des photos (jusqu'à la v33) : pouvait garder une photo ratée indéfiniment
if ("caches" in window) caches.delete("firebase-storage-cache").catch(() => {});

if ("serviceWorker" in navigator) {
  const avaitUneVersion = !!navigator.serviceWorker.controller;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).then((reg) => {
      setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") reg.update().catch(() => {});
      });
    }).catch(() => {});
  });
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!avaitUneVersion) return; // première installation : rien à signaler
    window.__lsMajDisponible = true;
    window.dispatchEvent(new Event("ls-maj-disponible"));
  });
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    {ENVIRONNEMENT === "test" && (
      // Rappel permanent : on est sur les données fictives du projet de test
      <div style={{ position: "fixed", bottom: 64, left: 0, right: 0, zIndex: 60, pointerEvents: "none",
        textAlign: "center", fontWeight: 900, fontSize: 11, letterSpacing: "0.08em",
        background: "rgba(250, 204, 21, 0.92)", color: "#422006", padding: "2px 0" }}>
        ENVIRONNEMENT DE TEST — DONNÉES FICTIVES
      </div>
    )}
    <App />
    <HoteDialogues />
    <BandeauVision />
    <HoteAide />
    <HoteMessagePointage />
    <MiseAJour />
    <MessageMiseAJourFaite />
    <SonNotifications />
  </React.StrictMode>
);
