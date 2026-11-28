import { dueReminders, messages, istDate } from './src/reminders.js';
const R = [
  { id: 1, name: 'Alex', day: 19, month: 1 },
  { id: 2, name: 'Leap', day: 29, month: 2 },
  { id: 3, name: 'NY', day: 1, month: 1 },
  { id: 4, name: 'Tilde', day: null, month: 2 },
  { id: 5, name: 'Zed', day: null, month: null },
  { id: 6, name: 'Sam', day: 31, month: 12 },
  { id: 7, name: 'A*B_c@x', day: 5, month: 5 },
];
const t = (label, iso, exp) => {
  const now = new Date(iso);
  const d = dueReminders(R, now);
  const m = messages(d);
  const got = JSON.stringify([d.todayDate, d.today.map((b) => b.name), d.tomorrow.map((b) => b.name)]);
  console.log(got === JSON.stringify(exp) ? 'PASS' : 'FAIL', label, got, m.tomorrow || '', m.today || '');
};
t('Alex day before (IST 05:30 18 Jan)', '2026-01-18T00:00:00Z', ['2026-01-18', [], ['Alex']]);
t('Alex on the day', '2026-01-19T00:00:00Z', ['2026-01-19', ['Alex'], []]);
t('IST boundary: 18 Jan 18:30 UTC is already 19 Jan IST', '2026-01-18T18:30:00Z', ['2026-01-19', ['Alex'], []]);
t('IST boundary: 18 Jan 18:29 UTC is still 19 Jan? no, 18 Jan 23:59 IST', '2026-01-18T18:29:00Z', [
  '2026-01-18',
  [],
  ['Alex'],
]);
t('Feb 29 in leap year, 28 Feb is the day before', '2028-02-28T00:00:00Z', ['2028-02-28', [], ['Leap']]);
t('Feb 29 in leap year, on the day', '2028-02-29T00:00:00Z', ['2028-02-29', ['Leap'], []]);
t('Feb 29 non-leap: reminded 27 Feb', '2027-02-27T00:00:00Z', ['2027-02-27', [], ['Leap']]);
t('Feb 29 non-leap: celebrated 28 Feb', '2027-02-28T00:00:00Z', ['2027-02-28', ['Leap'], []]);
t('Feb 29 non-leap: 1 Mar nothing', '2027-03-01T00:00:00Z', ['2027-03-01', [], []]);
t('Dec 31 today, NY tomorrow', '2026-12-31T00:00:00Z', ['2026-12-31', ['Sam'], ['NY']]);
t('Jan 1 today', '2027-01-01T00:00:00Z', ['2027-01-01', ['NY'], []]);
t('special chars cleaned', '2026-05-05T00:00:00Z', ['2026-05-05', ['A*B_c@x'], []]);
t('Tilde/Zed (missing day/month) never due', '2026-02-01T00:00:00Z', ['2026-02-01', [], []]);
