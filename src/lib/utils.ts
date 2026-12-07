import { clsx, type ClassValue } from "clsx";

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

export function formatDate(value: string | null | undefined, tag = "fr-FR") {
  if (!value) return "-";
  return new Intl.DateTimeFormat(tag).format(new Date(value));
}

export function formatMoney(value: number | null | undefined, tag = "fr-FR") {
  if (value === null || value === undefined) return "-";
  return new Intl.NumberFormat(tag, { style: "currency", currency: "EUR" }).format(value);
}
