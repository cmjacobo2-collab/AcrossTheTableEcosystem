/* Workforce Learning Center math: the handoff's validation examples (section 13) and edge cases. */
const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../../assets/workforce-calc.js');

test('Example 1 — first-year employee investment', () => {
  const r = W.firstYear({ annualCompensation: 52000, burdenPct: 25, recruitment: 3000, training: 5000, equipment: 2500, productiveHours: 1680, targetMarginPct: 40 });
  assert.equal(r.burden, 13000); assert.equal(r.recurringAnnual, 65000); assert.equal(r.firstYear, 75500);
  assert.equal(r.firstYearPerProductiveHour, 44.94); assert.equal(r.firstYearBillingRate, 74.9);
  assert.equal(r.ongoingPerProductiveHour, 38.69); assert.equal(r.ongoingBillingRate, 64.48, 'year-two rate shown separately');
});
test('Example 2 — retention investment', () => {
  const r = W.retentionRoi({ employees: 20, currentTurnoverPct: 40, targetTurnoverPct: 20, costPerDeparture: 6000, investment: 12000 });
  assert.equal(r.currentDepartures, 8); assert.equal(r.targetDepartures, 4); assert.equal(r.avoidedCost, 24000); assert.equal(r.net, 12000); assert.equal(r.roiPct, 100);
});
test('Example 3 — training investment', () => {
  const avoided = (3000 * 0.12 - 3000 * 0.06) * 175;
  assert.equal(avoided, 31500);
  const r = W.trainingRoi({ benefit: avoided, investment: 15000 });
  assert.equal(r.net, 16500); assert.equal(r.roiPct, 110);
});
test('Example 4 — hiring scenario comparison totals', () => {
  const a = 65000 + 16250 + 12000 + 15000 + 20000, b = 90000 + 22500 + 3000 + 4000 + 5000;
  assert.equal(a, 128250); assert.equal(b, 124500); assert.equal(a - b, 3750);
});
test('Example 5 — compensation increase', () => {
  const direct = 15 * 1 * 2080, total = W.money(direct * 1.1);
  assert.equal(direct, 31200); assert.equal(total, 34320);
  const r = W.retentionRoi({ employees: 100, currentTurnoverPct: 10, targetTurnoverPct: 6, costPerDeparture: 9000, investment: total });
  assert.equal(r.avoidedCost, 36000); assert.equal(r.net, 1680); assert.equal(r.breakEvenDepartures, 4);
});
test('Staffing — 600 hours ÷ 32 = 18.75 FTE → 19', () => {
  const r = W.staffing({ workloadHours: 600, productiveHoursPerFte: 32, currentFte: 15 });
  assert.equal(r.fte, 18.75); assert.equal(r.fteRoundedUp, 19); assert.equal(r.gap, 3.75);
  assert.equal(W.staffing({ workloadHours: 64, productiveHoursPerFte: 32 }).fteRoundedUp, 2, 'exact numbers are not rounded up an extra step');
});
test('Employee cost — hourly with employer taxes and benefits', () => {
  const r = W.employeeCost({ payType: 'hourly', hourlyRate: 20, hoursPerWeek: 40, benefitsMonthly: 300, otherAnnual: 1000 });
  assert.equal(r.compensation, 41600); assert.equal(r.employerTaxes, 3182.4); assert.equal(r.benefits, 3600);
  assert.equal(r.annual, 49382.4); assert.equal(r.monthly, 4115.2); assert.equal(r.perPaidHour, 23.74); assert.equal(r.burdenPct, 18.71);
  assert.equal(W.employeeCost({ payType: 'salary', salary: 50000, employerTaxPct: 10 }).annual, 55000);
});
test('Burden rate and turnover', () => {
  assert.equal(W.burdenRate({ baseCompensation: 52000, additional: [3978, 6000, 3022] }).ratePct, 25);
  const t = W.turnover({ averageHeadcount: 20, separations: 8, costParts: [1500, 2000, 2500] });
  assert.equal(t.ratePct, 40); assert.equal(t.costPerDeparture, 6000); assert.equal(t.annualCost, 48000);
});
test('Missing data is never treated as zero; zero denominators are caught', () => {
  assert.equal(W.employeeCost({ payType: 'hourly', hourlyRate: 20 }).status, 'missing');
  assert.deepEqual(W.firstYear({}).missing, ['annualCompensation']);
  assert.equal(W.staffing({ workloadHours: 100, productiveHoursPerFte: 0 }).status, 'zero');
  assert.equal(W.turnover({ averageHeadcount: 0, separations: 1 }).status, 'zero');
  assert.equal(W.burdenRate({ baseCompensation: 0 }).status, 'zero');
  assert.equal(W.payback({ initialInvestment: 1000, monthlyNetBenefit: 0 }).status, 'not_applicable', 'no payback without a positive monthly benefit');
});
test('Affordability — break-even revenue, ramp-up cash, and no misleading runway', () => {
  const r = W.affordability({ monthlyEmployeeCost: 4000, grossMarginPct: 50, expectedExtraRevenue: 10000, cashOnHand: 30000, currentMonthlyNet: 2000, rampMonths: 3 });
  assert.equal(r.breakEvenRevenue, 8000); assert.equal(r.monthlyImpactAfterRamp, 1000);
  assert.equal(r.runwayDuringRamp, 15); assert.equal(r.cashNeededForRamp, 6000); assert.equal(r.level, 'manageable');
  const rich = W.affordability({ monthlyEmployeeCost: 4000, grossMarginPct: 50, expectedExtraRevenue: 10000, cashOnHand: 30000, currentMonthlyNet: 6000 });
  assert.equal(rich.runwayStatus, 'not_applicable'); assert.equal(rich.runwayDuringRamp, null); assert.equal(rich.level, 'comfortable');
  assert.equal(W.affordability({ monthlyEmployeeCost: 4000, grossMarginPct: 50, expectedExtraRevenue: 2000, cashOnHand: 5000, currentMonthlyNet: 500 }).level, 'not_yet');
  assert.equal(W.affordability({ monthlyEmployeeCost: 4000, grossMarginPct: 0 }).breakEvenStatus, 'zero');
});
test('Readiness — all yes is ready; gaps come with fixes; unanswered is flagged', () => {
  const all = Object.fromEntries(W.READINESS.map((r) => [r.id, 'yes']));
  assert.equal(W.readiness(all).level, 'ready');
  const some = { ...all, cash: 'no', process: 'partly', legal: 'unsure' };
  const r = W.readiness(some);
  assert.equal(r.gaps.length, 3); assert.ok(r.gaps.every((g) => g.fix)); assert.equal(r.scorePct, 75); assert.equal(r.level, 'almost');
  assert.equal(W.readiness({}).status, 'missing');
});
