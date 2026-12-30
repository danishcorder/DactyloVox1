document.body.dataset.mode=/[?&]solo=1/.test(location.search)?"solo":"boot";setTimeout(function(){if(document.body.dataset.mode==="boot")document.body.dataset.mode="solo"},5000);
window.__dvBooted=function(){var s=document.getElementById("bootSplash");if(s)s.remove()};
setTimeout(function(){window.__dvBooted&&window.__dvBooted()},8000);
if("serviceWorker" in navigator&&location.protocol!=="file:"){window.addEventListener("load",function(){navigator.serviceWorker.register("/sw.js").catch(function(){})})}
