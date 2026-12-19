// Chargé par le service worker (workbox.importScripts dans vite.config.js).
// Affiche les notifications « push » envoyées par les Cloud Functions
// (messages « data » : { titre, corps, url, tag }), même application fermée.
self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = { data: { titre: "LS Maintenance", corps: event.data ? event.data.text() : "" } };
  }
  const d = payload.data || payload;
  const titre = d.titre || (payload.notification && payload.notification.title) || "LS Maintenance";
  const corps = d.corps || (payload.notification && payload.notification.body) || "";
  event.waitUntil(
    self.registration.showNotification(titre, {
      body: corps,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: d.tag || undefined,
      data: { url: d.url || "/" },
      // Avis urgent (paiement à faire, 19/12/2026) : reste affiché jusqu'au toucher, vibre fort
      ...(d.urgent === "1" ? { requireInteraction: true, renotify: !!d.tag, vibrate: [400, 150, 400, 150, 400] } : {}),
    })
  );
});

// Un appui sur la notification ouvre (ou ramène au premier plan) l'application
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((fenetres) => {
      for (const f of fenetres) {
        if ("focus" in f) return f.focus();
      }
      return self.clients.openWindow(url);
    })
  );
});
