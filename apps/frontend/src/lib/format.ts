import { format } from "date-fns";

export function formatDateTime(value: string) {
  return format(new Date(value), "EEE, MMM d 'at' h:mm a");
}

export function formatDate(value: string) {
  return format(new Date(value), "EEE, MMM d");
}

export function formatTime(value: string) {
  return format(new Date(value), "h:mm a");
}
