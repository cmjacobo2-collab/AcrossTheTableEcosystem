/* ============================================================
   Across the Table — App Fit Assessment Engine: PAGE INTERFACE
   /assessments/engine/fit-ui.js

   Draws an "Is [app] the right fit?" assessment from its config.json,
   using fit-core.js. A page opts in with
     <div data-fit-root data-config="config.json" data-prices="/prices.json"></div>
   and placeholders such as <div data-as="questionnaire"></div>.
   Uses the same as-* styles as the HR assessment.
   Nothing is sent anywhere. Answers are kept only if the visitor
   ticks "Remember my answers".
   ============================================================ */
(function () {
  'use strict';
  var C = window.ATTFit, STORE_KEY = 'att-fit-';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n, unknown) {
    if (n == null || !isFinite(n)) return unknown || 'Quote needed';
    var cents = Math.round(n) !== Math.round(n * 100) / 100;
    return (n < 0 ? '−$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
  }
  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function slot(n) { return $('[data-as="' + n + '"]'); }
  function storageGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function storageSet(k, v) { try { if (v == null) window.localStorage.removeItem(k); else window.localStorage.setItem(k, v); } catch (e) { /* unavailable */ } }
  var COST_LABEL = { verified: 'Verified price', listed: 'Listed, not yet confirmed', starting: 'Published starting price', third_party: 'Independent listing — confirm with vendor', quote: 'Quote required', manual: 'Your quote' };
  var STATUS_LABEL = { fit: 'Meets all essentials', verify: 'Needs verification', unsuitable: 'Not suitable on its own' };

  var cfg, A, UI, R, capById, catById, unitById;
  function defaults() {
    var u = {}; (cfg.units || []).forEach(function (x) { u[x.id] = x.default != null ? x.default : 1; });
    return { units: u, caps: {}, problems: [], priorities: [], billing: 'monthly', years: cfg.defaultYears || 3, manualQuotes: {}, planOverride: {}, weights: null, monthlyBudget: 0 };
  }

  /* ---------- boot ---------- */
  function boot() {
    var root = $('[data-fit-root]'); if (!root || !C) return;
    var pricesUrl = root.getAttribute('data-prices');
    Promise.all([fetch(root.getAttribute('data-config')).then(function (r) { return r.json(); }),
      pricesUrl ? fetch(pricesUrl).then(function (r) { return r.json(); }).catch(function () { return null; }) : Promise.resolve(null)])
      .then(function (x) { start(x[1] ? C.applyHubPrices(x[0], x[1]) : x[0]); })
      .catch(function () { root.innerHTML = '<p class="as-error">The assessment could not load. Please refresh the page. If it keeps happening, email info@acrossthetable.biz.</p>'; });
  }
  function start(config) {
    cfg = config;
    capById = {}; cfg.capabilities.forEach(function (c) { capById[c.id] = c; });
    catById = {}; cfg.categories.forEach(function (c) { catById[c.id] = c; });
    unitById = {}; (cfg.units || []).forEach(function (u) { unitById[u.id] = u; });
    A = defaults();
    var saved = storageGet(STORE_KEY + cfg.id);
    UI = { step: 0, remember: !!saved, matrix: { products: cfg.products.map(function (p) { return p.id; }), onlyMine: false, open: {} } };
    if (saved) { try { var s = JSON.parse(saved); A = Object.assign(defaults(), s); A.units = Object.assign(defaults().units, s.units || {}); } catch (e) { /* ignore */ } }
    $$('[data-as-reviewed]').forEach(function (el) { el.textContent = longDate(cfg.lastReviewed); });
    stale(); renderExamples(); renderQuestionnaire(); renderStatic(); wire(); refresh();
    document.documentElement.classList.add('as-ready');
  }
  function longDate(iso) { var d = new Date(iso + 'T12:00:00'); return isNaN(d) ? iso : d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }); }
  function stale() {
    var el = slot('stale'); if (!el) return;
    if ((Date.now() - new Date(cfg.lastReviewed + 'T12:00:00')) / 864e5 > (cfg.reviewEveryDays || 90)) {
      el.hidden = false; el.innerHTML = '<strong>Heads up:</strong> product information was last reviewed on ' + esc(longDate(cfg.lastReviewed)) + '. Prices and features may have changed — confirm with each provider.';
    }
  }
  function announce(m) { var l = slot('live'); if (l) { l.textContent = ''; setTimeout(function () { l.textContent = m; }, 30); } }

  /* ---------- examples ---------- */
  function renderExamples() {
    var el = slot('examples'); if (!el || !cfg.examples) return;
    el.innerHTML = '<span class="as-ex-label">Try an example:</span> ' + cfg.examples.map(function (x) { return '<button type="button" class="as-chipbtn" data-example="' + x.id + '">' + esc(x.label) + '</button>'; }).join(' ') +
      ' <button type="button" class="as-linkbtn" data-reset>Start over</button>';
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-example]');
      if (b) {
        var ex = cfg.examples.filter(function (x) { return x.id === b.getAttribute('data-example'); })[0], d = defaults(), ans = JSON.parse(JSON.stringify(ex.answers));
        A = Object.assign(d, ans); A.units = Object.assign(d.units, ans.units || {});
        UI.step = 0; renderQuestionnaire(); refresh(); announce('Example loaded: ' + ex.label + '. Results updated.'); return;
      }
      if (e.target.closest('[data-reset]')) { A = defaults(); UI.step = 0; renderQuestionnaire(); refresh(); announce('Answers cleared.'); }
    });
  }

  /* ---------- questionnaire ---------- */
  function field(f) {
    var id = 'fit-f-' + f.id, help = f.help ? '<span class="as-help" id="' + id + '-h">' + esc(f.help) + '</span>' : '', desc = f.help ? ' aria-describedby="' + id + '-h"' : '';
    if (f.type === 'unit') {
      var u = unitById[f.id];
      return '<div class="as-field"><label for="' + id + '">' + esc(f.label || u.label) + '</label>' + help + '<div class="as-inwrap"><input id="' + id + '" type="number" inputmode="numeric" min="' + (u.min || 0) + '" max="' + (u.max || 99999) + '" step="1" data-unit="' + f.id + '" value="' + esc(A.units[f.id]) + '"' + desc + '></div></div>';
    }
    if (f.type === 'money') {
      return '<div class="as-field"><label for="' + id + '">' + esc(f.label) + '</label>' + help + '<div class="as-inwrap as-money"><input id="' + id + '" type="number" inputmode="decimal" min="0" step="0.01" data-field="' + f.id + '" value="' + esc(A[f.id] || '') + '"' + desc + '></div></div>';
    }
    if (f.type === 'select') {
      return '<div class="as-field"><label for="' + id + '">' + esc(f.label) + '</label>' + help + '<select id="' + id + '" data-field="' + f.id + '"' + desc + '>' +
        f.options.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (A[f.id] === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></div>';
    }
    if (f.type === 'radio') {
      return '<fieldset class="as-field as-fs"><legend>' + esc(f.label) + '</legend>' + help + '<div class="as-radios">' + f.options.map(function (o) {
        return '<label class="as-radio"><input type="radio" name="' + id + '" data-field="' + f.id + '" value="' + esc(o[0]) + '"' + (A[f.id] === o[0] ? ' checked' : '') + '> ' + esc(o[1]) + '</label>'; }).join('') + '</div></fieldset>';
    }
    if (f.type === 'chips' || f.type === 'problems' || f.type === 'priorities') {
      var opts = f.type === 'problems' ? cfg.problems.map(function (p) { return [p.id, p.label]; }) : f.type === 'priorities' ? cfg.priorities.map(function (p) { return [p.id, p.label]; }) : f.options;
      var key = f.type === 'chips' ? f.id : f.type, list = A[key] || [];
      return '<fieldset class="as-field as-fs as-wide"><legend>' + esc(f.label) + (f.max ? ' <span class="as-muted">(up to ' + f.max + ')</span>' : '') + '</legend>' + help + '<div class="as-chips">' +
        opts.map(function (o) { return '<label class="as-chip"><input type="checkbox" data-list="' + key + '" value="' + esc(o[0]) + '"' + (list.indexOf(o[0]) >= 0 ? ' checked' : '') + (f.max ? ' data-max="' + f.max + '"' : '') + '><span>' + esc(o[1]) + '</span></label>'; }).join('') + '</div></fieldset>';
    }
    if (f.type === 'capabilities') return capsHtml();
    return '';
  }
  function suggested() {
    var s = {}; (A.problems || []).forEach(function (pid) { ((cfg.problems.filter(function (p) { return p.id === pid; })[0] || {}).caps || []).forEach(function (c) { s[c] = 1; }); }); return s;
  }
  function capsHtml() {
    var sug = suggested();
    return '<div class="as-caps as-wide">' + (cfg.capsNote ? '<p class="as-note as-small">' + esc(cfg.capsNote) + '</p>' : '') +
      cfg.categories.filter(function (c) { return !c.type; }).map(function (g) {
        var caps = cfg.capabilities.filter(function (c) { return c.cat === g.id; }); if (!caps.length) return '';
        return '<fieldset class="as-capgroup"><legend>' + esc(g.label) + '</legend>' + caps.map(function (c) {
          var v = A.caps[c.id] || 'N', nm = 'fit-cap-' + c.id;
          return '<div class="as-caprow' + (sug[c.id] ? ' is-sug' : '') + '" role="radiogroup" aria-labelledby="' + nm + '-l"><div class="as-capname"><span id="' + nm + '-l">' + esc(c.label) + '</span>' +
            (sug[c.id] ? ' <span class="as-sugtag">Suggested from your answers</span>' : '') + '<span class="as-help">' + esc(c.help) + '</span></div><div class="as-capopts">' +
            [['E', 'Essential'], ['P', 'Preferred'], ['N', 'Not needed']].map(function (o) {
              return '<label class="as-seg"><input type="radio" name="' + nm + '" data-cap="' + c.id + '" value="' + o[0] + '"' + (v === o[0] ? ' checked' : '') + '><span>' + o[1] + '</span></label>'; }).join('') + '</div></div>';
        }).join('') + '</fieldset>';
      }).join('') + '</div>';
  }
  function renderQuestionnaire() {
    var el = slot('questionnaire'); if (!el) return;
    var steps = cfg.steps, s = steps[UI.step];
    el.innerHTML = '<nav class="as-progress" aria-label="Assessment steps"><ol>' + steps.map(function (st, i) {
        return '<li><button type="button" data-goto="' + i + '"' + (i === UI.step ? ' aria-current="step"' : '') + ' class="' + (i < UI.step ? 'is-done' : '') + '"><span>' + (i + 1) + '</span> ' + esc(st.title) + '</button></li>'; }).join('') +
      '</ol><div class="as-bar" aria-hidden="true"><i style="width:' + Math.round((UI.step + 1) / steps.length * 100) + '%"></i></div></nav>' +
      '<section class="as-step" aria-labelledby="fit-step-h"><h3 id="fit-step-h" tabindex="-1">Step ' + (UI.step + 1) + ' of ' + steps.length + ' — ' + esc(s.title) + '</h3>' +
      (s.intro ? '<p class="as-intro">' + esc(s.intro) + '</p>' : '') + '<div class="as-grid">' + s.fields.map(field).join('') + '</div>' +
      '<div class="as-stepnav">' + (UI.step > 0 ? '<button type="button" class="as-btn as-btn-ghost" data-prev>Back</button>' : '<span></span>') +
      (UI.step < steps.length - 1 ? '<button type="button" class="as-btn" data-next>Next: ' + esc(steps[UI.step + 1].title) + '</button>' : '<a class="as-btn" href="#as-results">See my recommendation</a>') + '</div></section>';
  }
  function onInput(e) {
    var t = e.target;
    if (t.hasAttribute('data-unit')) { var u = unitById[t.getAttribute('data-unit')]; A.units[u.id] = Math.max(u.min || 0, Math.round(parseFloat(t.value) || 0)); syncUnits(t); refresh(); return; }
    if (t.hasAttribute('data-field')) { var f = t.getAttribute('data-field'); A[f] = t.type === 'number' ? Math.max(0, parseFloat(t.value) || 0) : t.value; refresh(); return; }
    if (t.hasAttribute('data-list')) {
      if (e.type !== 'change') return;
      var k = t.getAttribute('data-list'), list = A[k] = A[k] || [], max = +t.getAttribute('data-max') || 0;
      if (t.checked) { if (max && list.length >= max) { t.checked = false; announce('You can pick up to ' + max + '. Unselect one first.'); return; } if (list.indexOf(t.value) < 0) list.push(t.value); }
      else A[k] = list.filter(function (x) { return x !== t.value; });
      if (k === 'problems') { var sug = suggested(); Object.keys(sug).forEach(function (c) { if (!A.caps[c]) A.caps[c] = 'P'; }); }
      if (k === 'priorities') A.weights = null;
      refresh(); return;
    }
    if (t.hasAttribute('data-cap')) { A.caps[t.getAttribute('data-cap')] = t.value; refresh(); }
  }
  function syncUnits(except) {
    $$('[data-unit],[data-cunit]').forEach(function (i) {
      if (i === except || i === document.activeElement) return;
      var v = A.units[i.getAttribute('data-unit') || i.getAttribute('data-cunit')];
      if (i.type === 'range' && +i.max < v) i.max = v; i.value = v;
    });
  }

  /* ---------- refresh ---------- */
  var pending = false;
  function refresh() {
    if (pending) return; pending = true;
    (window.requestAnimationFrame || setTimeout)(function () {
      pending = false;
      R = C.assess(cfg, A);
      renderRecommendation(); renderMatrix(); renderCalculator(); renderWeights(); renderSummary();
      if (UI.remember) storageSet(STORE_KEY + cfg.id, JSON.stringify(A));
    });
  }

  /* ---------- recommendation ---------- */
  function capList(ids) { return ids.map(function (c) { return esc((capById[c] || { label: c }).label); }).join(', '); }
  function yrs(n) { return n + ' year' + (n > 1 ? 's' : ''); }
  function priceText(ev) {
    if (ev.total == null) return ev.costFloor != null ? 'From ' + money(ev.costFloor) + ' a month plus items that need a quote.' : 'Price needs a quote.';
    var bits = [];
    if (ev.upfront) bits.push(money(ev.upfront) + ' one-time');
    if (ev.monthly) bits.push(money(ev.monthly) + ' a month' + (ev.billedAs === 'annual' ? ' (billed yearly)' : ''));
    if (!bits.length) bits.push('free');
    return bits.join(' + ') + ' — ' + money(ev.total) + ' over ' + yrs(ev.years) + '.';
  }
  function why(ev) {
    var p = [];
    if (ev.status === 'fit') p.push('Meets all ' + ev.essentials.length + ' of your essential requirements on the ' + ev.plan.name + ' plan.');
    if (ev.status === 'verify') p.push('Meets ' + ev.met.length + ' of ' + ev.essentials.length + ' essentials; ' + ev.unverified.length + ' could not be verified from public information.');
    if (ev.status === 'unsuitable') {
      if (ev.capacity) p.push('No plan covers your size (largest limit found: ' + ev.capacity + ').');
      if (ev.failed.length) p.push('Missing essential: ' + capList(ev.failed.map(function (f) { return f.cap; })) + '.');
    }
    if (ev.integrations.length) p.push('Needs a separate tool for: ' + capList(ev.integrations.map(function (x) { return x.cap; })) + '.');
    p.push((ev.total != null ? 'Estimated ' : '') + priceText(ev));
    return p.join(' ');
  }
  function costLine(ev) {
    if (ev.total == null) return ev.costFloor != null ? '<b>From ' + money(ev.costFloor) + '</b><span>/month + quote</span>' : '<b>Quote needed</b>';
    return '<b>' + money(ev.total) + '</b><span> over ' + yrs(ev.years) + '</span>';
  }
  function card(ev, label) {
    var p = ev.product, row = function (t, items, cls) { return items ? '<div class="as-rrow ' + (cls || '') + '"><span>' + t + '</span><p>' + items + '</p></div>' : ''; };
    return '<article class="as-rcard as-st-' + ev.status + '" aria-label="' + esc(p.name) + '">' + (label ? '<p class="as-rlabel">' + esc(label) + '</p>' : '') +
      '<header><h4>' + esc(p.name) + '</h4><span class="as-rstat">' + esc(STATUS_LABEL[ev.status]) + '</span></header>' +
      '<div class="as-rcost">' + costLine(ev) + '<em>' + esc(ev.plan.name) + ' · ' + esc(COST_LABEL[ev.costStatus] || '') + (ev.perMonth != null ? ' · about ' + money(ev.perMonth) + '/month on average' : '') + '</em></div>' +
      '<p class="as-why">' + esc(why(ev)) + '</p>' +
      (ev.essentials.length ? '<p class="as-meter"><span>Essentials met</span><b>' + ev.met.length + ' / ' + ev.essentials.length + '</b></p>' : '') +
      row('Not met', capList(ev.failed.map(function (f) { return f.cap; })), 'is-bad') + row('Not verified', capList(ev.unverified), 'is-unv') +
      row('Add-ons included in cost', ev.addons.map(function (a) { return esc(a.name) + ' (' + (a.monthly == null ? 'quote' : money(a.monthly) + '/mo') + ')'; }).join('; ')) +
      row('Confirm before you buy', ev.confirms.map(function (c) { return esc(c.text); }).join(' ')) +
      (p.profile && p.profile.bestFor ? row('Best for', esc(p.profile.bestFor)) : '') +
      '<p class="as-rscore">' + (ev.score != null ? 'Business fit score <b>' + ev.score + '/100</b> · evaluation coverage ' + ev.coverage + '%' : 'Business fit score: not enough evidence (coverage ' + ev.coverage + '%)') + '</p>' +
      '<p class="as-rlinks"><a href="#fit-profile-' + p.id + '" data-openprofile="' + p.id + '">Product profile</a> · <a href="' + esc(p.website) + '" target="_blank" rel="noopener">Official website</a></p></article>';
  }
  function renderRecommendation() {
    var el = slot('recommendation'); if (!el) return;
    var h = R.notices.map(function (n) { return '<p class="as-notice">' + esc(n.text) + '</p>'; }).join('');
    if (R.essentials.length) {
      var s = R.best ? '<strong>Best verified fit: ' + esc(R.best.name) + '.</strong> ' : '<strong>No single product meets every essential requirement with verified evidence.</strong> ';
      if (R.lowestCost && R.best && R.lowestCost.id !== R.best.id) s += 'Lowest estimated cost among suitable options over ' + yrs(A.years) + ': ' + esc(R.lowestCost.name) + ' (' + money(R.lowestCost.total) + '). ';
      else if (R.lowestCost) s += 'It is also the lowest estimated cost among suitable options over ' + yrs(A.years) + '. ';
      h += '<div class="as-summary" role="status">' + s + '</div>';
      if (R.combos.length) h += '<div class="as-combos"><h4>Combinations that cover every essential</h4><ul>' + R.combos.map(function (c) {
        return '<li>' + c.products.map(function (p) { return '<b>' + esc(p.name) + '</b> (' + esc(p.plan) + ')'; }).join(' + ') + ' — ' + (c.total == null ? 'quote needed' : money(c.total) + ' over ' + yrs(A.years)) + '</li>'; }).join('') +
        '</ul><p class="as-small">Two products means two logins and possibly entering the same information twice.</p></div>';
    }
    h += '<div class="as-rgrid">' + R.results.map(function (ev) {
      var l = '';
      if (R.best && ev.id === R.best.id) l = 'Best verified fit';
      else if (R.lowestCost && ev.id === R.lowestCost.id) l = 'Lowest estimated cost among suitable options';
      else if (R.essentials.length && ev.status !== 'unsuitable') l = 'Alternative';
      return card(ev, l);
    }).join('') + '</div>';
    el.innerHTML = h;
  }

  /* ---------- feature matrix ---------- */
  function cell(p, capId, pl) {
    var e = p.caps[capId], st = e.s, extra = '';
    if (st === 'tier') {
      var need = p.plans.findIndex(function (x) { return x.id === e.plan; }), cur = p.plans.findIndex(function (x) { return x.id === pl.id; });
      if (cur >= need) st = 'inc';
      extra = (p.plans[need] || {}).name ? ' (' + p.plans[need].name + '+)' : '';
    }
    return { st: st, extra: extra };
  }
  function renderMatrix() {
    var el = slot('matrix'); if (!el) return;
    var M = UI.matrix, sel = cfg.products.filter(function (p) { return M.products.indexOf(p.id) >= 0; });
    var picked = function (p) { var ev = R.results.filter(function (e) { return e.id === p.id; })[0]; return ev ? ev.plan : p.plans[0]; };
    var rows = cfg.capabilities.filter(function (c) { return !M.onlyMine || A.caps[c.id] === 'E' || A.caps[c.id] === 'P'; });
    var h = '<div class="as-mctl"><fieldset><legend>Compare</legend>' + cfg.products.map(function (p) {
        return '<label class="as-chip"><input type="checkbox" data-mprod="' + p.id + '"' + (M.products.indexOf(p.id) >= 0 ? ' checked' : '') + '><span>' + esc(p.name) + '</span></label>'; }).join('') +
      '</fieldset><div class="as-mtoggles"><label class="as-switch"><input type="checkbox" data-monly' + (M.onlyMine ? ' checked' : '') + '> Only what I marked Essential or Preferred</label></div></div>' +
      '<div class="as-legend">' + Object.keys(cfg.statuses).map(function (k) { return '<span class="as-s as-s-' + k + '" title="' + esc(cfg.statuses[k].help) + '">' + esc(cfg.statuses[k].label) + '</span>'; }).join('') +
      '<p class="as-small">Select any cell for the detail, the source and the date it was checked. "Included" and "Higher tier" are judged against the plan picked for you.</p></div>';
    if (!sel.length) { el.innerHTML = h + '<p class="as-notice">Choose at least one product to compare.</p>'; return; }
    h += '<div class="as-tablewrap" role="region" aria-label="Feature comparison" tabindex="0"><table class="as-matrix"><caption class="as-sr">Feature comparison by product.</caption><thead><tr><th scope="col">Capability</th>' +
      sel.map(function (p) { return '<th scope="col">' + esc(p.name) + '<span>' + esc(picked(p).name) + '</span></th>'; }).join('') + '</tr></thead><tbody>';
    var last = '';
    rows.forEach(function (c) {
      if (c.cat !== last) { last = c.cat; h += '<tr class="as-mcat"><th colspan="' + (sel.length + 1) + '" scope="colgroup">' + esc(catById[c.cat].label) + '</th></tr>'; }
      var need = A.caps[c.id] === 'E' ? '<span class="as-need">Essential</span>' : A.caps[c.id] === 'P' ? '<span class="as-need as-need-p">Preferred</span>' : '';
      h += '<tr><th scope="row"><button type="button" class="as-capbtn" data-mexp="' + c.id + '" aria-expanded="' + !!M.open[c.id] + '">' + esc(c.label) + '</button>' + need + (M.open[c.id] ? '<span class="as-help">' + esc(c.help) + '</span>' : '') + '</th>';
      sel.forEach(function (p) {
        var e = p.caps[c.id], cs = cell(p, c.id, picked(p)), src = cfg.sources[e.src] || {};
        h += '<td><details class="as-cell"><summary><span class="as-s as-s-' + cs.st + '">' + esc(cfg.statuses[cs.st].short) + esc(cs.extra) + '</span>' + (e.confirm ? '<span class="as-flag" title="Confirm with provider">confirm</span>' : '') + '</summary>' +
          '<div class="as-celldet">' + (e.note ? '<p>' + esc(e.note) + '</p>' : '') + (e.confirm ? '<p><b>Confirm:</b> ' + esc(e.confirm) + '</p>' : '') +
          '<p class="as-src">Source: <a href="' + esc(src.url) + '" target="_blank" rel="noopener">' + esc(src.title) + '</a> · ' + esc(src.type) + ' · checked ' + esc(src.reviewed) + '</p></div></details></td>';
      });
      h += '</tr>';
    });
    if (!M.onlyMine) [['pricingStructure', 'Pricing structure'], ['support', 'Support'], ['bestFor', 'Best for']].forEach(function (r) {
      h += '<tr><th scope="row">' + r[1] + '</th>' + sel.map(function (p) { return '<td class="as-text">' + esc((p.profile || {})[r[0]] || '—') + '</td>'; }).join('') + '</tr>';
    });
    el.innerHTML = h + '</tbody></table></div>' + (!rows.length ? '<p class="as-notice">Nothing marked yet. Untick the filter to see everything.</p>' : '');
  }

  /* ---------- cost calculator ---------- */
  function bar(v, max, label, dim) {
    if (v == null) return '<div class="as-barrow"><span class="as-barlab">' + esc(label) + '</span><span class="as-bartrack"><i class="as-bar-unknown" style="width:100%"></i></span><b>Quote needed</b></div>';
    var w = max > 0 ? Math.max(1.5, v / max * 100) : 0;
    return '<div class="as-barrow"><span class="as-barlab">' + esc(label) + '</span><span class="as-bartrack"><i class="' + (dim ? 'as-bar-dim' : '') + '" style="width:' + w.toFixed(1) + '%"></i></span><b>' + money(v) + '</b></div>';
  }
  function renderCalculator() {
    var el = slot('calculator'); if (!el) return;
    if (!el.firstChild) {
      el.innerHTML = '<div data-cctl></div><div data-cout></div>';
      $('[data-cctl]', el).innerHTML = '<div class="as-calc-ctl">' + (cfg.units || []).map(function (u) {
          var mx = Math.max(u.sliderMax || 50, A.units[u.id]);
          return '<div class="as-field as-range"><label for="fit-c-' + u.id + '">' + esc(u.label) + '</label><div class="as-rangewrap"><input type="range" id="fit-c-' + u.id + '" min="' + (u.min || 0) + '" max="' + mx + '" value="' + A.units[u.id] + '" data-cunit="' + u.id + '">' +
            '<input type="number" id="fit-c-' + u.id + '-n" aria-label="' + esc(u.label) + ' (number)" min="' + (u.min || 0) + '" max="' + (u.max || 99999) + '" value="' + A.units[u.id] + '" data-cunit="' + u.id + '"></div></div>'; }).join('') +
        '<div class="as-field"><span class="as-flabel">Billing</span><div class="as-radios"><label class="as-radio"><input type="radio" name="fit-bill" value="monthly" data-cbill> Monthly</label><label class="as-radio"><input type="radio" name="fit-bill" value="annual" data-cbill> Yearly where offered</label></div></div>' +
        '<div class="as-field"><span class="as-flabel">Compare over</span><div class="as-years" role="group" aria-label="Years to compare">' + [1, 3, 5].map(function (y) { return '<button type="button" class="as-chipbtn" data-years="' + y + '">' + yrs(y) + '</button>'; }).join('') + '</div></div></div>';
    }
    $$('[data-cbill]', el).forEach(function (i) { i.checked = i.value === A.billing; });
    $$('[data-years]', el).forEach(function (b) { b.setAttribute('aria-pressed', String(+b.getAttribute('data-years') === A.years)); });
    syncUnits();
    var list = R.results.slice().sort(function (x, y) { return x.name < y.name ? -1 : 1; });
    var maxT = 0, maxM = 0; list.forEach(function (e) { if (e.total) maxT = Math.max(maxT, e.total); if (e.perMonth) maxM = Math.max(maxM, e.perMonth); });
    var focusId = document.activeElement && el.contains(document.activeElement) ? document.activeElement.id : null;
    var h = '<div class="as-calc-cards">' + list.map(function (ev) {
      var p = ev.product, parts = ev.upfrontParts.map(function (x) { return '<li><span>' + esc(x.label) + ' (one-time)</span><b>' + money(x.amount) + '</b></li>'; }).join('') +
        ev.parts.map(function (x) { return '<li><span>' + esc(x.label) + (ev.billedAs === 'annual' ? ' (per year)' : ' (per month)') + '</span><b>' + money(x.amount) + '</b></li>'; }).join('') +
        ev.addons.map(function (x) { return '<li><span>' + esc(x.name) + '</span><b>' + (x.monthly == null ? 'Quote' : money(x.monthly) + '/mo') + '</b></li>'; }).join('');
      var over = A.monthlyBudget && ev.perMonth != null && ev.perMonth > A.monthlyBudget;
      return '<section class="as-ccard" aria-labelledby="fit-cc-' + p.id + '"><h4 id="fit-cc-' + p.id + '">' + esc(p.name) + '</h4>' +
        '<div class="as-field"><label for="fit-plan-' + p.id + '">Plan</label><select id="fit-plan-' + p.id + '" data-planover="' + p.id + '"><option value="">Pick for me (cheapest that meets my essentials)</option>' +
        p.plans.map(function (pl) { return '<option value="' + pl.id + '"' + (A.planOverride[p.id] === pl.id ? ' selected' : '') + '>' + esc(pl.name) + '</option>'; }).join('') + '</select></div>' +
        '<p class="as-cbig">' + costLine(ev) + '</p><p class="as-small">' + esc(ev.plan.name) + ' · ' + esc(COST_LABEL[ev.costStatus] || '') + (ev.status === 'unsuitable' ? ' · <b>does not meet your essentials on this plan</b>' : '') + '</p>' +
        (parts ? '<ul class="as-break">' + parts + '</ul>' : '') +
        '<dl class="as-kv"><div><dt>One-time</dt><dd>' + (ev.upfront == null ? '—' : money(ev.upfront)) + '</dd></div><div><dt>Ongoing per month</dt><dd>' + money(ev.monthly, 'Quote needed') + '</dd></div>' +
        '<div><dt>Average per month</dt><dd>' + money(ev.perMonth, '—') + '</dd></div>' + (ev.trialDays ? '<div><dt>Free trial</dt><dd>' + ev.trialDays + ' days</dd></div>' : '') +
        (A.monthlyBudget ? '<div><dt>Budget</dt><dd class="' + (ev.perMonth == null ? '' : over ? 'as-bad' : 'as-good') + '">' + (ev.perMonth == null ? 'Unknown until quoted' : over ? 'Over by ' + money(ev.perMonth - A.monthlyBudget) + '/mo' : 'Within budget') + '</dd></div>' : '') + '</dl>' +
        '<div class="as-field"><label for="fit-q-' + p.id + '">Your quote (monthly, optional)</label><div class="as-inwrap as-money"><input id="fit-q-' + p.id + '" type="number" min="0" step="0.01" inputmode="decimal" data-quote="' + p.id + '" value="' + esc(A.manualQuotes[p.id] != null ? A.manualQuotes[p.id] : '') + '"></div></div></section>';
    }).join('') + '</div>' +
      '<div class="as-charts"><figure><figcaption>Total cost over ' + yrs(A.years) + '</figcaption>' + list.map(function (e) { return bar(e.total, maxT, e.name, e.status === 'unsuitable'); }).join('') + '</figure>' +
      '<figure><figcaption>Average cost per month</figcaption>' + list.map(function (e) { return bar(e.perMonth, Math.max(maxM, A.monthlyBudget || 0), e.name, e.status === 'unsuitable'); }).join('') + (A.monthlyBudget ? '<p class="as-small">Your monthly budget: ' + money(A.monthlyBudget) + '</p>' : '') + '</figure></div>' +
      '<p class="as-small">' + esc(cfg.costNote || 'These products do not offer the same features. A lower price can mean fewer capabilities — compare against your essentials. Faded bars do not meet your essentials. Taxes and card fees are not included.') + '</p>';
    $('[data-cout]', el).innerHTML = h;
    if (focusId) { var f = document.getElementById(focusId); if (f) f.focus(); }
  }

  /* ---------- weights ---------- */
  function renderWeights() {
    var el = slot('weights'); if (!el) return;
    var w = R.weights;
    if (!el.firstChild) el.innerHTML = '<div data-wctl></div><div data-wout></div>';
    var ctl = $('[data-wctl]', el);
    if (!ctl.contains(document.activeElement)) ctl.innerHTML = '<div class="as-wgrid">' + cfg.categories.map(function (c) {
        return '<div class="as-field as-range"><label for="fit-w-' + c.id + '">' + esc(c.label) + ' <b data-wval="' + c.id + '">' + w[c.id] + '%</b></label><input type="range" min="0" max="60" step="1" id="fit-w-' + c.id + '" data-weight="' + c.id + '" value="' + w[c.id] + '"></div>'; }).join('') +
      '</div><p class="as-small">Weights always total 100%. <button type="button" class="as-linkbtn" data-wreset>Reset to defaults and my priorities</button></p>';
    else cfg.categories.forEach(function (c) { var b = $('[data-wval="' + c.id + '"]', ctl); if (b) b.textContent = w[c.id] + '%'; });
    $('[data-wout]', el).innerHTML = '<div class="as-tablewrap" role="region" aria-label="Weighted evaluation" tabindex="0"><table class="as-table as-wtable"><caption>Category ratings (0–5) for your requirements</caption><thead><tr><th scope="col">Category</th><th scope="col">Weight</th>' +
      R.results.map(function (ev) { return '<th scope="col">' + esc(ev.name) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      cfg.categories.map(function (c) {
        return '<tr><th scope="row">' + esc(c.label) + '</th><td>' + w[c.id] + '%</td>' + R.results.map(function (ev) {
          var r = ev.scoreRows.filter(function (x) { return x.id === c.id; })[0];
          return '<td title="' + esc(r.note) + '">' + (r.rating != null ? '<b>' + r.rating + '</b>' : r.na ? '<span class="as-muted">n/a</span>' : '<span class="as-muted">Not evaluated</span>') + (r.note ? '<span class="as-cellnote">' + esc(r.note) + '</span>' : '') + '</td>'; }).join('') + '</tr>';
      }).join('') +
      '<tr class="as-total-row"><th scope="row">Business fit score</th><td>100%</td>' + R.results.map(function (ev) { return '<td><b>' + (ev.score != null ? ev.score + '/100' : '—') + '</b></td>'; }).join('') + '</tr>' +
      '<tr><th scope="row">Evaluation coverage</th><td></td>' + R.results.map(function (ev) { return '<td>' + ev.coverage + '%</td>'; }).join('') + '</tr></tbody></table></div>' +
      '<p class="as-small">Weighted category score = rating ÷ 5 × weight. The total uses only categories we could evaluate, and is shown only when coverage is at least 50%. Ratings measure how well each product matches <em>your</em> requirements from documented capabilities — not quality or support, which need hands-on testing.</p>';
  }

  /* ---------- profiles, sources, remember ---------- */
  function renderStatic() {
    var el = slot('profiles');
    if (el) el.innerHTML = cfg.products.slice().sort(function (x, y) { return x.name < y.name ? -1 : 1; }).map(function (p) {
      var ids = {}; Object.keys(p.caps).forEach(function (c) { ids[p.caps[c].src] = 1; }); p.plans.forEach(function (pl) { if (pl.src) ids[pl.src] = 1; });
      return '<details class="as-profile" id="fit-profile-' + p.id + '"><summary><span>' + esc(p.name) + '</span><em>' + esc(p.vendor) + '</em></summary><div class="as-profbody"><p>' + esc(p.description) + '</p><dl class="as-kv">' +
        '<div><dt>Best suited to</dt><dd>' + esc(p.target) + '</dd></div><div><dt>Ownership</dt><dd>' + esc(p.ownership) + '</dd></div><div><dt>How we evaluated it</dt><dd>' + esc(p.testing) + '</dd></div>' +
        '<div><dt>Pricing</dt><dd>' + esc((p.profile || {}).pricingStructure) + '</dd></div><div><dt>Plans</dt><dd>' + p.plans.map(function (pl) { return esc(pl.name) + ' — ' + esc(COST_LABEL[pl.priceStatus || 'verified']); }).join('; ') + '</dd></div>' +
        '<div><dt>Support</dt><dd>' + esc((p.profile || {}).support) + '</dd></div></dl>' +
        ((p.limitations || []).length ? '<h5>Known limitations</h5><ul>' + p.limitations.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') +
        ((p.planned || []).length ? '<h5>Planned (not counted as available)</h5><ul>' + p.planned.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') +
        '<h5>Sources</h5><ul class="as-srcs">' + Object.keys(ids).map(function (id) { var s = cfg.sources[id]; return '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title) + '</a> — ' + esc(s.type) + ', checked ' + esc(s.reviewed) + '</li>'; }).join('') + '</ul>' +
        '<p><a href="' + esc(p.website) + '" target="_blank" rel="noopener">Visit ' + esc(p.name) + '</a></p></div></details>';
    }).join('');
    var s = slot('sources');
    if (s) s.innerHTML = '<div class="as-tablewrap" role="region" aria-label="Sources" tabindex="0"><table class="as-table"><thead><tr><th scope="col">Source</th><th scope="col">Type</th><th scope="col">Checked</th></tr></thead><tbody>' +
      Object.keys(cfg.sources).map(function (id) { var x = cfg.sources[id]; return '<tr><td><a href="' + esc(x.url) + '" target="_blank" rel="noopener">' + esc(x.title) + '</a></td><td>' + esc(x.type) + '</td><td>' + esc(x.reviewed) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    var rem = slot('remember');
    if (rem) {
      rem.innerHTML = '<label class="as-switch"><input type="checkbox" data-remember' + (UI.remember ? ' checked' : '') + '> Remember my answers on this device</label> <span class="as-small">Saved only in this browser. Nothing is sent to us. Untick to erase.</span>';
      rem.addEventListener('change', function (e) { UI.remember = e.target.checked; storageSet(STORE_KEY + cfg.id, UI.remember ? JSON.stringify(A) : null); announce(UI.remember ? 'Your answers will be remembered on this device.' : 'Saved answers erased from this device.'); });
    }
  }

  /* ---------- summary and report ---------- */
  function unitsText() { return (cfg.units || []).map(function (u) { var v = A.units[u.id]; return u.money ? money(v) + ' ' + u.many : v + ' ' + (v === 1 ? u.one : u.many); }).join(', '); }
  function renderSummary() {
    var el = slot('summary'); if (!el) return;
    el.innerHTML = '<dl class="as-kv as-sumkv"><div><dt>Your size</dt><dd>' + esc(unitsText()) + '</dd></div>' +
      '<div><dt>Essential requirements</dt><dd>' + (R.essentials.length ? capList(R.essentials) : 'None marked yet') + '</dd></div>' +
      '<div><dt>Best verified fit</dt><dd>' + (R.best ? esc(R.best.name) + ' — ' + esc(R.best.plan.name) + ', ' + money(R.best.total, 'quote needed') + ' over ' + yrs(A.years) : R.essentials.length ? 'No single product meets every essential with verified evidence' : '—') + '</dd></div></dl>' +
      '<div class="as-actions"><button type="button" class="as-btn" data-print>Print or save as PDF</button><button type="button" class="as-btn as-btn-ghost" data-download>Download report (HTML file)</button></div>' +
      '<p class="as-small">The report is made in your browser and contains only the answers you gave here.</p>';
  }
  function reportHtml(standalone) {
    var today = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }), aa = R.answers;
    var ess = R.essentials, pref = Object.keys(aa.caps).filter(function (k) { return aa.caps[k] === 'P'; });
    var tbl = function (head, rows) { return '<table><thead><tr>' + head.map(function (x) { return '<th>' + x + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table>'; };
    var outstanding = [];
    R.results.forEach(function (ev) {
      ev.unverified.forEach(function (c) { outstanding.push(ev.name + ': ' + capById[c].label + ' — not verified'); });
      ev.confirms.forEach(function (c) { outstanding.push(ev.name + ': ' + c.text); });
      if (ev.total == null) outstanding.push(ev.name + ': price needs a quote');
    });
    var used = {}; R.results.forEach(function (ev) { ess.concat(pref).forEach(function (c) { used[ev.product.caps[c].src] = 1; }); if (ev.plan.src) used[ev.plan.src] = 1; });
    var answered = [];
    cfg.steps.forEach(function (s) { s.fields.forEach(function (f) {
      if (f.type === 'select' || f.type === 'radio') { var o = f.options.filter(function (x) { return x[0] === A[f.id]; })[0]; if (o && o[0]) answered.push(esc(f.label) + ': ' + esc(o[1])); }
      if (f.type === 'chips' && (A[f.id] || []).length) answered.push(esc(f.label) + ': ' + esc(A[f.id].map(function (v) { var o = f.options.filter(function (x) { return x[0] === v; })[0]; return o ? o[1] : v; }).join(', ')));
      if (f.type === 'problems' && A.problems.length) answered.push(esc(f.label) + ': ' + esc(A.problems.map(function (v) { var o = cfg.problems.filter(function (x) { return x.id === v; })[0]; return o ? o.label : v; }).join(', ')));
    }); });
    var h = '<div class="rp"><header class="rp-head"><p class="rp-brand">ACROSS THE TABLE</p><p class="rp-sub">BUSINESS CONSULTING</p><h1>' + esc(cfg.reportTitle) + '</h1><p>Prepared ' + esc(today) + ' · Product information last reviewed ' + esc(longDate(cfg.lastReviewed)) + '</p></header>' +
      '<h2>1. Your business</h2><p>' + esc(unitsText()) + (A.monthlyBudget ? ' · Monthly budget ' + money(A.monthlyBudget) : '') + '</p>' + (answered.length ? '<p>' + answered.join(' · ') + '</p>' : '') +
      '<h2>2. Essential requirements</h2><p>' + (ess.length ? capList(ess) : 'None marked') + '</p><h2>3. Preferred requirements</h2><p>' + (pref.length ? capList(pref) : 'None marked') + '</p>' +
      '<h2>4. Comparison</h2>' + tbl(['Capability', 'Need'].concat(R.results.map(function (e) { return esc(e.name); })), ess.concat(pref).map(function (c) {
        return '<tr><td>' + esc(capById[c].label) + '</td><td>' + (aa.caps[c] === 'E' ? 'Essential' : 'Preferred') + '</td>' + R.results.map(function (e) { return '<td>' + esc(cfg.statuses[cell(e.product, c, e.plan).st].short) + '</td>'; }).join('') + '</tr>'; })) +
      '<h2>5. Recommendation</h2><p><b>' + (R.best ? 'Best verified fit: ' + esc(R.best.name) + ' (' + esc(R.best.plan.name) + ')' : ess.length ? 'No single product meets every essential requirement with verified evidence.' : 'No essential requirements marked, so no recommendation was made.') + '</b>' + (R.lowestCost ? ' Lowest estimated cost among suitable options: ' + esc(R.lowestCost.name) + '.' : '') + '</p>' +
      R.notices.map(function (n) { return '<p class="rp-note">' + esc(n.text) + '</p>'; }).join('') +
      R.results.map(function (e) { return '<p><b>' + esc(e.name) + ' — ' + esc(STATUS_LABEL[e.status]) + '.</b> ' + esc(why(e)) + '</p>'; }).join('') +
      '<h2>6. Cost over ' + yrs(A.years) + '</h2>' + tbl(['Product', 'Plan', 'One-time', 'Per month', 'Total', 'Price status'], R.results.map(function (e) {
        return '<tr><td>' + esc(e.name) + '</td><td>' + esc(e.plan.name) + '</td><td>' + (e.upfront == null ? '—' : money(e.upfront)) + '</td><td>' + money(e.monthly) + '</td><td>' + money(e.total) + '</td><td>' + esc(COST_LABEL[e.costStatus] || '') + '</td></tr>'; })) +
      '<h2>7. Still to confirm</h2>' + (outstanding.length ? '<ul>' + outstanding.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '<p>Nothing for the requirements you marked.</p>') +
      '<h2>8. Sources</h2><ul>' + Object.keys(used).map(function (id) { var s = cfg.sources[id]; return s ? '<li>' + esc(s.title) + ' — ' + esc(s.url) + ' (checked ' + esc(s.reviewed) + ')</li>' : ''; }).join('') + '</ul>' +
      '<h2>9. Ownership disclosure</h2><p>' + esc(cfg.ownership.report) + '</p>' +
      '<footer class="rp-foot">© ' + new Date().getFullYear() + ' Across the Table Business Consulting, a trade name of Bold and Beautiful Beauties. Educational information only — not legal, tax, accounting or financial advice. Prices and features change; confirm with each provider before you buy.<br>101 N First Ave, Suite 2325-1495, Phoenix, AZ 85003 · info@acrossthetable.biz · 480-582-4716 · acrossthetable.biz</footer></div>';
    if (!standalone) return h;
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(cfg.reportTitle) + ' — Across the Table</title><style>' + REPORT_CSS + '</style></head><body>' + h + '</body></html>';
  }
  var REPORT_CSS = 'body{margin:0;background:#fff;color:#24282F;font:15px/1.5 Georgia,serif}.rp{max-width:900px;margin:0 auto;padding:32px 28px}.rp-head{border-bottom:3px solid #E0A03A;margin-bottom:18px;padding-bottom:12px}.rp-brand{font:700 13px/1 Arial,sans-serif;letter-spacing:.2em;color:#083A66;margin:0}.rp-sub{font:600 10px/1 Arial,sans-serif;letter-spacing:.3em;color:#137B8A;margin:6px 0 14px}.rp h1{font:700 26px/1.2 Arial,sans-serif;color:#083A66;margin:0 0 6px}.rp h2{font:700 16px/1.3 Arial,sans-serif;color:#083A66;margin:20px 0 6px;border-bottom:1px solid #D9DEE5;padding-bottom:3px}.rp table{border-collapse:collapse;width:100%;font:12.5px/1.35 Arial,sans-serif;margin:6px 0}.rp th,.rp td{border:1px solid #D9DEE5;padding:5px 7px;text-align:left;vertical-align:top}.rp th{background:#F5F7FA;color:#083A66}.rp-note{font-size:13px;color:#5A6472}.rp-foot{margin-top:28px;border-top:1px solid #D9DEE5;padding-top:10px;font:11.5px/1.5 Arial,sans-serif;color:#5A6472}@media print{.rp{padding:0}.rp h2{break-after:avoid}.rp tr{break-inside:avoid}}';

  /* ---------- wiring ---------- */
  function wire() {
    var q = slot('questionnaire');
    if (q) {
      q.addEventListener('click', function (e) {
        var g = e.target.closest('[data-goto]'), nx = e.target.closest('[data-next]'), pv = e.target.closest('[data-prev]');
        if (g || nx || pv) { UI.step = g ? +g.getAttribute('data-goto') : UI.step + (nx ? 1 : -1); renderQuestionnaire(); var hh = $('#fit-step-h'); if (hh) hh.focus(); }
      });
      q.addEventListener('change', onInput);
      q.addEventListener('input', function (e) { if (e.target.matches('input[type=number]')) onInput(e); });
    }
    var m = slot('matrix');
    if (m) {
      m.addEventListener('change', function (e) {
        var t = e.target, M = UI.matrix;
        if (t.hasAttribute('data-mprod')) { var id = t.getAttribute('data-mprod'); M.products = cfg.products.map(function (p) { return p.id; }).filter(function (x) { return x === id ? t.checked : M.products.indexOf(x) >= 0; }); }
        if (t.hasAttribute('data-monly')) M.onlyMine = t.checked;
        renderMatrix();
      });
      m.addEventListener('click', function (e) { var b = e.target.closest('[data-mexp]'); if (!b) return; var id = b.getAttribute('data-mexp'); UI.matrix.open[id] = !UI.matrix.open[id]; renderMatrix(); var nb = $('[data-mexp="' + id + '"]'); if (nb) nb.focus(); });
    }
    var c = slot('calculator');
    if (c) {
      var h = function (e) {
        var t = e.target;
        if (t.hasAttribute('data-cunit')) { var u = unitById[t.getAttribute('data-cunit')]; A.units[u.id] = Math.max(u.min || 0, Math.round(parseFloat(t.value) || 0)); syncUnits(t); refresh(); return; }
        if (e.type !== 'change') return;
        if (t.hasAttribute('data-cbill')) A.billing = t.value;
        else if (t.hasAttribute('data-planover')) { var p = t.getAttribute('data-planover'); if (t.value) A.planOverride[p] = t.value; else delete A.planOverride[p]; }
        else if (t.hasAttribute('data-quote')) { var qq = t.getAttribute('data-quote'); if (t.value === '') delete A.manualQuotes[qq]; else A.manualQuotes[qq] = Math.max(0, parseFloat(t.value) || 0); }
        else return;
        refresh();
      };
      c.addEventListener('input', h); c.addEventListener('change', h);
      c.addEventListener('click', function (e) { var b = e.target.closest('[data-years]'); if (b) { A.years = +b.getAttribute('data-years'); refresh(); } });
    }
    var w = slot('weights');
    if (w) {
      w.addEventListener('input', function (e) {
        var t = e.target; if (!t.hasAttribute('data-weight')) return;
        var id = t.getAttribute('data-weight'), v = Math.max(0, Math.min(100, +t.value)), cur = Object.assign({}, R.weights);
        var others = Object.keys(cur).filter(function (k) { return k !== id; }), rest = others.reduce(function (s, k) { return s + cur[k]; }, 0), nw = {}; nw[id] = v;
        others.forEach(function (k) { nw[k] = rest ? cur[k] / rest * (100 - v) : (100 - v) / others.length; });
        A.weights = nw; refresh();
      });
      w.addEventListener('click', function (e) { if (e.target.closest('[data-wreset]')) { A.weights = null; w.innerHTML = ''; refresh(); } });
    }
    var s = slot('summary');
    if (s) s.addEventListener('click', function (e) {
      if (e.target.closest('[data-print]')) {
        $('#as-report').innerHTML = reportHtml(false); document.documentElement.classList.add('as-printing');
        var done = function () { document.documentElement.classList.remove('as-printing'); window.removeEventListener('afterprint', done); };
        window.addEventListener('afterprint', done); window.print(); setTimeout(done, 1500);
      }
      if (e.target.closest('[data-download]')) {
        var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([reportHtml(true)], { type: 'text/html' }));
        a.download = 'across-the-table-' + cfg.id + '-assessment-' + new Date().toISOString().slice(0, 10) + '.html';
        document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
      }
    });
    document.addEventListener('click', function (e) {
      var a = e.target.closest('[data-openprofile]'); if (!a) return;
      var d = $('#fit-profile-' + a.getAttribute('data-openprofile')); if (d) { d.open = true; var host = d.closest('details.as-panel'); if (host) host.open = true; }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  window.ATTFitUI = { get answers() { return A; }, get result() { return R; }, refresh: refresh };
})();
