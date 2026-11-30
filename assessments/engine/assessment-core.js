/* ============================================================
   Across the Table — Assessment Engine: CORE LOGIC
   /assessments/engine/assessment-core.js

   Pure functions only: no page, no DOM, no network. Everything a
   recommendation depends on is computed here from two inputs:
     cfg     — the assessment's config.json (products, plans, pricing,
               capabilities, categories, sources)
     answers — what the visitor entered
   The same file runs in the browser (window.ATTCore) and in Node
   for the automated tests (require('./assessment-core.js')).

   NEUTRALITY RULE: nothing in this file may look at which product
   the publisher owns. cfg.ownedProductId is used only by the page,
   to print the ownership disclosure. The tests check this.
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ATTCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MET_STATES = { inc: 1, tier: 1, addon: 1, int: 1 };

  /* ---------- small helpers ---------- */
  function num(v, d) {
    var n = typeof v === 'number' ? v : parseFloat(v);
    return isFinite(n) ? n : (d === undefined ? 0 : d);
  }
  function nonNeg(v, d) { return Math.max(0, num(v, d)); }
  function round2(n) { return n == null ? null : Math.round(n * 100) / 100; }
  function byId(list) { var o = {}; (list || []).forEach(function (x) { o[x.id] = x; }); return o; }

  /* ---------- answers ---------- */
  function normalize(a) {
    a = a || {};
    var out = {
      industry: a.industry || '', stage: a.stage || '',
      ft: nonNeg(a.ft), pt: nonNeg(a.pt), seasonal: nonNeg(a.seasonal),
      contractors: nonNeg(a.contractors), remote: nonNeg(a.remote),
      locations: Math.max(1, Math.round(nonNeg(a.locations, 1)) || 1),
      states: Array.isArray(a.states) ? a.states.slice() : [],
      growthPct: num(a.growthPct, 0),
      plannedLocations: Math.round(nonNeg(a.plannedLocations)),
      current: Array.isArray(a.current) ? a.current.slice() : [],
      hasPayroll: a.hasPayroll || '',
      problems: Array.isArray(a.problems) ? a.problems.slice() : [],
      caps: Object.assign({}, a.caps || {}),
      monthlyBudget: nonNeg(a.monthlyBudget), annualBudget: nonNeg(a.annualBudget),
      implBudget: nonNeg(a.implBudget), adminStaff: nonNeg(a.adminStaff),
      admins: Math.max(1, Math.round(nonNeg(a.admins, 1)) || 1),
      curSoftware: nonNeg(a.curSoftware), hoursNow: nonNeg(a.hoursNow), hoursAfter: nonNeg(a.hoursAfter),
      rate: nonNeg(a.rate), timeline: a.timeline || '',
      priorities: Array.isArray(a.priorities) ? a.priorities.slice() : [],
      weights: a.weights ? Object.assign({}, a.weights) : null,
      billing: a.billing === 'annual' ? 'annual' : 'monthly',
      promos: !!a.promos,
      manualQuotes: Object.assign({}, a.manualQuotes || {}),
      planOverride: Object.assign({}, a.planOverride || {}),
      extraAddons: Object.assign({}, a.extraAddons || {}),
      oneTime: Object.assign({ implementation: 0, training: 0, migration: 0, integration: 0, termination: 0 }, a.oneTime || {}),
      recurring: Object.assign({ maintenance: 0, support: 0, otherSoftware: 0 }, a.recurring || {})
    };
    Object.keys(out.oneTime).forEach(function (k) { out.oneTime[k] = nonNeg(out.oneTime[k]); });
    Object.keys(out.recurring).forEach(function (k) { out.recurring[k] = nonNeg(out.recurring[k]); });
    Object.keys(out.manualQuotes).forEach(function (k) {
      var v = out.manualQuotes[k];
      if (v === '' || v == null || !isFinite(parseFloat(v))) delete out.manualQuotes[k];
      else out.manualQuotes[k] = nonNeg(v);
    });
    return out;
  }
  function employees(a) { return a.ft + a.pt + a.seasonal; }
  function context(a, over) {
    var c = { employees: employees(a), contractors: a.contractors, locations: a.locations,
      admins: a.admins, states: Math.max(1, a.states.length) };
    return Object.assign(c, over || {});
  }
  function requirements(a, level) {
    return Object.keys(a.caps).filter(function (k) { return a.caps[k] === level; });
  }

  /* ---------- pricing ---------- */
  function promoActive(promo, today) {
    if (!promo) return false;
    if (!promo.expires) return true;
    return String(today || new Date().toISOString().slice(0, 10)) <= promo.expires;
  }
  function headcount(product, ctx) {
    return ctx.employees + (product.countsContractors ? ctx.contractors : 0);
  }
  // Monthly subscription cost of one plan. Returns {amount:null} when the price is not known.
  function planMonthly(product, plan, ctx, opts) {
    opts = opts || {};
    if (!plan || plan.priceStatus === 'quote' || !plan.monthly) return { amount: null, parts: [], status: 'quote' };
    var usePromo = opts.promos && plan.promo && promoActive(plan.promo, opts.today);
    var m = usePromo ? Object.assign({}, plan.monthly, plan.promo.monthly) : plan.monthly;
    var hc = headcount(product, ctx), parts = [], amt = 0;
    if (Array.isArray(m.tiers) && m.tiers.length) {
      var t = null;
      for (var i = 0; i < m.tiers.length; i++) { if (m.tiers[i].upTo == null || hc <= m.tiers[i].upTo) { t = m.tiers[i]; break; } }
      if (!t) return { amount: null, parts: [], status: 'quote' };
      if (t.flat != null) { amt = t.flat; parts.push({ label: 'Flat rate (' + (t.upTo ? 'up to ' + t.upTo : 'all') + ' employees)', amount: t.flat }); }
      else { amt = t.perEmployee * hc; parts.push({ label: hc + ' employees × $' + t.perEmployee, amount: amt }); }
    } else {
      if (m.base) { amt += m.base; parts.push({ label: 'Base subscription', amount: m.base }); }
      if (m.perEmployee != null) {
        var billed = Math.max(hc, m.minUsers || 0);
        var pe = m.perEmployee * billed; amt += pe;
        if (m.perEmployee) parts.push({ label: billed + (product.countsContractors && ctx.contractors ? ' people (incl. contractors)' : ' employees') + ' × $' + m.perEmployee + (m.minUsers && hc < m.minUsers ? ' (minimum ' + m.minUsers + ')' : ''), amount: pe });
      }
      if (m.perLocation != null) { var pl = m.perLocation * ctx.locations; amt += pl; if (m.perLocation) parts.push({ label: ctx.locations + ' location' + (ctx.locations > 1 ? 's' : '') + ' × $' + m.perLocation, amount: pl }); }
      if (m.perExtraLocation) { var exl = Math.max(0, ctx.locations - (m.includedLocations || 0)); if (exl) { var pex = m.perExtraLocation * exl; amt += pex; parts.push({ label: exl + ' extra location' + (exl > 1 ? 's' : '') + ' × $' + m.perExtraLocation, amount: pex }); } }
      if (m.perAdmin) { var pa = m.perAdmin * Math.max(0, ctx.admins - (m.includedAdmins || 0)); amt += pa; parts.push({ label: 'Administrators', amount: pa }); }
    }
    if (m.minimum && amt < m.minimum) { parts.push({ label: 'Minimum charge adjustment', amount: m.minimum - amt }); amt = m.minimum; }
    return { amount: round2(amt), parts: parts, status: plan.priceStatus || 'verified', promo: usePromo ? plan.promo.label : null };
  }
  function addonMonthly(addon, ctx) {
    if (!addon || addon.quote) return null;
    return round2((addon.monthly || 0) + (addon.perEmployee || 0) * ctx.employees +
      (addon.perLocation || 0) * ctx.locations + (addon.perState || 0) * ctx.states);
  }

  /* ---------- one capability on one plan ---------- */
  // -> {state:'met'|'fail'|'unverified', via, addon, plan}
  function resolveCap(product, capId, planIdx) {
    var e = (product.caps || {})[capId];
    var plans = product.plans || [];
    if (!e) return { state: 'unverified', via: 'nv' };
    if (e.s === 'inc') return { state: 'met', via: 'inc' };
    if (e.s === 'tier') {
      var need = -1;
      for (var i = 0; i < plans.length; i++) if (plans[i].id === e.plan) need = i;
      if (need < 0 || planIdx >= need) return { state: 'met', via: 'tier' };
      if (e.lowerPlanAddon) {
        var ad = (product.addons || {})[e.lowerPlanAddon];
        if (ad && (!ad.availableOn || ad.availableOn.indexOf(plans[planIdx].id) >= 0)) return { state: 'met', via: 'addon', addon: e.lowerPlanAddon };
      }
      return { state: 'fail', via: 'tier', needPlan: e.plan };
    }
    if (e.s === 'addon') {
      var a2 = (product.addons || {})[e.addon];
      if (a2 && a2.availableOn && a2.availableOn.indexOf(plans[planIdx].id) < 0) return { state: 'fail', via: 'addon' };
      return { state: 'met', via: 'addon', addon: e.addon };
    }
    if (e.s === 'int') return { state: 'met', via: 'int', addon: e.addon || null };
    if (e.s === 'nv') return { state: 'unverified', via: 'nv' };
    return { state: 'fail', via: e.s }; // na, planned
  }

  function capacityProblem(plan, ctx) {
    var L = plan.limits || {};
    if (L.maxEmployees != null && ctx.employees > L.maxEmployees) return 'up to ' + L.maxEmployees + ' employees';
    if (L.maxLocations != null && ctx.locations > L.maxLocations) return L.maxLocations + ' location' + (L.maxLocations > 1 ? 's' : '');
    if (L.maxStates != null && ctx.states > L.maxStates) return L.maxStates + ' state' + (L.maxStates > 1 ? 's' : '');
    return null;
  }

  /* ---------- one product ---------- */
  function evaluateProduct(product, a, opts) {
    opts = opts || {};
    var ctx = opts.ctx || context(a);
    var ess = requirements(a, 'E'), pref = requirements(a, 'P');
    var plans = product.plans || [];
    var candidates = [];
    plans.forEach(function (plan, i) {
      var cap = capacityProblem(plan, ctx);
      var addons = {}, met = [], failed = [], unv = [], ints = [];
      ess.forEach(function (c) {
        var r = resolveCap(product, c, i);
        if (r.state === 'met') { met.push(c); if (r.addon && r.via !== 'int') addons[r.addon] = 1; if (r.via === 'int') ints.push({ cap: c, addon: r.addon }); }
        else if (r.state === 'fail') failed.push({ cap: c, why: r.via, needPlan: r.needPlan });
        else unv.push(c);
      });
      var base = planMonthly(product, plan, ctx, opts);
      var cost = base.amount, addonList = [];
      Object.keys(addons).forEach(function (id) {
        var ad = product.addons[id], v = addonMonthly(ad, ctx);
        addonList.push({ id: id, name: ad.name, monthly: v, quote: v == null, src: ad.src, note: ad.note || '' });
        cost = (cost == null || v == null) ? null : cost + v;
      });
      ints.forEach(function (x) {
        var ad = x.addon && product.addons[x.addon];
        if (ad && !addonList.some(function (y) { return y.id === x.addon; })) {
          var v = addonMonthly(ad, ctx);
          addonList.push({ id: x.addon, name: ad.name, monthly: v, quote: v == null, src: ad.src, integration: true });
          cost = (cost == null || v == null) ? null : cost + v;
        }
      });
      candidates.push({ idx: i, plan: plan, capacity: cap, met: met, failed: failed, unverified: unv,
        integrations: ints, addons: addonList, base: base, monthly: cost == null ? null : round2(cost) });
    });

    // optional modules the visitor switched on in the cost calculator
    var extra = (a.extraAddons[product.id] || []).filter(function (id) { return (product.addons || {})[id]; });
    candidates.forEach(function (c) {
      extra.forEach(function (id) {
        if (c.addons.some(function (x) { return x.id === id; })) return;
        var ad = product.addons[id];
        if (ad.availableOn && ad.availableOn.indexOf(c.plan.id) < 0) return;
        var v = addonMonthly(ad, ctx);
        c.addons.push({ id: id, name: ad.name, monthly: v, quote: v == null, src: ad.src, note: ad.note || '', optional: true });
        c.monthly = (c.monthly == null || v == null) ? null : round2(c.monthly + v);
      });
    });

    var feasible = candidates.filter(function (c) { return !c.capacity && !c.failed.length; });
    var pick, forced = a.planOverride[product.id];
    var forcedPick = forced ? candidates.filter(function (c) { return c.plan.id === forced; })[0] : null;
    if (forcedPick) {
      pick = forcedPick;
    } else if (feasible.length) {
      pick = feasible.slice().sort(function (x, y) {
        var cx = x.monthly == null ? Infinity : x.monthly, cy = y.monthly == null ? Infinity : y.monthly;
        return cx - cy || x.idx - y.idx;
      })[0];
    } else {
      // nothing works: show the plan that comes closest, so the reasons are specific
      pick = candidates.slice().sort(function (x, y) {
        return (x.capacity ? 1 : 0) - (y.capacity ? 1 : 0) || x.failed.length - y.failed.length || y.idx - x.idx;
      })[0];
    }
    if (!pick) return null;

    // the part of the price that is known, even when an add-on still needs a quote
    var floor = pick.base.amount;
    if (floor != null) pick.addons.forEach(function (x) { if (x.monthly != null) floor += x.monthly; });
    var manual = a.manualQuotes[product.id];
    var monthly = pick.monthly, costStatus = pick.base.status;
    if (pick.addons.some(function (x) { return x.quote; })) costStatus = 'quote';
    if (manual != null) { monthly = manual; costStatus = 'manual'; }

    // annual cost
    var annual = null, annualStatus = costStatus, annualNote = '';
    if (monthly != null) {
      annual = monthly * 12;
      var an = pick.plan.annual;
      if (a.billing === 'annual' && an && manual == null) {
        var addonsMonthly = pick.addons.reduce(function (s, x) { return s + (x.monthly || 0); }, 0);
        if (an.price != null) {
          var exl2 = pick.plan.monthly && pick.plan.monthly.perExtraLocation ? Math.max(0, ctx.locations - (pick.plan.monthly.includedLocations || 0)) : 0;
          annual = an.price + exl2 * (an.perExtraLocation || 0) + addonsMonthly * 12; annualNote = 'Annual price';
        }
        else if (an.discountPct) { annual = (pick.base.amount * (1 - an.discountPct / 100) + addonsMonthly) * 12; annualNote = 'About ' + an.discountPct + '% annual discount'; }
        if (an.status === 'listed') annualStatus = 'listed';
      }
      annual = round2(annual);
    }

    var status = pick.capacity || pick.failed.length ? 'unsuitable' : (pick.unverified.length ? 'verify' : 'fit');
    var confirms = [];
    ess.concat(pref).forEach(function (c) { var e = product.caps[c]; if (e && e.confirm) confirms.push({ cap: c, text: e.confirm }); });

    // preferred requirements on the chosen plan
    var prefRes = pref.map(function (c) {
      var r = resolveCap(product, c, pick.idx), e = product.caps[c] || {};
      var st;
      if (r.state === 'met' && (r.via === 'inc' || r.via === 'tier')) st = 'met';
      else if (r.state === 'met' && r.via === 'int') st = 'int';
      else if (r.state === 'met') st = 'extra';           // needs an add-on not already counted
      else if (r.state === 'fail' && e.s === 'tier') st = 'extra'; // needs a higher plan
      else if (r.state === 'fail') st = 'missing';
      else st = 'unverified';
      if (st === 'extra' && r.addon && pick.addons.some(function (x) { return x.id === r.addon; })) st = 'met';
      return { cap: c, state: st };
    });

    return {
      id: product.id, name: product.name, product: product,
      plan: pick.plan, planIdx: pick.idx, status: status,
      capacity: pick.capacity, essentials: ess, met: pick.met, failed: pick.failed, unverified: pick.unverified,
      integrations: pick.integrations, addons: pick.addons, preferred: prefRes, confirms: confirms,
      base: pick.base, monthly: monthly == null ? null : round2(monthly), annual: annual,
      costFloor: monthly == null && floor != null ? round2(floor) : null,
      costStatus: costStatus, annualStatus: annualStatus, annualNote: annualNote,
      oneTime: pick.plan.oneTime || null, ctx: ctx, planChosenBy: forcedPick ? 'you' : 'engine'
    };
  }

  /* ---------- weights ---------- */
  function weights(cfg, a) {
    var w = {};
    cfg.categories.forEach(function (c) { w[c.id] = c.weight; });
    if (a.weights) {
      Object.keys(a.weights).forEach(function (k) { if (k in w) w[k] = nonNeg(a.weights[k]); });
    } else {
      var pri = byId(cfg.priorities);
      a.priorities.forEach(function (p) {
        var b = (pri[p] || {}).boost || {};
        Object.keys(b).forEach(function (k) { if (k in w) w[k] += b[k]; });
      });
    }
    // normalise to 100 using largest remainder, so the shown weights always add up
    var total = Object.keys(w).reduce(function (s, k) { return s + w[k]; }, 0);
    if (!total) { cfg.categories.forEach(function (c) { w[c.id] = c.weight; }); total = 100; }
    var keys = Object.keys(w), raw = keys.map(function (k) { return w[k] * 100 / total; });
    var fl = raw.map(Math.floor), left = 100 - fl.reduce(function (s, x) { return s + x; }, 0);
    raw.map(function (x, i) { return { i: i, r: x - fl[i] }; }).sort(function (x, y) { return y.r - x.r || x.i - y.i; })
      .slice(0, left).forEach(function (o) { fl[o.i] += 1; });
    var out = {}; keys.forEach(function (k, i) { out[k] = fl[i]; });
    return out;
  }

  function ratingFromRatio(r) {
    if (r <= 0.5) return 5; if (r <= 0.75) return 4; if (r <= 1) return 3;
    if (r <= 1.25) return 2; if (r <= 1.5) return 1; return 0;
  }

  /* ---------- score one evaluated product ---------- */
  // cheapest: lowest known monthly among products that are not unsuitable (used when no budget is given)
  function score(cfg, a, ev, w, cheapest) {
    var capCat = {}; cfg.capabilities.forEach(function (c) { capCat[c.id] = c.cat; });
    var rows = [], evalW = 0, applW = 0, sum = 0;
    cfg.categories.forEach(function (cat) {
      var weight = w[cat.id] || 0, row = { id: cat.id, label: cat.label, weight: weight, rating: null, note: '' };
      if (cat.type === 'notEvaluated') { row.note = cat.why || 'Not evaluated'; applW += weight; rows.push(row); return; }
      if (cat.type === 'cost') {
        applW += weight;
        if (ev.monthly == null) row.note = 'Price needs a quote — enter one in the cost calculator.';
        else {
          var budget = a.monthlyBudget || (a.annualBudget ? a.annualBudget / 12 : 0);
          if (budget > 0) { row.rating = ratingFromRatio(ev.monthly / budget); row.note = 'Compared with your budget of $' + round2(budget) + '/month.'; }
          else if (cheapest != null) { row.rating = ev.monthly <= 0 ? 5 : Math.round(5 * Math.min(1, (cheapest || 0) / ev.monthly) * 10) / 10; row.note = 'Compared with the lowest-cost suitable option (no budget entered).'; }
          else row.note = 'No comparison available.';
          if (ev.costStatus === 'third_party') row.note += ' Price from an independent listing.';
          if (ev.costStatus === 'starting') row.note += ' Published starting price.';
        }
      } else {
        var caps = Object.keys(a.caps).filter(function (k) { return capCat[k] === cat.id && (a.caps[k] === 'E' || a.caps[k] === 'P'); });
        if (!caps.length) { row.note = 'You did not mark any requirements in this area.'; row.na = true; rows.push(row); return; }
        applW += weight;
        var pw = 0, pts = 0, skipped = 0;
        caps.forEach(function (c) {
          var isE = a.caps[c] === 'E', wt = isE ? 2 : 1, p = null;
          if (isE) {
            if (ev.met.indexOf(c) >= 0) p = ev.integrations.some(function (x) { return x.cap === c; }) ? 0.75 : 1;
            else if (ev.unverified.indexOf(c) >= 0) p = null;
            else p = 0;
          } else {
            var pr = ev.preferred.filter(function (x) { return x.cap === c; })[0];
            p = !pr ? null : pr.state === 'met' ? 1 : pr.state === 'int' ? 0.75 : pr.state === 'extra' ? 0.5 : pr.state === 'missing' ? 0 : null;
          }
          if (p == null) { skipped++; return; }
          pw += wt; pts += p * wt;
        });
        if (!pw) row.note = 'Not evaluated — the requirements you marked here are not verified for this product.';
        else { row.rating = Math.round(5 * pts / pw * 10) / 10; row.note = skipped ? skipped + ' requirement' + (skipped > 1 ? 's' : '') + ' not verified and left out.' : ''; }
      }
      if (row.rating != null) { evalW += weight; sum += row.rating / 5 * weight; }
      rows.push(row);
    });
    var coverage = applW ? Math.round(evalW / applW * 100) : 0;
    var total = evalW ? Math.round(sum / evalW * 100) : null;
    return { rows: rows, score: coverage >= 50 ? total : null, rawScore: total, coverage: coverage };
  }

  var GROUP = { fit: 0, verify: 1, unsuitable: 2 };

  /* ---------- whole assessment ---------- */
  function assess(cfg, answers, opts) {
    var a = normalize(answers);
    opts = opts || {};
    var evs = cfg.products.map(function (p) { return evaluateProduct(p, a, opts); }).filter(Boolean);
    var known = evs.filter(function (e) { return e.status !== 'unsuitable' && e.monthly != null; }).map(function (e) { return e.monthly; });
    var cheapest = known.length ? Math.min.apply(null, known) : null;
    var w = weights(cfg, a);
    evs.forEach(function (e) { var s = score(cfg, a, e, w, cheapest); e.scoreRows = s.rows; e.score = s.score; e.rawScore = s.rawScore; e.coverage = s.coverage; });
    // Within a group, a product whose price is unknown cannot be called the better buy,
    // so known prices come first. A visitor can enter a quote to put it back in the comparison.
    evs.sort(function (x, y) {
      return GROUP[x.status] - GROUP[y.status] ||
        (x.monthly == null ? 1 : 0) - (y.monthly == null ? 1 : 0) ||
        (y.score == null ? -1 : y.score) - (x.score == null ? -1 : x.score) ||
        (x.monthly == null ? Infinity : x.monthly) - (y.monthly == null ? Infinity : y.monthly) ||
        (x.name < y.name ? -1 : x.name > y.name ? 1 : 0);
    });
    var ess = requirements(a, 'E');
    var fits = evs.filter(function (e) { return e.status === 'fit'; });
    var lowest = fits.filter(function (e) { return e.monthly != null; }).sort(function (x, y) { return x.monthly - y.monthly; })[0] || null;
    var res = {
      answers: a, weights: w, results: evs, essentials: ess,
      best: ess.length ? (fits[0] || null) : null,
      lowestCost: ess.length ? lowest : null,
      alternatives: ess.length ? evs.filter(function (e) { return e !== fits[0] && e.status !== 'unsuitable'; }) : [],
      combos: [], notices: []
    };
    if (!ess.length) res.notices.push({ id: 'no-essentials', text: 'Mark at least one capability as Essential in Step 4 to get a recommendation. Until then, products are listed alphabetically.' });
    if (ess.length && !fits.length) {
      res.combos = combinations(cfg, a, opts);
      res.notices.push({ id: 'no-single', text: 'No single application meets all of your essential requirements with verified evidence.' });
    }
    if (employees(a) === 0 || a.stage === 'preparing') {
      res.notices.push({ id: 'maybe-not-yet', text: 'You may not need paid HR software yet. Before your first hire, focus on getting an EIN, workers\' compensation insurance, your state registrations and a written onboarding checklist. The readiness checklist below walks through it. Free plans (for example Homebase Basic or Zoho People Free) can cover the basics while you grow.' });
    }
    if (a.hasPayroll === 'yes' && (a.caps.payroll_full === 'E' || a.caps.payroll_tax === 'E')) {
      res.notices.push({ id: 'has-payroll', text: 'You told us you already have a payroll provider but marked payroll processing as essential. If your current provider works, you may not need a second full-service payroll platform — set those to "Not currently needed" to see options without paying twice.' });
    }
    if (!ess.length) {
      res.results.sort(function (x, y) { return x.name < y.name ? -1 : x.name > y.name ? 1 : 0; });
    }
    return res;
  }

  // two-product combinations that together meet every essential requirement
  function combinations(cfg, a, opts) {
    var ess = requirements(a, 'E');
    if (!ess.length) return [];
    // per product: the cheapest plan meeting the most essentials (capacity respected)
    var parts = cfg.products.map(function (p) {
      var ctx = context(a), best = null;
      (p.plans || []).forEach(function (plan, i) {
        if (capacityProblem(plan, ctx)) return;
        var met = ess.filter(function (c) { return resolveCap(p, c, i).state === 'met'; });
        var one = evaluateProduct(p, normalize(Object.assign({}, a, { caps: met.reduce(function (o, c) { o[c] = 'E'; return o; }, {}) })), opts);
        if (!one) return;
        var cand = { id: p.id, name: p.name, met: met, monthly: one.monthly, plan: one.plan.name, integrations: one.integrations };
        if (!best || met.length > best.met.length || (met.length === best.met.length && (cand.monthly == null ? Infinity : cand.monthly) < (best.monthly == null ? Infinity : best.monthly))) best = cand;
      });
      return best;
    }).filter(function (x) { return x && x.met.length; });
    var out = [];
    for (var i = 0; i < parts.length; i++) for (var j = i + 1; j < parts.length; j++) {
      var x = parts[i], y = parts[j];
      var covered = ess.every(function (c) { return x.met.indexOf(c) >= 0 || y.met.indexOf(c) >= 0; });
      if (!covered || x.met.length === ess.length || y.met.length === ess.length) continue;
      out.push({ products: [x, y], monthly: x.monthly == null || y.monthly == null ? null : round2(x.monthly + y.monthly) });
    }
    out.sort(function (p, q) { return (p.monthly == null ? Infinity : p.monthly) - (q.monthly == null ? Infinity : q.monthly); });
    return out.slice(0, 3);
  }

  /* ---------- growth ---------- */
  function growth(cfg, answers, opts, years) {
    var a = normalize(answers); years = years || 5;
    var e0 = employees(a), rows = [];
    for (var y = 0; y <= years; y++) {
      var f = Math.pow(1 + a.growthPct / 100, y);
      var emp = Math.round(e0 * f);
      var loc = a.locations + Math.round(a.plannedLocations * Math.min(y, 3) / 3);
      var scale = e0 ? emp / e0 : 1;
      var ctx = { employees: emp, contractors: Math.round(a.contractors * f), locations: loc, admins: a.admins, states: Math.max(1, a.states.length) };
      var aa = Object.assign({}, a, { ft: Math.round(a.ft * scale), pt: Math.round(a.pt * scale), seasonal: 0, locations: loc });
      aa.ft = emp - aa.pt; // keep the total exact
      var per = cfg.products.map(function (p) {
        var ev = evaluateProduct(p, aa, Object.assign({}, opts, { ctx: ctx }));
        return { id: p.id, plan: ev.plan.name, status: ev.status, monthly: ev.monthly, annual: ev.annual, capacity: ev.capacity, costStatus: ev.costStatus };
      });
      rows.push({ year: y, employees: emp, locations: loc, products: per });
    }
    // flags: plan changes and loss of fit
    var flags = [];
    cfg.products.forEach(function (p, k) {
      for (var y = 1; y < rows.length; y++) {
        var prev = rows[y - 1].products[k], cur = rows[y].products[k];
        if (prev.plan !== cur.plan) flags.push({ id: p.id, year: y, text: p.name + ' moves from ' + prev.plan + ' to ' + cur.plan + ' in year ' + y + '.' });
        if (prev.status !== 'unsuitable' && cur.status === 'unsuitable') flags.push({ id: p.id, year: y, text: p.name + ' may no longer meet your needs in year ' + y + (cur.capacity ? ' (plan limit: ' + cur.capacity + ')' : '') + '.' });
      }
    });
    return { rows: rows, flags: flags };
  }

  /* ---------- total cost of ownership ---------- */
  function tco(cfg, answers, opts, productId, years) {
    var a = normalize(answers);
    var g = growth(cfg, answers, opts, years);
    var k = cfg.products.findIndex(function (p) { return p.id === productId; });
    var sub = 0, unknown = false, byYear = [];
    for (var y = 1; y <= years; y++) {
      var pr = g.rows[y - 1].products[k];   // year 1 uses today's headcount
      var v = a.manualQuotes[productId] != null ? a.manualQuotes[productId] * 12 : pr.annual;
      if (v == null) unknown = true; else sub += v;
      byYear.push(v);
    }
    var oneTime = Object.keys(a.oneTime).reduce(function (s, x) { return s + a.oneTime[x]; }, 0);
    var recurringMonthly = a.recurring.maintenance + a.recurring.support + a.recurring.otherSoftware;
    var labor = a.hoursAfter * a.rate * 12 * years;
    var other = recurringMonthly * 12 * years;
    return {
      years: years, subscription: unknown ? null : round2(sub), subscriptionByYear: byYear,
      oneTime: round2(oneTime), labor: round2(labor), otherRecurring: round2(other),
      total: unknown ? null : round2(sub + oneTime + labor + other)
    };
  }
  function currentProcessCost(answers, years) {
    var a = normalize(answers);
    var sw = a.curSoftware * 12 * years, labor = a.hoursNow * a.rate * 12 * years;
    return { years: years, software: round2(sw), labor: round2(labor), total: round2(sw + labor) };
  }

  /* ---------- ROI ---------- */
  function roi(i) {
    i = i || {};
    var cur = nonNeg(i.hoursNow), exp = nonNeg(i.hoursAfter), rate = nonNeg(i.rate);
    var curSoft = nonNeg(i.curSoftwareMonthly), propSoft = nonNeg(i.propSoftwareMonthly);
    var oneTime = nonNeg(i.implementation) + nonNeg(i.training);
    var hoursRecovered = Math.max(0, cur - exp);
    var capacityValue = hoursRecovered * rate * 12;
    var softwareSavings = (curSoft - propSoft) * 12;          // negative = new cost
    var avoidedErrors = nonNeg(i.errorSavings);
    var avoidedTurnover = nonNeg(i.departuresAvoided) * nonNeg(i.replacementCost);
    var addedRevenue = nonNeg(i.addedRevenue);
    var cashBenefit = softwareSavings + avoidedErrors + avoidedTurnover;
    var netEconomic = capacityValue + cashBenefit + addedRevenue;
    var firstYearNet = netEconomic - oneTime;
    var investment = oneTime + propSoft * 12;
    var monthlyNet = netEconomic / 12;
    var monthlyCash = cashBenefit / 12;
    return {
      hoursRecoveredMonthly: hoursRecovered, hoursRecoveredAnnual: hoursRecovered * 12,
      capacityValue: round2(capacityValue), softwareSavings: round2(softwareSavings),
      avoidedErrors: round2(avoidedErrors), avoidedTurnover: round2(avoidedTurnover), addedRevenue: round2(addedRevenue),
      cashBenefit: round2(cashBenefit), netEconomic: round2(netEconomic),
      oneTime: round2(oneTime), firstYearNet: round2(firstYearNet), investment: round2(investment),
      roiPct: investment > 0 ? round2(firstYearNet / investment * 100) : null,
      paybackMonths: monthlyNet > 0 ? round2(oneTime / monthlyNet) : null,
      cashFirstYear: round2(cashBenefit - oneTime),
      cashPaybackMonths: monthlyCash > 0 ? round2(oneTime / monthlyCash) : null
    };
  }

  function readiness(cfg, done) {
    done = done || {};
    var items = cfg.readiness || [];
    var n = items.filter(function (r) { return done[r.id]; }).length;
    return { done: n, total: items.length, pct: items.length ? Math.round(n / items.length * 100) : 0,
      todo: items.filter(function (r) { return !done[r.id]; }) };
  }

  /* ---------- data checks (used by tests and the page) ---------- */
  function validate(cfg) {
    var errs = [], caps = byId(cfg.capabilities), cats = byId(cfg.categories);
    var wsum = cfg.categories.reduce(function (s, c) { return s + c.weight; }, 0);
    if (wsum !== 100) errs.push('category weights add to ' + wsum + ', not 100');
    cfg.capabilities.forEach(function (c) { if (!cats[c.cat]) errs.push('capability ' + c.id + ' has unknown category ' + c.cat); });
    cfg.products.forEach(function (p) {
      var planIds = (p.plans || []).map(function (x) { return x.id; });
      if (!planIds.length) errs.push(p.id + ': no plans');
      (p.plans || []).forEach(function (pl) { if (pl.src && !cfg.sources[pl.src]) errs.push(p.id + '/' + pl.id + ': unknown source ' + pl.src); });
      Object.keys(caps).forEach(function (c) { if (!p.caps[c]) errs.push(p.id + ': missing capability ' + c); });
      Object.keys(p.caps).forEach(function (c) {
        var e = p.caps[c];
        if (!caps[c]) errs.push(p.id + ': unknown capability ' + c);
        if (!cfg.statuses[e.s]) errs.push(p.id + '/' + c + ': unknown status ' + e.s);
        if (!e.src || !cfg.sources[e.src]) errs.push(p.id + '/' + c + ': missing or unknown source');
        if (e.s === 'tier' && planIds.indexOf(e.plan) < 0) errs.push(p.id + '/' + c + ': unknown plan ' + e.plan);
        if ((e.s === 'addon' || e.lowerPlanAddon) && !(p.addons || {})[e.addon || e.lowerPlanAddon]) errs.push(p.id + '/' + c + ': unknown add-on');
      });
    });
    return errs;
  }

  /* ---------- published pricing files and staged releases ----------
     applyPricing(cfg, file): when a vendor's own pricing file is marked
     "active", its tiers replace that product's plans. Anything else
     (proposed, draft, missing) leaves the config unchanged.
     applyReleases(cfg, live): capabilities staged under a product's
     "pendingCaps" with a release id are used only when that release is
     listed in live. */
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function applyPricing(cfg, file) {
    if (!file || file.status !== 'active' || !Array.isArray(file.tiers)) return cfg;
    var out = clone(cfg), prod = null;
    out.products.forEach(function (p) { if (p.id === file.product) prod = p; });
    if (!prod) return cfg;
    var loc = file.additionalLocation || {};
    prod.plans = file.tiers.filter(function (t) { return t.monthly != null; }).map(function (t) {
      var inc = t.includedLocations || 0;
      return {
        id: t.id, name: t.name, priceStatus: 'verified', src: file.sourceId || null,
        monthly: { base: t.monthly, includedLocations: inc, perExtraLocation: loc.monthly || 0 },
        annual: t.annual != null ? { price: t.annual, perExtraLocation: loc.annual || 0, status: 'verified' } : null,
        limits: { maxEmployees: t.maxEmployees }
      };
    });
    prod.pricingVersion = file.version;
    return out;
  }
  function applyReleases(cfg, live) {
    live = live || [];
    var out = clone(cfg);
    out.products.forEach(function (p) {
      (p.pendingCaps || []).forEach(function (r) {
        if (live.indexOf(r.release) < 0) return;
        Object.keys(r.caps).forEach(function (k) { p.caps[k] = r.caps[k]; });
        if (r.description) p.description = r.description;
      });
    });
    return out;
  }

  return {
    applyPricing: applyPricing, applyReleases: applyReleases,
    normalize: normalize, employees: employees, context: context, requirements: requirements,
    planMonthly: planMonthly, addonMonthly: addonMonthly, resolveCap: resolveCap,
    evaluateProduct: evaluateProduct, weights: weights, score: score, assess: assess,
    combinations: combinations, growth: growth, tco: tco, currentProcessCost: currentProcessCost,
    roi: roi, readiness: readiness, validate: validate, promoActive: promoActive
  };
});
