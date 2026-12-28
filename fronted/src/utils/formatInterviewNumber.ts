export function formatInterviewNumber(
  value: string | number | null | undefined,
): string {
  if (value == null || value === "") return "";

  const text = String(value);
  return /^\d+$/.test(text) ? text.padStart(3, "0") : text;
}
