import { prisma } from "../config/prisma.js";

type IntegrityCheck = {
  name: string;
  count: number;
  severity: "critical" | "warning";
  description: string;
};

async function count(sql: string) {
  const rows = await prisma.$queryRawUnsafe<Array<{ count: number }>>(sql);
  return Number(rows[0]?.count ?? 0);
}

export async function inspectDatabaseIntegrity() {
  const checks: IntegrityCheck[] = [
    {
      name: "role_assignment_tenant_mismatch",
      count: await count(`SELECT COUNT(*)::int AS "count" FROM "RoleAssignment" ra JOIN "User" u ON u.id = ra."userId" JOIN "Role" r ON r.id = ra."roleId" WHERE u."organizationId" <> r."organizationId"`),
      severity: "critical",
      description: "Role assignments must never cross organization boundaries."
    },
    {
      name: "inventory_balance_tenant_mismatch",
      count: await count(`SELECT COUNT(*)::int AS "count" FROM "InventoryBalance" b JOIN "Product" p ON p.id = b."productId" JOIN "Warehouse" w ON w.id = b."warehouseId" WHERE b."organizationId" <> p."organizationId" OR b."organizationId" <> w."organizationId"`),
      severity: "critical",
      description: "Inventory balances must belong to the same organization as their product and warehouse."
    },
    {
      name: "journal_line_tenant_mismatch",
      count: await count(`SELECT COUNT(*)::int AS "count" FROM "JournalLine" l JOIN "JournalEntry" e ON e.id = l."journalEntryId" JOIN "Account" a ON a.id = l."accountId" WHERE e."organizationId" <> a."organizationId"`),
      severity: "critical",
      description: "Journal lines must use accounts from their journal entry organization."
    },
    {
      name: "unbalanced_posted_journals",
      count: await count(`SELECT COUNT(*)::int AS "count" FROM (SELECT e.id FROM "JournalEntry" e JOIN "JournalLine" l ON l."journalEntryId" = e.id WHERE e.status = 'POSTED' GROUP BY e.id HAVING SUM(l.debit) <> SUM(l.credit)) invalid`),
      severity: "critical",
      description: "Posted journal entries must balance."
    },
    {
      name: "negative_inventory_balances",
      count: await count(`SELECT COUNT(*)::int AS "count" FROM "InventoryBalance" WHERE quantity < 0`),
      severity: "warning",
      description: "Negative inventory requires operational review."
    },
    {
      name: "expired_active_sessions",
      count: await count(`SELECT COUNT(*)::int AS "count" FROM "Session" WHERE "revokedAt" IS NULL AND "expiresAt" < CURRENT_TIMESTAMP`),
      severity: "warning",
      description: "Expired sessions should be revoked by scheduled maintenance."
    }
  ];

  return {
    status: checks.some((check) => check.severity === "critical" && check.count > 0) ? "failed" as const : "ok" as const,
    checkedAt: new Date().toISOString(),
    checks,
    summary: {
      criticalIssues: checks.filter((check) => check.severity === "critical").reduce((total, check) => total + check.count, 0),
      warnings: checks.filter((check) => check.severity === "warning").reduce((total, check) => total + check.count, 0)
    }
  };
}
