#!/usr/bin/env python3
"""Add (or refresh) the "Not sure [app] is the right fit?" card on an app's page in index.html.

    python3 _assessments/add_fit_card.py <assessment-folder>

Reads the assessment's config.json for the app, its name and the products it is
compared with. The card goes right before the app's plan box (aside.subcard), the
same place as the JuntosHR card. Running it twice replaces the card, never adds a second.
"""
import html, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
folder = sys.argv[1]
cfg = json.load(open(os.path.join(ROOT, 'assessments', folder, 'config.json'), encoding='utf-8'))
P, own = cfg['page'], cfg['ownership']
app, name = P['app'], own['name']
others = [p['name'] for p in cfg['products'] if p['id'] != own['product']]
names = ', '.join(others[:-1]) + ' and ' + others[-1] if len(others) > 1 else others[0]
e = lambda s: html.escape(s, quote=False)

card = (
    '<div class="fit-card" data-fit-card="%s" style="margin-top:20px;padding:18px 20px;border:1px solid rgba(224,160,58,.55);border-left:5px solid #E0A03A;border-radius:14px;background:rgba(224,160,58,.08);max-width:640px">\n'
    '    <p style="margin:0;font-family:var(--mono);font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#E0A03A">Free assessment &middot; no sign-up</p>\n'
    '    <h3 style="margin:6px 0 6px;font-size:20px;color:var(--text-heading)">Not sure %s is the right fit?</h3>\n'
    '    <p style="margin:0 0 14px;font-size:15px;color:var(--text-body)">Answer a few questions and compare %s with %s &mdash; including when one of them is the better choice.</p>\n'
    '    <a class="btn btn-primary" href="/assessments/%s/">%s</a>\n'
    '  </div>') % (app, e(name), e(name), e(names), folder, e(P.get('cardButton', 'Take the free assessment')))

path = os.path.join(ROOT, 'index.html')
src = open(path, encoding='utf-8').read()
start = src.find('<article class="lp" id="app-%s"' % app)
if start < 0: sys.exit('no app page for ' + app)
end = src.find('</article>', start)
section = src[start:end]
old = re.search(r'<div class="fit-card" data-fit-card="%s".*?\n  </div>' % re.escape(app), section, re.S)
if old:
    section = section[:old.start()] + card + section[old.end():]
else:
    marker = '</div><aside class="subcard" data-subcard="%s"' % app
    if marker not in section: sys.exit('could not find the plan box for ' + app)
    section = section.replace(marker, '\n  ' + card + marker, 1)
open(path, 'w', encoding='utf-8').write(src[:start] + section + src[end:])
print('fit card in place for', app)
