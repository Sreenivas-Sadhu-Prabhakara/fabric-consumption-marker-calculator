# Fabric consumption & marker calculator

A free, single-page calculator for garment costing. It works out **fabric consumption per garment**
from your marker efficiency or your measurements, the **total fabric the order lay needs**, and what a
**1–2 point change in marker efficiency** does to the fabric and the cost. It is part of **Open MSME**,
a set of open-source tools for micro and small businesses in **India and the Philippines**.

Live tool: <https://sreenivas-sadhu-prabhakara.github.io/fabric-consumption-marker-calculator/>

## What it does

Fabric is usually the largest part of a garment's cost, so a few centimetres per garment decide the
margin on an order. The tool:

- **Takes consumption from one of three sources.**
  - *Marker report*: marker length and efficiency from a CAD marker (or a hand marker you measured).
    The pattern area per garment is worked out from them.
  - *Pattern area*: area per garment from your pattern software plus the efficiency you expect.
    The marker length is worked out.
  - *Measurements*: each panel as a length × width block, with pieces per garment and a seam allowance
    added to every edge. The blocks sum to the pattern area.
- **Consumption per garment** = (marker length + end allowance) ÷ garments per marker. Fabric to buy
  divides by (1 − length shrinkage %) and multiplies by (1 + wastage %). It shows per garment and per
  dozen, in metres or yards.
- **Order fabric** from the lay: plies = order quantity ÷ garments per marker, rounded up. The total is
  plies × ply length, grossed up the same way. If the lay cuts more garments than ordered, it says how
  many.
- **Weight** from GSM: kg = metres × usable width × GSM ÷ 1000, per garment, per dozen and for the
  order (for knits bought by the kg).
- **Fabric cost** per garment, per dozen and for the order, at your price per metre or per kg, with
  GST (₹) or VAT (₱) at the rate you enter. If you can claim input tax credit, the tax is shown on the
  supplier invoice but left out of the garment cost; otherwise it is added to the cost.
- **Efficiency sensitivity**: with the pattern area and plies fixed, the marker is recomputed at −2,
  −1, +1 and +2 efficiency points. The table shows the change in marker length, consumption, order
  fabric and order cost against your current marker.
- Warnings for efficiency below 60 % or above 95 %, for a lay that over-cuts the order, and for the
  conservative bias of rectangular panel blocks. Print or save as PDF for the costing file.

### Worked example (the page's default)

Usable width 150 cm, a 6.00 m marker holding 4 garments at 80 % efficiency, 4 cm end allowance,
3 % shrinkage, 2 % wastage, 1,000 garments, 180 GSM, ₹180.00 per metre, GST 5 % with no input tax credit.

| Step | Result |
|------|--------|
| Pattern area per garment = 0.80 × 6.00 × 1.50 ÷ 4 | 1.8 m² |
| Net per garment = (6.00 + 0.04) ÷ 4 | 1.510 m |
| To buy = 1.510 × 1.02 ÷ 0.97 | 1.588 m (19.05 m per dozen) |
| Plies = 1,000 ÷ 4 | 250 |
| Order fabric = 250 × 6.04 × 1.02 ÷ 0.97 | 1,587.84 m (428.7 kg) |
| Order cost = ₹2,85,810.30 + GST ₹14,290.52 | ₹3,00,100.82 |
| At 81 % / 82 % efficiency | −19.47 m / −38.47 m, saving ₹3,680.40 / ₹7,271.02 |
| At 79 % / 78 % efficiency | +19.97 m / +40.44 m, costing ₹3,773.57 / ₹7,643.91 more |

## Who it's for

Garment makers, merchandisers and quoting or costing staff in small factories and workshops who
estimate fabric for a quote, check a CAD marker against the costing, or need to show a buyer what
marker efficiency is worth.

## Named rules it implements

| Rule | Source | How it is used |
|------|--------|----------------|
| Marker efficiency = pattern area ÷ (marker length × usable width) | Standard garment cutting-room definition | Converts between marker length, pattern area and efficiency |
| Consumption per garment = ply length ÷ garments per marker | Standard costing practice | Net consumption |
| Lay plies = order quantity ÷ garments per marker, rounded up | Standard lay planning | Order fabric and over-cut count |
| Fabric weight = length × width × GSM | Definition of GSM (grams per square metre) | kg per garment, dozen and order |
| International yard = 0.9144 m; inch = 2.54 cm | Exact definitions | Unit conversion |
| GST (India) on fabric and input tax credit | Central Goods and Services Tax Act, 2017 — rate by HSN classification | **User-entered rate, "check current rules"**: the tool does not decide the rate for your fabric. ITC tick-box removes the tax from cost |
| VAT (Philippines) on fabric and input tax | National Internal Revenue Code, as amended | **User-entered rate, "check current rules"** (starts at 12 %). Input tax tick-box removes the tax from cost |

The tax handling is a costing input only: it does not decide whether you are entitled to input tax
credit, and it does not produce invoices or returns.

## Install and run

It is a static page with no build step, no dependencies and no network calls. Your inputs stay in your
browser and are not saved.

```sh
python3 -m http.server 8137    # then open http://localhost:8137/
```

You can also open `index.html` directly.

Run the tests (Node 18 or later):

```sh
node --test
```

The arithmetic is in `assets/fabric.js` (pure functions, loaded by the page and by the tests).
`assets/app.js` only wires it to the page.

## Scope and accuracy

- It is an **estimate for costing and quoting**, not a marker-making system. It does not nest pattern
  pieces or produce a marker; it uses the efficiency you give it. Confirm on a real marker and a pilot
  lay before buying bulk fabric.
- Measurement mode uses **rectangular blocks**, which are bigger than curved pattern pieces, so it
  overstates the pattern area. Calibrate the efficiency you use there against a real marker.
- One marker for the whole order. It does not plan size ratios across several markers, maximum ply
  height, cut-order planning or remnant reuse. If the lay over-cuts, it says so and costs the full lay.
- Shrinkage is **length** shrinkage only; enter the width after relaxing or washing. Marker efficiency
  already covers the gaps between pieces, so do not count it again in wastage.
- No fixed tax rates. GST and VAT rates and input-credit eligibility are yours to confirm ("check
  current rules"). The default 5 % (India) and 12 % (Philippines) are starting values you overwrite.
- Money is in integer paise or centavos. Fabric quantities are rounded to 0.001 m or kg before
  pricing. Per-garment and order costs are priced separately, so they can differ by rounding.
- Currency switching changes the symbol and tax label only; nothing is converted.
- Calls made for this build: panels are entered in the width unit (cm or inch); the price is per metre
  or per kg (not per yard); the sensitivity table fixes ±1 and ±2 points.

## Licence

MIT. Part of [Open MSME](https://sreenivas-sadhu-prabhakara.github.io/openmsme/).
