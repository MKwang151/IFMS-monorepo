export function listDetailHref(detailPath: string, listPath: string, query: string, anchor?: string) {
  if (!query && !anchor) return detailPath;
  const listUrl = `${listPath}${query ? `?${query}` : ""}${anchor ? `#${anchor}` : ""}`;
  return `${detailPath}?${new URLSearchParams({ returnTo: listUrl })}`;
}

export function safeListReturnTo(value: string | null, root: string) {
  if (!value || /[\\\r\n]/.test(value)) return root;
  const suffix = value.startsWith(root) ? value.slice(root.length) : "";
  return suffix.startsWith("?") || /^#[a-z][a-z0-9-]*$/.test(suffix) ? value : root;
}
