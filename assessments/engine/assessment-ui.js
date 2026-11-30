/* ============================================================
   Across the Table — Assessment Engine: PAGE INTERFACE
   /assessments/engine/assessment-ui.js

   Draws every interactive part of an assessment page from its
   config.json, using the calculations in assessment-core.js.
   A page opts in with:
     <div data-as-root data-config="config.json" data-states="state-links.json"></div>
   and placeholders such as <div data-as="questionnaire"></div>.
   Nothing is sent anywhere: all calculations run in the browser.
   Answers are kept only if the visitor ticks "Remember my answers".
   ============================================================ */
(function () {
  'use strict';
  var C = window.ATTCore;
  var STORE_KEY = 'att-assessment-';

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n, opts) {
    if (n == null || !isFinite(n)) return (opts && opts.unknown) || 'Quote needed';
    var cents = Math.round(n) !== Math.round(n * 100) / 100;
    return (n < 0 ? '−$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
  }
  function $(sel, el) { return (el || document).querySelector(sel); }
  function $$(sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); }
  function slot(name) { return $('[data-as="' + name + '"]'); }
  var COST_LABEL = { verified: 'Verified price', listed: 'Listed, not yet confirmed', starting: 'Published starting price', third_party: 'Independent listing — confirm with vendor', quote: 'Quote required', manual: 'Your quote' };
  var STATUS_LABEL = { fit: 'Meets all essentials', verify: 'Needs verification', unsuitable: 'Not suitable as a standalone solution' };
  function storageGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function storageSet(k, v) { try { if (v == null) window.localStorage.removeItem(k); else window.localStorage.setItem(k, v); } catch (e) { /* storage unavailable */ } }

  var cfg, states, A, UI, R, capById, prodById, catById;

  function defaultAnswers() {
    return { ft: 0, pt: 0, seasonal: 0, contractors: 0, remote: 0, locations: 1, states: [], growthPct: 0, plannedLocations: 0,
      current: [], hasPayroll: '', problems: [], caps: {}, priorities: [], admins: 1, billing: 'monthly', promos: false,
      manualQuotes: {}, planOverride: {}, extraAddons: {},
      oneTime: { implementation: 0, training: 0, migration: 0, integration: 0, termination: 0 },
      recurring: { maintenance: 0, support: 0, otherSoftware: 0 },
      hoursAfter: 0, roi: { errorSavings: 0, departuresAvoided: 0, replacementCost: 0, addedRevenue: 0, product: '' },
      readiness: {}, weights: null };
  }

  /* ============================================================ boot */
  function boot() {
    var root = $('[data-as-root]');
    if (!root || !C) return;
    var cfgUrl = root.getAttribute('data-config'), stUrl = root.getAttribute('data-states');
    Promise.all([fetch(cfgUrl).then(function (r) { return r.json(); }),
      stUrl ? fetch(stUrl).then(function (r) { return r.json(); }).catch(function () { return null; }) : Promise.resolve(null)])
      .then(function (x) {
        var c0 = C.applyReleases(x[0], x[0].liveReleases);
        var pf = c0.pricingFile;
        if (!pf) return start(c0, x[1]);
        return fetch(pf).then(function (r) { return r.json(); })
          .then(function (file) { start(C.applyPricing(c0, file), x[1]); })
          .catch(function () { start(c0, x[1]); });
      })
      .catch(function () {
        root.innerHTML = '<p class="as-error">The assessment could not load. Please refresh the page. If it keeps happening, email info@acrossthetable.biz.</p>';
      });
  }

  function start(config, stateLinks) {
    cfg = config; states = stateLinks;
    capById = {}; cfg.capabilities.forEach(function (c) { capById[c.id] = c; });
    prodById = {}; cfg.products.forEach(function (p) { prodById[p.id] = p; });
    catById = {}; cfg.categories.forEach(function (c) { catById[c.id] = c; });
    A = defaultAnswers();
    var remembered = storageGet(STORE_KEY + cfg.id);
    UI = { step: 0, remember: !!remembered, matrix: { products: cfg.products.map(function (p) { return p.id; }), onlyMine: false, diffOnly: false, open: {} },
      tcoYears: 3 };
    if (remembered) { try { A = Object.assign(defaultAnswers(), JSON.parse(remembered)); } catch (e) { /* ignore */ } }
    $$('[data-as-reviewed]').forEach(function (el) { el.textContent = longDate(cfg.lastReviewed); });
    staleCheck();
    renderLifecycle();
    renderExamples();
    renderQuestionnaire();
    renderStatic();
    wireAll();
    refresh();
    document.documentElement.classList.add('as-ready');
  }

  function longDate(iso) {
    var d = new Date(iso + 'T12:00:00');
    return isNaN(d) ? iso : d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  }
  function staleCheck() {
    var el = slot('stale'); if (!el) return;
    var age = (Date.now() - new Date(cfg.lastReviewed + 'T12:00:00')) / 864e5;
    if (age > (cfg.reviewEveryDays || 90)) {
      el.hidden = false;
      el.innerHTML = '<strong>Heads up:</strong> product information was last reviewed on ' + esc(longDate(cfg.lastReviewed)) + ', more than ' + (cfg.reviewEveryDays || 90) + ' days ago. Prices and features may have changed — confirm with each vendor.';
    }
  }

  /* ============================================================ lifecycle */
  function renderLifecycle() {
    var el = slot('lifecycle'); if (!el || !cfg.lifecycle) return;
    el.innerHTML = '<ol class="as-life">' + cfg.lifecycle.map(function (s, i) {
      return '<li><button type="button" class="as-life-btn" aria-expanded="false" aria-controls="as-life-' + s.id + '" data-life="' + s.id + '"><span class="as-life-n">' + (i + 1) + '</span>' + esc(s.label) + '</button>' +
        '<div class="as-life-body" id="as-life-' + s.id + '" hidden><p>' + esc(s.text) + '</p><p class="as-life-touch"><strong>Affects:</strong> ' + esc(s.touches) + '</p></div></li>';
    }).join('') + '</ol>';
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-life]'); if (!b) return;
      var open = b.getAttribute('aria-expanded') === 'true';
      b.setAttribute('aria-expanded', String(!open));
      $('#as-life-' + b.getAttribute('data-life')).hidden = open;
    });
  }

  /* ============================================================ examples */
  function renderExamples() {
    var el = slot('examples'); if (!el || !cfg.examples) return;
    el.innerHTML = '<span class="as-ex-label">Try an example:</span> ' + cfg.examples.map(function (x) {
      return '<button type="button" class="as-chipbtn" data-example="' + x.id + '">' + esc(x.label) + '</button>';
    }).join(' ') + ' <button type="button" class="as-linkbtn" data-reset>Start over</button>';
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-example]');
      if (b) {
        var ex = cfg.examples.filter(function (x) { return x.id === b.getAttribute('data-example'); })[0];
        A = Object.assign(defaultAnswers(), JSON.parse(JSON.stringify(ex.answers)));
        UI.step = 0; renderQuestionnaire(); refresh(); announce('Example loaded: ' + ex.label + '. Results updated.');
        return;
      }
      if (e.target.closest('[data-reset]')) { A = defaultAnswers(); UI.step = 0; renderQuestionnaire(); refresh(); announce('Answers cleared.'); }
    });
  }

  /* ============================================================ questionnaire */
  function fieldHtml(f) {
    var v = A[f.id], id = 'as-f-' + f.id, help = f.help ? '<span class="as-help" id="' + id + '-h">' + esc(f.help) + '</span>' : '';
    var desc = f.help ? ' aria-describedby="' + id + '-h"' : '';
    if (f.type === 'number' || f.type === 'money') {
      return '<div class="as-field"><label for="' + id + '">' + esc(f.label) + '</label>' + help +
        '<div class="as-inwrap' + (f.type === 'money' ? ' as-money' : '') + '"><input id="' + id + '" type="number" inputmode="decimal" data-field="' + f.id + '"' +
        (f.min != null ? ' min="' + f.min + '"' : ' min="0"') + (f.max != null ? ' max="' + f.max + '"' : '') + ' step="' + (f.type === 'money' ? '0.01' : '1') + '" value="' + esc(v || v === 0 ? v : '') + '"' + desc + '></div></div>';
    }
    if (f.type === 'select') {
      return '<div class="as-field"><label for="' + id + '">' + esc(f.label) + '</label>' + help + '<select id="' + id + '" data-field="' + f.id + '"' + desc + '>' +
        f.options.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (v === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></div>';
    }
    if (f.type === 'radio') {
      return '<fieldset class="as-field as-fs"><legend>' + esc(f.label) + '</legend>' + help + '<div class="as-radios">' +
        f.options.map(function (o) { return '<label class="as-radio"><input type="radio" name="' + id + '" data-field="' + f.id + '" value="' + esc(o[0]) + '"' + (v === o[0] ? ' checked' : '') + '> ' + esc(o[1]) + '</label>'; }).join('') + '</div></fieldset>';
    }
    if (f.type === 'chips' || f.type === 'problems' || f.type === 'priorities') {
      var opts = f.type === 'problems' ? cfg.problems.map(function (p) { return [p.id, p.label]; }) : f.type === 'priorities' ? cfg.priorities.map(function (p) { return [p.id, p.label]; }) : f.options;
      var list = A[f.id] || [];
      return '<fieldset class="as-field as-fs as-wide"><legend>' + esc(f.label) + (f.max ? ' <span class="as-muted">(up to ' + f.max + ')</span>' : '') + '</legend>' + help + '<div class="as-chips">' +
        opts.map(function (o) { return '<label class="as-chip"><input type="checkbox" data-list="' + f.id + '" value="' + esc(o[0]) + '"' + (list.indexOf(o[0]) >= 0 ? ' checked' : '') + (f.max ? ' data-max="' + f.max + '"' : '') + '><span>' + esc(o[1]) + '</span></label>'; }).join('') + '</div></fieldset>';
    }
    if (f.type === 'states') {
      var codes = states ? Object.keys(states.states).sort(function (x, y) { return states.states[x].name < states.states[y].name ? -1 : 1; }) : [];
      return '<fieldset class="as-field as-fs as-wide"><legend>' + esc(f.label) + '</legend>' + help +
        '<div class="as-states-pick"><label class="as-sr" for="' + id + '">Add a state</label><select id="' + id + '" data-addstate><option value="">Add a state…</option>' +
        codes.map(function (c) { return '<option value="' + c + '">' + esc(states.states[c].name) + '</option>'; }).join('') + '</select>' +
        '<div class="as-states-list" data-stateslist>' + statesChips() + '</div></div></fieldset>';
    }
    if (f.type === 'capabilities') return capsMatrixHtml();
    return '';
  }
  function statesChips() {
    if (!A.states.length) return '<span class="as-muted">No states added yet.</span>';
    return A.states.map(function (c) {
      var n = states && states.states[c] ? states.states[c].name : c;
      return '<button type="button" class="as-tag" data-rmstate="' + c + '" aria-label="Remove ' + esc(n) + '">' + esc(n) + ' <span aria-hidden="true">×</span></button>';
    }).join(' ');
  }
  function suggestedCaps() {
    var s = {};
    (A.problems || []).forEach(function (pid) { (cfg.problems.filter(function (p) { return p.id === pid; })[0] || { caps: [] }).caps.forEach(function (c) { s[c] = 1; }); });
    return s;
  }
  function capsMatrixHtml() {
    var sug = suggestedCaps();
    var groups = cfg.categories.filter(function (c) { return !c.type; });
    return '<div class="as-caps as-wide">' + (A.hasPayroll === 'yes' ? '<p class="as-note">You have a payroll provider, so full-service payroll and tax filing start as "Not currently needed". Change them if you want to replace your provider.</p>' : '') +
      '<p class="as-note as-small">Admin tracking is not the same as legal compliance. A tool that reminds you of a deadline does not file for you or guarantee you are compliant.</p>' +
      groups.map(function (g) {
        var caps = cfg.capabilities.filter(function (c) { return c.cat === g.id; });
        return '<fieldset class="as-capgroup"><legend>' + esc(g.label) + '</legend>' + caps.map(function (c) {
          var v = A.caps[c.id] || 'N', nm = 'as-cap-' + c.id;
          return '<div class="as-caprow' + (sug[c.id] ? ' is-sug' : '') + '" role="radiogroup" aria-labelledby="' + nm + '-l">' +
            '<div class="as-capname"><span id="' + nm + '-l">' + esc(c.label) + '</span>' + (sug[c.id] ? ' <span class="as-sugtag">Suggested from your problems</span>' : '') +
            '<span class="as-help">' + esc(c.help) + '</span></div><div class="as-capopts">' +
            [['E', 'Essential'], ['P', 'Preferred'], ['N', 'Not needed']].map(function (o) {
              return '<label class="as-seg"><input type="radio" name="' + nm + '" data-cap="' + c.id + '" value="' + o[0] + '"' + (v === o[0] ? ' checked' : '') + '><span>' + o[1] + '</span></label>';
            }).join('') + '</div></div>';
        }).join('') + '</fieldset>';
      }).join('') + '</div>';
  }

  function renderQuestionnaire() {
    var el = slot('questionnaire'); if (!el) return;
    var steps = cfg.steps, s = steps[UI.step];
    el.innerHTML =
      '<nav class="as-progress" aria-label="Assessment steps"><ol>' + steps.map(function (st, i) {
        return '<li><button type="button" data-goto="' + i + '"' + (i === UI.step ? ' aria-current="step"' : '') + ' class="' + (i < UI.step ? 'is-done' : '') + '"><span>' + (i + 1) + '</span> ' + esc(st.title) + '</button></li>';
      }).join('') + '</ol><div class="as-bar" aria-hidden="true"><i style="width:' + Math.round((UI.step + 1) / steps.length * 100) + '%"></i></div></nav>' +
      '<section class="as-step" aria-labelledby="as-step-h"><h3 id="as-step-h" tabindex="-1">Step ' + (UI.step + 1) + ' of ' + steps.length + ' — ' + esc(s.title) + '</h3>' +
      (s.intro ? '<p class="as-intro">' + esc(s.intro) + '</p>' : '') +
      (s.id === 'profile' ? '<p class="as-total" data-total></p>' : '') +
      '<div class="as-grid">' + s.fields.map(fieldHtml).join('') + '</div>' +
      '<div class="as-stepnav">' + (UI.step > 0 ? '<button type="button" class="as-btn as-btn-ghost" data-prev>Back</button>' : '<span></span>') +
      (UI.step < steps.length - 1 ? '<button type="button" class="as-btn" data-next>Next: ' + esc(steps[UI.step + 1].title) + '</button>' : '<a class="as-btn" href="#as-results">See my recommendations</a>') + '</div></section>';
    updateTotal();
  }
  function updateTotal() {
    var t = $('[data-total]'); if (!t) return;
    var n = (+A.ft || 0) + (+A.pt || 0) + (+A.seasonal || 0);
    t.textContent = 'Total employees: ' + n + (A.contractors ? ' · plus ' + A.contractors + ' contractor' + (A.contractors > 1 ? 's' : '') : '');
  }

  function wireQuestionnaire() {
    var el = slot('questionnaire'); if (!el) return;
    el.addEventListener('click', function (e) {
      var g = e.target.closest('[data-goto]'), nx = e.target.closest('[data-next]'), pv = e.target.closest('[data-prev]'), rm = e.target.closest('[data-rmstate]');
      if (g || nx || pv) {
        UI.step = g ? +g.getAttribute('data-goto') : UI.step + (nx ? 1 : -1);
        renderQuestionnaire(); var h = $('#as-step-h'); if (h) h.focus(); return;
      }
      if (rm) { A.states = A.states.filter(function (c) { return c !== rm.getAttribute('data-rmstate'); }); $('[data-stateslist]').innerHTML = statesChips(); refresh(); }
    });
    el.addEventListener('change', onFormInput);
    el.addEventListener('input', function (e) { if (e.target.matches('input[type=number]')) onFormInput(e); });
  }
  function onFormInput(e) {
    var t = e.target;
    if (t.hasAttribute('data-addstate')) {
      if (t.value && A.states.indexOf(t.value) < 0) A.states.push(t.value);
      t.value = ''; $('[data-stateslist]').innerHTML = statesChips(); refresh(); return;
    }
    if (t.hasAttribute('data-field')) {
      var f = t.getAttribute('data-field');
      if (t.type === 'number') { A[f] = t.value === '' ? 0 : parseFloat(t.value); if (!isFinite(A[f])) A[f] = 0; }
      else A[f] = t.value;
      if (f === 'hasPayroll' && t.value === 'yes') {
        ['payroll_full', 'payroll_tax'].forEach(function (c) { if (!A.caps[c] || A.caps[c] === 'E') A.caps[c] = 'N'; });
      }
      updateTotal(); refresh(); return;
    }
    if (t.hasAttribute('data-list')) {
      var k = t.getAttribute('data-list'), list = A[k] = A[k] || [], max = +t.getAttribute('data-max') || 0;
      if (t.checked) {
        if (max && list.length >= max) { t.checked = false; announce('You can pick up to ' + max + '. Unselect one first.'); return; }
        if (list.indexOf(t.value) < 0) list.push(t.value);
      } else A[k] = list.filter(function (x) { return x !== t.value; });
      if (k === 'problems') {
        // suggest matching capabilities: unset ones become Preferred; the visitor decides the rest
        var sug = suggestedCaps(); Object.keys(sug).forEach(function (c) { if (!A.caps[c]) A.caps[c] = 'P'; });
      }
      if (k === 'priorities') A.weights = null;
      refresh(); return;
    }
    if (t.hasAttribute('data-cap')) { A.caps[t.getAttribute('data-cap')] = t.value; refresh(); }
  }

  /* ============================================================ refresh */
  var pending = false;
  function refresh() {
    if (pending) return; pending = true;
    (window.requestAnimationFrame || setTimeout)(function () {
      pending = false;
      var aa = coreAnswers();
      R = C.assess(cfg, aa);
      renderRecommendation(); renderMatrix(); renderCalculator(); renderTco(); renderWeights(); renderRoi(); renderGrowth();
      renderReadiness(); renderCompliance(); renderSummary();
      if (UI.remember) storageSet(STORE_KEY + cfg.id, JSON.stringify(A));
    });
  }
  function coreAnswers() {
    var x = JSON.parse(JSON.stringify(A));
    Object.keys(x.caps).forEach(function (k) { if (x.caps[k] === 'N') delete x.caps[k]; });
    return x;
  }
  function announce(msg) { var l = slot('live'); if (l) { l.textContent = ''; setTimeout(function () { l.textContent = msg; }, 30); } }

  /* ============================================================ recommendation */
  function capList(ids) { return ids.map(function (c) { return esc((capById[c] || { label: c }).label); }).join(', '); }
  function why(ev) {
    var parts = [];
    if (ev.status === 'fit') parts.push('Meets all ' + ev.essentials.length + ' of your essential requirements on the ' + ev.plan.name + ' plan' + (ev.addons.length ? ' with ' + ev.addons.map(function (a) { return a.name; }).join(' and ') : '') + '.');
    if (ev.status === 'verify') parts.push('Meets ' + ev.met.length + ' of ' + ev.essentials.length + ' essentials; ' + ev.unverified.length + ' could not be verified from available evidence.');
    if (ev.status === 'unsuitable') {
      if (ev.capacity) parts.push('No plan covers your size (largest limit found: ' + ev.capacity + ').');
      if (ev.failed.length) parts.push('Missing essential: ' + capList(ev.failed.map(function (f) { return f.cap; })) + '.');
    }
    if (ev.integrations.length) parts.push('Needs separate software for: ' + capList(ev.integrations.map(function (x) { return x.cap; })) + '.');
    if (ev.monthly != null) parts.push('Estimated ' + money(ev.monthly) + ' a month (' + COST_LABEL[ev.costStatus] + ').');
    else if (ev.costFloor != null) parts.push('Price starts at ' + money(ev.costFloor) + ' a month plus items that need a quote.');
    return parts.join(' ');
  }
  function costLine(ev) {
    if (ev.monthly != null) return '<b>' + money(ev.monthly) + '</b><span>/month</span>';
    if (ev.costFloor != null) return '<b>From ' + money(ev.costFloor) + '</b><span>/month + quote</span>';
    return '<b>Quote needed</b>';
  }
  function scaleNote(ev) {
    var p = ev.product, L = ev.plan.limits || {}, out = [];
    if (L.maxEmployees) out.push('This plan stops at ' + L.maxEmployees + ' employees.');
    if (L.maxLocations) out.push('This plan covers ' + L.maxLocations + ' location.');
    if (L.maxStates) out.push('This plan covers payroll in ' + L.maxStates + ' state.');
    out.push(p.profile.capacity);
    return out.join(' ');
  }
  function resultCard(ev, label) {
    var p = ev.product;
    var head = label ? '<p class="as-rlabel">' + esc(label) + '</p>' : '';
    var li = function (title, items, cls) { return items.length ? '<div class="as-rrow ' + (cls || '') + '"><span>' + title + '</span><p>' + items + '</p></div>' : ''; };
    return '<article class="as-rcard as-st-' + ev.status + '" aria-label="' + esc(p.name) + '">' + head +
      '<header><h4>' + esc(p.name) + '</h4><span class="as-rstat">' + esc(STATUS_LABEL[ev.status]) + '</span></header>' +
      '<div class="as-rcost">' + costLine(ev) + '<em>' + esc(ev.plan.name) + ' plan · ' + esc(COST_LABEL[ev.costStatus]) + '</em></div>' +
      '<p class="as-why">' + esc(why(ev)) + '</p>' +
      (ev.essentials.length ? '<p class="as-meter"><span>Essentials met</span><b>' + ev.met.length + ' / ' + ev.essentials.length + '</b></p>' : '') +
      li('Not met', capList(ev.failed.map(function (f) { return f.cap; })), 'is-bad') +
      li('Not verified', capList(ev.unverified), 'is-unv') +
      li('Integrations needed', ev.integrations.map(function (x) { var ad = x.addon && p.addons[x.addon]; return esc((capById[x.cap] || {}).label) + (ad ? ' — ' + esc(ad.name) : ''); }).join('; ')) +
      li('Add-ons included in cost', ev.addons.map(function (a) { return esc(a.name) + ' (' + (a.monthly == null ? 'quote' : money(a.monthly) + '/mo') + ')'; }).join('; ')) +
      li('Confirm before you buy', ev.confirms.map(function (c) { return esc(c.text); }).join(' ')) +
      '<div class="as-rrow"><span>Scalability</span><p>' + esc(scaleNote(ev)) + '</p></div>' +
      '<p class="as-rscore">' + (ev.score != null ? 'Business fit score <b>' + ev.score + '/100</b> · evaluation coverage ' + ev.coverage + '%' : 'Business fit score: not enough evidence (coverage ' + ev.coverage + '%)') + '</p>' +
      '<p class="as-rlinks"><a href="#as-profile-' + p.id + '" data-openprofile="' + p.id + '">Product profile</a> · <a href="' + esc(p.website) + '" target="_blank" rel="noopener">Official website</a></p>' +
      '</article>';
  }
  function renderRecommendation() {
    var el = slot('recommendation'); if (!el) return;
    var h = '';
    R.notices.forEach(function (n) { h += '<p class="as-notice">' + esc(n.text) + '</p>'; });
    if (R.essentials.length) {
      var summary = R.best ? '<strong>Best verified fit: ' + esc(R.best.name) + '.</strong> ' : '<strong>No single application meets every essential requirement with verified evidence.</strong> ';
      if (R.lowestCost && R.best && R.lowestCost.id !== R.best.id) summary += 'Lowest estimated cost among suitable options: ' + esc(R.lowestCost.name) + ' (' + money(R.lowestCost.monthly) + '/month). ';
      else if (R.lowestCost) summary += 'It is also the lowest estimated cost among suitable options. ';
      var unknownFits = R.results.filter(function (e) { return e.status === 'fit' && e.monthly == null; });
      if (unknownFits.length) summary += unknownFits.map(function (e) { return e.name; }).join(' and ') + (unknownFits.length === 1 ? ' also meets your essentials but needs a quote before it can be compared on price.' : ' also meet your essentials but need quotes before they can be compared on price.');
      h += '<div class="as-summary" role="status">' + summary + '</div>';
      if (R.combos.length) {
        h += '<div class="as-combos"><h4>Combinations that cover every essential</h4><ul>' + R.combos.map(function (c) {
          return '<li>' + c.products.map(function (p) { return '<b>' + esc(p.name) + '</b> (' + esc(p.plan) + ')'; }).join(' + ') + ' — ' + (c.monthly == null ? 'quote needed' : money(c.monthly) + '/month estimated') + '</li>';
        }).join('') + '</ul><p class="as-small">Two products means two logins and possibly re-entering data. Check how they connect before buying both. Items marked "Not verified" still need confirming with the vendor.</p></div>';
      }
    }
    h += '<div class="as-rgrid">' + R.results.map(function (ev, i) {
      var label = '';
      if (R.best && ev.id === R.best.id) label = 'Best verified fit';
      else if (R.lowestCost && ev.id === R.lowestCost.id) label = 'Lowest estimated cost among suitable options';
      else if (R.essentials.length && ev.status !== 'unsuitable') label = 'Alternative';
      return resultCard(ev, label);
    }).join('') + '</div>';
    el.innerHTML = h;
  }

  // status of one capability, judged against the plan picked for the visitor
  function cellStatus(p, capId, pl) {
    var e = p.caps[capId], st = e.s, extra = '';
    if (st === 'tier') {
      var need = p.plans.findIndex(function (x) { return x.id === e.plan; }), cur = p.plans.findIndex(function (x) { return x.id === pl.id; });
      if (cur >= need) st = 'inc';
      else if (e.lowerPlanAddon && p.addons[e.lowerPlanAddon] && (!p.addons[e.lowerPlanAddon].availableOn || p.addons[e.lowerPlanAddon].availableOn.indexOf(pl.id) >= 0)) st = 'addon';
      extra = (p.plans[need] || {}).name ? ' (' + p.plans[need].name + '+)' : '';
    }
    if (st === 'addon' || e.lowerPlanAddon) { var ad = p.addons[e.addon || e.lowerPlanAddon]; if (ad && st !== 'inc' && ad.quote) extra += ' · quote'; }
    return { st: st, extra: extra };
  }

  /* ============================================================ feature matrix */
  function renderMatrix() {
    var el = slot('matrix'); if (!el) return;
    var M = UI.matrix, sel = cfg.products.filter(function (p) { return M.products.indexOf(p.id) >= 0; });
    var mine = function (c) { return A.caps[c] === 'E' || A.caps[c] === 'P'; };
    var rows = cfg.capabilities.filter(function (c) {
      if (M.onlyMine && !mine(c.id)) return false;
      if (M.diffOnly && sel.length > 1) { var f = sel[0].caps[c.id].s; return sel.some(function (p) { return p.caps[c.id].s !== f; }); }
      return true;
    });
    var picked = function (p) { var ev = R.results.filter(function (e) { return e.id === p.id; })[0]; return ev ? ev.plan : p.plans[0]; };
    var h = '<div class="as-mctl"><fieldset><legend>Compare</legend>' + cfg.products.map(function (p) {
      return '<label class="as-chip"><input type="checkbox" data-mprod="' + p.id + '"' + (M.products.indexOf(p.id) >= 0 ? ' checked' : '') + '><span>' + esc(p.name) + '</span></label>';
    }).join('') + '</fieldset><div class="as-mtoggles">' +
      '<label class="as-switch"><input type="checkbox" data-mopt="onlyMine"' + (M.onlyMine ? ' checked' : '') + '> Only capabilities I marked Essential or Preferred</label>' +
      '<label class="as-switch"><input type="checkbox" data-mopt="diffOnly"' + (M.diffOnly ? ' checked' : '') + '> Show only differences</label></div></div>' +
      '<div class="as-legend">' + Object.keys(cfg.statuses).map(function (k) { return '<span class="as-s as-s-' + k + '" title="' + esc(cfg.statuses[k].help) + '">' + esc(cfg.statuses[k].label) + '</span>'; }).join('') +
      '<p class="as-small">Select any cell for the detail, the source and the date it was checked. "Included" and "Higher tier" are judged against the plan picked for you in the recommendations.</p></div>';
    if (!sel.length) { el.innerHTML = h + '<p class="as-notice">Choose at least one product to compare.</p>'; return; }
    h += '<div class="as-tablewrap" role="region" aria-label="Feature comparison" tabindex="0"><table class="as-matrix"><caption class="as-sr">Feature comparison by product. Each cell shows availability.</caption><thead><tr><th scope="col">Capability</th>' +
      sel.map(function (p) { return '<th scope="col">' + esc(p.name) + '<span>' + esc(picked(p).name) + ' plan</span></th>'; }).join('') + '</tr></thead><tbody>';
    var lastCat = '';
    rows.forEach(function (c) {
      if (c.cat !== lastCat) { lastCat = c.cat; h += '<tr class="as-mcat"><th colspan="' + (sel.length + 1) + '" scope="colgroup">' + esc(catById[c.cat].label) + '</th></tr>'; }
      var need = A.caps[c.id] === 'E' ? '<span class="as-need">Essential</span>' : A.caps[c.id] === 'P' ? '<span class="as-need as-need-p">Preferred</span>' : '';
      h += '<tr><th scope="row"><button type="button" class="as-capbtn" data-mexp="' + c.id + '" aria-expanded="' + (!!M.open[c.id]) + '">' + esc(c.label) + '</button>' + need +
        (M.open[c.id] ? '<span class="as-help">' + esc(c.help) + '</span>' : '') + '</th>';
      sel.forEach(function (p) {
        var e = p.caps[c.id], cs = cellStatus(p, c.id, picked(p)), st = cs.st, extra = cs.extra;
        var src = cfg.sources[e.src] || {};
        h += '<td><details class="as-cell"><summary><span class="as-s as-s-' + st + '">' + esc(cfg.statuses[st].short) + esc(extra) + '</span>' + (e.confirm ? '<span class="as-flag" title="Confirm with vendor">confirm</span>' : '') + '</summary>' +
          '<div class="as-celldet">' + (e.note ? '<p>' + esc(e.note) + '</p>' : '') + (e.confirm ? '<p><b>Confirm:</b> ' + esc(e.confirm) + '</p>' : '') +
          '<p class="as-src">Source: <a href="' + esc(src.url) + '" target="_blank" rel="noopener">' + esc(src.title) + '</a> · ' + esc(src.type) + ' · checked ' + esc(src.reviewed) + '</p></div></details></td>';
      });
      h += '</tr>';
    });
    // descriptive rows
    [['support', 'Customer support'], ['implementation', 'Implementation complexity'], ['pricingStructure', 'Pricing structure'], ['capacity', 'Workforce capacity']].forEach(function (r) {
      if (M.onlyMine) return;
      h += '<tr><th scope="row">' + r[1] + '</th>' + sel.map(function (p) { return '<td class="as-text">' + esc(p.profile[r[0]]) + '</td>'; }).join('') + '</tr>';
    });
    h += '</tbody></table></div>';
    if (!rows.length) h += '<p class="as-notice">No capabilities match these filters.</p>';
    el.innerHTML = h;
  }
  function wireMatrix() {
    var el = slot('matrix'); if (!el) return;
    el.addEventListener('change', function (e) {
      var t = e.target, M = UI.matrix;
      if (t.hasAttribute('data-mprod')) { var id = t.getAttribute('data-mprod'); M.products = t.checked ? M.products.concat([id]) : M.products.filter(function (x) { return x !== id; }); M.products = cfg.products.map(function (p) { return p.id; }).filter(function (x) { return M.products.indexOf(x) >= 0; }); }
      if (t.hasAttribute('data-mopt')) M[t.getAttribute('data-mopt')] = t.checked;
      renderMatrix();
    });
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-mexp]'); if (!b) return;
      var id = b.getAttribute('data-mexp'); UI.matrix.open[id] = !UI.matrix.open[id]; renderMatrix();
      var nb = $('[data-mexp="' + id + '"]'); if (nb) nb.focus();
    });
  }

  /* ============================================================ cost calculator */
  function bar(value, max, label, cls) {
    if (value == null) return '<div class="as-barrow"><span class="as-barlab">' + esc(label) + '</span><span class="as-bartrack"><i class="as-bar-unknown" style="width:100%"></i></span><b>Quote needed</b></div>';
    var w = max > 0 ? Math.max(1.5, value / max * 100) : 0;
    return '<div class="as-barrow"><span class="as-barlab">' + esc(label) + '</span><span class="as-bartrack"><i class="' + (cls || '') + '" style="width:' + w.toFixed(1) + '%"></i></span><b>' + money(value) + '</b></div>';
  }
  function renderCalculator() {
    var el = slot('calculator'); if (!el) return;
    var emp = (+A.ft || 0) + (+A.pt || 0) + (+A.seasonal || 0);
    var focusId = document.activeElement && el.contains(document.activeElement) ? document.activeElement.id : null;
    var sorted = R.results.slice().sort(function (x, y) { return x.name < y.name ? -1 : 1; });
    if (!el.firstChild) el.innerHTML = '<div data-cctl></div><div data-cout></div>';
    var ctlEl = $('[data-cctl]', el);
    var h = '<div class="as-calc-ctl">' +
      rangeField('calc-emp', 'Employees (W-2)', emp, 0, Math.max(300, emp), 'emp') +
      rangeField('calc-con', 'Contractors (1099)', A.contractors || 0, 0, Math.max(100, A.contractors || 0), 'contractors') +
      rangeField('calc-loc', 'Locations', A.locations || 1, 1, Math.max(20, A.locations || 1), 'locations') +
      rangeField('calc-adm', 'Administrators', A.admins || 1, 1, Math.max(20, A.admins || 1), 'admins') +
      '<div class="as-field"><span class="as-flabel">Billing</span><div class="as-radios"><label class="as-radio"><input type="radio" name="as-bill" value="monthly" data-calc="billing"' + (A.billing !== 'annual' ? ' checked' : '') + '> Monthly</label><label class="as-radio"><input type="radio" name="as-bill" value="annual" data-calc="billing"' + (A.billing === 'annual' ? ' checked' : '') + '> Annual</label></div></div>' +
      '<div class="as-field"><span class="as-flabel">Payroll and benefits</span>' +
      ['payroll_full', 'payroll_tax', 'benefits'].map(function (c) { return '<label class="as-switch"><input type="checkbox" data-calccap="' + c + '"' + (A.caps[c] === 'E' ? ' checked' : '') + '> Need ' + esc(capById[c].label.toLowerCase()) + '</label>'; }).join('') + '</div>' +
      '<div class="as-field"><span class="as-flabel">Promotions</span><label class="as-switch"><input type="checkbox" data-calc="promos"' + (A.promos ? ' checked' : '') + '> Include current promotions (they end, so check the dates)</label></div>' +
      '<p class="as-small as-wide">States from Step 1: <b data-cstates></b>. Changing employees here updates your full-time count in Step 1.</p></div>';
    if (!ctlEl.firstChild) ctlEl.innerHTML = h;
    else {
      var vals = { emp: emp, contractors: A.contractors || 0, locations: A.locations || 1, admins: A.admins || 1 };
      $$('[data-calcnum]', ctlEl).forEach(function (i) { if (i !== document.activeElement) { var v = vals[i.getAttribute('data-calcnum')]; if (i.type === 'range' && +i.max < v) i.max = v; i.value = v; } });
      $$('[data-calccap]', ctlEl).forEach(function (i) { i.checked = A.caps[i.getAttribute('data-calccap')] === 'E'; });
      $$('input[data-calc="billing"]', ctlEl).forEach(function (i) { i.checked = (A.billing === 'annual') === (i.value === 'annual'); });
      var pr = $('input[data-calc="promos"]', ctlEl); if (pr) pr.checked = !!A.promos;
    }
    $('[data-cstates]', ctlEl).textContent = String(A.states.length || 1);
    h = '';

    var maxM = 0, maxA = 0, max3 = 0, rowsH = '';
    var three = {};
    sorted.forEach(function (ev) { var t = C.tco(cfg, coreAnswers(), {}, ev.id, 3); three[ev.id] = t.subscription; if (ev.monthly) maxM = Math.max(maxM, ev.monthly); if (ev.annual) maxA = Math.max(maxA, ev.annual); if (t.subscription) max3 = Math.max(max3, t.subscription); });
    var budget = +A.monthlyBudget || (A.annualBudget ? A.annualBudget / 12 : 0);
    h += '<div class="as-calc-cards">' + sorted.map(function (ev) {
      var p = ev.product;
      var parts = ev.base.parts.map(function (x) { return '<li><span>' + esc(x.label) + '</span><b>' + money(x.amount) + '</b></li>'; }).join('') +
        ev.addons.map(function (x) { return '<li><span>' + esc(x.name) + (x.optional ? ' (optional)' : '') + '</span><b>' + (x.monthly == null ? 'Quote' : money(x.monthly)) + '</b></li>'; }).join('');
      var optional = Object.keys(p.addons || {}).filter(function (id) { return !ev.addons.some(function (x) { return x.id === id && !x.optional; }); });
      var ext = (A.extraAddons[p.id] || []);
      var perEmp = ev.monthly != null && emp ? money(ev.monthly / emp) : '—', perLoc = ev.monthly != null ? money(ev.monthly / (A.locations || 1)) : '—';
      var over = budget && ev.monthly != null && ev.monthly > budget;
      return '<section class="as-ccard" aria-labelledby="as-cc-' + p.id + '"><h4 id="as-cc-' + p.id + '">' + esc(p.name) + '</h4>' +
        '<div class="as-field"><label for="as-plan-' + p.id + '">Plan</label><select id="as-plan-' + p.id + '" data-planover="' + p.id + '"><option value="">Pick for me (cheapest that meets my essentials)</option>' +
        p.plans.map(function (pl) { return '<option value="' + pl.id + '"' + (A.planOverride[p.id] === pl.id ? ' selected' : '') + '>' + esc(pl.name) + '</option>'; }).join('') + '</select></div>' +
        '<p class="as-cbig">' + costLine(ev) + '</p><p class="as-small">' + esc(ev.plan.name) + ' · ' + esc(COST_LABEL[ev.costStatus]) + (ev.base.promo ? ' · promotion applied: ' + esc(ev.base.promo) : '') + (ev.status === 'unsuitable' ? ' · <b>does not meet your essentials on this plan</b>' : '') + '</p>' +
        (parts ? '<ul class="as-break">' + parts + '</ul>' : '') +
        '<dl class="as-kv"><div><dt>Annual</dt><dd>' + money(ev.annual) + (ev.annualStatus === 'listed' ? ' <span class="as-flag">listed, not confirmed</span>' : '') + (ev.annualNote ? ' <span class="as-small">' + esc(ev.annualNote) + '</span>' : '') + '</dd></div>' +
        '<div><dt>Per employee / month</dt><dd>' + perEmp + '</dd></div><div><dt>Per location / month</dt><dd>' + perLoc + '</dd></div>' +
        (ev.oneTime ? '<div><dt>One-time option</dt><dd>' + money(ev.oneTime.price) + (ev.oneTime.status === 'listed' ? ' <span class="as-flag">listed, not confirmed</span>' : '') + '</dd></div>' : '') +
        (ev.plan.trialDays ? '<div><dt>Free trial</dt><dd>' + ev.plan.trialDays + ' days</dd></div>' : '') +
        (budget ? '<div><dt>Budget</dt><dd class="' + (ev.monthly == null ? '' : over ? 'as-bad' : 'as-good') + '">' + (ev.monthly == null ? 'Unknown until quoted' : over ? 'Over by ' + money(ev.monthly - budget) + '/mo' : 'Within budget') + '</dd></div>' : '') + '</dl>' +
        (optional.length ? '<fieldset class="as-optadd"><legend>Optional add-ons</legend>' + optional.map(function (id) { var ad = p.addons[id]; return '<label class="as-switch"><input type="checkbox" data-extra="' + p.id + ':' + id + '"' + (ext.indexOf(id) >= 0 ? ' checked' : '') + '> ' + esc(ad.name) + (ad.quote ? ' (quote)' : '') + '</label>'; }).join('') + '</fieldset>' : '') +
        '<div class="as-field"><label for="as-q-' + p.id + '">Your quote (monthly total, optional)</label><div class="as-inwrap as-money"><input id="as-q-' + p.id + '" type="number" min="0" step="0.01" inputmode="decimal" data-quote="' + p.id + '" value="' + esc(A.manualQuotes[p.id] != null ? A.manualQuotes[p.id] : '') + '"></div></div>' +
        '</section>';
    }).join('') + '</div>';
    h += '<div class="as-charts"><figure><figcaption>Monthly cost</figcaption>' + sorted.map(function (ev) { return bar(ev.monthly, Math.max(maxM, budget), ev.name, ev.status === 'unsuitable' ? 'as-bar-dim' : ''); }).join('') + (budget ? '<p class="as-small">Your monthly budget: ' + money(budget) + '</p>' : '') + '</figure>' +
      '<figure><figcaption>Annual cost (' + (A.billing === 'annual' ? 'annual billing' : 'monthly billing × 12') + ')</figcaption>' + sorted.map(function (ev) { return bar(ev.annual, maxA, ev.name, ev.status === 'unsuitable' ? 'as-bar-dim' : ''); }).join('') + '</figure>' +
      '<figure><figcaption>Three-year subscription cost, with your growth</figcaption>' + sorted.map(function (ev) { return bar(three[ev.id], max3, ev.name, ev.status === 'unsuitable' ? 'as-bar-dim' : ''); }).join('') + '</figure></div>' +
      '<p class="as-small">These plans do not provide the same features. A lower price can mean fewer capabilities — compare against your essentials above. Faded bars are plans that do not meet your essentials.</p>';
    $('[data-cout]', el).innerHTML = h;
    if (focusId) { var f = document.getElementById(focusId); if (f) { f.focus(); if (f.setSelectionRange && f.type === 'text') f.setSelectionRange(f.value.length, f.value.length); } }
  }
  function rangeField(id, label, v, min, max, key) {
    return '<div class="as-field as-range"><label for="as-' + id + '">' + esc(label) + '</label><div class="as-rangewrap"><input type="range" id="as-' + id + '" min="' + min + '" max="' + max + '" value="' + v + '" data-calcnum="' + key + '" aria-valuetext="' + v + '">' +
      '<input type="number" id="as-' + id + '-n" aria-label="' + esc(label) + ' (number)" min="' + min + '" max="99999" value="' + v + '" data-calcnum="' + key + '"></div></div>';
  }
  function wireCalculator() {
    var el = slot('calculator'); if (!el) return;
    var handle = function (e) {
      var t = e.target;
      if (t.hasAttribute('data-calcnum')) {
        var k = t.getAttribute('data-calcnum'), v = Math.max(+t.min || 0, Math.round(parseFloat(t.value) || 0));
        if (k === 'emp') A.ft = Math.max(0, v - (+A.pt || 0) - (+A.seasonal || 0)); else A[k] = v;
        $$('[data-calcnum="' + k + '"]', el).forEach(function (o) { if (o !== t) { if (o.type === 'range' && +o.max < v) o.max = v; o.value = v; } });
        if (t.type === 'range') t.setAttribute('aria-valuetext', String(v));
        syncForm(); refresh(); return;
      }
      if (e.type !== 'change') return;
      if (t.hasAttribute('data-calc')) { var key = t.getAttribute('data-calc'); A[key] = t.type === 'checkbox' ? t.checked : t.value; }
      else if (t.hasAttribute('data-calccap')) { A.caps[t.getAttribute('data-calccap')] = t.checked ? 'E' : 'N'; syncForm(); }
      else if (t.hasAttribute('data-planover')) { A.planOverride[t.getAttribute('data-planover')] = t.value; if (!t.value) delete A.planOverride[t.getAttribute('data-planover')]; }
      else if (t.hasAttribute('data-extra')) { var pr = t.getAttribute('data-extra').split(':'), l = A.extraAddons[pr[0]] = A.extraAddons[pr[0]] || []; A.extraAddons[pr[0]] = t.checked ? l.concat([pr[1]]) : l.filter(function (x) { return x !== pr[1]; }); }
      else if (t.hasAttribute('data-quote')) { var q = t.getAttribute('data-quote'); if (t.value === '') delete A.manualQuotes[q]; else A.manualQuotes[q] = Math.max(0, parseFloat(t.value) || 0); }
      else return;
      refresh();
    };
    el.addEventListener('input', handle); el.addEventListener('change', handle);
  }
  function syncForm() {
    $$('[data-field]', slot('questionnaire')).forEach(function (inp) {
      if (inp === document.activeElement) return;
      var v = A[inp.getAttribute('data-field')];
      if (inp.type === 'radio') inp.checked = inp.value === v; else if (inp.type !== 'checkbox') inp.value = v == null ? '' : v;
    });
    $$('[data-cap]', slot('questionnaire')).forEach(function (inp) { inp.checked = (A.caps[inp.getAttribute('data-cap')] || 'N') === inp.value; });
    updateTotal();
  }

  /* ============================================================ TCO */
  function numInput(id, label, v, key, help) {
    return '<div class="as-field"><label for="' + id + '">' + esc(label) + '</label>' + (help ? '<span class="as-help">' + esc(help) + '</span>' : '') + '<div class="as-inwrap as-money"><input id="' + id + '" type="number" min="0" step="0.01" inputmode="decimal" data-num="' + key + '" value="' + esc(v || '') + '"></div></div>';
  }
  function renderTco() {
    var el = slot('tco'); if (!el) return;
    if (!el.firstChild) {
      el.innerHTML = '<div class="as-grid as-tco-in"><h4 class="as-wide">One-time costs (your estimates)</h4>' +
        numInput('as-t-impl', 'Implementation and setup', A.oneTime.implementation, 'oneTime.implementation') +
        numInput('as-t-train', 'Employee and administrator training', A.oneTime.training, 'oneTime.training') +
        numInput('as-t-mig', 'Data migration', A.oneTime.migration, 'oneTime.migration') +
        numInput('as-t-int', 'Integration setup', A.oneTime.integration, 'oneTime.integration') +
        numInput('as-t-term', 'Contract termination or switching costs', A.oneTime.termination, 'oneTime.termination') +
        '<h4 class="as-wide">Ongoing costs per month (your estimates)</h4>' +
        numInput('as-t-maint', 'Ongoing maintenance', A.recurring.maintenance, 'recurring.maintenance') +
        numInput('as-t-sup', 'Support services', A.recurring.support, 'recurring.support') +
        numInput('as-t-oth', 'Other software subscriptions needed', A.recurring.otherSoftware, 'recurring.otherSoftware', 'For example a separate payroll or recruiting tool.') +
        '<div class="as-field"><label for="as-t-hrs">HR admin hours per month after switching</label><div class="as-inwrap"><input id="as-t-hrs" type="number" min="0" step="1" data-num="hoursAfter" value="' + esc(A.hoursAfter || '') + '"></div></div>' +
        '<p class="as-small as-wide">Labor uses your hourly cost from Step 5 (' + '<span data-rate></span>' + '). Current process uses your current hours and software spending from Step 5.</p></div>' +
        '<div class="as-years" role="group" aria-label="Projection length">' + [1, 3, 5].map(function (y) { return '<button type="button" class="as-chipbtn" data-years="' + y + '" aria-pressed="' + (UI.tcoYears === y) + '">' + y + ' year' + (y > 1 ? 's' : '') + '</button>'; }).join('') + '</div><div data-tcoout></div>';
    }
    $('[data-rate]', el).textContent = money(+A.rate || 0) + '/hour';
    $$('[data-num]', el).forEach(function (i) { if (i !== document.activeElement) { var p = i.getAttribute('data-num').split('.'), v = p.length === 2 ? A[p[0]][p[1]] : A[p[0]]; i.value = v ? v : ''; } });
    $$('[data-years]', el).forEach(function (b) { b.setAttribute('aria-pressed', String(+b.getAttribute('data-years') === UI.tcoYears)); });
    var y = UI.tcoYears, aa = coreAnswers();
    var cur = C.currentProcessCost(aa, y);
    var rows = R.results.slice().sort(function (x, z) { return x.name < z.name ? -1 : 1; }).map(function (ev) {
      var t = C.tco(cfg, aa, {}, ev.id, y);
      return '<tr><th scope="row">' + esc(ev.name) + '<span>' + esc(ev.plan.name) + '</span></th><td>' + money(t.subscription) + '<span class="as-tag2">' + esc(COST_LABEL[ev.costStatus]) + '</span></td><td>' + money(t.oneTime) + '</td><td>' + money(t.labor) + '</td><td>' + money(t.otherRecurring) + '</td><td><b>' + money(t.total) + '</b></td><td>' + (t.total == null ? '—' : money(cur.total - t.total)) + '</td></tr>';
    }).join('');
    $('[data-tcoout]', el).innerHTML = '<div class="as-tablewrap" role="region" aria-label="Total cost of ownership" tabindex="0"><table class="as-table"><caption>Total cost of ownership over ' + y + ' year' + (y > 1 ? 's' : '') + '</caption><thead><tr><th scope="col">Option</th><th scope="col">Provider subscription</th><th scope="col">One-time (your estimates)</th><th scope="col">Admin labor (your estimate)</th><th scope="col">Other ongoing (your estimates)</th><th scope="col">Total</th><th scope="col">Difference vs. today</th></tr></thead><tbody>' +
      '<tr class="as-cur"><th scope="row">Keep your current process</th><td>' + money(cur.software) + '<span class="as-tag2">your figure</span></td><td>—</td><td>' + money(cur.labor) + '</td><td>—</td><td><b>' + money(cur.total) + '</b></td><td>—</td></tr>' + rows + '</tbody></table></div>' +
      '<p class="as-small">Subscription costs use each product\'s plan picked in the recommendations and grow with your expected headcount. A positive difference means lower total cost than today. "Quote needed" stays blank — it is never counted as zero.</p>';
  }
  function wireNumbers(name) {
    var el = slot(name); if (!el) return;
    el.addEventListener('input', function (e) {
      var t = e.target; if (!t.hasAttribute('data-num')) return;
      var path = t.getAttribute('data-num').split('.'), v = Math.max(0, parseFloat(t.value) || 0);
      if (path.length === 2) A[path[0]][path[1]] = v; else A[path[0]] = v;
      refresh();
    });
    el.addEventListener('click', function (e) { var b = e.target.closest('[data-years]'); if (b) { UI.tcoYears = +b.getAttribute('data-years'); refresh(); } });
  }

  /* ============================================================ weighted evaluation */
  function renderWeights() {
    var el = slot('weights'); if (!el) return;
    var w = R.weights;
    if (!el.firstChild) el.innerHTML = '<div data-wctl></div><div data-wout></div>';
    var ctl = $('[data-wctl]', el);
    if (!ctl.contains(document.activeElement)) {
      ctl.innerHTML = '<div class="as-wgrid">' + cfg.categories.map(function (c) {
        return '<div class="as-field as-range"><label for="as-w-' + c.id + '">' + esc(c.label) + ' <b data-wval="' + c.id + '">' + w[c.id] + '%</b></label><input type="range" min="0" max="60" step="1" id="as-w-' + c.id + '" data-weight="' + c.id + '" value="' + w[c.id] + '"></div>';
      }).join('') + '</div><p class="as-small">Weights always total 100%. Moving one slider rebalances the rest proportionally. <button type="button" class="as-linkbtn" data-wreset>Reset to defaults and my priorities</button></p>';
    } else cfg.categories.forEach(function (c) { var b = $('[data-wval="' + c.id + '"]', ctl); if (b) b.textContent = w[c.id] + '%'; });
    var list = R.results;
    $('[data-wout]', el).innerHTML = '<div class="as-tablewrap" role="region" aria-label="Weighted evaluation" tabindex="0"><table class="as-table as-wtable"><caption>Category ratings (0–5) for your requirements</caption><thead><tr><th scope="col">Category</th><th scope="col">Weight</th>' +
      list.map(function (ev) { return '<th scope="col">' + esc(ev.name) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      cfg.categories.map(function (c) {
        return '<tr><th scope="row">' + esc(c.label) + '</th><td>' + w[c.id] + '%</td>' + list.map(function (ev) {
          var row = ev.scoreRows.filter(function (r) { return r.id === c.id; })[0];
          return '<td title="' + esc(row.note) + '">' + (row.rating != null ? '<b>' + row.rating + '</b>' : row.na ? '<span class="as-muted">n/a</span>' : '<span class="as-muted">Not evaluated</span>') + (row.note ? '<span class="as-cellnote">' + esc(row.note) + '</span>' : '') + '</td>';
        }).join('') + '</tr>';
      }).join('') +
      '<tr class="as-total-row"><th scope="row">Business fit score</th><td>100%</td>' + list.map(function (ev) { return '<td><b>' + (ev.score != null ? ev.score + '/100' : '—') + '</b></td>'; }).join('') + '</tr>' +
      '<tr><th scope="row">Evaluation coverage</th><td></td>' + list.map(function (ev) { return '<td>' + ev.coverage + '%</td>'; }).join('') + '</tr></tbody></table></div>' +
      '<p class="as-small">Weighted category score = rating ÷ 5 × weight. The total uses only the categories we could evaluate, and is shown only when coverage is at least 50%. These ratings measure how well each product matches <em>your</em> requirements from documented capabilities — not product quality, reliability or support, which need hands-on testing.</p>';
  }
  function wireWeights() {
    var el = slot('weights'); if (!el) return;
    el.addEventListener('input', function (e) {
      var t = e.target; if (!t.hasAttribute('data-weight')) return;
      var id = t.getAttribute('data-weight'), v = Math.max(0, Math.min(100, +t.value)), cur = Object.assign({}, R.weights);
      var others = Object.keys(cur).filter(function (k) { return k !== id; }), rest = others.reduce(function (s, k) { return s + cur[k]; }, 0);
      var left = 100 - v, nw = {}; nw[id] = v;
      others.forEach(function (k) { nw[k] = rest ? cur[k] / rest * left : left / others.length; });
      A.weights = nw; refresh();
    });
    el.addEventListener('click', function (e) { if (e.target.closest('[data-wreset]')) { A.weights = null; el.innerHTML = ''; refresh(); } });
  }

  /* ============================================================ ROI */
  function renderRoi() {
    var el = slot('roi'); if (!el) return;
    if (!el.firstChild) {
      el.innerHTML = '<div class="as-grid">' +
        '<div class="as-field"><label for="as-r-prod">Software you are considering</label><select id="as-r-prod" data-roiprod></select></div>' +
        '<div class="as-field"><label for="as-r-now">HR admin hours per month now</label><div class="as-inwrap"><input id="as-r-now" type="number" min="0" data-rnum="hoursNow" value="' + esc(A.hoursNow || '') + '"></div></div>' +
        '<div class="as-field"><label for="as-r-after">Expected hours per month after</label><div class="as-inwrap"><input id="as-r-after" type="number" min="0" data-rnum="hoursAfter" value="' + esc(A.hoursAfter || '') + '"></div></div>' +
        '<div class="as-field"><label for="as-r-rate">Hourly labor cost</label><div class="as-inwrap as-money"><input id="as-r-rate" type="number" min="0" step="0.01" data-rnum="rate" value="' + esc(A.rate || '') + '"></div></div>' +
        '<div class="as-field"><label for="as-r-cur">Current software cost per month</label><div class="as-inwrap as-money"><input id="as-r-cur" type="number" min="0" step="0.01" data-rnum="curSoftware" value="' + esc(A.curSoftware || '') + '"></div></div>' +
        '<div class="as-field"><label for="as-r-err">Expected yearly savings from fewer admin errors</label><span class="as-help">For example avoided penalties or overpayments. Leave blank if unsure.</span><div class="as-inwrap as-money"><input id="as-r-err" type="number" min="0" step="0.01" data-rnum="roi.errorSavings" value="' + esc(A.roi.errorSavings || '') + '"></div></div>' +
        '<div class="as-field"><label for="as-r-dep">Fewer employee departures per year</label><div class="as-inwrap"><input id="as-r-dep" type="number" min="0" step="1" data-rnum="roi.departuresAvoided" value="' + esc(A.roi.departuresAvoided || '') + '"></div></div>' +
        '<div class="as-field"><label for="as-r-rep">Replacement cost per employee</label><span class="as-help">Recruiting, training and lost productivity.</span><div class="as-inwrap as-money"><input id="as-r-rep" type="number" min="0" step="0.01" data-rnum="roi.replacementCost" value="' + esc(A.roi.replacementCost || '') + '"></div></div>' +
        '<div class="as-field"><label for="as-r-rev">Potential additional yearly revenue</label><span class="as-help">Only if recovered time will really be sold. Kept separate.</span><div class="as-inwrap as-money"><input id="as-r-rev" type="number" min="0" step="0.01" data-rnum="roi.addedRevenue" value="' + esc(A.roi.addedRevenue || '') + '"></div></div>' +
        '<p class="as-small as-wide">Implementation and training costs come from the total cost of ownership inputs.</p></div><div data-roiout></div>';
    }
    var sel = $('[data-roiprod]', el), ids = R.results.map(function (e) { return e.id; });
    if (!A.roi.product || ids.indexOf(A.roi.product) < 0) A.roi.product = (R.best || R.results[0]).id;
    if (document.activeElement !== sel) sel.innerHTML = R.results.map(function (ev) { return '<option value="' + ev.id + '"' + (ev.id === A.roi.product ? ' selected' : '') + '>' + esc(ev.name) + ' — ' + (ev.monthly == null ? 'quote needed' : money(ev.monthly) + '/mo') + '</option>'; }).join('');
    $$('[data-rnum]', el).forEach(function (i) { if (i !== document.activeElement) { var p = i.getAttribute('data-rnum').split('.'), v = p.length === 2 ? A[p[0]][p[1]] : A[p[0]]; i.value = v ? v : ''; } });
    var ev = R.results.filter(function (e) { return e.id === A.roi.product; })[0];
    var out = $('[data-roiout]', el);
    if (!ev || ev.monthly == null) { out.innerHTML = '<p class="as-notice">' + esc(ev ? ev.name : 'This product') + ' needs a quote first. Enter one in the cost calculator to calculate ROI.</p>'; return; }
    var prop = A.billing === 'annual' && ev.annual != null ? ev.annual / 12 : ev.monthly;
    var r = C.roi({ hoursNow: A.hoursNow, hoursAfter: A.hoursAfter, rate: A.rate, curSoftwareMonthly: A.curSoftware, propSoftwareMonthly: prop,
      implementation: A.oneTime.implementation, training: A.oneTime.training, errorSavings: A.roi.errorSavings,
      departuresAvoided: A.roi.departuresAvoided, replacementCost: A.roi.replacementCost, addedRevenue: A.roi.addedRevenue });
    var kv = function (k, v, note, cls) { return '<div class="' + (cls || '') + '"><dt>' + k + '</dt><dd>' + v + (note ? '<span>' + note + '</span>' : '') + '</dd></div>'; };
    out.innerHTML = '<dl class="as-roi">' +
      kv('Recovered hours', r.hoursRecoveredMonthly + ' a month · ' + r.hoursRecoveredAnnual + ' a year') +
      kv('Estimated capacity value', money(r.capacityValue) + ' a year', 'Time you get back, valued at your hourly cost. Not cash unless you cut paid hours or sell the time.') +
      kv('Software cost change', money(r.softwareSavings) + ' a year', r.softwareSavings < 0 ? 'Negative means the new software costs more than you spend today.' : 'Cash saved on software.') +
      kv('Avoided expenses', money(r.avoidedErrors + r.avoidedTurnover) + ' a year', 'Fewer errors ' + money(r.avoidedErrors) + ' + less turnover ' + money(r.avoidedTurnover) + '.') +
      kv('Actual cash impact', money(r.cashBenefit) + ' a year', 'Software change + avoided expenses. Excludes capacity value.', r.cashBenefit < 0 ? 'is-neg' : 'is-pos') +
      kv('Potential additional revenue', money(r.addedRevenue) + ' a year', 'Your estimate; kept separate.') +
      kv('Estimated net economic benefit', money(r.netEconomic) + ' a year', 'Capacity value + cash impact + additional revenue. Each benefit counted once.', r.netEconomic < 0 ? 'is-neg' : 'is-pos') +
      kv('First-year net benefit', money(r.firstYearNet), 'After one-time costs of ' + money(r.oneTime) + '.') +
      kv('ROI (first year)', r.roiPct == null ? '—' : r.roiPct + '%', 'Net benefit ÷ (one-time costs + first-year subscription of ' + money(prop * 12) + ').') +
      kv('Payback period', r.paybackMonths == null ? 'No payback at these numbers' : r.oneTime === 0 ? 'Immediately (no one-time cost)' : r.paybackMonths + ' months', 'Including capacity value. Cash-only payback: ' + (r.cashPaybackMonths == null ? 'none at these numbers' : r.oneTime === 0 ? 'immediate' : r.cashPaybackMonths + ' months') + '.') +
      '</dl><p class="as-small">Projections, not promises. The results depend entirely on your estimates.</p>';
  }
  function wireRoi() {
    var el = slot('roi'); if (!el) return;
    el.addEventListener('input', function (e) {
      var t = e.target;
      if (t.hasAttribute('data-rnum')) { var p = t.getAttribute('data-rnum').split('.'), v = Math.max(0, parseFloat(t.value) || 0); if (p.length === 2) A[p[0]][p[1]] = v; else A[p[0]] = v; syncForm(); refresh(); }
    });
    el.addEventListener('change', function (e) { if (e.target.hasAttribute('data-roiprod')) { A.roi.product = e.target.value; refresh(); } });
  }

  /* ============================================================ growth */
  function renderGrowth() {
    var el = slot('growth'); if (!el) return;
    if (!el.firstChild) {
      el.innerHTML = '<div class="as-grid">' +
        '<div class="as-field"><label for="as-g-pct">Expected yearly workforce growth (%)</label><div class="as-inwrap"><input id="as-g-pct" type="number" min="-100" max="1000" step="1" data-gnum="growthPct"></div></div>' +
        '<div class="as-field"><label for="as-g-loc">Additional locations planned over the next 3 years</label><div class="as-inwrap"><input id="as-g-loc" type="number" min="0" max="500" step="1" data-gnum="plannedLocations"></div></div>' +
        '<div class="as-field as-wide"><label for="as-g-req">New HR requirements you expect (optional)</label><span class="as-help">Mark them Essential in Step 4 to see how each product handles them; this note goes in your report.</span><input id="as-g-req" type="text" maxlength="200" data-gtext="growthNote"></div></div><div data-gout></div>';
    }
    $$('[data-gnum]', el).forEach(function (i) { if (i !== document.activeElement) i.value = A[i.getAttribute('data-gnum')] || ''; });
    var gi = $('[data-gtext]', el); if (gi !== document.activeElement) gi.value = A.growthNote || '';
    var g = C.growth(cfg, coreAnswers(), {}, 5), prods = cfg.products.slice().sort(function (x, y) { return x.name < y.name ? -1 : 1; });
    var idx = function (id) { return cfg.products.findIndex(function (p) { return p.id === id; }); };
    $('[data-gout]', el).innerHTML = '<div class="as-tablewrap" role="region" aria-label="Growth projection" tabindex="0"><table class="as-table"><caption>Monthly cost by year as you grow (plan in brackets)</caption><thead><tr><th scope="col">Year</th><th scope="col">Employees</th><th scope="col">Locations</th>' +
      prods.map(function (p) { return '<th scope="col">' + esc(p.name) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      g.rows.map(function (r) {
        return '<tr><th scope="row">' + (r.year === 0 ? 'Today' : 'Year ' + r.year) + '</th><td>' + r.employees + '</td><td>' + r.locations + '</td>' + prods.map(function (p) {
          var c = r.products[idx(p.id)];
          return '<td class="' + (c.status === 'unsuitable' ? 'as-dim' : '') + '">' + money(c.monthly) + '<span class="as-cellnote">' + esc(c.plan) + (c.status === 'unsuitable' ? ' · does not meet essentials' : c.status === 'verify' ? ' · needs verification' : '') + '</span></td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>' +
      (g.flags.length ? '<ul class="as-flags">' + g.flags.map(function (f) { return '<li>' + esc(f.text) + '</li>'; }).join('') + '</ul>' : '<p class="as-small">No plan changes or loss of fit expected at these numbers.</p>') +
      '<p class="as-small">Prices are not extended past any published plan limit; when a plan runs out, the next plan up is used. Today\'s prices are used for every year — vendors change prices, so treat later years as rough. More states, payroll, reporting and compliance needs usually grow with headcount; revisit Step 4 as they do.</p>';
  }
  function wireGrowth() {
    var el = slot('growth'); if (!el) return;
    el.addEventListener('input', function (e) {
      var t = e.target;
      if (t.hasAttribute('data-gnum')) { A[t.getAttribute('data-gnum')] = parseFloat(t.value) || 0; syncForm(); refresh(); }
      if (t.hasAttribute('data-gtext')) A.growthNote = t.value.slice(0, 200);
    });
  }

  /* ============================================================ static parts: profiles, sources */
  function renderStatic() {
    var el = slot('profiles');
    if (el) el.innerHTML = cfg.products.slice().sort(function (x, y) { return x.name < y.name ? -1 : 1; }).map(function (p) {
      var srcIds = {}; Object.keys(p.caps).forEach(function (c) { srcIds[p.caps[c].src] = 1; }); p.plans.forEach(function (pl) { if (pl.src) srcIds[pl.src] = 1; });
      return '<details class="as-profile" id="as-profile-' + p.id + '"><summary><span>' + esc(p.name) + '</span><em>' + esc(p.vendor) + '</em></summary><div class="as-profbody">' +
        '<p>' + esc(p.description) + '</p><dl class="as-kv">' +
        '<div><dt>Best suited to</dt><dd>' + esc(p.target) + '</dd></div><div><dt>Industries</dt><dd>' + esc(p.industries) + '</dd></div>' +
        '<div><dt>Ownership</dt><dd>' + esc(p.ownership) + '</dd></div><div><dt>How we evaluated it</dt><dd>' + esc(p.testing) + '</dd></div>' +
        '<div><dt>Pricing</dt><dd>' + esc(p.profile.pricingStructure) + '</dd></div><div><dt>Plans</dt><dd>' + p.plans.map(function (pl) { return esc(pl.name) + ' — ' + esc(COST_LABEL[pl.priceStatus] || pl.priceStatus); }).join('; ') + '</dd></div>' +
        '<div><dt>Support</dt><dd>' + esc(p.profile.support) + '</dd></div><div><dt>Implementation</dt><dd>' + esc(p.profile.implementation) + '</dd></div></dl>' +
        (p.limitations.length ? '<h5>Known limitations</h5><ul>' + p.limitations.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') +
        (p.planned.length ? '<h5>Planned (not counted as available)</h5><ul>' + p.planned.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') +
        '<h5>Sources</h5><ul class="as-srcs">' + Object.keys(srcIds).map(function (id) { var s = cfg.sources[id]; return '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title) + '</a> — ' + esc(s.type) + ', checked ' + esc(s.reviewed) + '</li>'; }).join('') + '</ul>' +
        '<p><a href="' + esc(p.website) + '" target="_blank" rel="noopener">Visit ' + esc(p.name) + '</a></p></div></details>';
    }).join('');
    document.addEventListener('click', function (e) {
      var a = e.target.closest('[data-openprofile]'); if (!a) return;
      var d = $('#as-profile-' + a.getAttribute('data-openprofile')); if (d) { d.open = true; var host = d.closest('details.as-panel'); if (host) host.open = true; }
    });
    var s = slot('sources');
    if (s) s.innerHTML = '<div class="as-tablewrap" role="region" aria-label="Sources" tabindex="0"><table class="as-table"><thead><tr><th scope="col">Source</th><th scope="col">Type</th><th scope="col">Evidence quality</th><th scope="col">Checked</th></tr></thead><tbody>' +
      Object.keys(cfg.sources).map(function (id) { var x = cfg.sources[id]; return '<tr><td><a href="' + esc(x.url) + '" target="_blank" rel="noopener">' + esc(x.title) + '</a></td><td>' + esc(x.type) + '</td><td>' + esc(x.quality) + '</td><td>' + esc(x.reviewed) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    var rem = slot('remember');
    if (rem) {
      rem.innerHTML = '<label class="as-switch"><input type="checkbox" data-remember' + (UI.remember ? ' checked' : '') + '> Remember my answers on this device</label> <span class="as-small">Saved only in this browser. Nothing is sent to us. Untick to erase.</span>';
      rem.addEventListener('change', function (e) {
        UI.remember = e.target.checked;
        storageSet(STORE_KEY + cfg.id, UI.remember ? JSON.stringify(A) : null);
        announce(UI.remember ? 'Your answers will be remembered on this device.' : 'Saved answers erased from this device.');
      });
    }
  }

  /* ============================================================ readiness */
  function renderReadiness() {
    var el = slot('readiness'); if (!el) return;
    var r = C.readiness(cfg, A.readiness);
    if (!el.firstChild) {
      el.innerHTML = '<div class="as-ready-top"><div class="as-ring" data-ring aria-hidden="true"></div><p data-readytext></p></div><ul class="as-check">' + cfg.readiness.map(function (q) {
        return '<li><label><input type="checkbox" data-ready="' + q.id + '"' + (A.readiness[q.id] ? ' checked' : '') + '> ' + esc(q.q) + '</label><p class="as-fix" data-fix="' + q.id + '"' + (A.readiness[q.id] ? ' hidden' : '') + '>Next step: ' + esc(q.fix) + '</p></li>';
      }).join('') + '</ul><p class="as-small">This is an administrative readiness indicator, not a legal compliance certification.</p>';
      el.addEventListener('change', function (e) {
        var t = e.target; if (!t.hasAttribute('data-ready')) return;
        A.readiness[t.getAttribute('data-ready')] = t.checked; $('[data-fix="' + t.getAttribute('data-ready') + '"]', el).hidden = t.checked; refresh();
      });
    }
    $$('[data-ready]', el).forEach(function (i) { i.checked = !!A.readiness[i.getAttribute('data-ready')]; $('[data-fix="' + i.getAttribute('data-ready') + '"]', el).hidden = i.checked; });
    $('[data-ring]', el).style.setProperty('--p', r.pct);
    $('[data-ring]', el).textContent = r.pct + '%';
    $('[data-readytext]', el).innerHTML = '<b>' + r.pct + '% ready</b> — ' + r.done + ' of ' + r.total + ' items in place.' + (r.todo.length ? ' Work through the next steps below before you start a trial; setup goes faster when these are done.' : ' You are ready to start a trial.');
  }

  /* ============================================================ compliance */
  function renderCompliance() {
    var el = slot('jurisdictions'); if (!el) return;
    if (!A.states.length || !states) { el.innerHTML = '<p class="as-small">Add the states where people work in Step 1 to see official links for each one.</p>'; return; }
    el.innerHTML = '<p class="as-small">Official agency links from the research behind JuntosHR\'s hiring roadmap (' + esc(states.checked) + '). Always read the current rules on the official site.</p><div class="as-tablewrap" role="region" aria-label="State resources" tabindex="0"><table class="as-table"><thead><tr><th scope="col">State</th><th scope="col">Labor department</th><th scope="col">New-hire reporting</th><th scope="col">Unemployment tax</th><th scope="col">Income tax withholding</th><th scope="col">Paid sick time law</th><th scope="col">State minimum wage</th></tr></thead><tbody>' +
      A.states.map(function (c) {
        var s = states.states[c] || {}, link = function (u, t) { return u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(t) + '</a>' : '<span class="as-muted">—</span>'; };
        return '<tr><th scope="row">' + esc(s.name || c) + '</th><td>' + link(s.labor, s.laborAgency || 'Labor department') + '</td><td>' + link(s.newHire, s.newHireDays ? 'Report within ' + s.newHireDays + ' days' : 'New-hire reporting') + '</td><td>' + link(s.unemployment, 'Register') + '</td><td>' + (s.incomeTax ? link(s.withholding, 'Register') : 'No state income tax') + '</td><td>' + (s.sickLaw ? link(s.sickUrl, 'Statewide law') : 'No statewide law found — check your city') + '</td><td>' + (s.minWage ? link(s.minWageUrl, money(s.minWage) + '/hr') : link(s.minWageUrl, 'Federal $' + states.federalMinWage + ' applies')) + '</td></tr>';
      }).join('') + '</tbody></table></div><p class="as-small">Cities and counties can set higher minimum wages and their own sick-leave rules. Research local requirements separately.</p>';
  }

  /* ============================================================ summary + report */
  function renderSummary() {
    var el = slot('summary'); if (!el) return;
    var r = C.readiness(cfg, A.readiness);
    el.innerHTML = '<dl class="as-kv as-sumkv"><div><dt>Workforce</dt><dd>' + ((+A.ft || 0) + (+A.pt || 0) + (+A.seasonal || 0)) + ' employees, ' + (A.contractors || 0) + ' contractors, ' + (A.locations || 1) + ' location(s), ' + (A.states.length || 0) + ' state(s)</dd></div>' +
      '<div><dt>Essential requirements</dt><dd>' + (R.essentials.length ? capList(R.essentials) : 'None marked yet') + '</dd></div>' +
      '<div><dt>Best verified fit</dt><dd>' + (R.best ? esc(R.best.name) + ' — ' + esc(R.best.plan.name) + ', ' + money(R.best.monthly, { unknown: 'quote needed' }) + '/month' : R.essentials.length ? 'No single product meets every essential with verified evidence' : '—') + '</dd></div>' +
      '<div><dt>Implementation readiness</dt><dd>' + r.pct + '%</dd></div></dl>' +
      '<div class="as-actions"><button type="button" class="as-btn" data-print>Print or save as PDF</button><button type="button" class="as-btn as-btn-ghost" data-download>Download report (HTML file)</button></div>' +
      '<p class="as-small">The report is made in your browser. It contains only the business totals you entered — no names or employee records.</p>';
  }
  function wireSummary() {
    var el = slot('summary'); if (!el) return;
    el.addEventListener('click', function (e) {
      if (e.target.closest('[data-print]')) {
        var box = $('#as-report'); box.innerHTML = reportHtml(false);
        document.documentElement.classList.add('as-printing');
        var done = function () { document.documentElement.classList.remove('as-printing'); window.removeEventListener('afterprint', done); };
        window.addEventListener('afterprint', done);
        window.print(); setTimeout(done, 1500);
      }
      if (e.target.closest('[data-download]')) {
        var blob = new Blob([reportHtml(true)], { type: 'text/html' });
        var a = document.createElement('a'); a.href = URL.createObjectURL(blob);
        a.download = 'across-the-table-' + cfg.id + '-assessment-' + new Date().toISOString().slice(0, 10) + '.html';
        document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
      }
    });
  }

  function reportHtml(standalone) {
    var aa = coreAnswers(), today = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    var label = function (list, id) { var f = null; cfg.steps.forEach(function (s) { s.fields.forEach(function (x) { if (x.id === id) f = x; }); }); var o = (f && f.options || []).filter(function (x) { return x[0] === list; })[0]; return o ? o[1] : (list || '—'); };
    var chipsLabel = function (id, src) { return (A[id] || []).map(function (v) { var o = (src || []).filter(function (x) { return (x.id || x[0]) === v; })[0]; return o ? (o.label || o[1]) : v; }).join(', ') || '—'; };
    var envField = cfg.steps[1].fields[0];
    var ess = R.essentials, pref = Object.keys(aa.caps).filter(function (k) { return aa.caps[k] === 'P'; });
    var g = C.growth(cfg, aa, {}, 5), y3 = UI.tcoYears;
    var cur = C.currentProcessCost(aa, y3);
    var ev0 = R.results.filter(function (e) { return e.id === A.roi.product; })[0] || R.best || R.results[0];
    var roiR = ev0 && ev0.monthly != null ? C.roi({ hoursNow: A.hoursNow, hoursAfter: A.hoursAfter, rate: A.rate, curSoftwareMonthly: A.curSoftware, propSoftwareMonthly: ev0.monthly, implementation: A.oneTime.implementation, training: A.oneTime.training, errorSavings: A.roi.errorSavings, departuresAvoided: A.roi.departuresAvoided, replacementCost: A.roi.replacementCost, addedRevenue: A.roi.addedRevenue }) : null;
    var rd = C.readiness(cfg, A.readiness);
    var outstanding = [];
    R.results.forEach(function (ev) {
      ev.unverified.forEach(function (c) { outstanding.push(ev.name + ': ' + capById[c].label + ' — not verified'); });
      ev.confirms.forEach(function (c) { outstanding.push(ev.name + ': ' + c.text); });
      if (ev.monthly == null) outstanding.push(ev.name + ': price needs a quote');
      if (ev.costStatus === 'third_party') outstanding.push(ev.name + ': price is from an independent listing');
      if (ev.annualStatus === 'listed' && A.billing === 'annual') outstanding.push(ev.name + ': annual price is listed but not yet confirmed');
    });
    var srcUsed = {}; R.results.forEach(function (ev) { ess.concat(pref).forEach(function (c) { srcUsed[ev.product.caps[c].src] = 1; }); if (ev.plan.src) srcUsed[ev.plan.src] = 1; });
    var tbl = function (head, rows) { return '<table><thead><tr>' + head.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table>'; };
    var h = '<div class="rp">' +
      '<header class="rp-head"><p class="rp-brand">ACROSS THE TABLE</p><p class="rp-sub">BUSINESS CONSULTING</p><h1>HR Software Assessment Report</h1><p>Prepared ' + esc(today) + ' · Product information last reviewed ' + esc(longDate(cfg.lastReviewed)) + '</p></header>' +
      '<h2>1. Business profile</h2><p>Industry: ' + esc(label(A.industry, 'industry')) + ' · Stage: ' + esc(label(A.stage, 'stage')) + ' · Current tools: ' + esc(chipsLabel('current', envField.options)) + ' · Existing payroll provider: ' + esc(A.hasPayroll || '—') + ' · Implementation timeline: ' + esc(label(A.timeline, 'timeline')) + '</p>' +
      '<h2>2. Workforce size and locations</h2><p>' + (+A.ft || 0) + ' full-time, ' + (+A.pt || 0) + ' part-time, ' + (+A.seasonal || 0) + ' seasonal, ' + (A.contractors || 0) + ' contractors, ' + (A.remote || 0) + ' remote · ' + (A.locations || 1) + ' location(s) · States: ' + esc(A.states.map(function (c) { return states && states.states[c] ? states.states[c].name : c; }).join(', ') || '—') + ' · Expected growth: ' + (A.growthPct || 0) + '% a year</p>' +
      '<h2>3. Current HR challenges</h2><p>' + esc(chipsLabel('problems', cfg.problems)) + '</p>' +
      '<h2>4. Essential requirements</h2><p>' + (ess.length ? capList(ess) : 'None marked') + '</p>' +
      '<h2>5. Preferred requirements</h2><p>' + (pref.length ? capList(pref) : 'None marked') + '</p>' +
      '<h2>6. Software comparison</h2>' + tbl(['Capability', 'Need'].concat(R.results.map(function (e) { return esc(e.name); })), ess.concat(pref).map(function (c) {
        return '<tr><td>' + esc(capById[c].label) + '</td><td>' + (aa.caps[c] === 'E' ? 'Essential' : 'Preferred') + '</td>' + R.results.map(function (e) { return '<td>' + esc(cfg.statuses[cellStatus(e.product, c, e.plan).st].short) + '</td>'; }).join('') + '</tr>';
      })) +
      '<h2>7. Personalized recommendations</h2><p><b>' + (R.best ? 'Best verified fit: ' + esc(R.best.name) + ' (' + esc(R.best.plan.name) + ')' : ess.length ? 'No single application meets every essential requirement with verified evidence.' : 'No essential requirements marked, so no recommendation was made.') + '</b>' + (R.lowestCost ? ' Lowest estimated cost among suitable options: ' + esc(R.lowestCost.name) + '.' : '') + '</p>' +
      (R.combos.length ? '<p>Combinations that cover every essential: ' + R.combos.map(function (c) { return c.products.map(function (p) { return esc(p.name); }).join(' + ') + ' (' + (c.monthly == null ? 'quote needed' : money(c.monthly) + '/month') + ')'; }).join('; ') + '</p>' : '') +
      R.notices.map(function (n) { return '<p class="rp-note">' + esc(n.text) + '</p>'; }).join('') +
      '<h2>8. Recommendation explanations</h2>' + R.results.map(function (e) { return '<p><b>' + esc(e.name) + ' — ' + esc(STATUS_LABEL[e.status]) + '.</b> ' + esc(why(e)) + (e.score != null ? ' Business fit score ' + e.score + '/100, coverage ' + e.coverage + '%.' : ' Fit score not shown: coverage ' + e.coverage + '%.') + '</p>'; }).join('') +
      '<h2>9. Monthly and annual cost comparison</h2>' + tbl(['Product', 'Plan', 'Monthly', 'Annual', 'Price status'], R.results.map(function (e) { return '<tr><td>' + esc(e.name) + '</td><td>' + esc(e.plan.name) + '</td><td>' + (e.monthly == null && e.costFloor != null ? 'From ' + money(e.costFloor) + ' + quote' : money(e.monthly)) + '</td><td>' + money(e.annual) + '</td><td>' + esc(COST_LABEL[e.costStatus]) + '</td></tr>'; })) +
      '<h2>10. Total cost of ownership (' + y3 + ' years)</h2>' + tbl(['Option', 'Subscription', 'One-time', 'Admin labor', 'Other ongoing', 'Total'], ['<tr><td>Keep current process</td><td>' + money(cur.software) + '</td><td>—</td><td>' + money(cur.labor) + '</td><td>—</td><td>' + money(cur.total) + '</td></tr>'].concat(R.results.map(function (e) { var t = C.tco(cfg, aa, {}, e.id, y3); return '<tr><td>' + esc(e.name) + '</td><td>' + money(t.subscription) + '</td><td>' + money(t.oneTime) + '</td><td>' + money(t.labor) + '</td><td>' + money(t.otherRecurring) + '</td><td>' + money(t.total) + '</td></tr>'; }))) +
      '<p class="rp-note">Subscription figures come from provider pricing (status shown in section 9). One-time, labor and other ongoing figures are your estimates.</p>' +
      '<h2>11. Potential ROI' + (ev0 ? ' — ' + esc(ev0.name) : '') + '</h2>' + (roiR ? tbl(['Measure', 'Value'], [['Recovered hours per month', roiR.hoursRecoveredMonthly], ['Estimated capacity value (not cash)', money(roiR.capacityValue)], ['Actual cash impact per year', money(roiR.cashBenefit)], ['Potential additional revenue', money(roiR.addedRevenue)], ['Estimated net economic benefit per year', money(roiR.netEconomic)], ['First-year net benefit', money(roiR.firstYearNet)], ['First-year ROI', roiR.roiPct == null ? '—' : roiR.roiPct + '%'], ['Payback', roiR.paybackMonths == null ? 'No payback at these numbers' : roiR.paybackMonths + ' months']].map(function (r) { return '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>'; })) + '<p class="rp-note">Projections based on your estimates. Not a guaranteed financial outcome.</p>' : '<p>Price needed before ROI can be calculated.</p>') +
      '<h2>12. Growth projections</h2>' + tbl(['Year', 'Employees', 'Locations'].concat(cfg.products.map(function (p) { return esc(p.name); })), g.rows.map(function (r) { return '<tr><td>' + (r.year === 0 ? 'Today' : 'Year ' + r.year) + '</td><td>' + r.employees + '</td><td>' + r.locations + '</td>' + r.products.map(function (c) { return '<td>' + money(c.monthly) + ' (' + esc(c.plan) + ')</td>'; }).join('') + '</tr>'; })) +
      (g.flags.length ? '<ul>' + g.flags.map(function (f) { return '<li>' + esc(f.text) + '</li>'; }).join('') + '</ul>' : '') + (A.growthNote ? '<p>Expected new requirements: ' + esc(A.growthNote) + '</p>' : '') +
      '<h2>13. Implementation readiness — ' + rd.pct + '%</h2>' + (rd.todo.length ? '<ul>' + rd.todo.map(function (q) { return '<li>' + esc(q.q) + ' <i>Next step: ' + esc(q.fix) + '</i></li>'; }).join('') + '</ul>' : '<p>All items in place.</p>') + '<p class="rp-note">Administrative readiness indicator, not a legal compliance certification.</p>' +
      '<h2>14. Outstanding verification requirements</h2>' + (outstanding.length ? '<ul>' + outstanding.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '<p>None for the requirements you marked.</p>') +
      '<h2>15. Sources</h2><ul>' + Object.keys(srcUsed).map(function (id) { var s = cfg.sources[id]; return s ? '<li>' + esc(s.title) + ' — ' + esc(s.url) + ' (checked ' + esc(s.reviewed) + ')</li>' : ''; }).join('') + '</ul>' +
      '<h2>16. Ownership disclosure</h2><p>JuntosHR is developed by Across the Table, the organization publishing this assessment. We have a financial interest in JuntosHR. Our ownership does not increase its score or influence the recommendation logic; every product is evaluated with the same rules. Some evaluations are based on public documentation rather than hands-on testing.</p>' +
      '<h2>17. Assessment date</h2><p>' + esc(today) + '. Prices and features change — confirm with each vendor before you buy.</p>' +
      '<footer class="rp-foot">© ' + new Date().getFullYear() + ' Across the Table Business Consulting, a trade name of Bold and Beautiful Beauties. Educational information only — not legal, tax, accounting or financial advice.<br>101 N First Ave, Suite 2325-1495, Phoenix, AZ 85003 · info@acrossthetable.biz · 480-582-4716 · acrossthetable.biz</footer></div>';
    if (!standalone) return h;
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HR Software Assessment Report — Across the Table</title><style>' + REPORT_CSS + '</style></head><body>' + h + '</body></html>';
  }
  var REPORT_CSS = 'body{margin:0;background:#fff;color:#24282F;font:15px/1.5 Georgia,serif}.rp{max-width:900px;margin:0 auto;padding:32px 28px}.rp-head{border-bottom:3px solid #E0A03A;margin-bottom:18px;padding-bottom:12px}.rp-brand{font:700 13px/1 Arial,sans-serif;letter-spacing:.2em;color:#083A66;margin:0}.rp-sub{font:600 10px/1 Arial,sans-serif;letter-spacing:.3em;color:#137B8A;margin:6px 0 14px}.rp h1{font:700 26px/1.2 Arial,sans-serif;color:#083A66;margin:0 0 6px}.rp h2{font:700 16px/1.3 Arial,sans-serif;color:#083A66;margin:20px 0 6px;border-bottom:1px solid #D9DEE5;padding-bottom:3px}.rp table{border-collapse:collapse;width:100%;font:12.5px/1.35 Arial,sans-serif;margin:6px 0}.rp th,.rp td{border:1px solid #D9DEE5;padding:5px 7px;text-align:left;vertical-align:top}.rp th{background:#F5F7FA;color:#083A66}.rp-note{font-size:13px;color:#5A6472}.rp-foot{margin-top:28px;border-top:1px solid #D9DEE5;padding-top:10px;font:11.5px/1.5 Arial,sans-serif;color:#5A6472}@media print{.rp{padding:0}.rp h2{break-after:avoid}.rp tr{break-inside:avoid}}';

  /* ============================================================ go */
  function wireAll() { wireQuestionnaire(); wireMatrix(); wireCalculator(); wireNumbers('tco'); wireWeights(); wireRoi(); wireGrowth(); wireSummary(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  // exposed for automated browser tests
  window.ATTAssessmentUI = { get answers() { return A; }, get result() { return R; }, refresh: refresh };
})();
