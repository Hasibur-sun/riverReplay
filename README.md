# River Replay

**Live: https://hasibur-sun.github.io/riverReplay/**

Scrub through past floods in Bangladesh, gauge by gauge. MapLibre, D3, Postgres. **A replay, not a warning service.**

## Run it

    docker compose up -d
    export DATABASE_URL=postgres://postgres:river@localhost:5432/river
    npm install && npm run load && npm start      # http://localhost:3000

Without a database, serve `public/` with any static server. The page reads the same `data/replay.json`, from Postgres or from the file.

## Update the live site

The site is the `gh-pages` branch, a copy of `public/`. After changing `main`:

    git subtree split --prefix public -b site && git push -f origin site:gh-pages && git branch -D site

## At a venue with no internet

Everything the page needs is in `public/`. Run `python3 -m http.server 3000 -d public` and open http://localhost:3000. No database, Node or connection needed.

## Add a flood from the FFWC API

Register with BWDB first (api.support@bwdb.gov.bd) and ask for: a key, the header name it goes in, terms of reuse, and how far back readings go.

    export FFWC_KEY=...  FFWC_KEY_HEADER=...
    npm run ingest -- --id 2026-aug --title "Aug 2026" --from 2026-08-01 --to 2026-09-10

The endpoint path comes from a public project that calls the FFWC site, not from official documentation. It has been tested only against a mock. Set `FFWC_BASE` if BWDB gives you another address. Don't reuse a key found in FFWC's own web page.

## Where the data comes from

| Floods | Source | What it gives |
|---|---|---|
| 2017, 2019, 2020 | FFWC annual flood reports (`api.ffwc.gov.bd/assets/annual-reports/annual17.pdf` and so on) | Season peak, usually its date, days above danger; 2017 also has many crossing dates |
| 1988, 1998, 2004, 2022, 2024 | FFWC station list, via github.com/YHSifat/CFL_ED_LSTM_FF_Backend | Only gauges whose all-time record was set in that flood |
| 17 June 2022 | FFWC figures quoted by The Daily Star | Kanaighat and Sylhet, cm above danger |

`data/raw/*.csv` was read out of the PDFs by software. Check it against the PDFs before you publish or present figures. Checks so far:

- 104 of 105 record levels match FFWC's bulletin of 2 June 2026. The exception, Amalshid, is not used in any flood here.
- `npm run build:data` lists every gauge whose dates don't add up to the report's own day count (five, all in 2017). Their undated days show as unknown.
- The 2017 report's table and text disagree on the danger level at Goalondo (8.50 / 8.65 m) and Bhagyakul (6.00 / 6.30 m). The text's values are used, because its "cm above danger" figures fit them.
- The 2019 and 2020 Meghna tables were beyond the part of the PDF that could be read: 2019 has a partial set and 2020 has none.

## Rules the code keeps

- Missing days stay missing. Nothing is interpolated.
- "Below danger" needs evidence: a complete set of dates, or a season peak at or under the danger level.
- Danger levels are stored per flood, because they were revised and the height datum changed.

Districts: geoBoundaries, CC BY 4.0. Rivers: Natural Earth, public domain.
