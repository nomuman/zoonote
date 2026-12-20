export function shareVisibility(value: unknown) {
  return value === "unlisted" || value === "public" ? value : null;
}
