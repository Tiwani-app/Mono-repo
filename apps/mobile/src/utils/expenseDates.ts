import { format, isValid, parse } from 'date-fns';

const DATE_INPUT_FORMAT = 'yyyy-MM-dd';

/**
 * CalendarDateField speaks `yyyy-MM-dd` strings while the callables want real
 * dates, so the conversion lives here rather than being repeated per screen.
 */
export const toDateInput = (value: Date): string =>
  format(value, DATE_INPUT_FORMAT);

export const fromDateInput = (value: string): Date => {
  const parsed = parse(value, DATE_INPUT_FORMAT, new Date());
  return isValid(parsed) ? parsed : new Date();
};
