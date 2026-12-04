/* Footer line for the patch builder: which Planning Center service type the
   sets come from and when they were last synced. */
(function () {
  var API = 'https://wvaughansc-github-io.vercel.app/api/planning-center';

  function render(footer, data) {
    var left = document.createElement('span');
    var name = document.createElement('strong');
    name.textContent = data.serviceType || 'Planning Center';
    left.appendChild(name);

    var count = (data.weeks || []).length;
    left.appendChild(
      document.createTextNode(' \u00b7 ' + count + (count === 1 ? ' week' : ' weeks'))
    );

    var right = document.createElement('span');
    var when = data.generatedAt ? new Date(data.generatedAt) : new Date();
    right.textContent =
      'Synced ' +
      when.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit'
      });

    footer.textContent = '';
    footer.appendChild(left);
    footer.appendChild(right);
  }

  function init() {
    var footer = document.getElementById('builderFooter');
    if (!footer || typeof fetch !== 'function') return;

    fetch(API, { cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        render(footer, data);
      })
      .catch(function () {
        /* Leave the footer empty; the set bar already reports fetch errors. */
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
