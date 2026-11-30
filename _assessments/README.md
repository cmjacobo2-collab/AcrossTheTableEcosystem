# Business Software Assessment Center

Live pages:

| Page | Address |
|---|---|
| Assessment Center | acrossthetable.biz/assessments/ |
| HR Software Assessment | acrossthetable.biz/assessments/hr-software-comparison/ |

This folder (`_assessments/`) holds the instructions and automated tests. GitHub Pages
does not publish folders that start with `_`, so nothing here is visible on the site.

---

## How it is built

```
assessments/
  index.html                        Assessment Center landing page
  assessments.css                   Styles for every assessment (classes start with as-)
  engine/
    assessment-core.js              All the maths: pricing, plan choice, recommendations,
                                    scores, TCO, ROI, growth, readiness. No page code.
    assessment-ui.js                Draws every interactive part from the config file.
  hr-software-comparison/
    index.html                      The page: words, founder message, disclosures, layout
    config.json                     Products, plans, prices, features, sources, questions
    state-links.json                Official state agency links (from JuntosHR's research)
```

Separated on purpose:

- **Product facts and prices** → `config.json` → `products`
- **Sources** → `config.json` → `sources`
- **Evaluation criteria and weights** → `config.json` → `categories`, `capabilities`
- **Questions** → `config.json` → `steps`, `problems`, `priorities`
- **Recommendation and calculator logic** → `engine/assessment-core.js`
- **Interface** → `engine/assessment-ui.js` and the page's `index.html`

Everything runs in the visitor's browser. No database, no new dependencies, no sign-up,
nothing sent anywhere. Answers are saved only if the visitor ticks
"Remember my answers on this device" (browser storage, erased when unticked).

**Neutrality is enforced in code.** `assessment-core.js` never looks at who owns a
product. A test fails if the words `ownedProductId` or `juntos` ever appear in it,
and another test checks that changing ownership changes no score or ranking.

---

## Updating product information (every 90 days, or when a vendor changes prices)

All of it is in `assessments/hr-software-comparison/config.json`.

1. Open each source in `sources` and re-check it. Update its `reviewed` date.
2. Update prices in the product's `plans` → `monthly`:
   - `base` — fixed monthly fee
   - `perEmployee` — charge per employee (`minUsers` for a minimum)
   - `perLocation`, `perAdmin` (+ `includedAdmins`), `minimum`
   - `tiers` — e.g. `[{"upTo": 25, "flat": 250}, {"upTo": null, "perEmployee": 10}]`
   - `annual` — `{"price": 239.99}` for a set yearly price, or `{"discountPct": 20}`
   - `oneTime` — lifetime price
   - `promo` — `{"label": "...", "monthly": {...}, "expires": "2027-01-31"}`
   - `priceStatus` — `verified`, `starting`, `listed`, `third_party` or `quote`
   - `limits` — `maxEmployees`, `maxLocations`, `maxStates`
3. Update features in `caps`. Each one needs a status and a source:
   - `inc` Included · `tier` Higher tier (+ `plan`) · `addon` Add-on (+ `addon`)
   - `int` Integration · `na` Not available · `nv` Not verified · `planned` Planned
   - Optional: `note`, `confirm` (a "confirm before you buy" message),
     `lowerPlanAddon` (an add-on that unlocks it on cheaper plans)
   - Use `na` only when official documentation confirms it. If you are not sure, use `nv`.
   - Never mark a planned feature as `inc`.
4. Change `lastReviewed` at the top of the file. The page shows this date and warns
   visitors automatically when it is more than 90 days old.
5. Run the tests (below). They check every capability has a known status and a source.

**JuntosHR:** check its features against the app itself (MyHR repository) — not the
marketing page — and update `jhr-review` with the commit you checked.

## Adding a product

Copy an existing product block in `products`, give it a new `id`, fill in every
capability (the tests fail if one is missing), and add its sources. Nothing else changes.

---

## App fit assessments ("Is [app] the right fit?")

Each app we sell has a lighter assessment that runs on its own engine:

```
assessments/engine/fit-core.js     the maths (Node and browser)
assessments/engine/fit-ui.js       draws the page from config.json
assessments/<folder>/config.json   products, plans, prices, features, sources, questions, page words
assessments/<folder>/index.html    WRITTEN BY _assessments/build_fit.py — do not edit by hand
_assessments/build_fit.py          writes each page and the cards on assessments/index.html
_assessments/add_fit_card.py       adds the "Not sure [app] is the right fit?" card to the app's page in index.html
_assessments/test/fit.test.js      checks every fit assessment automatically
```

| Assessment | App |
|---|---|
| assessments/digital-business-card-comparison/ | Business Connect |
| assessments/business-credit-building-comparison/ | CreditHoy |
| assessments/referral-program-software-comparison/ | Refer & Earn |
| assessments/restaurant-qr-menu-comparison/ | TableTap |
| assessments/startup-planning-tools-comparison/ | StartWise |
| assessments/business-owner-leadership-comparison/ | CEO Mindset |

How it differs from the HR engine:

- **Sizes are named in the config** (`units`), e.g. people, tables, referrers, permits.
  Prices use `perUnit` for any of them: `{"base": 0, "perUnit": {"people": 6}, "min": {"people": 5}, "included": {...}}`.
- **Every plan can mix** a one-time price (`upfront`), a monthly price (`monthly`) and a
  yearly price (`annual`, the amount per year). Products are compared on the **total cost
  over 1, 3 or 5 years**, so a one-time app and a monthly app are compared fairly.
- **Our own app's price follows the Hub.** A plan with
  `"hub": {"app": "business-connect", "plan": "onetime", "as": "upfront", "perUnit": "people"}`
  takes its amount from `/prices.json` when the page loads. A missing or zero price is ignored.
- **Notices** come from the config (`notices` with `when`: `unit`, `answer`, `cap`, `notCap`).
- **Plan limits**: `"limits": {"max": {"people": 10}}`.

To add one: copy a folder, rewrite its `config.json` (the `page` block holds every word on
the page), add the expected winners to `EXPECT` in `fit.test.js`, then run

```
python3 _assessments/build_fit.py
python3 _assessments/add_fit_card.py <folder>
node --test _assessments/test/*.test.js
```

Our app's features must be checked in the app's own code, never its marketing page.
Features that are built but not on sale yet are `planned`.

---

## Testing

From the repository root:

```
node --test _assessments/test/*.test.js
```

39 checks: data structure and sources, each product able to win, no-single-fit and
not-enough-evidence cases, ownership neutrality, every pricing model, unknown prices
never zero, manual quotes, add-ons, monthly vs annual billing, plan limits, growth
tiers, TCO, the ROI worked example, payback rules and bad input.
