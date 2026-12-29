// Makes public/brand/rishos-paw-lounge.pdf: everything a pet parent needs to
// know about the lounge, for when the app or the booking link isn't working.
//
//   node scripts/lounge-info.mjs
//
// The prices and terms are read from the app's own files, so run it again
// whenever those change. The contact details and the words about the place
// are below. Needs Google Chrome, which prints the page to a PDF.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BOARD_SIZES,
  OFFERS,
  PRICE_LIST,
  SIZES,
  stayRate,
} from "../convex/lib/prices.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// The terms, lifted from the booking form's file (it can't be imported here).
const form = readFileSync(join(root, "convex/lib/bookingForm.ts"), "utf8");
const from = form.indexOf("= [", form.indexOf("export const AGREEMENT:")) + 2;
const to = form.indexOf("\n];", from);
const TERMS = new Function(`return ${form.slice(from, to + 2)}`)();

const LOUNGE = {
  name: "Risho's Paw Lounge",
  tagline: "Pet boarding and day care, Kengeri, Bengaluru",
  phone: "99000 06817",
  phone2: "80505 69662",
  whatsapp: "919900006817",
  address:
    "Sanjeevini Farms, Bluejay Ardley, Doddabele, near Kengeri, Bengaluru, Karnataka 560060",
  maps: "https://www.google.com/maps/search/?api=1&query=Risho%27s+Paw+Lounge+Doddabele+Bengaluru",
  site: "rishospawlounge.pet",
  instagram: "@rishos.paw.lounge",
  visits: "Any day, 9 AM to 9 PM",
};

const SERVICES = [
  [
    "Overnight boarding",
    "For holidays, work trips and family weddings. Days on the lawn and in the pool, nights in a suite of their own, their food and routine kept as you do it at home.",
  ],
  [
    "Day care",
    "Drop off on your way to work, collect in the evening. Supervised play in small groups and a quiet nap in the afternoon.",
  ],
  [
    "Cat lounge",
    "An indoor lounge for cats only, away from the dogs, with shelves to climb and warm corners to sleep in.",
  ],
  [
    "Swimming pool",
    "A dog pool next to the main lawn, used under supervision during the day.",
  ],
  [
    "In-house vet and vaccination",
    "Our vet is on site day and night, and can vaccinate and check your pet during the stay.",
  ],
  [
    "Training and behaviour",
    "Help with anxiety, pulling, reactivity and manners, led by a dog behaviourist.",
  ],
  ["Grooming", "Baths, brushing and nail trims, so they come home clean."],
  [
    "Birthday parties",
    "The lawn and pool, booked for your dog's friends and yours.",
  ],
];

const DAY = [
  [
    "7:00",
    "Morning walk",
    "Out before the heat, in small groups matched by size and energy.",
  ],
  [
    "8:30",
    "Breakfast",
    "Their own food in their own bowl, in the portions you gave us.",
  ],
  [
    "10:00",
    "Lawn, pool and play",
    "Supervised play on the grass and a swim for the ones who love water.",
  ],
  ["13:00", "Nap time", "Lights low, everyone in their own space."],
  [
    "16:00",
    "Second round",
    "Another walk, more play, and the day's photos go out to you.",
  ],
  [
    "19:30",
    "Dinner",
    "Evening meal and medicines on time, then a slow hour before bed.",
  ],
  [
    "22:00",
    "Lights out",
    "Everyone settled. A person on site all night, and the vet a few steps away.",
  ],
];

const SAFETY = [
  [
    "Someone here all night",
    "A person is on the premises around the clock. Play is watched by people, not cameras.",
  ],
  [
    "A vet on site, 24/7",
    "Dr Poornima is on site day and night. If something looks off at 2 am, a vet sees your pet at 2 am.",
  ],
  [
    "Vaccinations checked",
    "Every guest must be up to date on core vaccines, which protects your pet as much as everyone else's.",
  ],
  [
    "Groups matched with care",
    "Dogs play in groups sorted by size and temperament. Shy ones are never pushed in.",
  ],
  [
    "You hear it first",
    "An upset stomach, a skipped meal, a scuffle: you get a message from us straight away.",
  ],
  [
    "Your routine, kept",
    "Their food, their walk times, their medicines. We work around your pet.",
  ],
];

const TEAM = [
  ["Dr Poornima", "In-house vet"],
  ["Randhir Maney", "Dog behaviourist"],
  ["Kumar", "Senior pet handler"],
  ["Suresh", "Pet handler"],
];

const BRING = [
  "The vaccine booklet. We need to see it before check-in.",
  "Dogs: rabies, DHPPi and kennel cough shots, and a recent deworming.",
  "Cats: rabies and Tricat shots, and a recent deworming.",
  "Tick and flea protection that is up to date.",
  "Their food if it's special, with the portions written down.",
  "Medicines, with the dose and the times.",
  "Bedding or a toy that smells of home.",
  "An emergency contact who is not you.",
];

const FAQ = [
  [
    "Do you keep dogs in cages?",
    "No. Dogs spend the day on the lawn, in the play yard and in the pool. At night each dog sleeps in its own suite. A closed suite is used only when a dog's behaviour calls for it.",
  ],
  [
    "Is there a vet at the boarding?",
    "Yes. Dr Poornima, our in-house vet, is on site 24/7, so a sick or anxious pet is seen straight away.",
  ],
  [
    "Do you board cats?",
    "Yes. Cats stay in a separate indoor cat lounge, away from the dogs.",
  ],
  [
    "Can I visit before I book?",
    "Yes, and we'd like you to. The visit is free, takes about fifteen minutes, and you can come any day, 9 AM to 9 PM. Bring your pet along.",
  ],
  [
    "Will I get updates while I'm away?",
    "Yes. Photos and a note on how they're doing come to you every day, and you can message us any time.",
  ],
  [
    "What if my pet's vaccines are due?",
    "Our vet can vaccinate on site. The prices are in this booklet.",
  ],
];

const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const rs = (n) => `₹${n.toLocaleString("en-IN")}`;
const price = (p) =>
  typeof p === "number"
    ? rs(p)
    : SIZES.map((s) => `${s.label} ${rs(p[s.value])}`).join(" · ");

const per = (i) =>
  i.per ? (i.per === "hour" ? " an hour" : ` a ${esc(i.per)}`) : "";
// A price by size gets a line of its own, so the name keeps its room.
const priceRow = (i) =>
  typeof i.price === "number"
    ? `<tr><td><b>${esc(i.name)}</b>${i.note ? `<span>${esc(i.note)}</span>` : ""}</td><td class="amt">${price(i.price)}${per(i)}</td></tr>`
    : `<tr><td colspan="2"><b>${esc(i.name)}</b>${i.note ? `<span>${esc(i.note)}</span>` : ""}<div class="sz">${price(i.price)}</div></td></tr>`;
const priceTables = PRICE_LIST.map(
  (g) =>
    `<section class="group"><h3>${esc(g.name)}</h3><table>${g.items.map(priceRow).join("")}</table></section>`,
).join("");

const logo = readFileSync(join(root, "public/brand/mark.png")).toString(
  "base64",
);
const made = new Date().toLocaleDateString("en-IN", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${esc(LOUNGE.name)}: everything you need to know</title>
<style>
@page { size: A4; margin: 16mm 15mm 16mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 10.5pt/1.5 -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif; color: #171717; }
h1 { font-size: 26pt; line-height: 1.1; letter-spacing: -0.02em; margin: 0; }
h2 { font-size: 15pt; letter-spacing: -0.01em; margin: 26pt 0 8pt; padding-bottom: 5pt; border-bottom: 2px solid #171717; break-after: avoid; }
h3 { font-size: 11pt; margin: 0 0 4pt; break-after: avoid; }
p { margin: 0 0 6pt; }
a { color: inherit; }
.soft { color: #5c5c5c; }
.top { display: flex; gap: 14pt; align-items: center; }
.top img { width: 54pt; height: 54pt; border-radius: 12pt; }
.band { margin-top: 16pt; background: #f2c230; border-radius: 10pt; padding: 12pt 14pt; display: grid; grid-template-columns: 1fr 1fr; gap: 8pt 18pt; }
.band div b { display: block; font-size: 8pt; text-transform: uppercase; letter-spacing: 0.08em; font-weight: 600; opacity: 0.7; }
.band div { font-size: 11pt; font-weight: 600; }
.band .wide { grid-column: 1 / -1; font-weight: 500; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 9pt 20pt; }
.two > div { break-inside: avoid; }
.two b { display: block; }
.day { display: grid; grid-template-columns: 38pt 1fr; gap: 5pt 10pt; }
.day .t { font-weight: 700; font-variant-numeric: tabular-nums; }
table { width: 100%; border-collapse: collapse; }
td { padding: 3.5pt 0; vertical-align: top; border-top: 1px solid #e4e0d4; }
tr:first-child td { border-top: 0; }
td span { display: block; color: #5c5c5c; font-size: 9pt; }
.sz { font-weight: 600; margin-top: 1pt; }
td.amt { text-align: right; white-space: nowrap; font-weight: 600; padding-left: 12pt; }
.group { break-inside: avoid; margin-bottom: 14pt; }
.prices { columns: 2; column-gap: 22pt; }
ul { margin: 0; padding-left: 14pt; }
li { margin-bottom: 3pt; }
.terms { columns: 2; column-gap: 22pt; font-size: 9.5pt; }
.terms section { break-inside: avoid; margin-bottom: 9pt; }
.faq > div { break-inside: avoid; margin-bottom: 8pt; }
.foot { margin-top: 22pt; padding-top: 8pt; border-top: 1px solid #e4e0d4; font-size: 8.5pt; color: #5c5c5c; }
</style></head><body>

<div class="top">
  <img src="data:image/png;base64,${logo}" alt="">
  <div><h1>${esc(LOUNGE.name)}</h1><p class="soft" style="margin:4pt 0 0;font-size:12pt">${esc(LOUNGE.tagline)}</p></div>
</div>

<div class="band">
  <div><b>Call or WhatsApp</b>+91 ${LOUNGE.phone}</div>
  <div><b>Second number</b>+91 ${LOUNGE.phone2}</div>
  <div><b>Free visits</b>${esc(LOUNGE.visits)}</div>
  <div><b>Online</b>${LOUNGE.site} · Instagram ${LOUNGE.instagram}</div>
  <div class="wide"><b>Where</b>${esc(LOUNGE.address)}<br><a href="${LOUNGE.maps}">Open in Google Maps</a></div>
</div>

<h2>To book</h2>
<p>Call or WhatsApp <a href="https://wa.me/${LOUNGE.whatsapp}">+91 ${LOUNGE.phone}</a> with your pet's name, breed and the dates. We check the dates and confirm on the call. A booking is fixed once we've accepted it and the payment agreed with us is made.</p>
<p>You are welcome to see the place first. The visit is free, takes about fifteen minutes, and you can bring your pet.</p>

<h2>What we do</h2>
<div class="two">${SERVICES.map(([a, b]) => `<div><b>${esc(a)}</b>${esc(b)}</div>`).join("")}</div>

<h2>A day at the lounge</h2>
<div class="day">${DAY.map(([t, a, b]) => `<div class="t">${t}</div><div><b>${esc(a)}.</b> ${esc(b)}</div>`).join("")}</div>

<h2>How we keep them safe</h2>
<div class="two">${SAFETY.map(([a, b]) => `<div><b>${esc(a)}</b>${esc(b)}</div>`).join("")}</div>

<h2>The team</h2>
<div class="two">${TEAM.map(([a, b]) => `<div><b>${esc(a)}</b>${esc(b)}</div>`).join("")}</div>

<h2>Prices</h2>
<section class="group"><h3>Boarding, a night. Meals included</h3><table>
${BOARD_SIZES.map((s) => `<tr><td><b>${s.label} dog</b><span>${esc(s.hint)}</span></td><td class="amt">${rs(stayRate("night", "dog", s.value))}</td></tr>`).join("")}
<tr><td><b>Cat</b></td><td class="amt">${rs(stayRate("night", "cat"))}</td></tr>
</table>
<p class="soft" style="margin-top:6pt;font-size:9.5pt">15% off every pet after the first from the same home. 10% off stays of 7 nights or more, 15% off 15 nights or more.</p></section>
<div class="prices">${priceTables}
<section class="group"><h3>Offers on grooming</h3><table>${OFFERS.map((o) => `<tr><td><b>${esc(o.name)}</b><span>${esc(o.note)}</span></td><td class="amt">${o.percent}% off</td></tr>`).join("")}</table></section>
</div>
<p class="soft" style="font-size:9.5pt">Where a price has three figures, they are for small (up to 10 kg), medium (10 to 25 kg) and large (over 25 kg) dogs. We confirm the final amount when you book.</p>

<h2>What to bring</h2>
<ul>${BRING.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>

<h2>Questions people ask</h2>
<div class="faq">${FAQ.map(([q, a]) => `<div><b>${esc(q)}</b><br>${esc(a)}</div>`).join("")}</div>

<h2>The terms of a stay</h2>
<div class="terms">${TERMS.map((t) => `<section><h3>${esc(t.title)}</h3><ul>${t.points.map((p) => `<li>${esc(p)}</li>`).join("")}</ul></section>`).join("")}</div>

<p class="foot">${esc(LOUNGE.name)}, ${esc(LOUNGE.address)}. Prices as of ${made}; they can change, so please confirm when you book.</p>
</body></html>`;

const dir = mkdtempSync(join(tmpdir(), "lounge-"));
const page = join(dir, "info.html");
const out = join(root, "public/brand/rishos-paw-lounge.pdf");
writeFileSync(page, html);
execFileSync(
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  [
    "--headless=new",
    "--disable-gpu",
    "--no-pdf-header-footer",
    `--print-to-pdf=${out}`,
    `file://${page}`,
  ],
  { stdio: "ignore", timeout: 60_000 },
);
console.log("made", out);
