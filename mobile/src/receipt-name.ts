const nameField = /^(?:nome\s+(?:do\s+)?recebedor|nome\s+de\s+quem\s+recebeu|recebedor)(?:\s*[:\-–]\s*|\s*$)/iu;
const looksLikeName = /^[\p{L}\p{M}][\p{L}\p{M}'’\- ]{2,99}$/u;
const otherField = /\b(?:assinatura|documento|recebedor|cpf|cnpj|data|mercadoria|entrega)\b/i;

export function receiverSuggestion(text: string): string | null {
  const lines = text.split(/\r?\n/).map(line => line.trim());
  for (const [index, line] of lines.entries()) {
    if (!nameField.test(line)) continue;
    const candidate = (line.replace(nameField, "") || lines[index + 1] || "").replace(/\s+/g, " ").trim();
    if (looksLikeName.test(candidate) && /\s/.test(candidate) && !otherField.test(candidate)) return candidate;
  }
  return null;
}

export function receiptSuggestions(text: string) {
  const key = /(?<!\d)(?:\d[ .-]*){43}\d(?![ .-]*\d)/u.exec(text)?.[0];
  const number = /\b(?:n(?:ú|u)mero\s+(?:da\s+)?)?nf-?e?\s*[:#º°-]?\s*(?:n[º°.]\s*)?(\d{1,9})(?!\d)/iu.exec(text)?.[1];
  return { receiver: receiverSuggestion(text), document: key?.replace(/\D/g, "") ?? number ?? null };
}
