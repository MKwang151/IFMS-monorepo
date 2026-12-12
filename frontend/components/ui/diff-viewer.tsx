"use client";

import React from "react";

interface DiffViewerProps {
  oldValues: Record<string, unknown> | null | undefined;
  newValues: Record<string, unknown> | null | undefined;
  fieldLabels?: Record<string, string>;
  emptyMessage?: string;
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Không có";
  if (typeof value === "boolean") return value ? "Có" : "Không";
  if (typeof value === "number") return value.toLocaleString("vi-VN");
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

function humanizeToken(value: string): string {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/^\w/, (char) => char.toUpperCase());
}

export function DiffViewer({
  oldValues,
  newValues,
  fieldLabels = {},
  emptyMessage = "Không có dữ liệu thay đổi.",
}: DiffViewerProps) {
  const fields = Array.from(
    new Set([...Object.keys(oldValues ?? {}), ...Object.keys(newValues ?? {})])
  );
  const changed = fields.filter((field) => JSON.stringify(oldValues?.[field]) !== JSON.stringify(newValues?.[field]));

  if (changed.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
        {fields.length ? "Giá trị trước và sau giống nhau." : emptyMessage}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200">
      <table className="w-full table-fixed">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50/80">
            <th scope="col" className="px-2 py-3 text-left text-xs font-semibold text-slate-700 sm:px-4">Trường dữ liệu</th>
            <th scope="col" className="px-2 py-3 text-left text-xs font-semibold text-slate-700 sm:px-4">Giá trị trước</th>
            <th scope="col" className="px-2 py-3 text-left text-xs font-semibold text-slate-700 sm:px-4">Giá trị sau</th>
          </tr>
        </thead>
        <tbody>
          {changed.map((field) => (
            <tr key={field} className="border-b border-slate-100 last:border-b-0">
              <th scope="row" className="px-2 py-3 text-left text-sm font-medium text-slate-900 [overflow-wrap:anywhere] sm:px-4">
                {fieldLabels[field] ?? humanizeToken(field)}
              </th>
              <td className="px-2 py-3 text-sm align-top sm:px-4">
                <span className="inline-block max-w-full rounded-lg bg-rose-50 px-2 py-1 text-rose-800 [overflow-wrap:anywhere]">
                  {formatValue(oldValues?.[field])}
                </span>
              </td>
              <td className="px-2 py-3 text-sm align-top sm:px-4">
                <span className="inline-block max-w-full rounded-lg bg-emerald-50 px-2 py-1 font-medium text-emerald-800 [overflow-wrap:anywhere]">
                  {formatValue(newValues?.[field])}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
