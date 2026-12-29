// Writes the example PDF: a short guide with pictures, a table and a booking form. Run by make.py.
import { readFileSync, writeFileSync } from 'node:fs';
import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';

const [cover, banner, out] = process.argv.slice(2);
const doc = await PDFDocument.create();
doc.setTitle('A weekend on the coast');
doc.setAuthor('Media Editor examples');
const sans = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold), serif = await doc.embedFont(StandardFonts.TimesRoman), italic = await doc.embedFont(StandardFonts.TimesRomanItalic);
const ink = rgb(0.11, 0.14, 0.16), soft = rgb(0.38, 0.42, 0.45), sea = rgb(0.05, 0.33, 0.4), rule = rgb(0.8, 0.83, 0.85), W = 595, H = 842, L = 64, R = W - 64;
const coverPicture = await doc.embedJpg(readFileSync(cover)), bannerPicture = await doc.embedJpg(readFileSync(banner));

let page, y;
const put = (text, x, size, font = sans, color = ink) => page.drawText(text, { x, y, size, font, color });
const line = (at = y, from = L, to = R, color = rule, thickness = 0.6) => page.drawLine({ start: { x: from, y: at }, end: { x: to, y: at }, thickness, color });
/** Text set in lines of a width. Leaves `y` under it. */
function flow(text, x, width, size = 10.5, lead = 16, font = sans, color = ink) {
  let row = '';
  for (const word of text.split(' ')) {
    const next = row ? `${row} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) > width) { put(row, x, size, font, color); y -= lead; row = word; } else row = next;
  }
  put(row, x, size, font, color);
  y -= lead;
}
function start(title, lead) {
  page = doc.addPage([W, H]);
  y = 40;
  put('A weekend on the coast', L, 8.5, sans, soft);
  const n = String(doc.getPageCount());
  put(n, R - sans.widthOfTextAtSize(n, 8.5), 8.5, sans, soft);
  y = H - 104;
  put(title, L, 32, serif);
  y -= 30;
  if (lead) { flow(lead, L, 400, 13, 19, italic, soft); y -= 14; }
}
const label = (text, x) => { put(text, x, 10.5, bold, sea); y -= 18; };

// 1. Cover
page = doc.addPage([W, H]);
page.drawImage(coverPicture, { x: 0, y: H - 560, width: W, height: 560 });
y = 208;
put('A weekend', L, 50, serif);
y -= 50;
put('on the coast', L, 50, serif);
y = 104;
put('Two days of cliff paths, quiet coves and long lunches', L, 14, italic, soft);
y = 56;
line(76);
put('Guide and booking form', L, 9.5, sans, soft);
put('Spring and autumn', R - sans.widthOfTextAtSize('Spring and autumn', 9.5), 9.5, sans, soft);

// 2. The two days
start('Two easy days', 'No early alarms. The plan leaves room for weather, and for staying longer wherever you like it.');
const top = y;
[['Saturday', [['10:30', 'Arrive and leave your bags at the guesthouse.'], ['11:30', 'Walk the cliff path to the lookout. It takes about an hour.'], ['13:00', 'Picnic on the grass above the cove.'], ['15:00', 'Down the steps to the beach, if the tide is out.'], ['19:00', 'Dinner at the harbour.']]],
  ['Sunday', [['08:30', 'Breakfast, served until ten.'], ['10:00', 'Boat trip along the cliffs, or the short loop on foot.'], ['12:30', 'Lunch at the old lifeboat house.'], ['14:00', 'Last swim, or a slow coffee by the water.'], ['16:00', 'Head home.']]],
].forEach(([day, steps], i) => {
  const x = L + i * 244, w = 222;
  y = top;
  put(day, x, 17, serif);
  y -= 13;
  line(y, x, x + w, sea, 1);
  y -= 24;
  for (const [time, what] of steps) { put(time, x, 10.5, bold, sea); flow(what, x + 46, w - 46); y -= 10; }
});
page.drawImage(bannerPicture, { x: L, y: 84, width: R - L, height: (R - L) * 0.68 });

// 3. The walks
start('Choose your walk', 'Every route starts at the harbour. Times are for an easy pace, without stops.');
const columns = [L, 214, 286, 352, 418], heads = ['Route', 'Distance', 'Time', 'Climb', 'Good to know'];
heads.forEach((h, i) => put(h, columns[i], 9.5, bold, sea));
y -= 10;
line(y, L, R, sea, 1);
y -= 4;
y -= 20;
for (const row of [['Lookout path', '4.2 km', '1 h 10', '120 m', 'Best light after four'], ['Cove steps', '2.0 km', '40 min', '85 m', 'Low tide only'], ['Lighthouse loop', '9.6 km', '2 h 45', '260 m', 'Bring water'], ['Harbour stroll', '1.4 km', '25 min', '5 m', 'Fine with a pushchair'], ['Headland circuit', '13.5 km', '4 h', '390 m', 'Not in strong wind']]) {
  row.forEach((cell, i) => put(cell, columns[i], 10.5, i ? sans : bold));
  y -= 13;
  line();
  y -= 24;
}
y -= 22;
put('Before you set out', L, 17, serif);
y -= 26;
const under = y;
[['Check the tide', 'The cove is cut off for about three hours around high water. Times are on the board at the harbour.'], ['Mind the edge', 'Keep to the path side of the marker posts. The turf overhangs in places and gives no warning.'], ['Dress for wind', 'The headland is often colder than the harbour, even in full sun. A light jacket is enough.']].forEach(([name, text], i) => {
  y = under;
  label(name, L + i * 161);
  flow(text, L + i * 161, 142, 10, 15);
});
y = under - 128;
line(y + 26);
put('What to bring', L, 17, serif);
y -= 26;
const list = ['Walking shoes', 'Light rain jacket', 'Water bottle', 'Sun cream', 'Swimwear and towel', 'Something to read'], from = y;
list.forEach((item, i) => { y = from - Math.floor(i / 2) * 20; const x = L + (i % 2) * 230; page.drawRectangle({ x, y: y - 1, width: 9, height: 9, borderColor: sea, borderWidth: 0.8 }); put(item, x + 18, 10.5); });

// 4. Booking form
start('Book your weekend', 'Fill in the boxes, sign at the bottom, and save the file.');
const form = doc.getForm(), box = { borderColor: rule, borderWidth: 0.8, backgroundColor: rgb(0.97, 0.98, 0.985), textColor: ink };
function field(text, x, width, height = 24) {
  put(text, x, 9.5, bold, sea);
  const f = form.createTextField(text);
  if (height > 24) f.enableMultiline();
  f.addToPage(page, { x, y: y - height - 7, width, height, ...box });
  f.setFontSize(11);
}
function choice(text, x, width, options) {
  put(text, x, 9.5, bold, sea);
  const f = form.createDropdown(text);
  f.addOptions(options);
  f.select(options[0]);
  f.addToPage(page, { x, y: y - 31, width, height: 24, ...box });
  f.setFontSize(11);
}
field('Full name', L, 226);
field('Phone', L + 241, 226);
y -= 58;
field('Arrival date', L, 146);
choice('Guests', L + 161, 146, ['1', '2', '3', '4', '5', '6']);
choice('Room', L + 322, 145, ['Sea view', 'Garden', 'Family room']);
y -= 62;
put('Add to your stay', L, 9.5, bold, sea);
y -= 22;
['Picnic basket', 'Boat trip', 'Saturday dinner', 'I am bringing a dog'].forEach((text, i) => {
  const x = L + (i % 2) * 241, at = y - Math.floor(i / 2) * 24;
  form.createCheckBox(text).addToPage(page, { x, y: at - 3, width: 14, height: 14, borderColor: sea, borderWidth: 0.9 });
  page.drawText(text, { x: x + 24, y: at, size: 10.5, font: sans, color: ink });
});
y -= 58;
field('Anything we should know?', L, R - L, 84);
y -= 176;
line(y, L, L + 280, ink, 0.8);
line(y, L + 322, R, ink, 0.8);
y -= 15;
put('Signature', L, 9.5, sans, soft);
put('Date', L + 322, 9.5, sans, soft);
y = 74;
put('An example made for Media Editor. The places are invented, and nothing is booked.', L, 8.5, italic, soft);

writeFileSync(out, await doc.save());
