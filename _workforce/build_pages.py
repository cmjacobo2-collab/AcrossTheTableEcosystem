#!/usr/bin/env python3
"""Workforce Learning Center: search labels, common questions, social previews,
and one page per most-searched calculator.

Run from the repo root:  python3 _workforce/build_pages.py
Safe to run again: it only replaces its own marked blocks in workforce/index.html
and rewrites the four tool pages from that page (so menu, footer, styles and the
calculators always match). _apps/build.py then refreshes the menu/footer and adds
the pages to the sitemap.
"""
import html, json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://acrossthetable.biz'
MAIN = os.path.join(ROOT, 'workforce', 'index.html')
ORG = {"@type": "Organization", "@id": SITE + "/#org", "name": "Across the Table", "legalName": "Bold and Beautiful Beauties",
       "url": SITE + "/", "logo": SITE + "/media/across-the-table-logo.png"}
e = lambda s: html.escape(s, quote=True)

# ------------------------------------------------------------ common questions
MAIN_FAQ = [
    ("How much does it really cost to hire an employee?",
     "More than the pay. On top of wages you pay the employer half of Social Security and Medicare (7.65% of wages), federal and state unemployment tax, workers’ compensation insurance, and any benefits you offer. Many small businesses land somewhere around 15%–35% on top of pay. The first year also has one-time costs — recruiting, training and equipment. The Employee Cost and First-Year Investment calculators add it all up."),
    ("How do I know if I can afford to hire someone?",
     "Look at margin, cash and time — not revenue. Divide the new person’s monthly cost by your gross margin to see how much extra you must sell each month just to break even. Then make sure you have the cash to carry them through the ramp-up months while they learn. The Hiring Affordability Assessment does this for you."),
    ("When should a small business hire its first employee?",
     "When there is steady work you’re turning away or doing late, revenue has been steady or growing for three to six months, you have about three months of the new person’s full cost set aside, and the main tasks are written down so you can train someone. The Workforce Readiness Assessment checks each of these."),
    ("How many employees do I need?",
     "Add up the hours of work each week, then divide by the productive hours one full-time person really gives you — usually 30 to 34 of a 40-hour week after breaks, meetings, travel and time off. That gives you full-time equivalents (FTE). The Staffing Calculator works it out."),
    ("Should I hire an employee or an independent contractor?",
     "It depends on how much control you have over how, when and where the work is done — not on what you call the person. Federal and state tests differ, and getting it wrong can mean back taxes and penalties. If you direct the work like an employer, treat the person as an employee, and check your state’s rules or a professional when you’re unsure."),
    ("How much does employee turnover cost?",
     "Every person who leaves costs money to replace: recruiting, interview time, onboarding and training, overtime to cover the gap, and slower work while the new person learns. Most of it never shows up as one bill. The Employee Turnover Cost Estimator adds it up so you can see whether keeping people is cheaper."),
    ("What paperwork do I need when I hire my first employee?",
     "At minimum: an Employer Identification Number (EIN), Form I-9 (the employer section is due within three business days of the start date), Form W-4, your state’s withholding and new-hire reporting, workers’ compensation coverage and unemployment insurance registration. Rules vary by state, so check yours."),
    ("Are these calculators really free?",
     "Yes. No sign-up, no credit card and no time limit. Your numbers stay on your device unless you choose to email the results to yourself. Results are estimates to help you plan, not financial, legal or tax advice."),
]

TOOLS = [
    {"slug": "employee-cost-calculator", "calc": "cost", "h2id": "h-cost",
     "h2": "Employee Cost Calculator", "anchor": "cost",
     "title": "Free Employee Cost Calculator: what an employee really costs | Across the Table",
     "desc": "Free employee cost calculator for small businesses: pay plus employer taxes, insurance, benefits and other costs — yearly, monthly and per hour. No sign-up.",
     "h1": "Employee Cost Calculator",
     "dek": "What one employee really costs you each year — pay plus the costs on top of pay. Free, no sign-up, and your numbers stay on your device.",
     "intro": ["An employee costs more than their wage. You also pay employer payroll taxes (Social Security and Medicare are 7.65% of wages), federal and state unemployment tax, workers’ compensation, and any benefits you offer. Together these are called the <b>burden</b>. Many small businesses land somewhere around 15%–35% on top of pay.",
               "Type in the pay and your costs below to see the full yearly cost, the monthly cost and what each paid hour really costs. Then use the <a href=\"/workforce/#afford\">Hiring Affordability Assessment</a> to see whether the business can carry it."],
     "faq": [("What percentage of salary does an employee really cost?",
              "It depends on your state, your insurance and the benefits you offer, but many small businesses pay somewhere around 15%–35% on top of wages. Employer Social Security and Medicare alone are 7.65% of wages; unemployment tax, workers’ compensation and benefits add the rest."),
             ("Do I count paid time off as an extra cost?",
              "Not for a salaried person — paid time off is already inside a yearly salary, so adding it again counts it twice. Instead, time off lowers the productive hours you get, which raises the cost per productive hour."),
             ("What’s the difference between the employee cost and the first-year cost?",
              "The employee cost is what you pay every year. The first year also has one-time costs — recruiting, training and equipment. The <a href=\"/workforce/#firstyear\">First-Year Employee Investment Calculator</a> adds those.")],
     "og": "employee-cost-calculator.png"},
    {"slug": "hiring-affordability-calculator", "calc": "afford", "h2id": "h-aff",
     "h2": "Hiring Affordability Assessment", "anchor": "afford",
     "title": "Can I Afford to Hire an Employee? Free Affordability Calculator | Across the Table",
     "desc": "Find out if your small business can afford to hire: break-even sales, cash needed for the ramp-up, and how long your cash lasts. Free, no sign-up.",
     "h1": "Can I afford to hire an employee?",
     "dek": "A free hiring affordability calculator that looks at your margin, your cash and the ramp-up time — not just revenue.",
     "intro": ["Revenue alone never tells you whether you can afford someone. What matters is how much of each new sale you keep (your margin), the cash you have to carry them while they learn, and how many months that ramp-up takes.",
               "Start with the new person’s monthly cost from the <a href=\"/workforce/employee-cost-calculator/\">Employee Cost Calculator</a>, then fill in your numbers below. Try a conservative case too — if it breaks the bank, the role may need to start part-time."],
     "faq": [("How much revenue do I need to hire an employee?",
              "Divide the new person’s monthly cost by your gross margin. If someone costs $4,000 a month and you keep 50% of each sale, you need about $8,000 of extra sales every month just to break even — before any profit."),
             ("How much cash should I have before hiring?",
              "Enough to carry the new person through their ramp-up without putting the business at risk — a common rule of thumb is about three months of their full cost, plus your normal cushion."),
             ("What if I can’t afford a full-time hire yet?",
              "Consider part-time, a seasonal hire, or outsourcing one task. Use the <a href=\"/workforce/staffing-calculator/\">Staffing Calculator</a> to see how many hours you really need covered.")],
     "og": "hiring-affordability-calculator.png"},
    {"slug": "turnover-cost-calculator", "calc": "turnover", "h2id": "h-turn",
     "h2": "Employee Turnover Cost Estimator", "anchor": "turnover",
     "title": "Free Employee Turnover Cost Calculator for Small Business | Across the Table",
     "desc": "Free employee turnover cost calculator: what it costs your small business every time someone leaves — recruiting, training, overtime and lost productivity. No sign-up.",
     "h1": "Employee Turnover Cost Calculator",
     "dek": "Every person who leaves costs money to replace. Most of it never shows up as one bill — this free calculator adds it up.",
     "intro": ["When someone leaves, you pay to find and hire a replacement, you spend hours interviewing and training, the team covers the gap (often in overtime), and work slows down while the new person learns.",
               "Fill in your costs below to see the cost of each departure and your yearly turnover cost. Then use the <a href=\"/workforce/#retention\">Retention ROI Calculator</a> to see whether spending to keep people is cheaper."],
     "faq": [("How do you calculate the cost of employee turnover?",
              "Add the costs of one departure — recruiting, interview time, onboarding and training, overtime to cover, and lost productivity — then multiply by the number of people who leave in a year."),
             ("What is a normal turnover rate for a small business?",
              "It varies a lot by industry: restaurants, retail and hospitality often see much higher turnover than offices or skilled trades. Compare yourself with your own past years first — the trend tells you more than an industry average."),
             ("How can I reduce turnover?",
              "Start with the basics people leave over: pay that keeps up with the local market, predictable schedules posted early, real training on day one, and regular check-ins. Price each change in the <a href=\"/workforce/#retention\">Retention ROI Calculator</a>.")],
     "og": "turnover-cost-calculator.png"},
    {"slug": "staffing-calculator", "calc": "staffing", "h2id": "h-staff",
     "h2": "Staffing Requirements Calculator", "anchor": "staffing",
     "title": "Free Staffing Calculator: how many employees do I need? | Across the Table",
     "desc": "Free staffing calculator for small businesses: turn your weekly workload into the number of full-time employees (FTE) you need. No sign-up.",
     "h1": "How many employees do I need?",
     "dek": "A free staffing calculator that turns your weekly hours of work into the number of people you need — using productive hours, not a 40-hour week.",
     "intro": ["Staffing starts with hours, not headcount. Add up the hours of work each week, then divide by the productive hours one full-time person really gives you.",
               "A 40-hour week is not 40 productive hours. After breaks, meetings, travel, cleanup and time off, most full-time people give somewhere around 30–34 hours of real work. Use your own number when you know it."],
     "faq": [("What is an FTE?",
              "A full-time equivalent: one full-time person’s worth of hours. Two half-time people equal 1 FTE."),
             ("How do I calculate how many staff I need?",
              "Required FTE = hours of work needed per week ÷ productive hours per full-time person. For example, 600 hours of work ÷ 32 productive hours = 18.75 FTE."),
             ("Should I hire full-time or part-time?",
              "Part-timers often cover evenings, weekends and busy seasons better than another full-time hire. Plan coverage for your open hours and absences, then check the cost with the <a href=\"/workforce/employee-cost-calculator/\">Employee Cost Calculator</a>.")],
     "og": "staffing-calculator.png"},
]

def strip(s): return re.sub(r'<[^>]+>', '', s)

def faq_html(items, hid='h-faq'):
    return ('  <section id="faq" class="wf-sec" aria-labelledby="%s">\n    <h2 id="%s">Common questions</h2>\n' % (hid, hid) +
            ''.join('    <details><summary>%s</summary><p>%s</p></details>\n' % (e(q), a) for q, a in items) + '  </section>\n')

def faq_ld(items):
    return {"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": strip(a)}} for q, a in items]}

def meta_block(url, title, desc, img, alt, graph):
    return ('<!-- wf-seo: written by _workforce/build_pages.py -->\n'
            '<meta property="og:type" content="website">\n<meta property="og:site_name" content="Across the Table">\n'
            '<meta property="og:url" content="%s">\n<meta property="og:title" content="%s">\n<meta property="og:description" content="%s">\n'
            '<meta property="og:image" content="%s">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n'
            '<meta property="og:image:alt" content="%s">\n<meta name="twitter:card" content="summary_large_image">\n'
            '<meta name="twitter:title" content="%s">\n<meta name="twitter:description" content="%s">\n<meta name="twitter:image" content="%s">\n'
            '<script type="application/ld+json">%s</script>\n<!-- /wf-seo -->\n') % (
        e(url), e(title), e(desc), e(img), e(alt), e(title), e(desc), e(img),
        json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False).replace('</', '<\\/'))

def crumbs(items):
    return {"@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": n, "item": u} for i, (n, u) in enumerate(items)]}

def app_ld(url, name, desc, img):
    return {"@type": "WebApplication", "@id": url + "#tool", "name": name, "description": desc, "url": url, "image": img,
            "applicationCategory": "BusinessApplication", "operatingSystem": "Any (runs in your web browser)", "isAccessibleForFree": True,
            "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"}, "publisher": {"@id": SITE + "/#org"}}

def put_block(page, start, end, block, before):
    pat = re.compile(re.escape(start) + r'.*?' + re.escape(end) + r'\n?', re.S)
    if pat.search(page):
        return pat.sub(lambda m: block, page, count=1)
    i = page.index(before)
    return page[:i] + block + page[i:]

page = open(MAIN, encoding='utf-8').read()

# ---------- main page: labels + previews + common questions
murl = SITE + '/workforce/'
mtitle = re.search(r'<title>(.*?)</title>', page, re.S).group(1)
mdesc = html.unescape(re.search(r'<meta name="description" content="([^"]*)"', page).group(1))
mimg = SITE + '/assets/og/workforce.png'
graph = [{"@type": "WebPage", "@id": murl, "url": murl, "name": html.unescape(mtitle), "description": mdesc,
          "isPartOf": {"@id": SITE + "/#website"}, "about": {"@id": murl + "#tool"}, "primaryImageOfPage": mimg,
          "breadcrumb": crumbs([("Across the Table", SITE + "/"), ("Workforce Learning Center", murl)])},
         app_ld(murl, "Workforce Learning Center — free hiring calculators", mdesc, mimg),
         {"@type": "ItemList", "name": "Free hiring calculators", "itemListElement": [
             {"@type": "ListItem", "position": i + 1, "name": t["h2"], "url": SITE + "/workforce/" + t["slug"] + "/"} for i, t in enumerate(TOOLS)]},
         faq_ld(MAIN_FAQ), ORG]
page = put_block(page, '<!-- wf-seo', '<!-- /wf-seo -->', meta_block(murl, html.unescape(mtitle), mdesc, mimg, 'Free hiring calculators and assessments from Across the Table', graph), '</head>')

faq_block = '<!-- wf-faq -->\n' + faq_html(MAIN_FAQ) + '<!-- /wf-faq -->\n'
page = put_block(page, '<!-- wf-faq -->', '<!-- /wf-faq -->', faq_block, '  <section id="email-results"')
# links to the single-tool pages under each matching calculator heading
for t in TOOLS:
    link = '<p class="wf-small wf-solo"><a href="/workforce/%s/">Open the %s on its own page</a></p>' % (t["slug"], t["h2"])
    page = re.sub(r'\s*<p class="wf-small wf-solo">.*?%s.*?</p>' % re.escape(t["slug"]), '', page)
    m = re.search(r'(<div data-calc="%s"></div>)' % t["calc"], page)
    page = page[:m.end()] + link + page[m.end():]
# jump menu: add Questions
if '<a href="#faq">' not in page:
    page = page.replace('<a href="#email-results">Email my results</a>', '<a href="#faq">Questions</a><a href="#email-results">Email my results</a>', 1)
open(MAIN, 'w', encoding='utf-8').write(page)

# ---------- one page per tool, built from the main page
m_main = re.search(r'(<main id="main" class="ka as wf">)(.*?)(</main>)', page, re.S)
sec_of = lambda sid: re.search(r'  <section id="%s".*?</section>\n' % sid, page, re.S).group(0)
email_sec = sec_of('email-results')
for t in TOOLS:
    url = SITE + '/workforce/' + t["slug"] + '/'
    img = SITE + '/assets/og/' + t["og"]
    calc_sec = sec_of(t["anchor"])
    calc_sec = re.sub(r'<p class="wf-small wf-solo">.*?</p>', '', calc_sec)
    calc_sec = calc_sec.replace('class="wf-sec"', 'class="wf-sec" style="border-top:0;margin-top:0;padding-top:0"', 1)
    others = ''.join('<li><a href="/workforce/%s/">%s</a></li>' % (o["slug"], e(o["h2"])) for o in TOOLS if o is not t)
    body = ('\n<div class="ka-paper">\n  <nav class="wf-crumbs" aria-label="Breadcrumb"><a href="/">Across the Table</a> › <a href="/workforce/">Workforce Learning Center</a> › %s</nav>\n'
            '  <header class="as-hero">\n    <p class="ka-kicker">Free · No sign-up · JuntosHR Learn</p>\n    <h1>%s</h1>\n    <p class="ka-dek">%s</p>\n  </header>\n'
            '%s\n  <p class="wf-note"><b>Straight talk:</b> Across the Table makes JuntosHR. Results are estimates to help you think, not financial, legal or tax advice.</p>\n\n'
            '%s\n%s\n%s'
            '  <section id="more" class="wf-sec" aria-labelledby="h-more">\n    <h2 id="h-more">More free hiring tools</h2>\n'
            '    <p>The full <a href="/workforce/">Workforce Learning Center</a> has 8 free tools — readiness, cost, first-year investment, burden rate, affordability, staffing, turnover and retention — plus checklists and a job description template.</p>\n'
            '    <ul>%s<li><a href="/workforce/#readiness">Workforce Readiness Assessment</a></li><li><a href="/workforce/#retention">Retention ROI Calculator</a></li></ul>\n'
            '    <p><a class="btn btn-primary" href="/workforce/">See all free tools</a> <a class="btn btn-secondary" href="/pricing/juntoshr/">JuntosHR plans</a></p>\n  </section>\n</div>\n') % (
        e(t["h1"]), e(t["h1"]), e(t["dek"]), ''.join('  <p>%s</p>\n' % p for p in t["intro"]),
        calc_sec, faq_html(t["faq"]), email_sec, others)
    p2 = page[:m_main.start(2)] + body + page[m_main.end(2):]
    p2 = re.sub(r'<title>.*?</title>', '<title>%s</title>' % e(t["title"]), p2, count=1, flags=re.S)
    p2 = re.sub(r'<link rel="canonical" href="[^"]*">', '<link rel="canonical" href="%s">' % url, p2, count=1)
    p2 = re.sub(r'<meta name="description" content="[^"]*">', '<meta name="description" content="%s">' % e(t["desc"]), p2, count=1)
    g = [{"@type": "WebPage", "@id": url, "url": url, "name": t["title"], "description": t["desc"], "isPartOf": {"@id": SITE + "/#website"},
          "about": {"@id": url + "#tool"}, "primaryImageOfPage": img,
          "breadcrumb": crumbs([("Across the Table", SITE + "/"), ("Workforce Learning Center", murl), (t["h1"], url)])},
         app_ld(url, t["h2"], t["desc"], img), faq_ld(t["faq"]), ORG]
    p2 = put_block(p2, '<!-- wf-seo', '<!-- /wf-seo -->', meta_block(url, t["title"], t["desc"], img, t["h2"] + ' — free from Across the Table', g), '</head>')
    p2 = p2.replace('.wf-jump{', '.wf-crumbs{font-size:.85rem;margin:0 0 .6rem;color:#5A5A50}.wf-crumbs a{color:#137B8A}\n.wf-jump{', 1)
    os.makedirs(os.path.join(ROOT, 'workforce', t["slug"]), exist_ok=True)
    open(os.path.join(ROOT, 'workforce', t["slug"], 'index.html'), 'w', encoding='utf-8').write(p2)
print('built main page + %d tool pages' % len(TOOLS))
