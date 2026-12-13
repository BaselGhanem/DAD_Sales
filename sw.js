/* Firebase cutover. Keep the legacy worker URL so installed copies receive this update. */
const root = new URL("./", self.registration.scope);
const legacyCaches = name => /^dad-sales-(?:shell-|demo-jordan-map-|annual-workbooks-)/.test(name);
const roles = new Set(["representative.html","supervisor.html","business-unit-chronic.html","business-unit-anti-infective.html","country-manager.html","commercial-manager.html"]);
function destination(url) {
 const path = url.pathname.slice(root.pathname.length);
 let dest;
 if (roles.has(path)) dest = new URL("firebase-employee/" + path, root);
 else if (["", "index.html", "login.html", "target-comparison.html", "Demo", "Demo/"].includes(path) ||
          (path.startsWith("Demo/") && /\.html$/.test(path))) dest = new URL("firebase-employee/", root);
 else if (["target-admin.html", "secure", "secure/", "secure/index.html"].includes(path)) dest = new URL("firebase-admin/", root);
 if (dest && roles.has(path)) {
  const year = url.searchParams.get("year");
  if (/^20\d{2}$/.test(year || "")) dest.searchParams.set("year", year);
 }
 return dest;
}
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil((async () => {
 await Promise.all((await caches.keys()).filter(legacyCaches).map(name => caches.delete(name)));
 await self.clients.claim();
})()));
self.addEventListener("fetch", event => {
 const request = event.request;
 if (request.mode !== "navigate" || request.method !== "GET") return;
 const url = new URL(request.url);
 if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) return;
 const dest = destination(url);
 if (dest) event.respondWith(Response.redirect(dest.href, 302));
});
