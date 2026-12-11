import { api } from "@/lib/api-client";
import type { AdminUserListItem, DepartmentListItem, PaginatedResponse, Permission, RoleName } from "@/types";

async function readOptions<T>(path: string, filters: Record<string, string> = {}): Promise<T[]> {
  const options: T[] = [];
  for (let page = 1; ; page++) {
    const query = new URLSearchParams({ ...filters, page: String(page), limit: "100" });
    const { data } = await api.get<PaginatedResponse<T> | T[]>(`${path}?${query}`);
    if (Array.isArray(data)) return data;
    options.push(...data.items);
    if (page >= (data.totalPages ?? 1) || !data.items.length) return options;
  }
}

export const departmentOptions = () => readOptions<DepartmentListItem>("/api/v1/admin/departments");
export const managerOptions = () => readOptions<AdminUserListItem>("/api/v1/admin/users", { role: "MANAGER" });

export interface AdminRole {
  id: number;
  name: RoleName;
  permissions: Permission[];
}

export async function listAdminRoles(): Promise<AdminRole[]> {
  return (await api.get<AdminRole[]>("/api/v1/admin/roles")).data;
}

export async function resolveRoleId(name: RoleName): Promise<number> {
  const role = (await listAdminRoles()).find(item => item.name === name);
  if (!role) throw new Error("Vai trò đã chọn không còn trong hệ thống.");
  return role.id;
}
