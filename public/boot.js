document.body.dataset.mode=/[?&]solo=1/.test(location.search)?"solo":"boot";setTimeout(function(){if(document.body.dataset.mode==="boot")document.body.dataset.mode="solo"},5000);
var __dvStart=Date.now();window.__dvBooted=function(){var wait=Math.max(0,900-(Date.now()-__dvStart));setTimeout(function(){var s=document.getElementById("bootSplash");if(s)s.remove()},wait)};
setTimeout(function(){window.__dvBooted&&window.__dvBooted()},8000);
if("serviceWorker" in navigator&&location.protocol!=="file:"){window.addEventListener("load",function(){navigator.serviceWorker.register("/sw.js").catch(function(){})})}
