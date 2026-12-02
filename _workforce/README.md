# Workforce Learning Center — "Email me my results"

The free tools at acrossthetable.biz/workforce/ work with no sign-up. At the bottom
there is an optional **Email me my results** box:

- Email (required), first name and business name (optional).
- Unticked box: *Also send me The Scaling Edge*. We never add anyone to Substack
  ourselves — their email gets a "Finish joining" button that opens Substack.
- Unticked box: *I'd like Connie to contact me* (shows an optional phone box).
- Only calculators the visitor actually typed into are emailed, not the example numbers.

## How it works
1. `submit_workforce_results()` (Hub database) checks the request, applies limits
   (3 an hour / 6 a day per address, 60 an hour overall, hidden spam field,
   3-second minimum) and saves it in `public.workforce_leads`. It returns a
   one-time token.
2. The page sends that token to the `workforce-results` Edge Function, which reads the
   saved results back and emails them to that address once (and a copy to Connie at
   the address in `poc_settings.owner_email`). A token works once, for 15 minutes.
3. Connie sees every request in **My Business Hub → Workforce results**
   (filters, notes, status, "Wants a call", CSV export).

## Files
- `supabase-workforce-leads.sql` — table, security and the submit function (applied Dec 1, 2026).
- `workforce-results/index.ts` — the Edge Function (deployed with Verify JWT off; the token is the check).
- Page: `workforce/index.html` (#email-results) and `assets/workforce-center.js`.

## Needs these Edge Function secrets on the Hub project
`RESEND_API_KEY` and `EMAIL_FROM` (an address on a domain verified in Resend, e.g.
`hello@acrossthetable.biz`). Until they're set, requests are still saved and the
visitor is told Connie will send the results by hand.
