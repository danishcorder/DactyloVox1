document.body.dataset.mode=/[?&]solo=1/.test(location.search)?"solo":"boot";setTimeout(function(){if(document.body.dataset.mode==="boot")document.body.dataset.mode="solo"},5000)
