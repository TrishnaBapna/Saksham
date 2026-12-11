/**
 * Saksham Date & Timezone Utilities
 * Standardized timezone-aware calendar date calculations for neuro-care patient telemetry.
 * Default patient timezone: 'Asia/Kolkata' (IST, UTC+5:30).
 */

export const DEFAULT_PATIENT_TIMEZONE = 'Asia/Kolkata';

/**
 * Resolves the active device/browser IANA timezone when available.
 */
export function getDeviceTimeZone(): string | undefined {
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function') {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz && tz.trim().length > 0) {
        return tz;
      }
    }
  } catch {
    // Ignore Intl errors in constrained environments
  }
  return undefined;
}

/**
 * Returns YYYY-MM-DD in the specified timezone (or the device's current local timezone).
 * Uses Intl.DateTimeFormat 'en-CA' for standard YYYY-MM-DD output without third-party dependencies,
 * falling back to local Date getters when no explicit timezone is provided.
 */
export function getDeviceLocalCalendarDate(
  dateInput: Date | number | string = new Date(),
  timeZone?: string
): string {
  const d =
    typeof dateInput === 'string' || typeof dateInput === 'number'
      ? new Date(dateInput)
      : dateInput;

  const targetDate = isNaN(d.getTime()) ? new Date() : d;
  const resolvedTz = timeZone || getDeviceTimeZone();

  if (resolvedTz) {
    try {
      const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: resolvedTz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
      return formatter.format(targetDate);
    } catch {
      // Fall through to local Date getters if timezone is unsupported
    }
  }

  const year = targetDate.getFullYear();
  const month = String(targetDate.getMonth() + 1).padStart(2, '0');
  const day = String(targetDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * DST-safe calendar-day subtraction on a YYYY-MM-DD string.
 */
export function getPreviousCalendarDate(dateStr: string, daysBack: number = 1): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return getDeviceLocalCalendarDate();
  const cursor = new Date(Date.UTC(y, m - 1, d));
  cursor.setUTCDate(cursor.getUTCDate() - daysBack);
  return cursor.toISOString().split('T')[0];
}

/**
 * DST-safe whole-day difference between two YYYY-MM-DD calendar strings (later - earlier).
 */
export function getCalendarDaysDifference(laterDateStr: string, earlierDateStr: string): number {
  const [ly, lm, ld] = laterDateStr.split('-').map(Number);
  const [ey, em, ed] = earlierDateStr.split('-').map(Number);
  if (!ly || !lm || !ld || !ey || !em || !ed) return NaN;
  const laterUtc = Date.UTC(ly, lm - 1, ld);
  const earlierUtc = Date.UTC(ey, em - 1, ed);
  return Math.round((laterUtc - earlierUtc) / 86400000);
}

/**
 * Formats a date using the device's actual locale and regional conventions.
 */
export function formatDeviceDate(
  dateInput: Date | number | string,
  options?: Intl.DateTimeFormatOptions
): string {
  const d =
    typeof dateInput === 'string' || typeof dateInput === 'number'
      ? new Date(dateInput)
      : dateInput;
  if (isNaN(d.getTime())) return String(dateInput);
  try {
    return new Intl.DateTimeFormat(undefined, options).format(d);
  } catch {
    return d.toLocaleDateString ? d.toLocaleDateString(undefined, options) : String(d);
  }
}

/**
 * Formats a time using the device's actual locale and 12h/24h clock preference.
 */
export function formatDeviceTime(
  dateInput: Date | number | string,
  options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' }
): string {
  const d =
    typeof dateInput === 'string' || typeof dateInput === 'number'
      ? new Date(dateInput)
      : dateInput;
  if (isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(undefined, options).format(d);
  } catch {
    return d.toLocaleTimeString ? d.toLocaleTimeString(undefined, options) : '';
  }
}

/**
 * Returns YYYY-MM-DD in the specified timezone (defaults to device's current timezone).
 * Uses Intl.DateTimeFormat 'en-CA' for robust standard YYYY-MM-DD output without third-party dependencies.
 */
export function getPatientCalendarDate(
  dateInput: Date | number | string = new Date(),
  timeZone: string | undefined = getDeviceTimeZone()
): string {
  return getDeviceLocalCalendarDate(dateInput, timeZone);
}

/**
 * Generates an exact continuous 30-calendar-day range [today - 29 days, today]
 * evaluated strictly within the patient's local timezone.
 * Uses UTC date calculations to avoid Daylight Saving Time (DST) arithmetic skew.
 */
export function get30DayCalendarRange(
  referenceDate: Date = new Date(),
  timeZone: string | undefined = getDeviceTimeZone()
): { startDate: string; endDate: string; dates: string[] } {
  const dates: string[] = [];
  const todayStr = getPatientCalendarDate(referenceDate, timeZone);

  // Parse YYYY-MM-DD into year, month (0-indexed), and day
  const [year, month, day] = todayStr.split('-').map(Number);
  const baseUtcDate = new Date(Date.UTC(year, month - 1, day));

  for (let i = 29; i >= 0; i--) {
    const cursor = new Date(baseUtcDate);
    cursor.setUTCDate(baseUtcDate.getUTCDate() - i);
    dates.push(cursor.toISOString().split('T')[0]);
  }

  return {
    startDate: dates[0],
    endDate: dates[dates.length - 1],
    dates,
  };
}

/**
 * Parses YYYY-MM-DD or ISO timestamp into a safe Date instance.
 */
export function parseCalendarDate(dateStr: string): Date {
  if (!dateStr) return new Date();
  if (dateStr.length === 10 && dateStr.includes('-')) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date(dateStr);
}
