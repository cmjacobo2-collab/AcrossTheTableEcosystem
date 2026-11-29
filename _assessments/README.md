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

## Creating a new assessment (for example TableTap or LoHare)

1. Copy the folder `assessments/hr-software-comparison/` to a new folder,
   e.g. `assessments/restaurant-technology/`.
2. In the new `config.json`, replace `id`, `title`, `capabilities`, `categories`
   (weights must total 100), `problems`, `priorities`, `steps`, `products`, `sources`,
   `readiness`, `lifecycle` and `examples`. Set `ownedProductId` to our product.
3. In the new `index.html`, update the words, the title and description, the
   `data-config` address, and the ownership disclosure. Keep the founder message
   and the disclosure next to the recommendations and the comparison.
   Remove sections that don't apply (for example the state compliance table).
4. Add a card for it on `assessments/index.html`.
5. Copy `_assessments/test/core.test.js`, point it at the new config, and write one
   test scenario where each product comes out on top.

The engine, styles, report, calculators and charts are shared — nothing is duplicated.
The site build adds the shared menu, footer and sitemap entry automatically.

---

## Testing

From the repository root:

```
node --test _assessments/test/core.test.js
```

39 checks: data structure and sources, each product able to win, no-single-fit and
not-enough-evidence cases, ownership neutrality, every pricing model, unknown prices
never zero, manual quotes, add-ons, monthly vs annual billing, plan limits, growth
tiers, TCO, the ROI worked example, payback rules and bad input.
