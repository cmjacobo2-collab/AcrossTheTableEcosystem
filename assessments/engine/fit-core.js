/* ============================================================
   Across the Table — App Fit Assessment Engine: CALCULATIONS
   /assessments/engine/fit-core.js

   The lighter engine behind the "Is [app] the right fit?"
   assessments for each of our apps.
   The HR assessment keeps its own engine (assessment-core.js).

   Same rules as the HR engine:
   - Essentials decide eligibility. "Not verified" is never "Not available".
   - The cheapest plan that covers every Essential is chosen for each product.
   - Products are compared on total cost over the years you pick, so a
     one-time price and a monthly price can be compared fairly.
   - Nothing here looks at who owns a product.
   Works in the browser (window.ATTFit) and in Node (module.exports).
   ============================================================ */
(function (root) {
  'use strict';

  function num(v, d) { var n = typeof v === 'number' ? v : parseFloat(v); return isFinite(n) ? n : (d === undefined ? 0 : d); }
  function nonNeg(v, d) { return Math.max(0, num(v, d)); }
  function round2(n) { return n == null ? null : Math.round(n * 100) / 100; }
  function byId(list) { var o = {}; (list || []).forEach(function (x) { o[x.id] = x; }); return o; }

  /* ---------- answers ---------- */
  function normalize(cfg, a) {
    a = a || {};
    var units = {};
    (cfg.units || []).forEach(function (u) { units[u.id] = Math.max(u.min != null ? u.min : 0, Math.round(nonNeg((a.units || {})[u.id], u.default != null ? u.default : 1))); });
    var out = Object.assign({}, a, {
      units: units,
      caps: Object.assign({}, a.caps || {}),
      problems: Array.isArray(a.problems) ? a.problems.slice() : [],
      priorities: Array.isArray(a.priorities) ? a.priorities.slice() : [],
      weights: a.weights ? Object.assign({}, a.weights) : null,
      monthlyBudget: nonNeg(a.monthlyBudget),
      billing: a.billing === 'annual' ? 'annual' : 'monthly',
      years: [1, 3, 5].indexOf(+a.years) >= 0 ? +a.years : (cfg.defaultYears || 3),
      manualQuotes: Object.assign({}, a.manualQuotes || {}),
      planOverride: Object.assign({}, a.planOverride || {})
    });
    Object.keys(out.caps).forEach(function (k) { if (out.caps[k] !== 'E' && out.caps[k] !== 'P') delete out.caps[k]; });
    Object.keys(out.manualQuotes).forEach(function (k) {
      var v = out.manualQuotes[k];
      if (v === '' || v == null || !isFinite(parseFloat(v))) delete out.manualQuotes[k]; else out.manualQuotes[k] = nonNeg(v);
    });
    return out;
  }
  function requirements(a, level) { return Object.keys(a.caps).filter(function (k) { return a.caps[k] === level; }); }

  /* ---------- pricing ---------- */
  // One price block: {base, perUnit:{unitId: price}, included:{unitId: n}, min:{unitId: n}}
  function block(b, units, unitDefs) {
    if (!b) return null;
    var amt = b.base || 0, parts = [];
    if (b.base) parts.push({ label: b.baseLabel || 'Base price', amount: b.base });
    Object.keys(b.perUnit || {}).forEach(function (u) {
      var have = units[u] != null ? units[u] : 1;
      var billed = Math.max(have - ((b.included || {})[u] || 0), (b.min || {})[u] || 0, 0);
      var p = b.perUnit[u] * billed;
      if (billed) {
        var def = byId(unitDefs)[u] || { many: u, one: u };
        // a money-sized unit (such as referred sales) is priced as a percentage of it
        if (def.money) parts.push({ label: round2(b.perUnit[u] * 100) + '% of $' + billed.toLocaleString('en-US') + ' ' + def.many, amount: round2(p) });
        else parts.push({ label: billed + ' ' + (billed === 1 ? def.one : def.many) + ' × $' + b.perUnit[u] + ((b.min || {})[u] && have < b.min[u] ? ' (minimum ' + b.min[u] + ')' : ''), amount: round2(p) });
      }
      amt += p;
    });
    return { amount: round2(amt), parts: parts };
  }
  // recurring cost per month for a plan, honouring the billing choice
  function recurring(plan, units, billing, unitDefs) {
    var m = block(plan.monthly, units, unitDefs), y = block(plan.annual, units, unitDefs);
    if (billing === 'annual' && y) return { monthly: round2(y.amount / 12), parts: y.parts, billedAs: 'annual' };
    if (m) return { monthly: m.amount, parts: m.parts, billedAs: 'monthly' };
    if (y) return { monthly: round2(y.amount / 12), parts: y.parts, billedAs: 'annual' };
    return { monthly: 0, parts: [], billedAs: 'none' };
  }
  function planCost(product, plan, units, opts, unitDefs) {
    if (plan.priceStatus === 'quote') return { total: null, monthly: null, upfront: null, parts: [], status: 'quote' };
    var r = recurring(plan, units, opts.billing, unitDefs);
    var up = block(plan.upfront, units, unitDefs) || { amount: 0, parts: [] };
    var total = round2(up.amount + r.monthly * 12 * opts.years);
    return { total: total, monthly: r.monthly, upfront: up.amount, upfrontParts: up.parts, parts: r.parts, billedAs: r.billedAs, status: plan.priceStatus || 'verified' };
  }
  function addonCost(addon, units, unitDefs) {
    if (!addon || addon.quote) return null;
    var b = block(addon.monthly || { base: 0 }, units, unitDefs);
    return b.amount;
  }

  /* ---------- one capability on one plan ---------- */
  function resolveCap(product, capId, planIdx) {
    var e = (product.caps || {})[capId], plans = product.plans || [];
    if (!e) return { state: 'unverified', via: 'nv' };
    if (e.s === 'inc') return { state: 'met', via: 'inc' };
    if (e.s === 'tier') {
      var need = -1; for (var i = 0; i < plans.length; i++) if (plans[i].id === e.plan) need = i;
      if (need < 0 || planIdx >= need) return { state: 'met', via: 'tier' };
      return { state: 'fail', via: 'tier', needPlan: e.plan };
    }
    if (e.s === 'addon') {
      var ad = (product.addons || {})[e.addon];
      if (ad && ad.availableOn && ad.availableOn.indexOf(plans[planIdx].id) < 0) return { state: 'fail', via: 'addon' };
      return { state: 'met', via: 'addon', addon: e.addon };
    }
    if (e.s === 'int') return { state: 'met', via: 'int', addon: e.addon || null };
    if (e.s === 'nv') return { state: 'unverified', via: 'nv' };
    return { state: 'fail', via: e.s }; // na, planned
  }
  function capacityProblem(plan, units, unitDefs) {
    var L = (plan.limits || {}).max || {};
    var defs = byId(unitDefs);
    for (var u in L) if (units[u] != null && units[u] > L[u]) return 'up to ' + L[u] + ' ' + (L[u] === 1 ? (defs[u] || {}).one || u : (defs[u] || {}).many || u);
    return null;
  }

  /* ---------- one product ---------- */
  function evaluateProduct(cfg, product, a, opts) {
    opts = { billing: a.billing, years: a.years, units: opts && opts.units || a.units };
    var units = opts.units, ess = requirements(a, 'E'), pref = requirements(a, 'P'), plans = product.plans || [];
    var cands = plans.map(function (plan, i) {
      var met = [], failed = [], unv = [], ints = [], addons = {};
      ess.forEach(function (c) {
        var r = resolveCap(product, c, i);
        if (r.state === 'met') { met.push(c); if (r.addon) addons[r.addon] = 1; if (r.via === 'int') ints.push({ cap: c, addon: r.addon }); }
        else if (r.state === 'fail') failed.push({ cap: c, why: r.via, needPlan: r.needPlan });
        else unv.push(c);
      });
      var pc = planCost(product, plan, units, opts, cfg.units);
      var addonList = [], monthly = pc.monthly;
      Object.keys(addons).forEach(function (id) {
        var ad = product.addons[id], v = addonCost(ad, units, cfg.units);
        addonList.push({ id: id, name: ad.name, monthly: v, quote: v == null, integration: ints.some(function (x) { return x.addon === id; }) });
        monthly = monthly == null || v == null ? null : monthly + v;
      });
      var total = monthly == null || pc.upfront == null ? null : round2(pc.upfront + monthly * 12 * opts.years);
      return { idx: i, plan: plan, capacity: capacityProblem(plan, units, cfg.units), met: met, failed: failed, unverified: unv,
        integrations: ints, addons: addonList, cost: pc, monthly: monthly == null ? null : round2(monthly), total: total };
    });
    if (!cands.length) return null;
    var feasible = cands.filter(function (c) { return !c.capacity && !c.failed.length; });
    var forced = a.planOverride[product.id], pick = forced ? cands.filter(function (c) { return c.plan.id === forced; })[0] : null;
    var chosenBy = pick ? 'you' : 'engine';
    if (!pick && feasible.length) pick = feasible.slice().sort(function (x, y) {
      return (x.total == null ? Infinity : x.total) - (y.total == null ? Infinity : y.total) || x.idx - y.idx; })[0];
    if (!pick) pick = cands.slice().sort(function (x, y) {
      return (x.capacity ? 1 : 0) - (y.capacity ? 1 : 0) || x.failed.length - y.failed.length || y.idx - x.idx; })[0];

    var manual = a.manualQuotes[product.id];
    var monthly = pick.monthly, total = pick.total, upfront = pick.cost.upfront, costStatus = pick.cost.status;
    if (pick.addons.some(function (x) { return x.quote; })) costStatus = 'quote';
    if (manual != null) { monthly = manual; upfront = upfront || 0; total = round2(upfront + manual * 12 * opts.years); costStatus = 'manual'; }
    var floor = null;
    if (total == null && pick.cost.monthly != null) {
      floor = pick.cost.monthly; pick.addons.forEach(function (x) { if (x.monthly != null) floor += x.monthly; }); floor = round2(floor);
    }
    var status = pick.capacity || pick.failed.length ? 'unsuitable' : (pick.unverified.length ? 'verify' : 'fit');
    var confirms = [];
    ess.concat(pref).forEach(function (c) { var e = product.caps[c]; if (e && e.confirm) confirms.push({ cap: c, text: e.confirm }); });
    var prefRes = pref.map(function (c) {
      var r = resolveCap(product, c, pick.idx), e = product.caps[c] || {}, st;
      if (r.state === 'met' && (r.via === 'inc' || r.via === 'tier')) st = 'met';
      else if (r.state === 'met' && r.via === 'int') st = 'int';
      else if (r.state === 'met') st = pick.addons.some(function (x) { return x.id === r.addon; }) ? 'met' : 'extra';
      else if (r.state === 'fail' && e.s === 'tier') st = 'extra';
      else if (r.state === 'fail') st = 'missing';
      else st = 'unverified';
      return { cap: c, state: st };
    });
    return {
      id: product.id, name: product.name, product: product, plan: pick.plan, planIdx: pick.idx, planChosenBy: chosenBy,
      status: status, capacity: pick.capacity, essentials: ess, met: pick.met, failed: pick.failed, unverified: pick.unverified,
      integrations: pick.integrations, addons: pick.addons, preferred: prefRes, confirms: confirms,
      parts: pick.cost.parts, upfrontParts: pick.cost.upfrontParts || [], billedAs: pick.cost.billedAs,
      monthly: monthly == null ? null : round2(monthly), upfront: upfront, total: total,
      perMonth: total == null ? null : round2(total / (12 * opts.years)), years: opts.years,
      costFloor: floor, costStatus: costStatus, trialDays: pick.plan.trialDays || 0, units: units
    };
  }

  /* ---------- weights and score ---------- */
  function weights(cfg, a) {
    var w = {};
    cfg.categories.forEach(function (c) { w[c.id] = c.weight; });
    if (a.weights) Object.keys(a.weights).forEach(function (k) { if (k in w) w[k] = nonNeg(a.weights[k]); });
    else {
      var pri = byId(cfg.priorities);
      a.priorities.forEach(function (p) { var b = (pri[p] || {}).boost || {}; Object.keys(b).forEach(function (k) { if (k in w) w[k] += b[k]; }); });
    }
    var total = Object.keys(w).reduce(function (s, k) { return s + w[k]; }, 0);
    if (!total) { cfg.categories.forEach(function (c) { w[c.id] = c.weight; }); total = Object.keys(w).reduce(function (s, k) { return s + w[k]; }, 0) || 1; }
    var keys = Object.keys(w), raw = keys.map(function (k) { return w[k] * 100 / total; });
    var fl = raw.map(Math.floor), left = 100 - fl.reduce(function (s, x) { return s + x; }, 0);
    raw.map(function (x, i) { return { i: i, r: x - fl[i] }; }).sort(function (x, y) { return y.r - x.r || x.i - y.i; })
      .slice(0, left).forEach(function (o) { fl[o.i] += 1; });
    var out = {}; keys.forEach(function (k, i) { out[k] = fl[i]; });
    return out;
  }
  function ratingFromRatio(r) { if (r <= 0.5) return 5; if (r <= 0.75) return 4; if (r <= 1) return 3; if (r <= 1.25) return 2; if (r <= 1.5) return 1; return 0; }
  function score(cfg, a, ev, w, cheapest) {
    var capCat = {}; cfg.capabilities.forEach(function (c) { capCat[c.id] = c.cat; });
    var rows = [], evalW = 0, applW = 0, sum = 0;
    cfg.categories.forEach(function (cat) {
      var weight = w[cat.id] || 0, row = { id: cat.id, label: cat.label, weight: weight, rating: null, note: '' };
      if (cat.type === 'notEvaluated') { row.note = cat.why || 'Not evaluated'; applW += weight; rows.push(row); return; }
      if (cat.type === 'cost') {
        applW += weight;
        if (ev.perMonth == null) row.note = 'Price needs a quote — enter one in the cost calculator.';
        else if (a.monthlyBudget > 0) { row.rating = ratingFromRatio(ev.perMonth / a.monthlyBudget); row.note = 'Average monthly cost over ' + ev.years + ' year' + (ev.years > 1 ? 's' : '') + ' compared with your budget of $' + round2(a.monthlyBudget) + '/month.'; }
        else if (cheapest != null) {
          // costs within a few dollars a month of the cheapest option count as equal, so $0 vs $1/month is not a 5-to-0 gap
          var ref = Math.max(cheapest, cfg.costReference != null ? cfg.costReference : 2);
          row.rating = ev.perMonth <= ref ? 5 : Math.round(5 * ref / ev.perMonth * 10) / 10;
          row.note = 'Average monthly cost compared with the lowest-cost suitable option (no budget entered).';
        }
        else row.note = 'No comparison available.';
      } else {
        var caps = Object.keys(a.caps).filter(function (k) { return capCat[k] === cat.id; });
        if (!caps.length) { row.note = 'You did not mark any requirements in this area.'; row.na = true; rows.push(row); return; }
        applW += weight;
        var pw = 0, pts = 0, skipped = 0;
        caps.forEach(function (c) {
          var isE = a.caps[c] === 'E', wt = isE ? 2 : 1, p = null;
          if (isE) p = ev.met.indexOf(c) >= 0 ? (ev.integrations.some(function (x) { return x.cap === c; }) ? 0.75 : 1) : ev.unverified.indexOf(c) >= 0 ? null : 0;
          else { var pr = ev.preferred.filter(function (x) { return x.cap === c; })[0]; p = !pr ? null : { met: 1, int: 0.75, extra: 0.5, missing: 0 }[pr.state]; if (p === undefined) p = null; }
          if (p == null) { skipped++; return; }
          pw += wt; pts += p * wt;
        });
        if (!pw) row.note = 'Not evaluated — the requirements you marked here are not verified for this product.';
        else { row.rating = Math.round(5 * pts / pw * 10) / 10; row.note = skipped ? skipped + ' requirement' + (skipped > 1 ? 's' : '') + ' not verified and left out.' : ''; }
      }
      if (row.rating != null) { evalW += weight; sum += row.rating / 5 * weight; }
      rows.push(row);
    });
    var coverage = applW ? Math.round(evalW / applW * 100) : 0, total = evalW ? Math.round(sum / evalW * 100) : null;
    return { rows: rows, score: coverage >= 50 ? total : null, rawScore: total, coverage: coverage };
  }

  /* ---------- notices from the config ---------- */
  function noticeApplies(n, a) {
    var w = n.when || {};
    if (w.answer) { var v = a[w.answer]; if (w.in && w.in.indexOf(v) < 0) return false; if (w.notIn && w.notIn.indexOf(v) >= 0) return false; }
    if (w.unit) { var u = a.units[w.unit]; if (w.max != null && !(u <= w.max)) return false; if (w.min != null && !(u >= w.min)) return false; }
    if (w.cap) { if (w.level ? a.caps[w.cap] !== w.level : !a.caps[w.cap]) return false; }
    if (w.notCap && a.caps[w.notCap] === 'E') return false;
    if (w.chip) { if ((a[w.chip.field] || []).indexOf(w.chip.value) < 0) return false; }
    return !!(w.answer || w.unit || w.cap || w.chip || n.always);
  }

  var GROUP = { fit: 0, verify: 1, unsuitable: 2 };
  function assess(cfg, answers) {
    var a = normalize(cfg, answers);
    var evs = cfg.products.map(function (p) { return evaluateProduct(cfg, p, a); }).filter(Boolean);
    // cost is compared with the cheapest product that fits; if none fits yet, with the cheapest that might
    var pool = evs.filter(function (e) { return e.status === 'fit' && e.perMonth != null; });
    if (!pool.length) pool = evs.filter(function (e) { return e.status !== 'unsuitable' && e.perMonth != null; });
    var known = pool.map(function (e) { return e.perMonth; });
    var cheapest = known.length ? Math.min.apply(null, known) : null, w = weights(cfg, a);
    evs.forEach(function (e) { var s = score(cfg, a, e, w, cheapest); e.scoreRows = s.rows; e.score = s.score; e.rawScore = s.rawScore; e.coverage = s.coverage; });
    var ess = requirements(a, 'E');
    evs.sort(function (x, y) {
      if (!ess.length) return x.name < y.name ? -1 : x.name > y.name ? 1 : 0;
      return GROUP[x.status] - GROUP[y.status] || (x.total == null ? 1 : 0) - (y.total == null ? 1 : 0) ||
        (y.score == null ? -1 : y.score) - (x.score == null ? -1 : x.score) ||
        (x.total == null ? Infinity : x.total) - (y.total == null ? Infinity : y.total) || (x.name < y.name ? -1 : x.name > y.name ? 1 : 0);
    });
    var fits = evs.filter(function (e) { return e.status === 'fit'; });
    var lowest = fits.filter(function (e) { return e.total != null; }).sort(function (x, y) { return x.total - y.total; })[0] || null;
    var res = { answers: a, weights: w, results: evs, essentials: ess, best: ess.length ? fits[0] || null : null,
      lowestCost: ess.length ? lowest : null, combos: [], notices: [] };
    if (!ess.length) res.notices.push({ id: 'no-essentials', text: 'Mark at least one capability as Essential to get a recommendation. Until then, products are listed alphabetically.' });
    if (ess.length && !fits.length) {
      res.combos = combinations(cfg, a);
      res.notices.push({ id: 'no-single', text: 'No single product meets all of your essential requirements with verified evidence.' });
    }
    (cfg.notices || []).forEach(function (n) { if (noticeApplies(n, a)) res.notices.push({ id: n.id, text: n.text }); });
    return res;
  }
  function combinations(cfg, a) {
    var ess = requirements(a, 'E'), parts = [];
    cfg.products.forEach(function (p) {
      var met = ess.filter(function (c) { return (p.plans || []).some(function (pl, i) { return resolveCap(p, c, i).state === 'met' && !capacityProblem(pl, a.units, cfg.units); }); });
      if (!met.length) return;
      var one = evaluateProduct(cfg, p, normalize(cfg, Object.assign({}, a, { caps: met.reduce(function (o, c) { o[c] = 'E'; return o; }, {}) })));
      parts.push({ id: p.id, name: p.name, met: met, total: one.total, plan: one.plan.name });
    });
    var out = [];
    for (var i = 0; i < parts.length; i++) for (var j = i + 1; j < parts.length; j++) {
      var x = parts[i], y = parts[j];
      if (x.met.length === ess.length || y.met.length === ess.length) continue;
      if (!ess.every(function (c) { return x.met.indexOf(c) >= 0 || y.met.indexOf(c) >= 0; })) continue;
      out.push({ products: [x, y], total: x.total == null || y.total == null ? null : round2(x.total + y.total) });
    }
    out.sort(function (p, q) { return (p.total == null ? Infinity : p.total) - (q.total == null ? Infinity : q.total); });
    return out.slice(0, 3);
  }

  /* ---------- live prices from the Hub (prices.json) ---------- */
  // A plan can name the prices.json plan(s) it follows (one object or a list): "hub": {"app": "<app id>", "plan": "onetime", "as": "upfront"|"monthly"|"annual"}.
  // Only plans whose app is marked available for purchase are updated, so a typo never zeroes a price.
  function applyHubPrices(cfg, file) {
    var out = JSON.parse(JSON.stringify(cfg));
    var P = (file && file.prices) || {};
    out.products.forEach(function (p) {
      (p.plans || []).forEach(function (pl) {
        [].concat(pl.hub || []).forEach(function (h) {
          var app = P[h.app]; if (!app || !Array.isArray(app.plans)) return;
          var hp = app.plans.filter(function (x) { return x.key === h.plan; })[0];
          if (!hp || !isFinite(+hp.amount) || +hp.amount <= 0) return;
          var key = h.as || 'monthly', b = pl[key] = pl[key] || {};
          if (h.perUnit) { b.perUnit = b.perUnit || {}; b.perUnit[h.perUnit] = +hp.amount; } else b.base = +hp.amount;
          pl.priceFromHub = true;
        });
      });
    });
    return out;
  }

  /* ---------- data checks ---------- */
  var STATUSES = ['inc', 'tier', 'addon', 'int', 'na', 'nv', 'planned'];
  function validate(cfg) {
    var errs = [], cats = byId(cfg.categories), caps = byId(cfg.capabilities), unitIds = byId(cfg.units);
    var wsum = cfg.categories.reduce(function (s, c) { return s + c.weight; }, 0);
    if (wsum !== 100) errs.push('category weights add to ' + wsum + ', not 100');
    cfg.capabilities.forEach(function (c) { if (!cats[c.cat]) errs.push('capability ' + c.id + ' has unknown category ' + c.cat); });
    if (!cfg.ownership || !cfg.ownership.product) errs.push('ownership disclosure missing');
    cfg.products.forEach(function (p) {
      if (!p.plans || !p.plans.length) errs.push(p.id + ' has no plans');
      (p.plans || []).forEach(function (pl) {
        if (pl.priceStatus !== 'quote' && !pl.monthly && !pl.annual && !pl.upfront) errs.push(p.id + '/' + pl.id + ' has no price');
        if (pl.src && !cfg.sources[pl.src]) errs.push(p.id + '/' + pl.id + ' unknown source ' + pl.src);
        ['monthly', 'annual', 'upfront'].forEach(function (k) { Object.keys((pl[k] || {}).perUnit || {}).forEach(function (u) { if (!unitIds[u]) errs.push(p.id + '/' + pl.id + ' prices unknown unit ' + u); }); });
      });
      cfg.capabilities.forEach(function (c) { if (!p.caps[c.id]) errs.push(p.id + ' is missing capability ' + c.id); });
      Object.keys(p.caps).forEach(function (k) {
        var e = p.caps[k];
        if (!caps[k]) errs.push(p.id + ' has unknown capability ' + k);
        if (STATUSES.indexOf(e.s) < 0) errs.push(p.id + '/' + k + ' bad status ' + e.s);
        if (!cfg.sources[e.src]) errs.push(p.id + '/' + k + ' unknown source ' + e.src);
        if (e.s === 'tier' && !(p.plans || []).some(function (x) { return x.id === e.plan; })) errs.push(p.id + '/' + k + ' tier names unknown plan');
        if (e.s === 'addon' && !(p.addons || {})[e.addon]) errs.push(p.id + '/' + k + ' unknown add-on');
      });
    });
    Object.keys(cfg.sources).forEach(function (k) { var s = cfg.sources[k]; if (!s.url || !s.reviewed || !s.title) errs.push('source ' + k + ' incomplete'); });
    (cfg.problems || []).forEach(function (pr) { pr.caps.forEach(function (c) { if (!caps[c]) errs.push('problem ' + pr.id + ' names unknown capability ' + c); }); });
    (cfg.examples || []).forEach(function (x) { Object.keys(x.answers.caps || {}).forEach(function (c) { if (!caps[c]) errs.push('example ' + x.id + ' names unknown capability ' + c); }); });
    return errs;
  }

  var API = { normalize: normalize, evaluateProduct: evaluateProduct, assess: assess, weights: weights, score: score,
    resolveCap: resolveCap, applyHubPrices: applyHubPrices, validate: validate, requirements: requirements };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.ATTFit = API;
})(typeof window !== 'undefined' ? window : this);
