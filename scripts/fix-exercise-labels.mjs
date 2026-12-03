import fs from 'node:fs';
import path from 'node:path';

const dir = path.join(process.cwd(), 'public', 'data');
const MONTHS = { '07': 'July', '12': 'December' };

function labelFor(exam) {
  const m = exam.match(/^N([1-5])_(.+)$/);
  if (!m) return exam;
  const rest = m[2];
  const sample = rest.match(/^sample_(\d{4})$/);
  if (sample) return `Sample ${sample[1]}`;
  const workbook = rest.match(/^workbook_(\d{4})$/);
  if (workbook) return `Workbook ${workbook[1]}`;
  const set = rest.match(/^set_(\d{4})_(\d{4})$/);
  if (set) return `Set ${set[1]}–${set[2]}`;
  const examDate = rest.match(/^(\d{2})_(\d{4})$/);
  if (examDate) {
    const month = MONTHS[examDate[1]] ?? examDate[1];
    return `${month} ${examDate[2]}`;
  }
  const year = rest.match(/(\d{4})/);
  return year ? year[1] : rest;
}

for (const level of ['n5', 'n4', 'n3', 'n2', 'n1']) {
  const file = path.join(dir, `jlpt-${level}.json`);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const card of data.cards) {
    card.label = labelFor(card.exam);
    if (card.exam.includes('sample')) card.kind = 'sample';
    else if (card.exam.includes('workbook')) card.kind = 'workbook';
    else if (card.exam.includes('_set_')) card.kind = 'set';
    else card.kind = 'ujian';
    const year = card.exam.match(/(\d{4})/);
    card.year = year ? year[1] : '';
  }
  fs.writeFileSync(file, JSON.stringify(data), 'utf8');
  console.log(level, data.cards.length, 'labels updated');
}
