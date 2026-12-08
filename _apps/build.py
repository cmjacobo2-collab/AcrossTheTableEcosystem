# -*- coding: utf-8 -*-
"""
Gives every app its own real web address: acrossthetable.biz/<app>/

    python3 _apps/build.py

The words, layout and look come straight from each app's page inside
index.html, so there is one place to write them. Prices, plans, flyers,
photos and videos are read from prices.json when the page opens, so a price
saved in Products & pricing shows up on these pages with no rebuild.

GitHub runs this automatically whenever index.html, prices.json or this
folder changes (see .github/workflows/build-app-pages.yml). It never edits
index.html itself.

This folder starts with an underscore, so GitHub Pages does not publish it.
"""
import base64, html, json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://acrossthetable.biz'
SRC = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
PRICES_FILE = json.load(open(os.path.join(ROOT, 'prices.json'), encoding='utf-8'))
PRICES = PRICES_FILE.get('prices', PRICES_FILE)
SELLING = ('Available', 'Available for purchase', 'Beta')

def die(msg):
    sys.exit('build-app-pages: ' + msg)

def write(path, data, binary=False):
    full = os.path.join(ROOT, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    old = None
    if os.path.exists(full):
        old = open(full, 'rb').read()
    new = data if binary else data.encode('utf-8')
    if old != new:
        open(full, 'wb').write(new)
        return True
    return False

def js_object(name):
    """Read a simple  window.NAME = { "key": "value", ... };  from index.html."""
    m = re.search(r'window\.' + name + r'\s*=\s*\{(.*?)\};', SRC, re.S)
    if not m:
        return {}
    body = re.sub(r'/\*.*?\*/', '', m.group(1), flags=re.S)
    return dict(re.findall(r'"([^"]+)"\s*:\s*"([^"]*)"', body))

def text(fragment):
    t = re.sub(r'<[^>]+>', ' ', fragment)
    return re.sub(r'\s+', ' ', html.unescape(t)).strip()

# ---------------------------------------------------------------- shared files
blocks = [m.group(1) for m in re.finditer(r'<style[^>]*>(.*?)</style>', SRC, re.S)]
css_parts = [b for b in blocks if '.lp-hero' in b or '.sosign' in b or '.pkgs' in b]
css_parts = [b for b in css_parts if '@font-face' not in b]          # fonts come from Google Fonts
# a loading screen's own styles (it centres the whole body) must not come along
css_parts = [b for b in css_parts if not re.search(r'(?m)^\s*body\s*\{[^}]*min-height:\s*100vh', b)]
if not css_parts:
    die('could not find the site styles in index.html')
extra = """
/* ---- standalone app pages ---- */
.reveal{opacity:1!important;transform:none!important}
.lp-bread{font:500 12px var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted);margin:0 0 14px}
.lp-bread a{color:var(--text-muted);text-decoration:none}
.lp-bread a:hover{color:var(--text-heading)}
"""
changed = []
if write('assets/site.css', '\n'.join(css_parts) + extra):
    changed.append('assets/site.css')

# app logos, taken from the home page cards
logos = {}
for m in re.finditer(r'data-slug="([a-z0-9-]+)"[^>]*>\s*<div class="app-top">\s*<span class="app-icon"><img src="data:image/(png|jpeg|webp|svg\+xml);base64,([A-Za-z0-9+/=]+)"', SRC):
    slug, mime, b64 = m.groups()
    ext = {'png': 'png', 'jpeg': 'jpg', 'webp': 'webp', 'svg+xml': 'svg'}[mime]
    path = 'assets/logos/%s.%s' % (slug, ext)
    if write(path, base64.b64decode(b64), binary=True):
        changed.append(path)
    logos[slug] = '/' + path

# footer logo
m = re.search(r'<div class="foot-logo">\s*<img src="data:image/png;base64,([A-Za-z0-9+/=]+)"', SRC)
if m and write('assets/footer-logo.png', base64.b64decode(m.group(1)), binary=True):
    changed.append('assets/footer-logo.png')

# ---------------------------------------------------------------- header, footer
def fix_links(frag, own_ids=()):
    def href(m):
        u = m.group(1)
        if u.startswith('#'):
            return 'href="%s"' % (u if u[1:] in own_ids else '/' + u)
        if re.match(r'^(https?:|mailto:|tel:|/|data:)', u):
            return m.group(0)
        return 'href="/%s"' % u
    frag = re.sub(r'href="([^"]*)"', href, frag)
    # in-site "view" links become real links back to the main site
    frag = re.sub(r'\sdata-view="[^"]*"', '', frag)
    return frag

h0 = SRC.index('<header class="topbar">'); h1 = SRC.index('</header>', h0) + len('</header>')
HEADER = fix_links(SRC[h0:h1]).replace('href="/#top"', 'href="/"')

f0 = SRC.index('<footer class="foot">'); f1 = SRC.index('</footer>', f0) + len('</footer>')
FOOTER = SRC[f0:f1]
FOOTER = re.sub(r'<img src="data:image/png;base64,[A-Za-z0-9+/=]+"', '<img src="/assets/footer-logo.png"', FOOTER, count=1)
FOOTER = fix_links(FOOTER)
s0 = SRC.index('window.SOCIAL_LINKS', f1)
s0 = SRC.rindex('<script>', 0, s0); s1 = SRC.index('</script>', s0) + len('</script>')
SOCIAL_SCRIPT = SRC[s0:s1]

# ---------------------------------------------------------------- the store settings the page needs
STORE = {
    'storeFront': (re.search(r'window\.STORE_FRONT\s*=\s*"([^"]*)"', SRC) or [None, ''])[1],
    'storeLinks': js_object('STORE_LINKS'),
    'appLinks': js_object('APP_LINKS'),
    'appleLinks': js_object('APPLE_LINKS'),
    'appButton': js_object('APP_BUTTON'),
}
if isinstance(PRICES_FILE.get('storeLinks'), dict):
    STORE['storeLinks'].update(PRICES_FILE['storeLinks'])

LEGAL_APPS = [d for d in os.listdir(os.path.join(ROOT, 'legal')) if os.path.isdir(os.path.join(ROOT, 'legal', d))]

# ---------------------------------------------------------------- one page per app
TEMPLATE = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'template.html'), encoding='utf-8').read()

pages = []
for m in re.finditer(r'<article class="lp" id="app-([a-z0-9-]+)"', SRC):
    slug = m.group(1)
    a0 = m.start(); a1 = SRC.index('</article>', a0) + len('</article>')
    art = SRC[a0:a1]
    ids = set(re.findall(r'\sid="([^"]+)"', art))

    name = text(re.search(r'<h2 class="lp-name">(.*?)</h2>', art, re.S).group(1))
    h1 = text(re.search(r'<h1>(.*?)</h1>', art, re.S).group(1))
    lede_m = re.search(r'<p class="lp-lede">(.*?)</p>', art, re.S)
    lede = text(lede_m.group(1)) if lede_m else h1
    d = PRICES.get(slug, {})
    status = d.get('status', '')

    # make the article a page of its own
    art = art.replace(' hidden aria-hidden="true"', '', 1)
    art = re.sub(r'<button class="back" type="button" data-home>(.*?)</button>',
                 r'<a class="back" href="/#system">\1</a>', art, flags=re.S)
    art = re.sub(r'<button class="btn btn-secondary" type="button" data-home>(.*?)</button>',
                 r'<a class="btn btn-secondary" href="/#system">\1</a>', art, flags=re.S)
    art = re.sub(r'<(button|a)([^>]*?)\sdata-home([^>]*)>', r'<\1\2\3 data-home-link>', art)
    art = fix_links(art, ids)
    art = re.sub(r'data-goto="#([^"]+)"', lambda g: 'data-goto="#%s"' % g.group(1) if g.group(1) in ids else 'href="/#%s"' % g.group(1), art)
    if slug in logos:
        art = art.replace('<img data-logo="%s"' % slug, '<img data-logo="%s" src="%s"' % (slug, logos[slug]))
    # the page's main heading stays an h1; the app name above it is the h2 it already is

    blurb = text(d.get('blurb', '')).rstrip('.')
    tries = ['%s — %s | Across the Table' % (name, h1.rstrip('.')), '%s — %s' % (name, h1.rstrip('.')),
             '%s — %s' % (name, blurb) if blurb else '', '%s | Across the Table' % name]
    title = next(t for t in tries if t and len(t) <= 66) if any(t and len(t) <= 66 for t in tries) else name
    desc = lede if len(lede) <= 160 else lede[:157].rsplit(' ', 1)[0] + '…'
    url = '%s/%s/' % (SITE, slug)
    flyer = d.get('flyer') or ((d.get('flyers') or [None])[0])
    image = '%s/%s' % (SITE, flyer) if flyer else (SITE + logos[slug] if slug in logos else SITE + '/media/og-media.jpg')

    # structured data: the app itself, with real prices only
    offers = []
    for p in d.get('plans', []):
        if p.get('key') == 'trial' or not p.get('amount'):
            continue
        offers.append({'@type': 'Offer', 'name': p.get('label', ''), 'price': '%.2f' % float(p['amount']),
                       'priceCurrency': 'USD', 'url': url,
                       'availability': 'https://schema.org/InStock' if status in SELLING else 'https://schema.org/PreOrder'})
    app_ld = {'@type': 'SoftwareApplication', 'name': name, 'description': lede, 'url': url,
              'applicationCategory': 'BusinessApplication', 'operatingSystem': 'Web, Android',
              'image': image, 'publisher': {'@id': SITE + '/#org'}}
    if offers:
        app_ld['offers'] = offers
    ld = {'@context': 'https://schema.org', '@graph': [
        {'@type': 'WebPage', '@id': url, 'url': url, 'name': title, 'description': desc,
         'isPartOf': {'@id': SITE + '/#website'}, 'about': {'@id': url + '#app'},
         'breadcrumb': {'@type': 'BreadcrumbList', 'itemListElement': [
             {'@type': 'ListItem', 'position': 1, 'name': 'Across the Table', 'item': SITE + '/'},
             {'@type': 'ListItem', 'position': 2, 'name': 'Apps', 'item': SITE + '/#system'},
             {'@type': 'ListItem', 'position': 3, 'name': name, 'item': url}]}},
        dict(app_ld, **{'@id': url + '#app'}),
        {'@type': 'Organization', '@id': SITE + '/#org', 'name': 'Across the Table',
         'legalName': 'Bold and Beautiful Beauties', 'url': SITE + '/',
         'logo': SITE + '/media/across-the-table-logo.png'}]}

    page_cfg = {'slug': slug, 'store': {k: (v.get(slug, '') if isinstance(v, dict) else v) for k, v in STORE.items()},
                'legal': slug in LEGAL_APPS, 'prices': {slug: d} if d else {}}

    out = TEMPLATE
    for k, v in {
        'TITLE': html.escape(title), 'DESC': html.escape(desc, quote=True), 'URL': url,
        'IMAGE': image, 'NAME': html.escape(name), 'APPCOLOR': (re.search(r'--app:(#[0-9A-Fa-f]{3,8})', art) or [None, '#2BA8FF'])[1],
        'JSONLD': json.dumps(ld, ensure_ascii=False).replace('</', '<\\/'),
        'CONFIG': json.dumps(page_cfg, ensure_ascii=False).replace('</', '<\\/'),
        'HEADER': HEADER, 'ARTICLE': art, 'FOOTER': FOOTER, 'SOCIAL': SOCIAL_SCRIPT,
    }.items():
        out = out.replace('{{%s}}' % k, v)
    if re.search(r'\{\{[A-Z]+\}\}', out):
        die('unfilled placeholder in ' + slug)
    if write('%s/index.html' % slug, out):
        changed.append(slug + '/index.html')
    pages.append(slug)

if len(pages) < 10:
    die('found only %d app pages in index.html — stopping so nothing is broken' % len(pages))

# ---------------------------------------------------------------- other pages that share the menu and footer
# A page opts in by holding the markers  <!-- site-header ... --> <!-- /site-header -->
# and  <!-- site-footer ... --> <!-- /site-footer -->. Everything between each pair is
# replaced with the main site's menu and footer, so they never drift apart.
def share_chrome(rel):
    path = os.path.join(ROOT, rel)
    if not os.path.exists(path):
        return
    page = open(path, encoding='utf-8').read()
    for name, block in (('site-header', HEADER), ('site-footer', FOOTER + '\n' + SOCIAL_SCRIPT)):
        m = re.search(r'(<!-- %s[^>]*-->)(.*?)(<!-- /%s -->)' % (name, name), page, re.S)
        if not m:
            return
        page = page[:m.end(1)] + '\n' + block + '\n' + page[m.start(3):]
    if write(rel, page):
        changed.append(rel)

share_chrome('newsletter/index.html')   # /substack/ now just forwards here
# Business Software Assessment Center: every assessment page shares the menu too
for _d, _sub, _files in os.walk(os.path.join(ROOT, 'assessments')):
    if 'index.html' in _files:
        share_chrome(os.path.relpath(os.path.join(_d, 'index.html'), ROOT))

if os.path.exists(os.path.join(ROOT, 'pricing', 'juntoshr', 'index.html')):
    share_chrome('pricing/juntoshr/index.html')   # draft, noindex, not in sitemap
if os.path.exists(os.path.join(ROOT, 'juntosperks', 'index.html')):
    share_chrome('juntosperks/index.html')        # JuntosPerks early-access page
if os.path.exists(os.path.join(ROOT, 'workforce', 'index.html')):
    share_chrome('workforce/index.html')          # free Workforce Learning Center
    for _d in sorted(os.listdir(os.path.join(ROOT, 'workforce'))):   # one page per calculator
        if os.path.exists(os.path.join(ROOT, 'workforce', _d, 'index.html')):
            share_chrome('workforce/%s/index.html' % _d)

# ------------------------------------------------- knowledge article furniture
# Every article page gets the same three things, kept in step with the files on
# disk: an id on each section heading, a Contents box that links to them, and
# download links whose sizes match the actual PDF and Word files. Doing it here
# means a new article picks all of this up on the next build instead of needing
# it added by hand.
import unicodedata
from datetime import date
YEAR = date.today().year

def _slug(text, used):
    t = unicodedata.normalize('NFKD', html.unescape(re.sub(r'<[^>]+>', '', text)))
    t = t.encode('ascii', 'ignore').decode()
    s = re.sub(r'[^a-z0-9]+', '-', t.lower()).strip('-')[:60] or 'section'
    if s[0].isdigit():            # ids used as #selectors cannot start with a digit
        s = 's-' + s
    base, n = s, 2
    while s in used:
        s = '%s-%d' % (base, n); n += 1
    used.add(s)
    return s

def _size_kb(path):
    full = os.path.join(ROOT, path)
    return round(os.path.getsize(full) / 1024) if os.path.exists(full) else None

ka_root = os.path.join(ROOT, 'knowledge-articles')
ka_done = 0
if os.path.isdir(ka_root):
    for slug in sorted(os.listdir(ka_root)):
        page_rel = 'knowledge-articles/%s/index.html' % slug
        if slug == 'downloads' or not os.path.exists(os.path.join(ROOT, page_rel)):
            continue
        s = open(os.path.join(ROOT, page_rel), encoding='utf-8').read()
        # the call to action sits just inside </article>, which is where the body
        # range ends; drop it first so it is never mistaken for article content
        s = re.sub(r'\n?\s*<aside class="ka-cta".*?</aside>\s*', '\n  ', s, flags=re.S)
        i = s.find('<div class="ka-body">')
        if i < 0:
            continue
        j = s.find('</article>', i)
        j = j if j > 0 else len(s)
        body, used, entries = s[i:j], set(), []

        def _mark(m):
            attrs, inner = m.group(1), m.group(2)
            got = re.search(r'id="([^"]+)"', attrs)
            sid = got.group(1) if got else _slug(inner, used)
            if got:
                used.add(sid)
            else:
                attrs = ' id="%s"%s' % (sid, attrs)
            entries.append((sid, html.unescape(re.sub(r'<[^>]+>', '', inner)).strip()))
            return '<h2%s>%s</h2>' % (attrs, inner)

        body = re.sub(r'<h2([^>]*)>(.*?)</h2>', _mark, body, flags=re.S)
        body = re.sub(r'\n?\s*<nav class="ka-contents".*?</nav>\s*', '', body, flags=re.S)
        body = re.sub(r'\n?\s*<aside class="ka-first".*?</aside>\s*', '', body, flags=re.S)

        # Every AI article points back to the framework guide first, so nobody
        # starts wiring up an AI tool without having read how to scope, control
        # and measure one. The framework guide itself is skipped.
        FRAMEWORK = 'ai-workflow-agent-design-framework'
        # Two articles sit outside the AI & Technology category but are squarely
        # about not rushing an AI rollout, so they carry the warning as well.
        ALSO_WARN = {
            'map-your-business-process-before-you-automate-it',
            'what-should-an-ai-agent-be-allowed-to-do-in-your-business',
        }
        is_ai = 'AI &amp; Technology' in s or 'AI & Technology' in s
        if (is_ai or slug in ALSO_WARN) and slug != FRAMEWORK:
            first = (
'<aside class="ka-first">\n'
'      <svg class="ka-first-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
'<path d="M12 2 3 7v6c0 5 3.8 8.4 9 9 5.2-.6 9-4 9-9V7l-9-5Z"/>'
'<path d="M12 8v5M12 16h.01"/></svg>\n'
'      <div>\n'
'        <p><strong>Read this before you put any of it to work.</strong> Picking the tool is '
'the easy part. What goes wrong is everything around it: what the tool is allowed to touch, '
'who checks what it produces, and whether it actually made the business any money.</p>\n'
'        <p><em>The Complete AI Workflow &amp; Agent Design Framework</em> walks through it in '
'thirty steps, from mapping the process to measuring the return. Start there and this guide '
'will make more sense.</p>\n'
'        <p class="ka-first-act"><a class="ka-first-cta" href="/knowledge-articles/'
+ FRAMEWORK + '/">Read the framework first'
'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" '
'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
'<path d="M5 12h14M13 6l6 6-6 6"/></svg></a></p>\n'
'      </div>\n'
'    </aside>\n    ')
        else:
            first = ''

        if entries:
            nav = ('<nav class="ka-contents" aria-label="Contents">\n'
                   '      <p class="ka-contents-h">Contents</p>\n      <ol>\n'
                   + ''.join('        <li><a href="#%s">%s</a></li>\n' % (sid, html.escape(t))
                             for sid, t in entries)
                   + '      </ol>\n    </nav>\n    ')
            body = body.replace('<div class="ka-body">', '<div class="ka-body">\n    ' + nav, 1)
        # the warning goes in last so it ends up above the Contents, where it is
        # read before anyone starts rather than after a long list of headings
        if first:
            body = body.replace('<div class="ka-body">', '<div class="ka-body">\n    ' + first, 1)
        s = s[:i] + body + s[j:]

        # Print front matter: a title page and the legal and copyright page,
        # hidden on screen and shown when the article is printed, so "print this
        # guide" produces the same thing as the downloadable PDF.
        def _grab(pat):
            m = re.search(pat, s, re.S)
            return m.group(1).strip() if m else ''
        art_title = _grab(r'<h1 id="ka-title">(.*?)</h1>')
        art_dek = _grab(r'<p class="ka-dek">(.*?)</p>')
        art_kick = re.sub(r'<[^>]+>', ' ', _grab(r'<p class="ka-kicker">(.*?)</p>'))
        art_kick = re.sub(r'\s+', ' ', art_kick).strip()
        s = re.sub(r'\n?\s*<div class="ka-printmatter".*?</div><!--/ka-printmatter-->\s*',
                   '\n', s, flags=re.S)
        if art_title:
            pm = (
'<div class="ka-printmatter" aria-hidden="true">\n'
'      <section class="ka-pm-cover">\n'
'        <p class="ka-pm-brand">ACROSS THE TABLE</p>\n'
'        <p class="ka-pm-sub">BUSINESS CONSULTING</p>\n'
'        <p class="ka-pm-kicker">%s</p>\n'
'        <h2 class="ka-pm-title">%s</h2>\n'
'        <p class="ka-pm-dek">%s</p>\n'
'        <p class="ka-pm-foot">AI Stack Series &middot; acrossthetable.biz</p>\n'
'      </section>\n'
'      <section class="ka-pm-legal">\n'
'        <h2>Legal Notice and Copyright</h2>\n'
'        <p><strong>Copyright &copy; %d Across the Table Business Consulting. '
'All Rights Reserved.</strong></p>\n'
'        <p>Across the Table Business Consulting is a trade name of Bold and '
'Beautiful Beauties, Phoenix, Arizona.</p>\n'
'        <h3>Trademarks</h3>\n'
'        <p>The CEO Shift&trade;, JuntosHR&trade;, the Across the Table brand name, '
'and the methodologies described in this document are trademarks of Across the '
'Table Business Consulting and may not be used without written permission. All '
'other product and company names are the trademarks of their respective owners '
'and are referred to here for identification only. No endorsement, affiliation '
'or sponsorship is implied.</p>\n'
'        <h3>Permitted use</h3>\n'
'        <p>This article is provided to the reader for their own business '
'education and for use inside their own company.</p>\n'
'        <h3>Prohibited use</h3>\n'
'        <p>No part of this document may be copied, resold, taught as the work '
'of another, uploaded publicly, stripped of attribution, or used to build a '
'derivative product. Coaching or group use requires a written licence obtained '
'from info@acrossthetable.biz.</p>\n'
'        <h3>Disclaimer</h3>\n'
'        <p>This article is provided for educational purposes only. It is not '
'legal, tax, accounting or financial advice, and no specific business outcome '
'is guaranteed or implied. Prices, features and plan names for any software '
'mentioned change without notice; confirm current pricing with the provider '
'before committing. Always consult a qualified professional before making a '
'financial decision for your business.</p>\n'
'        <p class="ka-pm-stamp"><strong>ACROSS THE TABLE BUSINESS CONSULTING</strong><br>\n'
'          101 N First Ave, Suite 2325-1495, Phoenix, AZ 85003<br>\n'
'          info@acrossthetable.biz &middot; 480-582-4716 &middot; acrossthetable.biz</p>\n'
'      </section>\n'
'    </div><!--/ka-printmatter-->\n    ') % (art_kick, art_title, art_dek, YEAR)
            s = re.sub(r'(<article class="ka-article"[^>]*>\s*)', r'\1' + pm.replace('\\', '\\\\'),
                       s, count=1)

        # PDF is the only download offered. Word files are built for editing but
        # are deliberately not linked from the site.
        pdf_kb = _size_kb('knowledge-articles/downloads/%s.pdf' % slug)
        if pdf_kb is not None:
            s = re.sub(r'<p class="ka-download">.*?</p>',
                       '<p class="ka-download">'
                       '<a href="/knowledge-articles/downloads/%s.pdf" download>'
                       'Download Knowledge Brief (PDF)</a> <span>.pdf &middot; %d KB</span></p>'
                       % (slug, pdf_kb),
                       s, count=1, flags=re.S)

        # Closing call to action. The framework guide already carries its own,
        # so it is left alone rather than given a second one.
        if 'class="kaf-cta"' not in s:
            cta = ('\n    <aside class="ka-cta" aria-labelledby="ka-cta-h">\n'
'      <h2 id="ka-cta-h">Build AI Around Your Business &mdash; Not the Other Way Around</h2>\n'
'      <p>Artificial intelligence can improve productivity, strengthen operations, and '
'support business growth. But successful implementation requires more than selecting '
'software.</p>\n'
'      <p>It requires understanding your processes, assigning responsibilities, '
'controlling permissions, validating results, monitoring performance, and measuring '
'financial value.</p>\n'
'      <p>Across the Table helps entrepreneurs move from understanding their businesses '
'to building systems that support sustainable growth.</p>\n'
'      <p class="ka-cta-journey" aria-label="Idea, Building, Scaling, Exiting">IDEA '
'<span aria-hidden="true">&rarr;</span> BUILDING <span aria-hidden="true">&rarr;</span> '
'SCALING <span aria-hidden="true">&rarr;</span> EXITING</p>\n'
'      <p class="ka-cta-acts">'
'<a class="ka-cta-btn ka-cta-btn-gold" href="/#assessment">Take the AI Assessment</a> '
'<a class="ka-cta-btn" href="/#contact">Talk to Connie</a></p>\n'
'    </aside>\n  ')
            s = re.sub(r'(\s*</article>)', lambda m: cta + m.group(1), s, count=1)

        # "Print this guide". The framework guide already has its own version of
        # this control, so it is left alone rather than given a second one.
        s = re.sub(r'\n?\s*<p class="ka-tools">.*?</p>', '', s, flags=re.S)
        if 'data-kaf-print' not in s:
            btn = ('\n      <p class="ka-tools"><button type="button" class="ka-print" data-ka-print>'
                   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
                   'stroke-linecap="round" stroke-linejoin="round" width="16" height="16" '
                   'aria-hidden="true"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 '
                   '2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v7H6z"/></svg> '
                   'Print this guide</button> '
                   '<span>Prints with the title page and copyright notice</span></p>')
            s = re.sub(r'(<p class="ka-download">.*?</p>)', lambda m: m.group(1) + btn,
                       s, count=1, flags=re.S)
            if 'data-ka-print' in s and 'ka-print-init' not in s:
                s = s.replace('</body>',
                    '<script data-ka-print-init>\n'
                    '(function(){var b=document.querySelector("[data-ka-print]");\n'
                    'if(b)b.addEventListener("click",function(){window.print();});})();\n'
                    '</script>\n</body>', 1)
        if write(page_rel, s):
            ka_done += 1
if ka_done:
    changed.append('%d knowledge article pages' % ka_done)
print('knowledge articles refreshed:', ka_done)

# ---------------------------------------------------------------- sitemap
# Every public page belongs here, including the knowledge articles. Google
# discounts a sitemap where every page claims the same date, so lastmod comes
# from the real commit date of the file. A file that is not committed yet has
# no date, and is listed without one rather than with a made-up one.
def last_commit_date(relpath):
    try:
        out = subprocess.run(['git', 'log', '-1', '--format=%cs', '--', relpath],
                             cwd=ROOT, capture_output=True, text=True, timeout=20)
        return out.stdout.strip() or None
    except Exception:
        return None

urls = [(SITE + '/', '1.0', 'index.html'),
        (SITE + '/media/', '0.8', 'media/index.html'),
        (SITE + '/newsletter/', '0.8', 'newsletter/index.html')]
urls += [('%s/%s/' % (SITE, s), '0.9', '%s/index.html' % s) for s in pages]

# knowledge articles: the library index plus every article folder
ka_dir = os.path.join(ROOT, 'knowledge-articles')
if os.path.isdir(ka_dir):
    urls.append((SITE + '/knowledge-articles/', '0.8', 'knowledge-articles/index.html'))
    for dname in sorted(os.listdir(ka_dir)):
        d = os.path.join(ka_dir, dname)
        if dname == 'downloads' or not os.path.isdir(d):
            continue
        if os.path.exists(os.path.join(d, 'index.html')):
            urls.append(('%s/knowledge-articles/%s/' % (SITE, dname), '0.7',
                         'knowledge-articles/%s/index.html' % dname))

# assessment center: the hub plus every assessment folder
as_dir = os.path.join(ROOT, 'assessments')
if os.path.isdir(as_dir):
    urls.append((SITE + '/assessments/', '0.7', 'assessments/index.html'))
    for dname in sorted(os.listdir(as_dir)):
        if os.path.exists(os.path.join(as_dir, dname, 'index.html')) and dname != 'engine':
            urls.append(('%s/assessments/%s/' % (SITE, dname), '0.8', 'assessments/%s/index.html' % dname))

if os.path.exists(os.path.join(ROOT, 'workforce', 'index.html')):
    urls.append((SITE + '/workforce/', '0.8', 'workforce/index.html'))
    for _d in sorted(os.listdir(os.path.join(ROOT, 'workforce'))):
        if os.path.exists(os.path.join(ROOT, 'workforce', _d, 'index.html')):
            urls.append((SITE + '/workforce/%s/' % _d, '0.7', 'workforce/%s/index.html' % _d))

if os.path.exists(os.path.join(ROOT, 'juntosperks', 'index.html')):
    urls.append((SITE + '/juntosperks/', '0.8', 'juntosperks/index.html'))

legal = [(SITE + '/legal/', '0.3', 'legal/index.html'),
         (SITE + '/legal/terms.html', '0.3', 'legal/terms.html'),
         (SITE + '/legal/privacy.html', '0.3', 'legal/privacy.html')]
for dname in sorted(LEGAL_APPS):
    for f in sorted(os.listdir(os.path.join(ROOT, 'legal', dname))):
        if f.endswith('.html'):
            legal.append(('%s/legal/%s/%s' % (SITE, dname, f.replace('index.html', '')), '0.3',
                          'legal/%s/%s' % (dname, f)))

sm = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
for loc, prio, src in urls + legal:
    when = last_commit_date(src)
    sm += '  <url><loc>%s</loc>%s<priority>%s</priority></url>\n' % (
        loc, ('<lastmod>%s</lastmod>' % when) if when else '', prio)
sm += '</urlset>\n'
if write('sitemap.xml', sm):
    changed.append('sitemap.xml')

# the list the main page uses to send old #app- links to the new pages
if write('assets/app-pages.json', json.dumps(sorted(pages)) + '\n'):
    changed.append('assets/app-pages.json')

print('%d app pages: %s' % (len(pages), ', '.join(pages)))
print('changed: ' + (', '.join(changed) if changed else 'nothing'))
