let sequence = 1000;

export function nextDocumentNumber(prefix: string) {
  sequence += 1;
  const timestamp = Date.now().toString().slice(-6);
  return `${prefix}-${timestamp}-${sequence}`;
}
