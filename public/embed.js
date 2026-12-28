(function () {
  var s = document.currentScript;
  if (!s) return;
  var origin = new URL(s.src).origin, f = document.createElement('iframe');
  f.src = origin + '/w/' + encodeURIComponent(s.getAttribute('data-bedrijf') || '') + (s.hasAttribute('data-voorbeeld') ? '?voorbeeld=1' : '');
  f.title = 'Bereken je richtprijs';
  f.style.cssText = 'width:100%;border:0;display:block;height:640px';
  window.addEventListener('message', function (e) {
    if (e.source === f.contentWindow && e.origin === origin && e.data && typeof e.data.klusprijsje === 'number') f.style.height = Math.min(Math.max(e.data.klusprijsje, 120), 6000) + 'px';
  });
  s.parentNode.insertBefore(f, s);
})();
