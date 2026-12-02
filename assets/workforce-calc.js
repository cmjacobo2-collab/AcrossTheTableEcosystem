/* workforce-calc.js — Across the Table shared workforce financial calculations.
 *
 * Deterministic math only: no AI, no network, nothing stored. Used by the free
 * Workforce Learning Center (acrossthetable.biz/workforce/) and meant to be
 * reused by JuntosHR Pro and the other Across the Table apps.
 *
 * Every function returns { ok, value(s), status, formula } — never a silent 0.
 * status: 'ok' | 'missing' (an input wasn't given) | 'zero' (would divide by
 * zero) | 'not_applicable' (for example, no cash burn → no runway).
 * Money is rounded to cents only at the end (half up).
 *
 * Formulas follow the JuntosHR Master Development Handoff, section 12.
 * Version: 2027-1
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WorkforceCalc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var VERSION = '2027-1';
  var FICA = 0.0765; // employer Social Security (6.2%) + Medicare (1.45%) on wages within the SS wage base

  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = typeof v === 'number' ? v : Number(String(v).replace(/[$,%\s]/g, ''));
    return isFinite(n) ? n : null;
  }
  function money(n) { return n == null ? null : Math.round((n + Number.EPSILON) * 100) / 100; }
  function pct(n) { return n == null ? null : Math.round((n + Number.EPSILON) * 100) / 100; }
  function missing(names) { return { ok: false, status: 'missing', missing: names }; }
  function need(obj, keys) {
    var out = [];
    keys.forEach(function (k) { if (num(obj[k]) == null) out.push(k); });
    return out;
  }
  function sum(list) { return list.reduce(function (a, b) { return a + (num(b) || 0); }, 0); }

  // Annual pay from hourly or salary.
  function annualPay(i) {
    if (i.payType === 'salary') {
      var s = num(i.salary); if (s == null) return missing(['salary']);
      return { ok: true, status: 'ok', value: money(s) };
    }
    var m = need(i, ['hourlyRate', 'hoursPerWeek']); if (m.length) return missing(m);
    var weeks = num(i.weeksPerYear) == null ? 52 : num(i.weeksPerYear);
    return { ok: true, status: 'ok', value: money(num(i.hourlyRate) * num(i.hoursPerWeek) * weeks), paidHours: num(i.hoursPerWeek) * weeks };
  }

  // 1. Recurring annual employment cost = compensation + employer expenses + benefits + operational.
  // Basic Employee Cost Calculator.
  function employeeCost(i) {
    var p = annualPay(i); if (!p.ok) return p;
    var comp = p.value;
    var taxRate = num(i.employerTaxPct) == null ? FICA * 100 : num(i.employerTaxPct);
    var taxes = comp * taxRate / 100;
    var benefits = (num(i.benefitsMonthly) || 0) * 12;
    var other = num(i.otherAnnual) || 0;
    var total = comp + taxes + benefits + other;
    var paidHours = p.paidHours || (num(i.paidHoursPerYear) || 2080);
    return { ok: true, status: 'ok', compensation: money(comp), employerTaxes: money(taxes), benefits: money(benefits), other: money(other),
      annual: money(total), monthly: money(total / 12), perPaidHour: paidHours ? money(total / paidHours) : null,
      burdenPct: comp ? pct((total - comp) / comp * 100) : null, paidHours: paidHours,
      formula: 'Annual compensation + employer taxes + benefits + other recurring costs' };
  }

  // 2. Employment burden rate = additional recurring employment costs ÷ base compensation × 100.
  function burdenRate(i) {
    var base = num(i.baseCompensation); if (base == null) return missing(['baseCompensation']);
    if (base === 0) return { ok: false, status: 'zero' };
    var extra = sum(i.additional || []);
    return { ok: true, status: 'ok', additional: money(extra), ratePct: pct(extra / base * 100), formula: 'Additional recurring employment costs ÷ base compensation × 100' };
  }

  // 3–7. First-year investment, cost per productive hour, required labor billing rate.
  function firstYear(i) {
    var m = need(i, ['annualCompensation']); if (m.length) return missing(m);
    var comp = num(i.annualCompensation);
    var burden = num(i.burdenAmount) != null ? num(i.burdenAmount) : comp * (num(i.burdenPct) || 0) / 100;
    var recurring = comp + burden;
    var oneTime = sum([i.recruitment, i.onboarding, i.training, i.equipment]);
    var firstYearTotal = recurring + oneTime;
    var ph = num(i.productiveHours);
    var margin = num(i.targetMarginPct);
    var out = { ok: true, status: 'ok', recurringAnnual: money(recurring), burden: money(burden), oneTime: money(oneTime), firstYear: money(firstYearTotal),
      formula: 'Recurring annual cost + recruitment + onboarding + training + initial equipment' };
    if (ph != null && ph > 0) {
      out.firstYearPerProductiveHour = money(firstYearTotal / ph);
      out.ongoingPerProductiveHour = money(recurring / ph);
      if (margin != null && margin < 100) {
        // billing rate = cost per billable hour ÷ (1 − target labor margin); uses the rounded hourly cost shown to the user
        out.firstYearBillingRate = money(out.firstYearPerProductiveHour / (1 - margin / 100));
        out.ongoingBillingRate = money(out.ongoingPerProductiveHour / (1 - margin / 100));
      }
    } else if (ph === 0) out.hourlyStatus = 'zero';
    return out;
  }

  // 16. Required staffing capacity (FTE) = required productive hours ÷ productive hours per FTE.
  function staffing(i) {
    var m = need(i, ['workloadHours', 'productiveHoursPerFte']); if (m.length) return missing(m);
    var per = num(i.productiveHoursPerFte); if (per === 0) return { ok: false, status: 'zero' };
    var fte = num(i.workloadHours) / per;
    var current = num(i.currentFte);
    return { ok: true, status: 'ok', fte: Math.round(fte * 100) / 100, fteRoundedUp: Math.ceil(fte - 1e-9),
      gap: current == null ? null : Math.round((fte - current) * 100) / 100,
      formula: 'Required productive work hours ÷ productive hours available per full-time employee' };
  }

  // 10. Turnover rate and cost.
  function turnover(i) {
    var m = need(i, ['averageHeadcount', 'separations']); if (m.length) return missing(m);
    var hc = num(i.averageHeadcount); if (hc === 0) return { ok: false, status: 'zero' };
    var sep = num(i.separations);
    var per = num(i.costPerDeparture);
    if (per == null && (i.costParts || []).some(function (x) { return num(x) != null; })) per = sum(i.costParts);
    var out = { ok: true, status: 'ok', ratePct: pct(sep / hc * 100), formula: 'Separations ÷ average headcount × 100 (for the period you entered)' };
    if (per != null) { out.costPerDeparture = money(per); out.annualCost = money(per * sep); }
    return out;
  }

  // 12. Retention investment ROI = (avoided turnover costs − retention investment) ÷ retention investment × 100.
  function retentionRoi(i) {
    var m = need(i, ['employees', 'currentTurnoverPct', 'targetTurnoverPct', 'costPerDeparture', 'investment']); if (m.length) return missing(m);
    var emp = num(i.employees);
    var cur = emp * num(i.currentTurnoverPct) / 100, tgt = emp * num(i.targetTurnoverPct) / 100;
    var avoidedDepartures = Math.round((cur - tgt) * 100) / 100;
    var avoided = avoidedDepartures * num(i.costPerDeparture);
    var inv = num(i.investment);
    return { ok: true, status: inv === 0 ? 'zero' : 'ok', currentDepartures: Math.round(cur * 100) / 100, targetDepartures: Math.round(tgt * 100) / 100,
      avoidedDepartures: avoidedDepartures, avoidedCost: money(avoided), net: money(avoided - inv), roiPct: inv ? pct((avoided - inv) / inv * 100) : null,
      breakEvenDepartures: num(i.costPerDeparture) ? Math.ceil(inv / num(i.costPerDeparture) - 1e-9) : null,
      formula: '(Avoided turnover costs − retention investment) ÷ retention investment × 100' };
  }

  // 13. Training ROI (same shape, measurable benefit instead of avoided turnover).
  function trainingRoi(i) {
    var m = need(i, ['benefit', 'investment']); if (m.length) return missing(m);
    var inv = num(i.investment), b = num(i.benefit);
    return { ok: true, status: inv === 0 ? 'zero' : 'ok', net: money(b - inv), roiPct: inv ? pct((b - inv) / inv * 100) : null,
      formula: '(Measurable training benefits − training investment) ÷ training investment × 100' };
  }

  // 8, 18, 19. Basic hiring affordability: monthly cash impact, runway, break-even revenue.
  function affordability(i) {
    var m = need(i, ['monthlyEmployeeCost', 'grossMarginPct']); if (m.length) return missing(m);
    var cost = num(i.monthlyEmployeeCost);
    var marginPct = num(i.grossMarginPct);
    var extraRev = num(i.expectedExtraRevenue) || 0;
    var cash = num(i.cashOnHand);
    var currentNet = num(i.currentMonthlyNet); // profit (+) or loss (−) per month before this hire
    var ramp = Math.max(0, num(i.rampMonths) || 0);
    var contribution = extraRev * marginPct / 100;
    var out = { ok: true, status: 'ok',
      breakEvenRevenue: marginPct > 0 ? money(cost / (marginPct / 100)) : null,
      breakEvenStatus: marginPct > 0 ? 'ok' : 'zero',
      monthlyImpactDuringRamp: money(-cost),
      monthlyImpactAfterRamp: money(contribution - cost),
      formula: 'Break-even extra revenue = monthly employee cost ÷ gross margin' };
    if (cash != null && currentNet != null) {
      var burnRamp = -(currentNet - cost);
      var burnAfter = -(currentNet + contribution - cost);
      out.runwayDuringRamp = burnRamp > 0 ? Math.round(cash / burnRamp * 10) / 10 : null;
      out.runwayStatus = burnRamp > 0 ? 'ok' : 'not_applicable';
      out.burnAfterRamp = money(burnAfter);
      // first-year cash needed to carry the hire through the ramp
      out.cashNeededForRamp = money(Math.max(0, burnRamp) * ramp);
      var level;
      if (burnRamp <= 0 && burnAfter <= 0) level = 'comfortable';
      else if (cash >= Math.max(0, burnRamp) * ramp + cost * 3 && burnAfter <= 0) level = 'manageable';
      else if (burnAfter <= 0) level = 'tight';
      else level = 'not_yet';
      out.level = level;
    }
    return out;
  }

  // 18. Payback period.
  function payback(i) {
    var m = need(i, ['initialInvestment', 'monthlyNetBenefit']); if (m.length) return missing(m);
    var b = num(i.monthlyNetBenefit);
    if (b <= 0) return { ok: false, status: 'not_applicable' };
    return { ok: true, status: 'ok', months: Math.round(num(i.initialInvestment) / b * 10) / 10 };
  }

  // Workforce readiness: answers yes / partly / no (or unsure) per area.
  var READINESS = [
    { id: 'demand', area: 'Customer demand', q: 'Do you regularly turn away work, miss calls, or run late because there’s too much to do?', fix: 'Track for two weeks how many hours of work you couldn’t get to. That number tells you how big the first hire needs to be.' },
    { id: 'revenue', area: 'Revenue stability', q: 'Has your monthly revenue been steady or growing for at least the last 3–6 months?', fix: 'Look at your last 6 months of sales. If they swing a lot, plan for your slowest month, not your best.' },
    { id: 'cash', area: 'Cash reserve', q: 'Do you have cash set aside to cover the new person’s full cost for at least 3 months, even if sales don’t rise right away?', fix: 'Use the Employee Cost Calculator below, multiply the monthly cost by 3, and build that reserve before you hire.' },
    { id: 'margin', area: 'Profitability', q: 'Do you know your gross margin — what you keep from each sale after the direct cost of delivering it?', fix: 'Gross margin = (sales − direct costs) ÷ sales. You need it to know how much extra revenue a hire must bring in.' },
    { id: 'role', area: 'Clear role', q: 'Can you write down the specific tasks you want this person to take over?', fix: 'List every task you did last week. Circle the ones someone else could do. That list is the start of a job description.' },
    { id: 'process', area: 'Business processes', q: 'Are those tasks written down well enough that someone new could learn them?', fix: 'Write simple step-by-step notes (or record short videos) for the top 5 tasks before the new person starts.' },
    { id: 'time', area: 'Training & management time', q: 'Can you set aside several hours a week for the first month to train and check in with a new person?', fix: 'Block training time on your calendar before the start date. New hires who are left alone are the ones who quit.' },
    { id: 'legal', area: 'Employer setup', q: 'Do you know what you need to become an employer (EIN, state registrations, workers’ comp, new-hire paperwork)?', fix: 'Use the First Employee Hiring Checklist below and check your state’s official employer pages.' },
    { id: 'pay', area: 'Paying people', q: 'Do you have a plan for paying wages and payroll taxes on time, every payday?', fix: 'Decide who will run payroll and how payroll taxes get deposited before the first payday.' },
    { id: 'classification', area: 'Worker classification', q: 'Are you sure whether this person should be an employee (W-2) or an independent contractor (1099)?', fix: 'If you control when, where and how the work is done, they’re usually an employee. Check the IRS and Department of Labor guidance before you decide.' },
  ];
  function readiness(answers) {
    var score = 0, max = READINESS.length * 2, gaps = [], unanswered = 0;
    READINESS.forEach(function (r) {
      var a = answers && answers[r.id];
      if (a === 'yes') score += 2;
      else if (a === 'partly') { score += 1; gaps.push(r); }
      else if (a === 'no' || a === 'unsure') gaps.push(r);
      else { unanswered++; gaps.push(r); }
    });
    var p = Math.round(score / max * 100);
    var level = p >= 80 ? 'ready' : p >= 55 ? 'almost' : 'not_yet';
    return { ok: true, status: unanswered ? 'missing' : 'ok', scorePct: p, level: level, gaps: gaps, unanswered: unanswered };
  }

  return { VERSION: VERSION, FICA: FICA, num: num, money: money, annualPay: annualPay, employeeCost: employeeCost, burdenRate: burdenRate,
    firstYear: firstYear, staffing: staffing, turnover: turnover, retentionRoi: retentionRoi, trainingRoi: trainingRoi,
    affordability: affordability, payback: payback, READINESS: READINESS, readiness: readiness };
});
