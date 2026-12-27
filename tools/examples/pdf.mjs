// Writes the example PDF: text, a picture and a form to fill in. Run by make.py.
import { readFileSync, writeFileSync } from 'node:fs';
import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';

const [picture, out] = process.argv.slice(2);
const doc = await PDFDocument.create();
doc.setTitle('A day on the coast');
doc.setAuthor('Media Editor examples');
const plain = await doc.embedFont(StandardFonts.Helvetica);
const bold = await doc.embedFont(StandardFonts.HelveticaBold);
const ink = rgb(0.1, 0.12, 0.14);
const rule = rgb(0.75, 0.77, 0.8);

let page, y;
function newPage(title) {
  page = doc.addPage([595, 842]);
  y = 770;
  page.drawText(title, { x: 56, y, size: 24, font: bold, color: ink });
  y -= 18;
  page.drawLine({ start: { x: 56, y }, end: { x: 539, y }, thickness: 0.75, color: rule });
  y -= 30;
  page.drawText(String(doc.getPageCount()), { x: 533, y: 40, size: 9, font: plain, color: ink });
}
function heading(text) {
  y -= 10;
  page.drawText(text, { x: 56, y, size: 13, font: bold, color: ink });
  y -= 22;
}
function lines(...text) {
  for (const line of text) {
    page.drawText(line, { x: 56, y, size: 11, font: plain, color: ink });
    y -= 17;
  }
}

newPage('A day on the coast');
const photo = await doc.embedJpg(readFileSync(picture));
page.drawImage(photo, { x: 56, y: y - 312, width: 483, height: 322 });
y -= 344;
heading('Before you go');
lines(
  'Check the tide table for the day. Rocks and narrow beaches that are dry at',
  'low water can be cut off a few hours later.',
  'Look at the wind forecast as well as the rain. An exposed headland feels',
  'much colder than the car park.',
  'Tell someone your route and when you expect to be back.',
);

newPage('On the walk');
heading('Footing');
lines(
  'Wet rock, seaweed and weathered driftwood are slippery. Step on dry, rough',
  'surfaces and keep your hands free.',
);
heading('The sea');
lines(
  'Watch the water from a distance for a while before going near the edge.',
  'Waves vary in size, and a large one can reach well past the last few.',
);
heading('Wildlife and litter');
lines(
  'Give seals and nesting birds plenty of room. If an animal looks at you or',
  'moves away, you are too close.',
  'Take home everything you brought, including fruit peel.',
);
heading('A simple plan');
for (const [time, what] of [
  ['09:00', 'Start at the car park and follow the shore path north.'],
  ['10:30', 'Stop at the rocky point for a drink.'],
  ['12:00', 'Lunch above the high water line.'],
  ['13:00', 'Return by the forest track.'],
]) {
  page.drawText(time, { x: 56, y, size: 11, font: bold, color: ink });
  page.drawText(what, { x: 110, y, size: 11, font: plain, color: ink });
  y -= 20;
}

newPage('Walk record');
lines('Fill in the boxes, then save the file.');
y -= 14;
const form = doc.getForm();
function field(name, label, height = 24) {
  page.drawText(label, { x: 56, y, size: 11, font: bold, color: ink });
  y -= height + 8;
  const box = form.createTextField(name);
  if (height > 24) box.enableMultiline();
  box.addToPage(page, { x: 56, y, width: 483, height, borderColor: rule, borderWidth: 1 });
  box.setFontSize(11);
  y -= 26;
}
field('name', 'Name');
field('date', 'Date');
field('route', 'Route walked');
heading('Packed');
for (const [name, label] of [['water', 'Water'], ['food', 'Food'], ['jacket', 'Waterproof jacket'], ['phone', 'Charged phone']]) {
  form.createCheckBox(name).addToPage(page, { x: 56, y: y - 3, width: 14, height: 14, borderColor: ink, borderWidth: 1 });
  page.drawText(label, { x: 80, y, size: 11, font: plain, color: ink });
  y -= 24;
}
y -= 16;
field('notes', 'What did you see?', 110);

writeFileSync(out, await doc.save());
