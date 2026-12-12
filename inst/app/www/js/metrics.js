/* Metrics tab: choose which metrics the "track metrics" blocks record. */
(function () {
  'use strict';
  const BSR = globalThis.BSR;
  const esc = BSR.ui.esc;

  BSR.renderMetrics = function () {
    const box = document.getElementById('bsr-metrics');
    const chosen = new Set(BSR.settings.metrics);
    const groups = [];
    BSR.METRICS.forEach((m) => { if (groups.indexOf(m.group) < 0) groups.push(m.group); });
    let nTrack = 0;
    if (BSR.workspace) nTrack = BSR.workspace.getBlocksByType('track_metrics', false).length;

    let html = '<p class="bsr-lead">Tick what every <b>track metrics</b> block records. ' +
      (nTrack ? 'This project has ' + nTrack + ' track block' + (nTrack > 1 ? 's' : '') + '.'
        : 'This project has no track block yet: add one from <b>Measure</b> inside your loop.') + '</p>';
    groups.forEach((g) => {
      html += '<fieldset class="bsr-metric-group"><legend>' + esc(g) + '</legend>';
      BSR.METRICS.filter((m) => m.group === g).forEach((m) => {
        html += '<label class="bsr-metric"><input type="checkbox" value="' + esc(m.id) + '"' +
          (chosen.has(m.id) ? ' checked' : '') + '><span><span class="bsr-metric-name">' + esc(m.label) +
          (m.trait ? ' <span class="bsr-tag">per trait</span>' : '') + '</span>' +
          '<span class="bsr-metric-desc">' + esc(m.desc) + '</span></span></label>';
      });
      html += '</fieldset>';
    });
    html += '<div class="bsr-row"><button type="button" class="bsr-btn bsr-outline" data-act="defaults">Reset to defaults</button></div>';
    box.innerHTML = html;
  };

  document.getElementById('bsr-metrics').addEventListener('change', (e) => {
    if (e.target.type !== 'checkbox') return;
    const ids = Array.from(document.querySelectorAll('#bsr-metrics input[type=checkbox]:checked')).map((x) => x.value);
    BSR.settings.metrics = BSR.METRICS.map((m) => m.id).filter((id) => ids.indexOf(id) >= 0);
    BSR.onSettingsChanged();
  });
  document.getElementById('bsr-metrics').addEventListener('click', (e) => {
    if (e.target.dataset && e.target.dataset.act === 'defaults') {
      BSR.settings.metrics = BSR.DEFAULT_TRACKED.slice();
      BSR.renderMetrics();
      BSR.onSettingsChanged();
    }
  });
})();
