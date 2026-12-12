export function listDetailHref(detailPath: string, listPath: string, query: string) {
  if (!query) return detailPath;
  return `${detailPath}?${new URLSearchParams({ returnTo: `${listPath}?${query}` })}`;
}

export function safeListReturnTo(value: string | null, root: string) {
  if (!value || /[\\\r\n]/.test(value)) return root;
  return value.startsWith(`${root}?`) ? value : root;
}
