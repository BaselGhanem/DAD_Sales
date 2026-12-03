(() => {
 const script = document.currentScript;
 const root = new URL("./", script.src);
 for (const storageName of ["localStorage", "sessionStorage"]) {
  try {
   window[storageName].removeItem("dad_sales_session_v1");
   window[storageName].removeItem("dad-sales-archive-catalog");
  } catch { /* The new login still works when legacy storage is unavailable. */ }
 }
 const destination = new URL(script.dataset.destination, root);
 const year = new URL(location.href).searchParams.get("year");
 if (script.dataset.keepYear && /^20\d{2}$/.test(year || "")) destination.searchParams.set("year", year);
 const redirect = () => location.replace(destination.href);
 if (!("serviceWorker" in navigator)) { redirect(); return; }
 const worker = script.hasAttribute("data-demo") ? "Demo/sw.js" : "sw.js";
 navigator.serviceWorker.register(new URL(worker, root), {updateViaCache: "none"})
  .then(redirect, redirect);
 setTimeout(redirect, 1500);
})();
