/* Client-side input guard only: Firebase remains responsible for authentication. */
(() => {
 const message = "Use English letters, numbers and symbols only (no spaces).";
 const allowed = /^[\x21-\x7E]+$/;
 function bind(input) {
  const form = input.form;
  if (!form || input.dataset.asciiGuard) return;
  input.dataset.asciiGuard = "1";
  input.lang = "en";
  input.dir = "ltr";
  input.spellcheck = false;
  input.setAttribute("autocapitalize","none");
  input.setAttribute("autocorrect","off");
  input.setAttribute("inputmode","text");
  input.setAttribute("pattern","[\\x21-\\x7E]+");
  input.title = message;
  const warning = document.createElement("p");
  warning.id = input.id + "-ascii-warning";
  warning.setAttribute("role","alert");
  warning.style.cssText = "margin:8px 0 0;color:#a12735;font-size:13px;font-weight:700;line-height:1.6";
  warning.hidden = true;
  (input.closest(".password-field") || input).after(warning);
  input.setAttribute("aria-describedby", [input.getAttribute("aria-describedby"),warning.id].filter(Boolean).join(" "));
  function validate() {
   const invalid = input.value !== "" && !allowed.test(input.value);
   input.setCustomValidity(invalid ? message : "");
   warning.textContent = invalid ? message : "";
   warning.hidden = !invalid;
   if (invalid) input.setAttribute("aria-invalid","true");
   else input.removeAttribute("aria-invalid");
   return !invalid;
  }
  for (const event of ["input","change","compositionend","blur"]) input.addEventListener(event, validate);
  input.addEventListener("invalid", validate);
  form.addEventListener("submit", event => {
   if (!validate() || !allowed.test(input.value)) {
    event.preventDefault();
    event.stopImmediatePropagation();
    input.reportValidity();
    input.focus();
   }
  }, true);
  form.addEventListener("reset", () => queueMicrotask(validate));
  validate();
 }
 function init(){document.querySelectorAll('input[type="password"][autocomplete="current-password"]').forEach(bind)}
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();
