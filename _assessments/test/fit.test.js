// Automated checks for the app fit assessments (fit-core.js).
// Run from the repository root:   node --test _assessments/test/
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require(path.join(__dirname, '../../assessments/engine/fit-core.js'));
const ROOT = path.join(__dirname, '../../assessments');
const clone = (o) => JSON.parse(JSON.stringify(o));

// every folder whose config.json uses the fit engine (it has "units")
const configs = fs.readdirSync(ROOT).filter((d) => fs.existsSync(path.join(ROOT, d, 'config.json')))
  .map((d) => ({ dir: d, cfg: require(path.join(ROOT, d, 'config.json')) })).filter((x) => Array.isArray(x.cfg.units));

// Which product each example should recommend. Every product with a published price wins at least one.
const EXPECT = {
  'digital-business-card-comparison': { A: 'business-connect', B: 'blinq', C: 'hihello', D: 'blinq' },
  'business-credit-building-comparison': { A: 'credithoy', B: 'nav', C: 'creditstrong', D: 'dnb' },
  'referral-program-software-comparison': { A: 'refer-and-earn', B: 'referralcandy', C: 'referral-factory', D: 'referral-rock' },
  'restaurant-qr-menu-comparison': { A: 'tabletap', B: 'menutiger', C: 'popmenu' },
  'startup-planning-tools-comparison': { A: 'startwise', B: 'upmetrics', C: 'liveplan', D: 'score' },
  'business-owner-leadership-comparison': { A: 'ceo-mindset', B: 'ninety', C: 'bloom', D: 'score' }
};

test('at least one fit assessment exists', () => { assert.ok(configs.length >= 1); });

test('the fit engine never names a product (neutrality)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'engine/fit-core.js'), 'utf8').toLowerCase();
  for (const { cfg } of configs) for (const p of cfg.products) {
    // ids that are also ordinary code words (the engine has a score() function) are checked by name only
    if (!['score'].includes(p.id)) assert.ok(!src.includes(p.id.toLowerCase()), 'fit-core.js mentions ' + p.id);
    assert.ok(!src.includes(p.name.toLowerCase()), 'fit-core.js mentions ' + p.name);
  }
  // the only mention of ownership is the data check that the disclosure exists
  assert.equal(src.split('ownership').length - 1, 3, 'fit-core.js reads ownership outside the disclosure check');
});

for (const { dir, cfg } of configs) {
  const ex = (id) => cfg.examples.find((e) => e.id === id).answers;

  test(`${dir}: product data passes every structural check`, () => { assert.deepEqual(F.validate(cfg), []); });

  test(`${dir}: every capability for every product has a dated source`, () => {
    for (const p of cfg.products) for (const [cap, e] of Object.entries(p.caps)) {
      const s = cfg.sources[e.src]; assert.ok(s && s.url && /^\d{4}-\d\d-\d\d$/.test(s.reviewed), `${p.id}/${cap}`);
    }
  });

  test(`${dir}: the page folder, config id and slug agree`, () => {
    assert.equal(cfg.id, dir); assert.equal(cfg.page.slug, dir);
    assert.ok(cfg.products.some((p) => p.id === cfg.ownership.product), 'owned product is in the comparison');
  });

  test(`${dir}: examples recommend the expected product`, () => {
    const want = EXPECT[dir] || {};
    for (const [id, prod] of Object.entries(want)) assert.equal((F.assess(cfg, ex(id)).best || {}).id, prod, 'example ' + id);
  });

  test(`${dir}: every product with a published price can come out on top`, () => {
    const winners = new Set(cfg.examples.map((x) => (F.assess(cfg, x.answers).best || {}).id));
    for (const p of cfg.products) if (p.plans.some((pl) => pl.priceStatus !== 'quote')) assert.ok(winners.has(p.id), p.id + ' never wins an example');
  });

  test(`${dir}: ownership never changes the result`, () => {
    for (const x of cfg.examples) {
      const a = F.assess(cfg, x.answers), c2 = clone(cfg);
      c2.ownership.product = c2.products.find((p) => p.id !== cfg.ownership.product).id;
      c2.products.forEach((p) => { p.ownership = 'changed'; });
      const b = F.assess(c2, x.answers);
      assert.deepEqual(b.results.map((e) => [e.id, e.status, e.total, e.score]), a.results.map((e) => [e.id, e.status, e.total, e.score]));
    }
  });

  test(`${dir}: "not verified" is never treated as "not available"`, () => {
    for (const p of cfg.products) for (const [cap, e] of Object.entries(p.caps)) if (e.s === 'nv') {
      const r = F.assess(cfg, { caps: { [cap]: 'E' } }).results.find((x) => x.id === p.id);
      assert.notEqual(r.status, 'unsuitable', `${p.id}/${cap}`);
      assert.ok(r.unverified.includes(cap));
    }
  });

  test(`${dir}: planned features never count as available`, () => {
    for (const p of cfg.products) for (const [cap, e] of Object.entries(p.caps)) if (e.s === 'planned') {
      const r = F.assess(cfg, { caps: { [cap]: 'E' } }).results.find((x) => x.id === p.id);
      assert.equal(r.status, 'unsuitable', `${p.id}/${cap}`);
    }
  });

  test(`${dir}: quote-only prices are never shown as zero`, () => {
    for (const p of cfg.products) if (p.plans.every((pl) => pl.priceStatus === 'quote')) {
      const r = F.assess(cfg, { caps: {} }).results.find((x) => x.id === p.id);
      assert.equal(r.total, null); assert.equal(r.perMonth, null);
    }
  });
}

/* ---------------- engine behaviour ---------------- */
const bc = configs.find((x) => x.dir === 'digital-business-card-comparison');
if (bc) {
  const cfg = bc.cfg;
  test('one-time price is compared fairly with monthly prices over the chosen years', () => {
    const a = { units: { people: 1 }, caps: { notes: 'E' }, years: 3 };
    const r = F.assess(cfg, a), b = r.results.find((e) => e.id === 'business-connect');
    assert.equal(b.total, 30); assert.equal(b.upfront, 30); assert.equal(b.perMonth, 0.83);
    const h = r.results.find((e) => e.id === 'hihello');
    assert.equal(h.plan.id, 'professional'); assert.equal(h.total, 288);
    assert.equal(F.assess(cfg, Object.assign({}, a, { years: 1 })).results.find((e) => e.id === 'hihello').total, 96);
  });
  test('yearly billing uses the yearly price where one is published', () => {
    const r = F.assess(cfg, { units: { people: 1 }, caps: { notes: 'E' }, billing: 'annual', years: 1 });
    assert.equal(r.results.find((e) => e.id === 'hihello').total, 72);
  });
  test('per-seat minimums are applied', () => {
    const r = F.assess(cfg, { units: { people: 2 }, caps: { crm_sync: 'E' }, years: 1 });
    assert.equal(r.results.find((e) => e.id === 'hihello').total, 360); // 5-user minimum × $6 × 12
  });
  test('one-time price scales with the number of people', () => {
    const r = F.assess(cfg, { units: { people: 4 }, caps: { notes: 'E' } });
    assert.equal(r.results.find((e) => e.id === 'business-connect').total, 120);
  });
  test('a quote-only add-on makes the price a quote, not zero', () => {
    const r = F.assess(cfg, { units: { people: 1 }, caps: { nfc: 'E' } }).results.find((e) => e.id === 'blinq');
    assert.equal(r.costStatus, 'quote'); assert.equal(r.total, null);
  });
  test('the visitor can enter their own quote', () => {
    const r = F.assess(cfg, { units: { people: 3 }, caps: { crm_sync: 'E' }, manualQuotes: { popl: 50 }, years: 1 }).results.find((e) => e.id === 'popl');
    assert.equal(r.total, 600); assert.equal(r.costStatus, 'manual');
  });
  test('live Hub prices replace the one-time price only when valid', () => {
    const live = F.applyHubPrices(cfg, { prices: { 'business-connect': { plans: [{ key: 'onetime', amount: 35 }] } } });
    assert.equal(live.products[0].plans[0].upfront.perUnit.people, 35);
    const bad = F.applyHubPrices(cfg, { prices: { 'business-connect': { plans: [{ key: 'onetime', amount: 0 }] } } });
    assert.equal(bad.products[0].plans[0].upfront.perUnit.people, 30);
  });
  test('the team notice appears for more than one person', () => {
    assert.ok(F.assess(cfg, { units: { people: 3 } }).notices.some((n) => n.id === 'team'));
    assert.ok(!F.assess(cfg, { units: { people: 1 } }).notices.some((n) => n.id === 'team'));
  });
  test('a manual plan choice is respected and flagged', () => {
    const r = F.assess(cfg, { caps: { notes: 'E' }, planOverride: { blinq: 'pro' } }).results.find((e) => e.id === 'blinq');
    assert.equal(r.plan.id, 'pro'); assert.equal(r.planChosenBy, 'you');
  });
  test('no single fit gives two-product combinations', () => {
    const r = F.assess(cfg, { caps: { pipeline: 'E', paper_scan: 'E' } });
    assert.equal(r.best, null);
    assert.ok(r.combos.some((c) => c.products.map((p) => p.id).sort().join() === 'blinq,business-connect'));
  });
}
