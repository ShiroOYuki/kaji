const PATHS = { up: 'M8 13V3M3.5 7.5 8 3l4.5 4.5', down: 'M8 3v10M3.5 8.5 8 13l4.5-4.5', close: 'm3.5 3.5 9 9m0-9-9 9', pin: 'M5.5 2.5h5M6.5 2.5v4L4.5 9h7l-2-2.5v-4M8 9v4.5', chevron: 'm6 3.5 4.5 4.5L6 12.5',
  star: 'm8 1.8 1.9 4 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2.1.7-4.3-3.1-3 4.3-.6z', list: 'M6 3.5h7.5M6 8h7.5M6 12.5h7.5M2.6 3.5h.01M2.6 8h.01M2.6 12.5h.01',
  gear: 'M8 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M8 4V1.8M8 14.2V12M4 8H1.8M14.2 8H12M5.2 5.2 3.6 3.6M12.4 12.4l-1.6-1.6M10.8 5.2l1.6-1.6M3.6 12.4l1.6-1.6' };

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return <svg className={`icon ${name}`} viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}
