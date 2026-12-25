# My shifts

Upload a photo of your work schedule and see your own shifts for the week: the next shift with a countdown, a row per day, days off and total hours. Same dark look as the gym tracker.

**Use it:** https://tintsdark444.github.io/sch/ (needs GitHub Pages turned on for this repository; no account needed).

## What's here

| Path | What it is |
| --- | --- |
| `web/index.html` | The page, one HTML file with no build step. |
| `web/reader.js` | Reads a schedule photo on the device: finds the days, the names and each shift. |
| `web/ocr/` | [Tesseract.js](https://github.com/naptha/tesseract.js) 7.0.0, its core and the English data (Apache 2.0; English data package MIT). About 7 MB, loaded on the first upload. |
| `widget/` | The iPhone widget for the Claude app. It shows a copy of the shifts in a `data.json`, which is not kept here. |
| `tests/` | Tests, with made-up schedules. |

## How it works

- **As a website,** the photo is read on the device and never uploaded. Shifts are saved in the browser's `localStorage`, on that device only.
- **As a Claude artifact,** Claude reads the photo and shifts are saved in the owner's private artifact storage. The two do not share shifts.
- You always check the shifts before they are saved. Days that were hard to read are marked. Every save can be undone.
- Best with a straight, sharp photo or a screenshot that shows the weekdays and, on a team schedule, the names. Handwriting is not supported on the website.

## Tests

Requires Node.js and Playwright with Chromium.

```sh
npm install playwright
npx playwright install chromium
node --test tests/logic.js   # dates, hours, next shift
node tests/reader.js         # reads drawn schedules: tables, a tilted photo, app lists
node tests/site.js           # the whole page on a phone-sized screen
```
