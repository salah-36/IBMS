export type JsonFormValue = string | number | boolean | null | undefined;

export function formToJson(form: HTMLFormElement) {
  const data: Record<string, JsonFormValue> = {};
  for (const [key, value] of new FormData(form).entries()) {
    if (value instanceof File) continue;
    const normalized = value.trim();
    data[key] = normalized === "" ? undefined : normalized;
  }
  return data;
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}
