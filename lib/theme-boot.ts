import { PENDING_EMAIL_KEY, PENDING_EMAIL_TTL_MS } from "@/lib/pending-email";

// Runs before paint. Theme follows the saved choice, otherwise the system, and
// keeps following the system if it changes while the page is open.
// A pending magic link marks the page so the email step stays hidden until
// React restores "check your email", without putting the address in the URL.
export const themeBoot = `(function(){try{var m=matchMedia("(prefers-color-scheme: dark)");var apply=function(){var t=localStorage.getItem("theme");var dark=t==="dark"||(t!=="light"&&m.matches);document.documentElement.classList.toggle("dark",dark);document.documentElement.style.colorScheme=dark?"dark":"light";};apply();m.addEventListener("change",apply);}catch(e){}try{var raw=sessionStorage.getItem(${JSON.stringify(PENDING_EMAIL_KEY)});if(!raw)return;var p=JSON.parse(raw);if(p&&typeof p.email==="string"&&typeof p.sentAt==="number"&&Date.now()-p.sentAt<${PENDING_EMAIL_TTL_MS}){document.documentElement.classList.add("auth-sent");}}catch(e){}})();`;
