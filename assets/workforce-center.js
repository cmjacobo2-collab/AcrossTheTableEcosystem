/* workforce-center.js — the free Workforce Learning Center page (acrossthetable.biz/workforce/).
 * Draws each calculator from the CALCS list, runs the math in workforce-calc.js,
 * and lets visitors copy or print their results. Nothing is sent anywhere. */
(function () {
  'use strict';
  var W = window.WorkforceCalc;
  if (!W) return;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var money = function (n) { return n == null ? '—' : '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var money0 = function (n) { return n == null ? '—' : '$' + Math.round(n).toLocaleString('en-US'); };
  var pctf = function (n) { return n == null ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }) + '%'; };
  var numf = function (n, d) { return n == null ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: d == null ? 2 : d }); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var MISSING = 'Fill in the highlighted boxes to see your result. We don’t guess missing numbers.';

  var CALCS = {
    cost: {
      fields: [
        { id: 'payType', label: 'Pay type', type: 'select', options: [['hourly', 'Hourly'], ['salary', 'Salary']], value: 'hourly' },
        { id: 'hourlyRate', label: 'Hourly rate', prefix: '$', value: 18, show: { payType: 'hourly' } },
        { id: 'hoursPerWeek', label: 'Paid hours per week', value: 40, show: { payType: 'hourly' } },
        { id: 'salary', label: 'Annual salary', prefix: '$', value: 45000, show: { payType: 'salary' } },
        { id: 'employerTaxPct', label: 'Employer payroll taxes', suffix: '%', value: 10, help: 'Social Security + Medicare are 7.65%. Add your state unemployment rate and workers’ comp (often 2%–5% more).' },
        { id: 'benefitsMonthly', label: 'Benefits you pay per month', prefix: '$', value: 0, help: 'Your share of health insurance, retirement match, etc.' },
        { id: 'otherAnnual', label: 'Other yearly costs', prefix: '$', value: 600, help: 'Uniform, phone, software seat, tools…' },
      ],
      run: function (v) {
        var r = W.employeeCost(v); if (!r.ok) return r;
        return { rows: [['Yearly pay', money(r.compensation)], ['Employer taxes', money(r.employerTaxes)], ['Benefits', money(r.benefits)], ['Other costs', money(r.other)],
          ['Total yearly cost', money(r.annual), 1], ['Per month', money(r.monthly), 1], ['Per paid hour', money(r.perPaidHour)], ['Burden on top of pay', pctf(r.burdenPct)]],
          explain: 'This person costs about ' + money0(r.monthly) + ' a month — ' + pctf(r.burdenPct) + ' more than their pay alone. Use the monthly cost in the Affordability Assessment below.',
          formula: r.formula, share: { monthlyEmployeeCost: r.monthly, annualCompensation: r.compensation, burdenPct: r.burdenPct } };
      },
    },
    firstyear: {
      fields: [
        { id: 'annualCompensation', label: 'Yearly pay', prefix: '$', value: 52000, from: 'annualCompensation' },
        { id: 'burdenPct', label: 'Burden rate', suffix: '%', value: 25, from: 'burdenPct', help: 'From the Employee Cost or Burden calculator.' },
        { id: 'recruitment', label: 'Recruiting (job ads, fees, interview time)', prefix: '$', value: 3000 },
        { id: 'onboarding', label: 'Onboarding (paperwork, setup)', prefix: '$', value: 0 },
        { id: 'training', label: 'Training in the first year', prefix: '$', value: 5000 },
        { id: 'equipment', label: 'Equipment to get started', prefix: '$', value: 2500 },
        { id: 'productiveHours', label: 'Productive hours per year', value: 1680, help: 'About 2,080 paid hours minus breaks, time off and non-billable time.' },
        { id: 'targetMarginPct', label: 'Target labor margin', suffix: '%', value: 40, help: 'How much of each billed hour you want to keep after this person’s cost.' },
      ],
      run: function (v) {
        var r = W.firstYear(v); if (!r.ok) return r;
        var rows = [['Recurring yearly cost', money(r.recurringAnnual)], ['One-time costs', money(r.oneTime)], ['First-year investment', money(r.firstYear), 1]];
        if (r.firstYearPerProductiveHour != null) rows.push(['Cost per productive hour — first year', money(r.firstYearPerProductiveHour)], ['Cost per productive hour — after year one', money(r.ongoingPerProductiveHour)]);
        if (r.firstYearBillingRate != null) rows.push(['Labor billing rate — first year', money(r.firstYearBillingRate), 1], ['Labor billing rate — after year one', money(r.ongoingBillingRate)]);
        return { rows: rows, explain: 'Year one costs ' + money0(r.firstYear) + '. ' + (r.firstYearBillingRate != null ? 'To keep a ' + v.targetMarginPct + '% margin on their work, charge at least ' + money(r.firstYearBillingRate) + ' an hour in year one and ' + money(r.ongoingBillingRate) + ' after. That’s a labor rate — your full price also needs to cover materials and overhead.' : ''),
          formula: r.formula + '. Billing rate = cost per productive hour ÷ (1 − target margin).' };
      },
    },
    burden: {
      fields: [
        { id: 'baseCompensation', label: 'Base yearly pay', prefix: '$', value: 52000, from: 'annualCompensation' },
        { id: 'a1', label: 'Employer payroll taxes (yearly)', prefix: '$', value: 3978, help: '7.65% Social Security + Medicare, plus state unemployment.' },
        { id: 'a2', label: 'Workers’ comp & insurance (yearly)', prefix: '$', value: 1500 },
        { id: 'a3', label: 'Benefits (yearly)', prefix: '$', value: 4500 },
        { id: 'a4', label: 'Other recurring costs (yearly)', prefix: '$', value: 0 },
      ],
      run: function (v) {
        var r = W.burdenRate({ baseCompensation: v.baseCompensation, additional: [v.a1, v.a2, v.a3, v.a4] });
        if (!r.ok) return r;
        return { rows: [['Costs on top of pay', money(r.additional)], ['Burden rate', pctf(r.ratePct), 1]],
          explain: 'For every $1 of pay, you spend about ' + money(1 + r.ratePct / 100) + ' in total.', formula: r.formula, share: { burdenPct: r.ratePct } };
      },
    },
    afford: {
      fields: [
        { id: 'monthlyEmployeeCost', label: 'New person’s monthly cost', prefix: '$', value: 4000, from: 'monthlyEmployeeCost', help: 'From the Employee Cost Calculator.' },
        { id: 'grossMarginPct', label: 'Your gross margin', suffix: '%', value: 50, help: 'What you keep from each sale after direct costs.' },
        { id: 'expectedExtraRevenue', label: 'Extra sales per month once they’re up to speed', prefix: '$', value: 10000 },
        { id: 'rampMonths', label: 'Months until they’re fully productive', value: 3 },
        { id: 'currentMonthlyNet', label: 'Your monthly profit today (use a minus sign for a loss)', prefix: '$', value: 2000 },
        { id: 'cashOnHand', label: 'Cash you can use', prefix: '$', value: 30000 },
      ],
      run: function (v) {
        var r = W.affordability(v); if (!r.ok) return r;
        var LV = { comfortable: ['Comfortable', 'Your current profit covers the new cost even before they’re up to speed.'],
          manageable: ['Manageable — with a plan', 'You’ll spend cash during the ramp-up, but you have enough to carry it plus a 3-month cushion, and the hire pays off once they’re productive.'],
          tight: ['Tight', 'The hire pays off eventually, but your cash cushion is thin for the ramp-up. Consider part-time first, a later start, or building more cash.'],
          not_yet: ['Not yet', 'Even after ramp-up, this hire costs more than the extra profit it brings in. Revisit the role, the price you charge, or the timing.'] };
        var lv = LV[r.level] || null;
        var rows = [['Extra sales needed to break even', r.breakEvenRevenue != null ? money(r.breakEvenRevenue) + ' / month' : 'Needs a gross margin above 0%', 1],
          ['Cash impact while ramping up', money(r.monthlyImpactDuringRamp) + ' / month'], ['Cash impact once productive', money(r.monthlyImpactAfterRamp) + ' / month']];
        if (r.cashNeededForRamp != null) rows.push(['Cash used during ramp-up', money(r.cashNeededForRamp)]);
        if (r.runwayStatus) rows.push(['Cash runway while ramping up', r.runwayStatus === 'ok' ? numf(r.runwayDuringRamp, 1) + ' months' : 'Not burning cash — no runway limit']);
        if (lv) rows.push(['Overall', lv[0], 1]);
        return { rows: rows, explain: (lv ? lv[1] + ' ' : '') + 'This is a planning estimate, not a guarantee — sales, timing and costs can change. Revenue alone never decides affordability.',
          formula: 'Break-even extra revenue = monthly cost ÷ gross margin. Runway = cash ÷ monthly cash burn (only when you’re burning cash).' };
      },
    },
    staffing: {
      fields: [
        { id: 'workloadHours', label: 'Hours of work needed per week', value: 600, help: 'Add up every task, at every location, for a normal week.' },
        { id: 'productiveHoursPerFte', label: 'Productive hours per full-time person per week', value: 32 },
        { id: 'currentFte', label: 'Full-time equivalents you have now (optional)', value: '' },
      ],
      run: function (v) {
        var r = W.staffing(v); if (!r.ok) return r;
        var rows = [['Full-time equivalents needed', numf(r.fte), 1], ['Rounded up', numf(r.fteRoundedUp, 0) + ' people (full-time)']];
        if (r.gap != null) rows.push([r.gap > 0 ? 'Short by' : 'Extra capacity', numf(Math.abs(r.gap)) + ' FTE']);
        return { rows: rows, explain: 'You need about ' + numf(r.fte) + ' full-time people’s worth of work. Shifts, opening hours, seasons and time-off coverage may mean more people — part-timers can fill partial needs.', formula: r.formula };
      },
    },
    turnover: {
      fields: [
        { id: 'averageHeadcount', label: 'Average number of employees', value: 20 },
        { id: 'separations', label: 'People who left in the last 12 months', value: 8 },
        { id: 'c1', label: 'Recruiting & hiring cost per replacement', prefix: '$', value: 1500 },
        { id: 'c2', label: 'Onboarding & training per replacement', prefix: '$', value: 2000 },
        { id: 'c3', label: 'Overtime, temps or lost work while the job is open', prefix: '$', value: 1500 },
        { id: 'c4', label: 'Lower productivity while they learn', prefix: '$', value: 1000 },
      ],
      run: function (v) {
        var r = W.turnover({ averageHeadcount: v.averageHeadcount, separations: v.separations, costParts: [v.c1, v.c2, v.c3, v.c4] }); if (!r.ok) return r;
        return { rows: [['Yearly turnover rate', pctf(r.ratePct), 1], ['Cost per person who leaves', money(r.costPerDeparture)], ['Estimated yearly turnover cost', money(r.annualCost), 1]],
          explain: 'Recruiting and training are real cash. Lost productivity is an estimate of opportunity cost — it won’t appear as a bill, but it’s real.', formula: r.formula, share: { costPerDeparture: r.costPerDeparture, employees: v.averageHeadcount, currentTurnoverPct: r.ratePct } };
      },
    },
    retention: {
      fields: [
        { id: 'employees', label: 'Number of employees', value: 20, from: 'employees' },
        { id: 'currentTurnoverPct', label: 'Turnover rate today', suffix: '%', value: 40, from: 'currentTurnoverPct' },
        { id: 'targetTurnoverPct', label: 'Turnover rate you’re aiming for', suffix: '%', value: 20 },
        { id: 'costPerDeparture', label: 'Cost to replace one person', prefix: '$', value: 6000, from: 'costPerDeparture' },
        { id: 'investment', label: 'What you’d spend to keep people (per year)', prefix: '$', value: 12000, help: 'Raises, training, better schedules, recognition…' },
      ],
      run: function (v) {
        var r = W.retentionRoi(v); if (!r.ok) return r;
        return { rows: [['People leaving today', numf(r.currentDepartures)], ['People leaving at your target', numf(r.targetDepartures)], ['Replacement costs avoided', money(r.avoidedCost)],
          ['Net benefit', money(r.net), 1], ['Return on investment', r.roiPct == null ? 'Enter an investment above $0' : pctf(r.roiPct), 1], ['Break-even', r.breakEvenDepartures == null ? '—' : 'Keep ' + r.breakEvenDepartures + ' more people a year']],
          explain: 'No retention plan guarantees results. Start small, measure who stays, and adjust.', formula: r.formula };
      },
    },
  };

  var shared = {};
  function draw(name, el) {
    var C = CALCS[name];
    var html = '<form class="wf-form" novalidate>' + C.fields.map(function (f) {
      var input = f.type === 'select'
        ? '<select name="' + f.id + '">' + f.options.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === f.value ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>'
        : '<span class="wf-in">' + (f.prefix ? '<i>' + f.prefix + '</i>' : '') + '<input name="' + f.id + '" inputmode="decimal" value="' + esc(f.value) + '">' + (f.suffix ? '<i>' + f.suffix + '</i>' : '') + '</span>';
      return '<label data-f="' + f.id + '"' + (f.show ? ' data-show=\'' + JSON.stringify(f.show) + '\'' : '') + '>' + esc(f.label) + input + (f.help ? '<small>' + esc(f.help) + '</small>' : '') + '</label>';
    }).join('') + '</form><div class="wf-out" aria-live="polite"></div>';
    el.innerHTML = html;
    var form = $('form', el), out = $('.wf-out', el);
    function values() {
      var v = {};
      C.fields.forEach(function (f) { var i = form.elements[f.id]; v[f.id] = f.type === 'select' ? i.value : i.value.trim(); });
      return v;
    }
    function update() {
      var v = values();
      C.fields.forEach(function (f) { if (f.show) { var lab = form.querySelector('[data-f="' + f.id + '"]'); var ok = Object.keys(f.show).every(function (k) { return v[k] === f.show[k]; }); lab.hidden = !ok; } });
      form.querySelectorAll('label').forEach(function (l) { l.classList.remove('wf-miss'); });
      var r = C.run(v);
      if (!r || r.ok === false) {
        (r && r.missing || []).forEach(function (m) { var l = form.querySelector('[data-f="' + m + '"]'); if (l) l.classList.add('wf-miss'); });
        out.innerHTML = '<p class="wf-warn">' + (r && r.status === 'zero' ? 'One of the numbers you divide by is 0 — change it to see a result.' : MISSING) + '</p>';
        out.dataset.text = '';
        return;
      }
      if (r.share) Object.keys(r.share).forEach(function (k) { shared[k] = r.share[k]; });
      out.innerHTML = '<table class="wf-res">' + r.rows.map(function (row) { return '<tr' + (row[2] ? ' class="wf-key"' : '') + '><th scope="row">' + esc(row[0]) + '</th><td>' + esc(row[1]) + '</td></tr>'; }).join('') + '</table>' +
        (r.explain ? '<p>' + esc(r.explain) + '</p>' : '') + '<p class="wf-small"><b>How it’s worked out:</b> ' + esc(r.formula) + '</p>' +
        '<p class="wf-actions"><button type="button" class="wf-link" data-copy-out>Copy results</button> <button type="button" class="wf-link" data-print-one>Print</button> <a class="wf-link" href="#email-results" data-email-jump>Email me my results</a>' +
        (fromFields(C).length ? ' <button type="button" class="wf-link" data-use-shared>Use my numbers from other calculators</button>' : '') + '</p>';
      out.dataset.text = $('h2', el.closest('section')).textContent + '\n' + r.rows.map(function (row) { return row[0] + ': ' + row[1]; }).join('\n') + (r.explain ? '\n' + r.explain : '');
    }
    // only results the visitor actually worked on get emailed, not the example numbers
    var touch = function () { out.dataset.touched = '1'; update(); };
    form.addEventListener('input', touch);
    form.addEventListener('change', touch);
    out.addEventListener('click', function (e) {
      var t = e.target;
      if (t.hasAttribute('data-copy-out')) copy(out.dataset.text, t);
      if (t.hasAttribute('data-print-one')) printSection(el.closest('section'));
      if (t.hasAttribute('data-use-shared')) {
        fromFields(C).forEach(function (f) { if (shared[f.from] != null) form.elements[f.id].value = shared[f.from]; });
        update();
      }
    });
    update();
  }
  function fromFields(C) { return C.fields.filter(function (f) { return f.from; }); }
  function copy(text, btn) {
    var done = function () { if (btn) { var o = btn.textContent; btn.textContent = 'Copied'; setTimeout(function () { btn.textContent = o; }, 2000); } };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { fallback(text); done(); });
    else { fallback(text); done(); }
  }
  function fallback(text) { var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e) {} document.body.removeChild(ta); }
  function printSection(sec) {
    document.body.classList.add('wf-print-one'); sec.classList.add('wf-printing');
    var clean = function () { document.body.classList.remove('wf-print-one'); sec.classList.remove('wf-printing'); window.removeEventListener('afterprint', clean); };
    window.addEventListener('afterprint', clean);
    window.print();
    setTimeout(clean, 1500);
  }

  // Readiness assessment
  function drawReadiness() {
    var form = $('#wf-ready'), out = $('#wf-ready-out');
    if (!form) return;
    form.innerHTML = W.READINESS.map(function (r, i) {
      return '<fieldset><legend><span>' + (i + 1) + '.</span> ' + esc(r.q) + '</legend>' + [['yes', 'Yes'], ['partly', 'Partly'], ['no', 'No'], ['unsure', 'Not sure']].map(function (o) {
        return '<label><input type="radio" name="' + r.id + '" value="' + o[0] + '"> ' + o[1] + '</label>';
      }).join('') + '</fieldset>';
    }).join('');
    var LV = { ready: ['Ready to hire', 'You have the basics in place. Use the calculators below to set the budget and the size of the role.'],
      almost: ['Almost ready', 'You’re close. Close the gaps below first — they’re the ones that usually turn a good hire into an expensive mistake.'],
      not_yet: ['Not ready yet', 'That’s useful to know now. Work through the gaps below; hiring before they’re fixed tends to cost more than it saves.'] };
    function update() {
      var a = {}; W.READINESS.forEach(function (r) { var c = form.querySelector('input[name="' + r.id + '"]:checked'); if (c) a[r.id] = c.value; });
      var r = W.readiness(a);
      if (r.unanswered === W.READINESS.length) { out.innerHTML = ''; out.dataset.text = ''; return; }
      var lv = LV[r.level];
      out.innerHTML = (r.unanswered ? '<p class="wf-warn">' + r.unanswered + ' question' + (r.unanswered > 1 ? 's' : '') + ' still to answer — unanswered ones count as gaps.</p>' : '') +
        '<p class="wf-level wf-' + r.level + '"><b>' + lv[0] + '</b> · ' + r.scorePct + '% ready</p><p>' + lv[1] + '</p>' +
        (r.gaps.length ? '<h3>Your gaps and what to do</h3><ul class="wf-gaps">' + r.gaps.map(function (g) { return '<li><b>' + esc(g.area) + ':</b> ' + esc(g.fix) + '</li>'; }).join('') + '</ul>' : '') +
        '<p class="wf-small">This checks preparation, not whether hiring is legally or financially right for you. It’s not a guarantee.</p>' +
        '<p class="wf-actions"><button type="button" class="wf-link" data-copy-out>Copy results</button> <button type="button" class="wf-link" data-print-one>Print</button> <a class="wf-link" href="#email-results" data-email-jump>Email me my results</a></p>';
      out.dataset.text = 'Workforce Readiness Assessment\nResult: ' + lv[0] + ' (' + r.scorePct + '% ready)' + (r.gaps.length ? '\n' + r.gaps.map(function (g) { return 'Gap: ' + g.area + ' — ' + g.fix; }).join('\n') : '');
    }
    form.addEventListener('change', function () { out.dataset.touched = '1'; update(); });
    out.addEventListener('click', function (e) {
      if (e.target.hasAttribute('data-copy-out')) copy(out.dataset.text, e.target);
      if (e.target.hasAttribute('data-print-one')) printSection(form.closest('section'));
    });
  }

  /* ---------- "Email me my results" ----------
     Nothing is sent unless the visitor types an email and presses the button.
     The Hub saves the request (submit_workforce_results) and hands back a
     one-time token; the workforce-results function then emails the results
     that were saved — to that address only, once. */
  var HUB_URL = 'https://myisncufxcpeqyuohroq.supabase.co';
  var HUB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im15aXNuY3VmeGNwZXF5dW9ocm9xIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTEwNzA4NTksImV4cCI6MjEwNjY0Njg1OX0.XrQ4SX3K4Cyxc80s9PECENqJ5R-x7jTxP-2HYPD4bjY';
  var STARTED = Date.now();
  function gather() {
    var list = [];
    document.querySelectorAll('.wf-out').forEach(function (o) {
      var t = (o.dataset.text || '').trim();
      if (!t || o.dataset.touched !== '1') return;
      var lines = t.split('\n').map(function (l) { return l.trim().slice(0, 400); }).filter(Boolean);
      list.push({ title: lines.shift().slice(0, 120), lines: lines.slice(0, 40) });
    });
    return list.slice(0, 12);
  }
  function setupEmail() {
    var box = $('#wf-email');
    if (!box) return;
    var form = $('form', box), msg = $('.wf-email-msg', box), sum = $('.wf-email-sum', box), call = form.elements.call, phone = $('[data-phone]', box);
    function summary() {
      var g = gather();
      sum.innerHTML = g.length
        ? 'We’ll send ' + (g.length === 1 ? 'this result' : 'these ' + g.length + ' results') + ': <b>' + g.map(function (x) { return esc(x.title); }).join(', ') + '</b>.'
        : 'Type your own numbers into any calculator above (or answer the readiness questions) — then we can email you those results.';
      return g;
    }
    function say(text, cls) { msg.textContent = text; msg.className = 'wf-email-msg' + (cls ? ' ' + cls : ''); }
    call.addEventListener('change', function () { phone.hidden = !call.checked; });
    document.addEventListener('input', function (e) { if (!box.contains(e.target)) summary(); });
    document.addEventListener('change', function (e) { if (!box.contains(e.target)) summary(); });
    document.addEventListener('click', function (e) { if (e.target.hasAttribute && e.target.hasAttribute('data-email-jump')) setTimeout(function () { summary(); try { form.elements.email.focus({ preventScroll: true }); } catch (x) {} }, 50); });
    summary();
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var g = summary(), email = form.elements.email.value.trim();
      if (!g.length) { say('Type your own numbers into at least one calculator first.', 'bad'); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { say('Please enter a valid email address.', 'bad'); form.elements.email.focus(); return; }
      var btn = $('button[type=submit]', form); btn.disabled = true; say('Sending…');
      var H = { 'Content-Type': 'application/json', apikey: HUB_KEY, Authorization: 'Bearer ' + HUB_KEY };
      fetch(HUB_URL + '/rest/v1/rpc/submit_workforce_results', { method: 'POST', headers: H, body: JSON.stringify({
        p_email: email, p_results: g, p_name: form.elements.name.value.trim() || null, p_business: form.elements.business.value.trim() || null,
        p_phone: call.checked ? (form.elements.phone.value.trim() || null) : null,
        p_newsletter: form.elements.newsletter.checked, p_call: call.checked,
        p_trap: form.elements.website.value, p_elapsed_ms: Date.now() - STARTED }) })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j && j.message || 'Something went wrong.'); return j; }); })
        .then(function (j) {
          if (!j || !j.ok || !j.token) throw new Error(j && j.error || 'Something went wrong.');
          return fetch(HUB_URL + '/functions/v1/workforce-results', { method: 'POST', headers: H, body: JSON.stringify({ token: j.token }) })
            .then(function (r) { return r.json().catch(function () { return {}; }); })
            .then(function (k) { return { ref: j.ref, sent: !!(k && k.sent) }; }, function () { return { ref: j.ref, sent: false }; });
        })
        .then(function (r) {
          if (r.sent) say('Sent! Check ' + email + ' in the next few minutes (and your spam folder, just in case).' + (form.elements.newsletter.checked ? ' The email has a button to finish joining The Scaling Edge.' : '') + (call.checked ? ' Connie will be in touch within two business days.' : ''), 'ok');
          else say('We saved your request (' + r.ref + ') but the email didn’t go out. Connie will send your results by hand — or use Copy results or Print above.', 'bad');
          btn.disabled = false;
        })
        .catch(function (err) { say(String(err && err.message || err).replace(/^Error: /, ''), 'bad'); btn.disabled = false; });
    });
    window.WorkforceCenter.gather = gather;
  }

  drawReadiness();
  document.querySelectorAll('[data-calc]').forEach(function (el) { draw(el.getAttribute('data-calc'), el); });
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (t.hasAttribute('data-print-all')) { document.querySelectorAll('.wf details').forEach(function (d) { d.open = true; }); window.print(); }
    if (t.hasAttribute('data-copy')) { var src = $(t.getAttribute('data-copy')); if (src) copy(src.innerText, t); }
  });
  window.WorkforceCenter = { CALCS: CALCS, shared: shared };
  setupEmail();
})();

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
