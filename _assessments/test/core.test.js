// Automated checks for the Across the Table assessment engine.
// Run from the repository root:   node --test _assessments/test/
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const C = require(path.join(__dirname, '../../assessments/engine/assessment-core.js'));
const cfg = require(path.join(__dirname, '../../assessments/hr-software-comparison/config.json'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const ex = (id) => cfg.examples.find((e) => e.id === id).answers;
const order = (r) => r.results.map((e) => e.id);

test('product data passes every structural check', () => {
  assert.deepEqual(C.validate(cfg), []);
});

test('every capability for every product has a source and review date', () => {
  for (const p of cfg.products) for (const [cap, e] of Object.entries(p.caps)) {
    const src = cfg.sources[e.src];
    assert.ok(src && src.url && src.reviewed, `${p.id}/${cap}`);
  }
});

/* ---------------- neutrality: each product can win on the same logic ---------------- */
test('JuntosHR is the best fit for a small team that needs only what it does', () => {
  const r = C.assess(cfg, { ft: 6, locations: 1, states: ['AZ'], monthlyBudget: 50,
    caps: { onboarding: 'E', records: 'E', scheduling: 'E', time_tracking: 'E', sick_leave: 'E', payroll_prep: 'E', documents: 'E' } });
  assert.equal(r.best.id, 'juntoshr');
});
test('Homebase is the best fit for Scenario A (restaurant, 15 employees)', () => {
  assert.equal(C.assess(cfg, ex('A')).best.id, 'homebase');
});
test('Gusto is the best fit for Scenario B (payroll, tax filing, benefits)', () => {
  const r = C.assess(cfg, ex('B'));
  assert.equal(r.best.id, 'gusto');
  assert.equal(r.results.find((e) => e.id === 'juntoshr').status, 'unsuitable', 'JuntosHR must not be offered as standalone payroll');
});
test('BambooHR is the best fit for Scenario C (100 employees, performance, reporting)', () => {
  assert.equal(C.assess(cfg, ex('C')).best.id, 'bamboohr');
});
test('Zoho People is the best fit for Scenario D (existing payroll provider)', () => {
  assert.equal(C.assess(cfg, ex('D')).best.id, 'zoho');
});
test('Scenario E: no single product fits, and combinations are offered', () => {
  const r = C.assess(cfg, ex('E'));
  assert.equal(r.best, null);
  assert.ok(r.notices.some((n) => n.id === 'no-single'));
  assert.ok(r.combos.length >= 1);
});
test('Insufficient evidence: when essentials are unverified everywhere, nothing is called a fit', () => {
  const r = C.assess(cfg, { ft: 10, caps: { certifications: 'E', holidays: 'E', locations: 'E' } });
  assert.equal(r.best, null);
  assert.ok(r.results.every((e) => e.status !== 'fit'));
});

test('ownership has no effect on scores or ranking', () => {
  const scenarios = cfg.examples.map((e) => e.answers).concat([{ ft: 6, caps: { onboarding: 'E', scheduling: 'E', payroll_prep: 'E' } }]);
  for (const a of scenarios) {
    const base = C.assess(cfg, a);
    const c2 = clone(cfg);
    c2.ownedProductId = 'gusto';                       // pretend someone else owns it
    c2.products.forEach((p) => { p.ownership = 'x'; }); // and strip the ownership text
    const other = C.assess(c2, a);
    assert.deepEqual(order(other), order(base));
    assert.deepEqual(other.results.map((e) => e.score), base.results.map((e) => e.score));
  }
});
test('the engine never reads ownedProductId', () => {
  const src = require('fs').readFileSync(path.join(__dirname, '../../assessments/engine/assessment-core.js'), 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.ok(!/ownedProductId|juntos/i.test(code));
});
test('product order in the data file does not change the result', () => {
  for (const ex2 of cfg.examples) {
    const c2 = clone(cfg); c2.products.reverse();
    assert.deepEqual(order(C.assess(c2, ex2.answers)), order(C.assess(cfg, ex2.answers)));
  }
});
test('with no essentials marked, products are listed alphabetically and nothing is recommended', () => {
  const r = C.assess(cfg, { ft: 5 });
  assert.equal(r.best, null);
  assert.deepEqual(r.results.map((e) => e.name), r.results.map((e) => e.name).slice().sort());
});
test('changing an answer changes the recommendation', () => {
  const a = clone(ex('B'));
  assert.equal(C.assess(cfg, a).best.id, 'gusto');
  a.caps = { onboarding: 'E', scheduling: 'E', time_tracking: 'E', sick_leave: 'E', payroll_prep: 'E' }; a.monthlyBudget = 60;
  assert.equal(C.assess(cfg, a).best.id, 'juntoshr');
});

/* ---------------- pricing ---------------- */
const P = (id) => cfg.products.find((p) => p.id === id);
const plan = (pid, plid) => P(pid).plans.find((x) => x.id === plid);
const ctx = (o) => Object.assign({ employees: 20, contractors: 0, locations: 1, admins: 1, states: 1 }, o);

test('base + per-employee pricing (Gusto Simple, 20 employees = $169)', () => {
  assert.equal(C.planMonthly(P('gusto'), plan('gusto', 'simple'), ctx()).amount, 169);
});
test('employee count changes cost', () => {
  assert.equal(C.planMonthly(P('gusto'), plan('gusto', 'plus'), ctx({ employees: 10 })).amount, 200);
});
test('Gusto counts contractors at the per-person rate', () => {
  assert.equal(C.planMonthly(P('gusto'), plan('gusto', 'simple'), ctx({ contractors: 5 })).amount, 199);
});
test('per-location pricing (Homebase Essentials, 3 locations = $90)', () => {
  assert.equal(C.planMonthly(P('homebase'), plan('homebase', 'essentials'), ctx({ locations: 3 })).amount, 90);
});
test('tiered pricing: BambooHR flat to 25 employees, per employee above', () => {
  assert.equal(C.planMonthly(P('bamboohr'), plan('bamboohr', 'core'), ctx({ employees: 25 })).amount, 250);
  assert.equal(C.planMonthly(P('bamboohr'), plan('bamboohr', 'core'), ctx({ employees: 26 })).amount, 260);
});
test('per-user minimum (Zoho, 3 users billed as 5)', () => {
  assert.equal(C.planMonthly(P('zoho'), plan('zoho', 'professional'), ctx({ employees: 3 })).amount, 10);
});
test('flat pricing (JuntosHR $24.99 regardless of headcount)', () => {
  assert.equal(C.planMonthly(P('juntoshr'), plan('juntoshr', 'one'), ctx({ employees: 80 })).amount, 24.99);
});
test('per-state add-on (Gusto Business Compliance $85 × states)', () => {
  assert.equal(C.addonMonthly(P('gusto').addons.compliance, ctx({ states: 3 })), 255);
});
test('minimum charge and per-admin models', () => {
  const prod = { id: 't', countsContractors: false };
  const pl = { priceStatus: 'verified', monthly: { base: 5, perAdmin: 4, includedAdmins: 1, minimum: 20 } };
  assert.equal(C.planMonthly(prod, pl, ctx({ admins: 2 })).amount, 20);
  assert.equal(C.planMonthly(prod, pl, ctx({ admins: 6 })).amount, 25);
});
test('promotions apply only when switched on and not expired', () => {
  const hb = P('homebase'), pl = plan('homebase', 'plus');
  assert.equal(C.planMonthly(hb, pl, ctx()).amount, 70);
  assert.equal(C.planMonthly(hb, pl, ctx(), { promos: true }).amount, 0);
  const expired = Object.assign({}, pl, { promo: Object.assign({}, pl.promo, { expires: '2020-01-01' }) });
  assert.equal(C.planMonthly(hb, expired, ctx(), { promos: true }).amount, 70);
});
test('unknown prices are never zero', () => {
  const r = C.assess(cfg, { ft: 10, caps: { time_tracking: 'E' } });
  const b = r.results.find((e) => e.id === 'bamboohr');
  assert.equal(b.monthly, null);
  assert.equal(b.annual, null);
  assert.equal(b.costFloor, 250);
});
test('a manual quote fills the gap and is labelled as manual', () => {
  const r = C.assess(cfg, { ft: 10, caps: { time_tracking: 'E' }, manualQuotes: { bamboohr: 310 } });
  const b = r.results.find((e) => e.id === 'bamboohr');
  assert.equal(b.monthly, 310); assert.equal(b.annual, 3720); assert.equal(b.costStatus, 'manual');
});
test('add-ons are included in the cost', () => {
  const r = C.assess(cfg, { ft: 10, caps: { time_tracking: 'E' } });
  const g = r.results.find((e) => e.id === 'gusto');
  assert.equal(g.plan.id, 'simple');           // Simple + $6 add-on (169... ) is cheaper than Plus here
  assert.equal(g.monthly, 49 + 60 + 60);
});
test('monthly vs annual billing', () => {
  const m = C.assess(cfg, { ft: 20, caps: { onboarding: 'E' } }).results.find((e) => e.id === 'juntoshr');
  assert.equal(m.annual, 299.88);
  const a = C.assess(cfg, { ft: 20, billing: 'annual', caps: { onboarding: 'E' } }).results.find((e) => e.id === 'juntoshr');
  assert.equal(a.annual, 239.99); assert.equal(a.annualStatus, 'listed');
  const h = C.assess(cfg, { ft: 20, billing: 'annual', caps: { scheduling: 'E', communication: 'E' } }).results.find((e) => e.id === 'homebase');
  assert.equal(h.annual, 288); // $30 × 12 × 0.8
});
test('multi-state employees move Gusto off the single-state plan', () => {
  const r = C.assess(cfg, { ft: 10, states: ['AZ', 'CA'], caps: { payroll_full: 'E' } });
  assert.equal(r.results.find((e) => e.id === 'gusto').plan.id, 'plus');
});
test('plan limits are respected (Homebase Basic: 10 employees, 1 location)', () => {
  const small = C.assess(cfg, { ft: 8, caps: { scheduling: 'E' } }).results.find((e) => e.id === 'homebase');
  assert.equal(small.plan.id, 'basic'); assert.equal(small.monthly, 0);
  const big = C.assess(cfg, { ft: 11, caps: { scheduling: 'E' } }).results.find((e) => e.id === 'homebase');
  assert.equal(big.plan.id, 'essentials');
});

/* ---------------- growth ---------------- */
test('growth projection respects tiers and limits', () => {
  const g = C.growth(cfg, { ft: 20, growthPct: 25, locations: 1, plannedLocations: 2, caps: { records: 'E', pto: 'E' } }, {}, 5);
  assert.equal(g.rows[0].employees, 20);
  assert.equal(g.rows[1].employees, 25);
  assert.equal(g.rows[2].employees, 31);
  assert.equal(g.rows[3].locations, 3);
  const k = cfg.products.findIndex((p) => p.id === 'bamboohr');
  assert.equal(g.rows[1].products[k].monthly, 250);  // still flat at 25
  assert.equal(g.rows[2].products[k].monthly, 310);  // 31 × $10
  const z = cfg.products.findIndex((p) => p.id === 'zoho');
  const g2 = C.growth(cfg, { ft: 4, growthPct: 50, caps: { records: 'E' } }, {}, 3);
  assert.equal(g2.rows[0].products[z].plan, 'Free');
  assert.notEqual(g2.rows[2].products[z].plan, 'Free');
  assert.ok(g2.flags.some((f) => f.id === 'zoho'));
});

/* ---------------- TCO ---------------- */
test('total cost of ownership adds subscription, one-time and recurring costs', () => {
  const a = { ft: 20, hoursAfter: 5, rate: 35, oneTime: { implementation: 300, training: 200 }, recurring: { support: 10 }, caps: { onboarding: 'E' } };
  const t = C.tco(cfg, a, {}, 'juntoshr', 3);
  assert.equal(t.subscription, 899.64);
  assert.equal(t.oneTime, 500);
  assert.equal(t.labor, 6300);
  assert.equal(t.otherRecurring, 360);
  assert.equal(t.total, 8059.64);
  assert.equal(C.tco(cfg, { ft: 10, caps: { time_tracking: 'E' } }, {}, 'bamboohr', 3).total, null);
  assert.deepEqual(C.currentProcessCost({ hoursNow: 15, rate: 35, curSoftware: 20 }, 1), { years: 1, software: 240, labor: 6300, total: 6540 });
});

/* ---------------- ROI ---------------- */
test('ROI matches the worked example in the handoff', () => {
  const r = C.roi({ hoursNow: 15, hoursAfter: 5, rate: 35, propSoftwareMonthly: 239.99 / 12 });
  assert.equal(r.hoursRecoveredMonthly, 10);
  assert.equal(r.capacityValue, 4200);
  assert.equal(r.netEconomic, 3960.01);
});
test('ROI, payback and cash-only figures', () => {
  const r = C.roi({ hoursNow: 20, hoursAfter: 8, rate: 30, curSoftwareMonthly: 50, propSoftwareMonthly: 25, implementation: 400, training: 200, errorSavings: 600, departuresAvoided: 1, replacementCost: 2000 });
  assert.equal(r.capacityValue, 4320);
  assert.equal(r.softwareSavings, 300);
  assert.equal(r.cashBenefit, 2900);
  assert.equal(r.netEconomic, 7220);
  assert.equal(r.firstYearNet, 6620);
  assert.equal(r.investment, 900);
  assert.equal(r.roiPct, 735.56);
  assert.equal(r.paybackMonths, 1);
  assert.equal(r.cashFirstYear, 2300);
});
test('no payback when the monthly benefit is not positive', () => {
  const r = C.roi({ hoursNow: 5, hoursAfter: 5, rate: 30, propSoftwareMonthly: 100, implementation: 500 });
  assert.equal(r.paybackMonths, null);
  assert.ok(r.netEconomic < 0);
});

/* ---------------- invalid input ---------------- */
test('bad input is handled safely', () => {
  const r = C.assess(cfg, { ft: -5, pt: 'abc', locations: 0, monthlyBudget: 'lots', caps: { onboarding: 'E', bogus: 'E' }, manualQuotes: { gusto: '' } });
  assert.equal(r.answers.ft, 0); assert.equal(r.answers.pt, 0); assert.equal(r.answers.locations, 1);
  assert.ok(Array.isArray(r.results) && r.results.length === cfg.products.length);
  const x = C.roi({ hoursNow: 'x', rate: -4 });
  assert.equal(x.capacityValue, 0);
  assert.equal(C.normalize({ growthPct: 'nope' }).growthPct, 0);
});

/* ---------------- weights and readiness ---------------- */
test('weights always total 100, including after priorities and custom edits', () => {
  const sum = (w) => Object.values(w).reduce((s, x) => s + x, 0);
  assert.equal(sum(C.weights(cfg, C.normalize({}))), 100);
  assert.equal(sum(C.weights(cfg, C.normalize({ priorities: ['affordability', 'payroll', 'scalability'] }))), 100);
  assert.equal(sum(C.weights(cfg, C.normalize({ weights: { cost: 50, hiring: 50, workforce: 50 } }))), 100);
});
test('readiness percentage', () => {
  const r = C.readiness(cfg, { r1: true, r2: true, r3: true, r4: true });
  assert.equal(r.pct, 25); assert.equal(r.todo.length, 12);
});
test('unverified essentials never count as zero in the score', () => {
  const r = C.assess(cfg, { ft: 10, caps: { onboarding: 'E', interviews: 'E' } });
  const g = r.results.find((e) => e.id === 'gusto');           // interviews not verified for Gusto
  const row = g.scoreRows.find((x) => x.id === 'hiring');
  assert.equal(row.rating, 5);
  assert.match(row.note, /not verified/);
});

/* ---------- staged release + published pricing file ---------- */
const pricing = require('../../pricing/juntoshr.json');
const REL = 'juntoshr-2026-11-workplace';
test('Staged JuntosHR features are not counted until the release is marked live', () => {
  const j = cfg.products.find((p) => p.id === 'juntoshr');
  ['locations', 'pto', 'holidays', 'communication', 'integrations'].forEach((k) => assert.equal(j.caps[k].s, 'planned'));
  assert.ok(Array.isArray(cfg.liveReleases));
});
test('Once the release is live, JuntosHR fits the restaurant scenario and Homebase still fits', () => {
  const live = C.applyReleases(cfg, [REL]);
  const r = C.assess(live, ex('A'));
  assert.equal(r.results.find((e) => e.id === 'juntoshr').status, 'fit');
  assert.equal(r.results.find((e) => e.id === 'homebase').status, 'fit');
  assert.equal(C.assess(live, ex('B')).results.find((e) => e.id === 'juntoshr').status, 'unsuitable', 'still not full-service payroll');
  assert.equal(cfg.products.find((p) => p.id === 'juntoshr').caps.pto.s, 'planned', 'original config untouched');
});
test('A pricing file that is not active changes nothing', () => {
  const draft = Object.assign({}, pricing, { status: 'proposed' });
  assert.equal(C.applyPricing(cfg, draft), cfg);
});
test('An active pricing file replaces plans with tiers and charges extra locations', () => {
  const act = C.applyPricing(cfg, Object.assign({}, pricing, { status: 'active' }));
  const j = act.products.find((p) => p.id === 'juntoshr');
  assert.equal(j.plans.length, 5, 'Enterprise is quote-only');
  const live = C.applyReleases(act, [REL]);
  const pj = live.products.find((p) => p.id === 'juntoshr');
  const e = C.evaluateProduct(pj, C.normalize({ ft: 15, locations: 4 }));
  assert.equal(e.plan.id, 'essential');
  assert.ok(Math.abs(e.monthly - (49.99 + 2 * 14.99)) < 0.01, 'two locations included, two extra');
  const big = C.evaluateProduct(pj, C.normalize({ ft: 300 }));
  assert.notEqual(big.status, 'fit', 'over 250 employees needs a quote');
});
test('Pricing file: annual is 10x monthly, tiers are contiguous', () => {
  let prev = 0;
  pricing.tiers.forEach((t) => {
    assert.equal(t.minEmployees, prev + 1); prev = t.maxEmployees || prev;
    if (t.monthly != null) assert.ok(Math.abs(t.annual - t.monthly * 10) < 0.001, t.id);
  });
  assert.ok(Math.abs(pricing.additionalLocation.annual - pricing.additionalLocation.monthly * 10) < 0.001);
});
test('Deel HR is listed with published starting prices, never zero', () => {
  const d = cfg.products.find((p) => p.id === 'deel');
  assert.ok(d);
  d.plans.forEach((p) => assert.ok(p.monthly.perEmployee > 0));
  assert.ok(!/juntos/i.test(d.ownership.replace(/Across the Table/, '')));
});

/* ---------- JuntosHR multi-company pricing (pricing/juntoshr-pricing.js) ---------- */
const JP = require('../../pricing/juntoshr-pricing.js');
test('Handoff examples: two companies, one company with 4 locations, consultant with 3 companies', () => {
  for (const ex of pricing.examples) {
    const p = JP.portfolio(pricing, ex.companies, { frequency: ex.frequency, consultantPays: ex.consultantPays });
    if (ex.expect.monthlyCents != null) assert.equal(p.monthlyBaseCents, ex.expect.monthlyCents, ex.id);
    if (ex.expect.baseCents != null) assert.equal(p.monthlyBaseCents, ex.expect.baseCents, ex.id);
    if (ex.expect.discountCents != null) assert.equal(p.discountCents, ex.expect.discountCents, ex.id);
    if (ex.expect.totalCents != null) assert.equal(p.totalCents, ex.expect.totalCents, ex.id);
    if (ex.expect.locationCents != null) assert.equal(p.locationCents, ex.expect.locationCents, ex.id);
    if (ex.expect.annualCents != null) assert.equal(JP.portfolio(pricing, ex.companies, { frequency: 'annual' }).totalCents, ex.expect.annualCents, ex.id);
  }
});
test('Separate companies are never combined: 10 + 50 people is Starter + Professional, not Growth', () => {
  const p = JP.portfolio(pricing, [{ employees: 10, locations: 1 }, { employees: 50, locations: 3 }]);
  assert.deepEqual(p.lines.map((l) => l.q.tier.id), ['starter', 'professional']);
});
test('Company lines always add up to the total', () => {
  const cos = Array.from({ length: 7 }, (_, i) => ({ employees: 5 + i * 13, locations: 1 + (i % 4) }));
  const p = JP.portfolio(pricing, cos, { consultantPays: true });
  assert.equal(p.pct, 0, 'no partner discounts');
  assert.equal(p.lines.reduce((a, l) => a + l.netCents, 0), p.totalCents);
  assert.equal(p.lines.reduce((a, l) => a + l.discountCents, 0), p.discountCents);
});
test('No partner discounts, however many companies a consultant pays for', () => {
  const q = JP.portfolio(pricing, Array.from({ length: 12 }, () => ({ employees: 20, locations: 4 })), { consultantPays: true });
  assert.equal(q.discountCents, 0); assert.equal(q.negotiated, false);
});
test('Enterprise is a quote, never zero', () => {
  const p = JP.portfolio(pricing, [{ employees: 300 }, { employees: 5 }]);
  assert.equal(p.quotes, 1); assert.equal(p.lines[0].netCents, null); assert.equal(p.totalCents, 2499);
  assert.equal(JP.partnerRate(pricing, 21), 0);
});
test('Hiring your first employee: 0 employees fits Starter', () => {
  assert.equal(JP.tierFor(pricing, 0).id, 'starter');
});

/* ---------- JuntosHR Basic and Pro (pricing 2027-2) ---------- */
test('Basic $24.99–$249.99 and Pro $129.99–$899.99 by employee count; annual is 10x monthly', () => {
  const basic = [24.99, 49.99, 79.99, 129.99, 249.99], pro = [129.99, 199.99, 299.99, 499.99, 899.99], diff = [105, 150, 220, 370, 650];
  const paid = pricing.tiers.filter((t) => t.monthly != null);
  paid.forEach((t, i) => {
    assert.equal(t.monthly, basic[i], t.id); assert.equal(t.pro.monthly, pro[i], t.id);
    assert.ok(Math.abs(t.pro.annual - t.pro.monthly * 10) < 0.001, t.id + ' pro annual');
    assert.equal(Math.round((t.pro.monthly - t.monthly) * 100), diff[i] * 100, t.id + ' upgrade difference');
    assert.equal(Math.round(t.pro.upgradeDifferenceMonthly * 100), diff[i] * 100);
  });
  const ent = pricing.tiers.find((t) => t.id === 'enterprise');
  assert.equal(ent.pro.quote, true, '251+ is a quote for Pro too');
});
test('Pro is shown but not on sale until its tools exist; no partner discounts', () => {
  assert.equal(pricing.products.pro.status, 'planned');
  assert.equal(pricing.products.pro.includesBasic, true);
  assert.equal(pricing.partnerProgram.status, 'none');
});
test('Stan names say Basic or Pro and are unique', () => {
  const names = [];
  pricing.tiers.filter((t) => t.monthly != null).forEach((t) => {
    names.push(t.stanProductMonthly, t.stanProductAnnual, t.pro.stanProductMonthly, t.pro.stanProductAnnual);
    assert.match(t.stanProductMonthly, /^JuntosHR Basic \w+ \(Monthly\)$/);
    assert.match(t.pro.stanProductAnnual, /^JuntosHR Pro \w+ \(Annual\)$/);
  });
  assert.equal(new Set(names).size, 20);
});
test('The assessment still prices JuntosHR at Basic (Pro is not counted while planned)', () => {
  const act = C.applyPricing(cfg, pricing);
  const j = act.products.find((p) => p.id === 'juntoshr');
  assert.equal(j.plans[0].monthly.base, 24.99);
});
