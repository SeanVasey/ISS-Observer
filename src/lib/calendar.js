import { viewingCaution, viewingGuide, direction } from './viewing.js';

const date = time => time.toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z';
const escape = text => text.replace(/[\\;,]/g, '\\$&').replace(/[\r\n]+/g, ' ');

// RFC 5545 recommends lines of at most 75 octets. Fold between code
// points so that international location names survive calendar import.
const fold = line => {
  const utf8 = new TextEncoder();
  let length = 0, result = '';
  for (const char of line) {
    const bytes = utf8.encode(char).length;
    if (length + bytes > 75) {
      result += '\r\n ';
      length = 1;
    }
    result += char;
    length += bytes;
  }
  return result;
};

export const createICS = (pass, name, reminder = 10) => {
  const title = 'ISS pass over ' + escape(name);
  const stamp = date(new Date());
  const intervals = pass.visible ? pass.visibleSegments : [viewingGuide(pass)];
  const events = intervals.flatMap(({ start, end, from, best, to }, index) => {
    const peak = best.time > start && best.time < end ? ' Highest at ' + direction(best) + '.' : '';
    const where = `Look ${direction(from)}.${peak} Ends ${direction(to)}.`;
    const note = pass.visible ? viewingCaution({ start, end, best })?.note || 'Estimated viewing window.'
      : 'Above the horizon. No predicted visibility.';
    return [
      'BEGIN:VEVENT',
      `UID:iss-${+pass.start}-${index}@iss-observer`,
      'DTSTAMP:' + stamp,
      'DTSTART:' + date(start),
      'DTEND:' + date(new Date(Math.ceil(+end / 1000) * 1000)),
      'SUMMARY:' + title,
      'DESCRIPTION:' + escape(note + ' ' + where),
      ...(pass.visible && reminder > 0 ? [
        'BEGIN:VALARM', `TRIGGER:-PT${reminder}M`, 'ACTION:DISPLAY',
        'DESCRIPTION:' + title, 'END:VALARM'
      ] : []),
      'END:VEVENT'
    ];
  });
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//VASEY/SPACE//ISS Observer//EN',
    ...events, 'END:VCALENDAR', ''
  ].map(fold).join('\r\n');
};

export const downloadPass = (pass, place, reminder) => {
  const link = document.createElement('a');
  const text = createICS(pass, place.name, reminder);
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  link.download = 'iss-pass-' + pass.start.toISOString().slice(0, 10) + '.ics';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
