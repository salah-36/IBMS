import { Navigate } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "../state/auth";

export function PermissionRoute({ permission, children }: { permission: string; children: ReactNode }) {
  const { hasPermission } = useAuth();
  return hasPermission(permission) ? children : <Navigate to="/dashboard" replace />;
}
