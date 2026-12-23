"""Builds public/data/replay.json from data/raw/*.csv and data/raw/stations.csv.

Checks every gauge's stated above-danger dates against the report's own day count.
Where they disagree, the dates are kept but the gaps between them stay "unknown".
"""
import csv, json, pathlib
from datetime import date, datetime, timedelta

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = ROOT / "data/raw"
stations = list(csv.DictReader(open(RAW / "stations.csv", encoding="utf8")))
by_name = {s["name"]: s for s in stations}

REPORT = "https://api.ffwc.gov.bd/assets/annual-reports/annual%s.pdf"
RECORDS = "FFWC station list: each gauge's highest recorded level and its date"
FLOODS = [
    dict(id="1988", title="1988", start="1988-08-26", end="1988-09-14", focus="1988-08-30", kind="records", route="trunk",
         headline="The Jamuna broke its records on 30 August. The Padma at Mawa followed on 10 September."),
    dict(id="1998", title="1998", start="1998-09-04", end="1998-09-17", focus="1998-09-07", kind="records", route="trunk",
         headline="In eight September days the Ganges, Padma and Meghna reached heights that still stand as records."),
    dict(id="2004", title="2004", start="2004-07-10", end="2004-07-29", focus="2004-07-13", kind="records", route="meghna",
         headline="Records fell in the north on 14 July, then down the Meghna from 21 to 26 July."),
    dict(id="2017", title="2017", start="2017-06-01", end="2017-09-20", focus="2017-08-11", kind="report", route="trunk",
         headline="The August crest took five days to travel from Noonkhawa to Sureshswar."),
    dict(id="2019", title="2019", start="2019-06-25", end="2019-10-07", focus="2019-07-11", kind="report", route="trunk",
         headline="On 18 July the Jamuna at Bahadurabad and Fulchari rose higher than ever recorded."),
    dict(id="2020", title="2020", start="2020-07-08", end="2020-10-10", focus="2020-07-12", kind="report", route="trunk",
         headline="The Jamuna crested in mid-July. The Padma at Goalondo crested ten days later, on 27 July."),
    dict(id="2022", title="2022", start="2022-06-14", end="2022-06-24", focus="2022-06-16", kind="records", route="meghna",
         headline="The Surma at Sunamganj peaked 120 cm above danger on 17 June, its highest on record."),
    dict(id="2024", title="2024", start="2024-08-17", end="2024-08-27", focus="2024-08-20", kind="records", route="meghna",
         headline="In three August days, records fell on the Khowai, the Manu and the Gumti."),
]
# Press reports quoting FFWC, 09:00 on 17 June 2022 (cm above danger level)
EXTRA = {"2022": {"Kanaighat": ("2022-06-17", 108), "Sylhet": ("2022-06-17", 70)}}

# Things a person checking the report should know. Shown on the page.
NOTES = {("2017", "Sureshswar"): "The report's text says the crest was 19 cm above danger, but its own levels (5.04 m and 4.45 m) make it 59 cm. The levels are used here.",
         ("2017", "Goalondo"): "The report gives two danger levels, 8.65 m in the text and 8.50 m in the table. The text's is used, because it fits the stated 106 cm above danger.",
         ("2017", "Bhagyakul"): "The report gives two danger levels, 6.30 m in the text and 6.00 m in the table. The text's is used, because it fits the stated 51 cm above danger.",
         **{("2020", n): "The report says only that this stretch was above danger for around 40 days, so no exact count is shown." for n in ("Bhagyakul", "Mawa", "Sureshswar")}}
num = lambda v: float(v) if v not in ("", None) else None
def day(s, y): return datetime.strptime(f"{s}{y}", "%d%b%Y").date()

flags = []
for f in FLOODS:
    obs = []
    if f["kind"] == "report":
        f["source"] = f"FFWC Annual Flood Report {f['id']}"; f["url"] = REPORT % f["id"][2:]
        for r in csv.DictReader(open(RAW / f"{f['id']}.csv")):
            s = by_name[r["station"]]; y = f["id"]
            per = [[day(x, y) for x in p.split("-")] for p in r["periods"].split(";") if p]
            days = int(r["days"]) if r["days"] else None
            counted = sum((b - a).days + 1 for a, b in per)
            agrees = bool(per) and counted == days
            o = dict(s=int(s["id"]), dl=num(r["dl"]), peak=num(r["peak"]),
                     date=day(r["peak_date"], y).isoformat() if r["peak_date"] else None,
                     days=days, periods=[[a.isoformat(), b.isoformat()] for a, b in per], complete=agrees, readings=[])
            if per and not agrees:
                o["note"] = f"The report's dates add up to {counted} days above danger, but it states {days}. Days outside its dates are shown as unknown."
                flags.append((y, r["station"], counted, days))
            if per and o["date"] and o["peak"] > o["dl"] and not any(a <= day(r["peak_date"], y) <= b for a, b in per):
                flags.append((y, r["station"], "peak date outside stated periods"))
                o["note"] = (o.get("note", "") + " The stated peak date falls outside its stated dates above danger.").strip()
                o["complete"] = False
            if (y, r["station"]) in NOTES: o["note"] = NOTES[y, r["station"]]
            obs.append(o)
    else:
        f["source"] = RECORDS; f["url"] = "http://old.ffwc.gov.bd/"
        for s in stations:
            if f["start"] <= s["record_date"] <= f["end"]:
                obs.append(dict(s=int(s["id"]), dl=num(s["danger"]), peak=num(s["record"]), date=s["record_date"],
                                days=None, periods=[], complete=False, readings=[]))
        for n, (d, cm) in EXTRA.get(f["id"], {}).items():
            s = by_name[n]; o = next((o for o in obs if o["s"] == int(s["id"])), None)
            if not o:
                o = dict(s=int(s["id"]), dl=num(s["danger"]), peak=None, date=None, days=None, periods=[], complete=False, readings=[]); obs.append(o)
            o["readings"].append([d, round(o["dl"] + cm / 100, 2)])
    f["obs"] = obs

out = dict(stations=[dict(id=int(s["id"]), code=s["code"], name=s["name"], river=s["river"], district=s["district"],
                          lat=float(s["lat"]), lon=float(s["lon"])) for s in stations], floods=FLOODS)
(ROOT / "public/data/replay.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")).replace('{"id"', '\n{"id"').replace('{"s":', '\n{"s":'), encoding="utf8")
for f in FLOODS: print(f["id"], len(f["obs"]), "gauges;", sum(bool(o["date"]) for o in f["obs"]), "dated crests;", sum(o["complete"] for o in f["obs"]), "with full date ranges")
print("Report contradictions:"); [print("  ", *x) for x in flags]
