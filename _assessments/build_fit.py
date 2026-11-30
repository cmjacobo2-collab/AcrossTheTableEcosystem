#!/usr/bin/env python3
"""Build the page for every app fit assessment.

    python3 _assessments/build_fit.py

Each folder under assessments/ whose config.json has "units" is a fit
assessment. Its index.html is written from the "page" block of that
config, so the words live in one place. The menu and footer are copied
from the HR assessment page here, and _apps/build.py keeps them in step
with the main site every time the site is published.
"""
import datetime, html, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AS = os.path.join(ROOT, 'assessments')
SITE = 'https://acrossthetable.biz'
e = lambda s: html.escape(str(s), quote=True)
long_date = lambda iso: datetime.date.fromisoformat(iso).strftime('%B %-d, %Y')

hr = open(os.path.join(AS, 'hr-software-comparison', 'index.html'), encoding='utf-8').read()
def between(start, end):
    m = re.search(re.escape(start) + r'.*?' + re.escape(end), hr, re.S)
    if not m: sys.exit('could not find %s in the HR page' % start)
    return m.group(0)
HEADER = between('<!-- site-header', '<!-- /site-header -->')
FOOTER = between('<!-- site-footer', '<!-- /site-footer -->')

def page(cfg):
    P, own = cfg['page'], cfg['ownership']
    slug, url = P['slug'], '%s/assessments/%s/' % (SITE, P['slug'])
    others = [p['name'] for p in cfg['products'] if p['id'] != own['product']]
    names = ', '.join(others[:-1]) + ' and ' + others[-1] if len(others) > 1 else others[0]
    ld = {"@context": "https://schema.org", "@graph": [{
        "@type": "WebPage", "@id": url, "url": url, "name": P['h1'], "description": P['metaDescription'],
        "isPartOf": {"@id": SITE + "/#website"}, "dateModified": cfg['lastReviewed'], "inLanguage": "en", "isAccessibleForFree": True,
        "breadcrumb": {"@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Across the Table", "item": SITE + "/"},
            {"@type": "ListItem", "position": 2, "name": "Business Software Assessment Center", "item": SITE + "/assessments/"},
            {"@type": "ListItem", "position": 3, "name": P['category'] + " assessment", "item": url}]},
        "publisher": {"@id": SITE + "/#org"}},
        {"@type": "Organization", "@id": SITE + "/#org", "name": "Across the Table", "legalName": "Bold and Beautiful Beauties",
         "url": SITE + "/", "logo": SITE + "/media/across-the-table-logo.png"}]}
    learn = ''.join('<p class="as-lead">%s</p>' % e(x) for x in P['learn'])
    cards = ''.join('<div><h4>%s</h4>%s</div>' % (e(a), e(b)) for a, b in P['cards'])
    extra = ''.join('<p>%s</p>' % e(x) for x in ([P['methodExtra']] if P.get('methodExtra') else []))
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(P['metaTitle'])}</title>
<meta name="description" content="{e(P['metaDescription'])}">
<meta name="robots" content="index,follow">
<link rel="canonical" href="{url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Across the Table">
<meta property="og:title" content="{e(P['h1'])}">
<meta property="og:description" content="{e(P['metaDescription'])}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{SITE}/media/across-the-table-logo.png">
<meta name="twitter:card" content="summary">
<meta name="theme-color" content="#07111F">
<link rel="icon" href="/assets/footer-logo.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;500;600;700&family=IBM+Plex+Mono:wght@500&family=Schibsted+Grotesk:wght@600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/site.css">
<link rel="stylesheet" href="/knowledge-articles/articles.css">
<link rel="stylesheet" href="/assessments/assessments.css">
<script type="application/ld+json">
{json.dumps(ld, indent=2)}
</script>
</head>
<body data-assessment="{e(slug)}">
<a class="skip" href="#main">Skip to content</a>

{HEADER}

<main id="main" class="ka as">
<div class="ka-paper">
  <nav class="ka-crumbs" aria-label="Breadcrumb"><a href="/#learning">Learn</a> <span aria-hidden="true">/</span> <a href="/assessments/">Business Software Assessment Center</a></nav>

  <header class="as-hero" id="intro">
    <p class="ka-kicker"><span class="ka-cat">Assessment Center</span> <span aria-hidden="true">·</span> {e(P['category'])} <span aria-hidden="true">·</span> Free, no sign-up</p>
    <h1>{e(P['h1'])}</h1>
    <p class="ka-dek">{e(P['dek'])}</p>
    <p class="as-reviewed">Product information last reviewed: <span data-as-reviewed>{long_date(cfg['lastReviewed'])}</span></p>
    <p class="as-stale" data-as="stale" hidden></p>
  </header>

  <section class="as-founder" aria-labelledby="as-founder-h">
    <div>
      <h2 id="as-founder-h">Finding the Right Solution for Your Business</h2>
      <p>At Across the Table, our purpose is not simply to sell you an application.</p>
      <p>Our purpose is to help you understand your business, identify the problems you need to solve, and find the technology that best supports where you are today and where you want to go tomorrow.</p>
      <p>Sometimes that solution will be one of our applications. Sometimes another company's product may be a better fit.</p>
      <p>We want you to make an informed business decision—not simply a purchasing decision.</p>
      <p class="as-sign">— Connie Ramirez, Founder, Across the Table</p>
    </div>
  </section>

  <ul class="as-jump" aria-label="Jump to a section">
    <li><a href="#learn">The basics</a></li>
    <li><a href="#assess">Start the assessment</a></li>
    <li><a href="#as-results">Recommendation</a></li>
    <li><a href="#compare">Feature comparison</a></li>
    <li><a href="#costs">Cost calculator</a></li>
    <li><a href="#report">Your report</a></li>
    <li><a href="#method">How it works</a></li>
  </ul>

  <noscript><p class="as-notice as-noscript">The interactive assessment needs JavaScript. The sections below still explain how to choose.</p></noscript>

  <div data-fit-root data-config="/assessments/{e(slug)}/config.json" data-prices="/prices.json"></div>
  <div class="as-sr" aria-live="polite" data-as="live"></div>

  <section class="as-sec" id="learn" aria-labelledby="learn-h">
    <span class="as-num">01</span>
    <h2 class="as-h" id="learn-h">{e(P['learnHeading'])}</h2>
    {learn}
    <div class="as-cards3">{cards}</div>
  </section>

  <section class="as-sec" id="assess" aria-labelledby="assess-h">
    <span class="as-num">02</span>
    <h2 class="as-h" id="assess-h">Tell us what you need</h2>
    <p class="as-small">{len(cfg['steps'])} short steps. Jump between steps and change any answer — every result recalculates as you go. No sign-up, no email, nothing sent to us.</p>
    <div class="as-examples" data-as="examples"></div>
    <div class="as-quiz" data-as="questionnaire"></div>
    <p class="as-remember" data-as="remember"></p>
  </section>

  <section class="as-sec" id="as-results" aria-labelledby="rec-h">
    <span class="as-num">03</span>
    <h2 class="as-h" id="rec-h">Your recommendation</h2>
    <aside class="as-disclose" aria-labelledby="disc-h">
      <h3 id="disc-h">Our Commitment to Transparent Recommendations</h3>
      <p>{e(own['name'])} is developed by Across the Table, the organization publishing this assessment. We have a financial interest in it.</p>
      <p>This assessment judges {e(own['name'])}, {e(names)} with the same requirements, documented capabilities, published prices and scoring rules. Our ownership does not increase its score or change the recommendation.</p>
      <p>When another product fits your business better, this assessment will say so. Some evaluations are based on public information rather than hands-on testing, and we mark those limits so you can decide for yourself.</p>
    </aside>
    <div data-as="recommendation"><p class="as-small">Your recommendation appears here as you answer.</p></div>
  </section>

  <details class="as-panel" id="compare" open>
    <summary><h2 class="as-h"><span class="as-num">04</span>Feature comparison</h2><span class="as-sumtxt">Side by side, with the source and review date for every cell.</span></summary>
    <div class="as-pbody">
      <p class="as-small">"Not verified" means we could not find enough public evidence — it never means "Not available".</p>
      <div data-as="matrix"></div>
    </div>
  </details>

  <details class="as-panel" id="costs" open>
    <summary><h2 class="as-h"><span class="as-num">05</span>Cost calculator</h2><span class="as-sumtxt">One-time and monthly prices, compared over 1, 3 or 5 years. Unknown prices are never shown as zero.</span></summary>
    <div class="as-pbody"><div data-as="calculator"></div></div>
  </details>

  <details class="as-panel" id="weights">
    <summary><h2 class="as-h"><span class="as-num">06</span>How the fit score is built</h2><span class="as-sumtxt">See each category's rating, and change the weights to match your priorities.</span></summary>
    <div class="as-pbody"><div data-as="weights"></div></div>
  </details>

  <details class="as-panel" id="profiles">
    <summary><h2 class="as-h"><span class="as-num">07</span>Product profiles</h2><span class="as-sumtxt">What each product is for, known limits, and sources.</span></summary>
    <div class="as-pbody"><div data-as="profiles"></div></div>
  </details>

  <section class="as-sec" id="report" aria-labelledby="report-h">
    <span class="as-num">08</span>
    <h2 class="as-h" id="report-h">Your summary and report</h2>
    <p class="as-small">A report you can print or share with a partner, accountant or advisor. No account needed.</p>
    <div data-as="summary"></div>
  </section>

  <details class="as-panel" id="method">
    <summary><h2 class="as-h"><span class="as-num">09</span>How it works, sources and disclosure</h2><span class="as-sumtxt">How the recommendation is made, where every fact came from, and our relationship to each product.</span></summary>
    <div class="as-pbody as-method">
      <h3>How a recommendation is made</h3>
      <ul>
        <li><b>Essentials decide eligibility.</b> If a product does not offer an Essential feature on any plan, it is marked "not suitable on its own". If the evidence is missing, it is marked "needs verification" — never "not available".</li>
        <li><b>The cheapest qualifying plan is picked for you,</b> using each provider's own pricing for your size.</li>
        <li><b>Fair cost comparison.</b> One-time and monthly prices are both turned into a total cost over the years you choose, plus an average per month.</li>
        <li><b>Ranking.</b> Products that meet every Essential come first, then those that need verification, then those that do not fit. Within each group: fit score, then known price, then name.</li>
        <li><b>Same rules for every product.</b> The calculation never looks at who owns a product. Automated tests check that changing ownership changes nothing.</li>
      </ul>
      {extra}
      <h3>How the fit score is calculated</h3>
      <p>Each category gets a 0–5 rating for the features <em>you</em> marked: an Essential counts twice as much as a Preferred; included = full credit, through an integration = 75%, needs an upgrade or add-on (Preferred only) = 50%, not available = 0. Unverified items are left out, not scored as zero. Cost compares the average monthly cost with your budget, or with the lowest-cost suitable option. Ease of use and support are not rated, because they need hands-on testing. The score is shown only when at least half of the weight could be evaluated.</p>
      <h3>Feature status definitions</h3>
      <ul>
        <li><b>Included</b> — available in the plan picked for you.</li>
        <li><b>Higher tier</b> — available on a more expensive plan.</li>
        <li><b>Add-on</b> — needs an extra paid item.</li>
        <li><b>Integration</b> — needs a separate app or service.</li>
        <li><b>Not available</b> — official information (or, for {e(own['name'])}, a direct review of the app) confirms it is not offered.</li>
        <li><b>Not verified</b> — not enough evidence to decide. Never treated as Not available.</li>
        <li><b>Planned</b> — announced or being built. Never counted as available.</li>
      </ul>
      <h3>Sources</h3>
      <div data-as="sources"></div>
      <h3>Ownership disclosure</h3>
      <p>{e(own['report'])} We have no ownership, affiliate or referral relationship with the other providers, and this page has no affiliate links.</p>
      <h3>Privacy</h3>
      <p>Every calculation runs in your browser. Nothing is sent to Across the Table, and nothing is saved unless you tick "Remember my answers on this device".</p>
      <h3>Keeping it current</h3>
      <p>Product information was last reviewed on <span data-as-reviewed>{long_date(cfg['lastReviewed'])}</span> and is reviewed every {cfg.get('reviewEveryDays', 90)} days. {e(own['name'])}'s price comes live from our store. If something looks out of date, tell us at <a href="mailto:info@acrossthetable.biz">info@acrossthetable.biz</a>.</p>
      <p class="as-small">Educational information only — not legal, tax, accounting or financial advice. Prices, features and plan names change without notice; confirm with each provider before you buy. All product and company names are trademarks of their respective owners and are used for identification only.</p>
    </div>
  </details>

  <p class="as-small" style="margin-top:28px"><a href="/{e(P['app'])}/">Back to {e(own['name'])}</a> · <a href="/assessments/">All assessments</a></p>
  <div id="as-report" class="as-print-only" aria-hidden="true"></div>
</div>
</main>

{FOOTER}

<script>
/* phone menu */
(function(){{
  var t = document.getElementById('navtoggle'), n = document.getElementById('nav');
  if(t && n) t.addEventListener('click', function(){{ var o = n.classList.toggle('is-open'); t.setAttribute('aria-expanded', String(o)); }});
}})();
</script>
<script src="/assets/ai-bubble.js" defer></script>
<script>document.querySelectorAll("img.bbb-img:not([src])").forEach(function(i){{i.src="/assets/bbb-seal.png";}});</script>
<script src="/assessments/engine/fit-core.js"></script>
<script src="/assessments/engine/fit-ui.js"></script>
</body>
</html>
'''

built = []
for d in sorted(os.listdir(AS)):
    cp = os.path.join(AS, d, 'config.json')
    if not os.path.exists(cp): continue
    cfg = json.load(open(cp, encoding='utf-8'))
    if 'units' not in cfg: continue
    out = os.path.join(AS, d, 'index.html')
    new = page(cfg)
    old = open(out, encoding='utf-8').read() if os.path.exists(out) else ''
    if new != old:
        open(out, 'w', encoding='utf-8').write(new)
        built.append(d)
# Assessment Center: one card per fit assessment, between the fit-cards markers
cards = []
for d in sorted(os.listdir(AS)):
    cp = os.path.join(AS, d, 'config.json')
    if not os.path.exists(cp): continue
    cfg = json.load(open(cp, encoding='utf-8'))
    if 'units' not in cfg: continue
    P = cfg['page']
    cards.append('    <article class="as-rcard">\n      <p class="as-rlabel">Available now</p>\n      <header><h4>%s</h4></header>\n'
                 '      <p class="as-why">%s</p>\n      <p><a class="as-btn" href="/assessments/%s/">%s</a></p>\n    </article>'
                 % (e(P['libraryTitle']), e(P['libraryBlurb']), e(d), e(P.get('cardButton', 'Take the assessment'))))
lib = os.path.join(AS, 'index.html')
src = open(lib, encoding='utf-8').read()
m = re.search(r'(<!-- fit-cards[^>]*-->)(.*?)(\s*<!-- /fit-cards -->)', src, re.S)
if not m: sys.exit('fit-cards markers missing from assessments/index.html')
new = src[:m.end(1)] + ('\n' + '\n'.join(cards) if cards else '') + src[m.start(3):]
if new != src:
    open(lib, 'w', encoding='utf-8').write(new)
    built.append('assessments/index.html')
print('built:', ', '.join(built) or 'nothing changed')
