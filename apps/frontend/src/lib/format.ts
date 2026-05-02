function getFormatter(
  timeZone: string | undefined,
  options: Intl.DateTimeFormatOptions,
) {
  return new Intl.DateTimeFormat("en-US", {
    ...options,
    ...(timeZone ? { timeZone } : {}),
  });
}

function getDatePart(date: Date, timeZone: string | undefined, type: Intl.DateTimeFormatPartTypes) {
  return Number(
    getFormatter(timeZone, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .find((part) => part.type === type)?.value ?? "0",
  );
}

function getDateParts(date: Date, timeZone: string | undefined) {
  return {
    year: getDatePart(date, timeZone, "year"),
    month: getDatePart(date, timeZone, "month"),
    day: getDatePart(date, timeZone, "day"),
    hour: getDatePart(date, timeZone, "hour"),
    minute: getDatePart(date, timeZone, "minute"),
    second: getDatePart(date, timeZone, "second"),
  };
}

function getTimeZoneOffsetMs(date: Date, timeZone: string) {
  const parts = getDateParts(date, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return asUtc - date.getTime();
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

export function formatDateTime(value: string, timeZone?: string) {
  return getFormatter(timeZone, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

export function formatDate(value: string, timeZone?: string) {
  return getFormatter(timeZone, {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

export function formatTime(value: string, timeZone?: string) {
  return getFormatter(timeZone, {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

export function getDateKey(value: string | Date, timeZone?: string) {
  const parts = getDateParts(typeof value === "string" ? new Date(value) : value, timeZone);
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

export function getRelativeDayLabel(value: string, timeZone?: string) {
  const todayKey = getDateKey(new Date(), timeZone);
  const tomorrow = new Date();
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const tomorrowKey = getDateKey(tomorrow, timeZone);
  const valueKey = getDateKey(value, timeZone);

  if (valueKey === todayKey) {
    return `Today, ${formatDate(value, timeZone)}`;
  }

  if (valueKey === tomorrowKey) {
    return `Tomorrow, ${formatDate(value, timeZone)}`;
  }

  return formatDate(value, timeZone);
}

export function toDateTimeLocalValue(value: string | Date, timeZone: string) {
  const parts = getDateParts(typeof value === "string" ? new Date(value) : value, timeZone);
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`;
}

export function fromDateTimeLocalValue(value: string, timeZone: string) {
  const [datePart, timePart] = value.split("T");

  if (!datePart || !timePart) {
    return new Date(value).toISOString();
  }

  const [year, month, day] = datePart.split("-").map(Number);
  const [hour, minute] = timePart.split(":").map(Number);

  if ([year, month, day, hour, minute].some((part) => Number.isNaN(part))) {
    return new Date(value).toISOString();
  }

  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    hour === undefined ||
    minute === undefined
  ) {
    return new Date(value).toISOString();
  }

  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let date = new Date(utcGuess);
  let offset = getTimeZoneOffsetMs(date, timeZone);
  date = new Date(utcGuess - offset);
  const adjustedOffset = getTimeZoneOffsetMs(date, timeZone);

  if (adjustedOffset !== offset) {
    date = new Date(utcGuess - adjustedOffset);
  }

  return date.toISOString();
}
