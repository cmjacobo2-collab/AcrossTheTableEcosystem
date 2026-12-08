/* juntoshr-pricing.js — JuntosHR price math, read from /pricing/juntoshr.json.
   One place for the website's calculators. Whole cents throughout; partner
   discounts are rounded per company so the lines always add up.
   Also mounts the multi-company calculator on any element with
   [data-juntos-calc]. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.JuntosPricing = api;
  if (typeof document !== 'undefined') {
    var go = function () { document.querySelectorAll('[data-juntos-calc]').forEach(function (el) { api.mount(el); }); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function cents(n) { return Math.round(Number(n || 0) * 100); }
  function money(c) { return '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function tierFor(cfg, employees) {
    var e = Math.max(0, Math.floor(Number(employees) || 0));
    for (var i = 0; i < cfg.tiers.length; i++) { var t = cfg.tiers[i]; if (t.maxEmployees == null || e <= t.maxEmployees) return t; }
    return cfg.tiers[cfg.tiers.length - 1];
  }
  // One company. Unknown (quote) prices are never treated as zero.
  function company(cfg, c, frequency) {
    var t = tierFor(cfg, c.employees), annual = frequency === 'annual';
    if (t.quote || t.monthly == null) return { tier: t, quote: true };
    var locs = Math.max(1, Math.floor(Number(c.locations) || 1));
    var extra = Math.max(0, locs - (t.includedLocations || 1));
    var base = cents(annual ? t.annual : t.monthly);
    var loc = extra * cents(annual ? cfg.additionalLocation.annual : cfg.additionalLocation.monthly);
    return { tier: t, quote: false, frequency: annual ? 'annual' : 'monthly', extra: extra, baseCents: base, locationCents: loc, totalCents: base + loc };
  }
  function partnerRate(cfg, count) {
    var tiers = (cfg.partnerProgram && cfg.partnerProgram.tiers) || [];
    for (var i = 0; i < tiers.length; i++) {
      var t = tiers[i];
      if (count >= t.minCompanies && (t.maxCompanies == null || count <= t.maxCompanies)) return t.negotiated ? null : (t.discountPercent || 0);
    }
    return 0;
  }
  // Several companies: each sized on its own. Partner discount only on monthly
  // base subscriptions the consultant pays for.
  function portfolio(cfg, companies, opts) {
    opts = opts || {};
    var lines = companies.map(function (c) {
      var f = c.frequency || opts.frequency || 'monthly';
      var q = company(cfg, c, f);
      var consultantPays = c.consultantPays != null ? !!c.consultantPays : !!opts.consultantPays;
      return { input: c, q: q, consultantPays: consultantPays, eligible: !q.quote && q.frequency === 'monthly' && consultantPays };
    });
    var count = lines.filter(function (l) { return l.eligible; }).length;
    var pct = partnerRate(cfg, count);
    var out = { lines: lines, eligibleCount: count, pct: pct, negotiated: pct === null, quotes: 0,
      monthlyBaseCents: 0, annualBaseCents: 0, locationCents: 0, discountCents: 0, monthlyCents: 0, annualCents: 0, employees: 0 };
    lines.forEach(function (l) {
      if (l.q.quote) { out.quotes++; l.discountCents = 0; l.netCents = null; return; }
      l.discountCents = l.eligible && pct ? Math.round(l.q.baseCents * pct / 100) : 0;
      l.netCents = l.q.totalCents - l.discountCents;
      out.employees += Math.max(0, Math.floor(Number(l.input.employees) || 0));
      if (l.q.frequency === 'monthly') { out.monthlyBaseCents += l.q.baseCents; out.monthlyCents += l.netCents; out.annualCents += l.netCents * 12; }
      else { out.annualBaseCents += l.q.baseCents; out.annualCents += l.netCents; out.monthlyCents += Math.round(l.netCents / 12); }
      out.locationCents += l.q.locationCents; out.discountCents += l.discountCents;
    });
    out.totalCents = lines.reduce(function (a, l) { return a + (l.netCents || 0); }, 0);
    out.perCompanyCents = lines.length - out.quotes ? Math.round(out.monthlyCents / (lines.length - out.quotes)) : null;
    out.perEmployeeCents = out.employees ? Math.round(out.monthlyCents / out.employees) : null;
    return out;
  }

  // ---------- the calculator ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function mount(el) {
    var src = el.getAttribute('data-juntos-calc') || '/pricing/juntoshr.json';
    fetch(src).then(function (r) { return r.json(); }).then(function (cfg) { render(el, cfg); })
      .catch(function () { el.innerHTML = '<p>The calculator couldn’t load. Please refresh the page.</p>'; });
  }
  function render(el, cfg) {
    var st = { mode: 'single', companies: [{ label: 'Company 1', employees: 12, locations: 1, frequency: 'monthly', payer: 'company' }] };
    function row(c, i) {
      var q = company(cfg, c, c.frequency);
      return '<fieldset class="jc-co"><legend>' + esc(c.label || 'Company ' + (i + 1)) + '</legend>' +
        '<label>Name or label<input data-i="' + i + '" data-k="label" value="' + esc(c.label) + '"></label>' +
        '<label>Active employees<input data-i="' + i + '" data-k="employees" inputmode="numeric" value="' + esc(c.employees) + '"></label>' +
        '<label>Locations<input data-i="' + i + '" data-k="locations" inputmode="numeric" value="' + esc(c.locations) + '"></label>' +
        '<label>Billing<select data-i="' + i + '" data-k="frequency"><option value="monthly"' + (c.frequency === 'monthly' ? ' selected' : '') + '>Monthly</option><option value="annual"' + (c.frequency === 'annual' ? ' selected' : '') + '>Yearly</option></select></label>' +
        (st.mode === 'consultant' ? '<label>Who pays<select data-i="' + i + '" data-k="payer"><option value="company"' + (c.payer === 'company' ? ' selected' : '') + '>The company</option><option value="consultant"' + (c.payer === 'consultant' ? ' selected' : '') + '>My firm</option></select></label>' : '') +
        (st.companies.length > 1 ? '<button type="button" class="jc-rm" data-rm="' + i + '" aria-label="Remove ' + esc(c.label) + '">Remove</button>' : '') +
        '<p class="jc-line" aria-live="polite">' + (q.quote ? '<b>Enterprise</b> — more than 250 employees, priced by quote (not included in the totals).' :
          'Recommended: <b>' + esc(q.tier.name) + '</b> (up to ' + q.tier.maxEmployees + ' employees, ' + q.tier.includedLocations + ' location' + (q.tier.includedLocations > 1 ? 's' : '') + ' included) · ' +
          money(q.baseCents) + (q.extra ? ' + ' + q.extra + ' extra location' + (q.extra > 1 ? 's' : '') + ' ' + money(q.locationCents) : '') + ' = <b>' + money(q.totalCents) + '</b> ' + (q.frequency === 'annual' ? 'a year' : 'a month')) + '</p></fieldset>';
    }
    function draw() {
      var list = st.companies.map(function (c) { return { label: c.label, employees: c.employees, locations: c.locations, frequency: c.frequency, consultantPays: st.mode === 'consultant' && c.payer === 'consultant' }; });
      var p = portfolio(cfg, list);
      var proposed = cfg.status !== 'active';
      el.innerHTML =
        '<div class="jc-modes" role="radiogroup" aria-label="How many companies">' +
        [['single', 'One company'], ['multi', 'Several companies I own'], ['consultant', 'HR consultant or firm']].map(function (m) {
          return '<label><input type="radio" name="jc-mode" value="' + m[0] + '"' + (st.mode === m[0] ? ' checked' : '') + '> ' + m[1] + '</label>'; }).join('') + '</div>' +
        '<p class="jc-note">Separate companies each need their own subscription, sized on their own employees — they’re never added together. More locations of the same company are included in (or added to) that one company’s subscription.</p>' +
        st.companies.map(row).join('') +
        (st.mode !== 'single' ? '<button type="button" class="btn jc-add">+ Add a company</button>' : '') +
        '<div class="jc-sum" aria-live="polite">' +
          '<div><span>Monthly cost</span><b>' + money(p.monthlyCents) + '</b></div>' +
          '<div><span>Yearly cost</span><b>' + money(p.annualCents) + '</b></div>' +
          '<div><span>Extra locations</span><b>' + money(p.locationCents) + '</b></div>' +
          (st.mode === 'consultant' && p.discountCents ? '<div><span>Partner discount (' + p.pct + '%)</span><b>−' + money(p.discountCents) + '</b></div>' : '') +
          '<div><span>Per company / month</span><b>' + (p.perCompanyCents == null ? '—' : money(p.perCompanyCents)) + '</b></div>' +
          '<div><span>Per employee / month</span><b>' + (p.perEmployeeCents == null ? '—' : money(p.perEmployeeCents)) + '</b></div>' +
        '</div>' +
        (p.quotes ? '<p class="jc-note"><b>' + p.quotes + ' compan' + (p.quotes > 1 ? 'ies need' : 'y needs') + ' an Enterprise quote</b> and ' + (p.quotes > 1 ? 'are' : 'is') + ' not included above. Email info@acrossthetable.biz.</p>' : '') +
        (st.mode === 'consultant' ? '<p class="jc-note">Managing HR for many client companies? <b>Call ' + esc((cfg.partnerProgram && cfg.partnerProgram.contact && cfg.partnerProgram.contact.phone) || '480-582-4716') + '</b> or email ' + esc((cfg.partnerProgram && cfg.partnerProgram.contact && cfg.partnerProgram.contact.email) || 'info@acrossthetable.biz') + ' for a quote. Each client company is its own subscription; your firm doesn’t need one to manage clients (only for its own employees).</p>' : '') +
        '<p class="jc-note">' + (proposed ? 'These are <b>proposed</b> prices for planning and are not on sale yet. ' : '') + 'Prices before tax. Stan shows the exact amount at checkout.</p>';
      el.querySelectorAll('input[data-k], select[data-k]').forEach(function (inp) {
        inp.addEventListener(inp.tagName === 'SELECT' ? 'change' : 'input', function () {
          var i = +inp.getAttribute('data-i'), k = inp.getAttribute('data-k'), v = inp.value;
          if (k === 'employees' || k === 'locations') v = v.replace(/\D/g, '').slice(0, 5);
          st.companies[i][k] = v;
          var pos = inp.selectionStart; var focusSel = '[data-i="' + i + '"][data-k="' + k + '"]';
          draw(); var again = el.querySelector(focusSel); if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (e) {} }
        });
      });
      el.querySelectorAll('input[name="jc-mode"]').forEach(function (r) { r.addEventListener('change', function () {
        st.mode = r.value;
        if (st.mode === 'single') st.companies = st.companies.slice(0, 1);
        else if (st.companies.length < 2) st.companies.push({ label: 'Company 2', employees: 30, locations: 2, frequency: 'monthly', payer: st.mode === 'consultant' ? 'consultant' : 'company' });
        if (st.mode === 'consultant') st.companies.forEach(function (c) { c.payer = 'consultant'; });
        draw(); }); });
      var add = el.querySelector('.jc-add');
      if (add) add.addEventListener('click', function () { st.companies.push({ label: 'Company ' + (st.companies.length + 1), employees: 10, locations: 1, frequency: 'monthly', payer: st.mode === 'consultant' ? 'consultant' : 'company' }); draw(); var l = el.querySelectorAll('.jc-co'); l[l.length - 1].querySelector('input').focus(); });
      el.querySelectorAll('[data-rm]').forEach(function (b) { b.addEventListener('click', function () { st.companies.splice(+b.getAttribute('data-rm'), 1); draw(); }); });
    }
    draw();
  }
  return { cents: cents, money: money, tierFor: tierFor, company: company, partnerRate: partnerRate, portfolio: portfolio, mount: mount };
});

/* phone menu: opens and closes the site menu on small screens (these pages carry no other menu script) */
(function () {
  var t = document.getElementById('navtoggle'), n = document.getElementById('nav');
  if (!t || !n || t.getAttribute('data-menu-bound')) return;
  t.setAttribute('data-menu-bound', '1');
  t.addEventListener('click', function () {
    var o = n.classList.toggle('is-open');
    t.setAttribute('aria-expanded', String(o));
    t.setAttribute('aria-label', o ? 'Close menu' : 'Open menu');
  });
})();
