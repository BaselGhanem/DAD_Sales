/* Retire the old Demo worker without taking over any other project. */
const root = new URL("../", self.registration.scope);
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil((async () => {
 await Promise.all((await caches.keys()).filter(name => /^dad-sales-(?:shell-|demo-jordan-map-|annual-workbooks-)/.test(name)).map(name => caches.delete(name)));
 await self.clients.claim();
})()));
self.addEventListener("fetch", event => {
 const url = new URL(event.request.url);
 if (event.request.mode === "navigate" && event.request.method === "GET" &&
     url.href.startsWith(self.registration.scope) && (/\.html$/.test(url.pathname) || url.pathname.endsWith("/Demo/"))) {
  event.respondWith(Response.redirect(new URL("firebase-employee/", root).href, 302));
 }
});
