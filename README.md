# muse.fb — American Patriot News dashboard

Standalone web version of the "American Patriot News" dashboard, built for Google Chrome and hosted on Render (`muse-fb`).
Plain Node 20, no dependencies.

## What's on the page
- **Top bar:** Posted (dropdown + Posted tab with Unpost), Spreadsheet tab, Link (add a card to the Links column), No Link (start a draft from pasted text), Graphic, refresh all, light/dark toggle (dark by default, saved on the server).
- **Top 3:** sheet tab `X 4 Hours`, refreshed hourly.
- **Post Drafts:** Start Post on any card → full article fetched → caption written (100–300 words). Caption editor with word count, COPY, Add a source (link or pasted text, rewrites the caption), sources list, media carousel (up to 20, upload / remove / make first), Make graphic, SAVE EDITS, POSTED (APN / TP / CK markers), SPREADSHEET, DELETE.
- **Heroes / Villains:** news about each roster name (last 24 h), stories with photos only, 25 per column, every 15 minutes outside quiet hours (6 PM–8 AM Pacific).
- **X Posts:** sheet tab `X 36 Hours`, every 2 hours.
- **Links:** your pasted links with submitter name; deleted 24 h after they were added.
- **Graphic:** 1080×1350, TP Post / BREAKING / Inset templates, Single / Split / Triple / Quad layouts, #d92323 outlines, League Spartan + Roboto Condensed Black, Download PNG.

## Environment
See `.env.example`. Captions need `AI_API_KEY`. X feeds need the sheet to be readable (`SHEET_CSV_URL_*`, `GOOGLE_SERVICE_ACCOUNT_JSON`, or a public sheet) or `X_BEARER_TOKEN`. `REDIS_URL` = this app's own Render Key Value.

## Run locally
`node server/index.js` → http://localhost:10000

## Muse write-up bridge

With `CAPTION_SOURCE=muse` (default), Start Post builds the draft, story and graphic and marks the caption **Waiting for Muse**. Captions are filled through:

- `GET /api/muse/pending` - drafts waiting for a caption (id, headline, url, summary, postedBy, template)
- `POST /api/muse/caption` `{id, caption}` - fills one caption

Both need `Authorization: Bearer $MUSE_BRIDGE_TOKEN`. Set `CAPTION_SOURCE=xai` to switch back to AI captions.
