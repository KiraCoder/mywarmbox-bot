// Minimal service worker: makes the CRM installable. Data is always fetched live
// (stock and orders must never be stale), so nothing is cached.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
