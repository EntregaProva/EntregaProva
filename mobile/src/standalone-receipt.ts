export type StandaloneFields = {
  receiver: string;
  capturedAt: string;
  document: string;
  recipient: string;
};

export function documentFields(value: string) {
  const document = value.trim();
  const digits = document.replace(/[\s.-]/g, "");
  return /^\d{44}$/.test(digits) ? { chaveNFe: digits } : { identificacaoDocumento: document };
}

export function captureDateLabel(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function captureDate(value: string, original: string) {
  if (value === captureDateLabel(new Date(original))) return original;
  const match = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [, day, month, year, hour, minute] = match;
  const local = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute));
  return captureDateLabel(local) === value ? local.toISOString() : null;
}

export function standaloneAttempt(previous: (StandaloneFields & { key: string }) | null, fields: StandaloneFields, createKey: () => string) {
  return previous && previous.receiver === fields.receiver && previous.capturedAt === fields.capturedAt &&
    previous.document === fields.document && previous.recipient === fields.recipient
    ? previous : { ...fields, key: createKey() };
}
