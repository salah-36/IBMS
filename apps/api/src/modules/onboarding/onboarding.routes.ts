import { Router } from "express";
import { prisma } from "../../config/prisma.js";
import { asyncHandler, ok } from "../../lib/http.js";
import { requireAuth, requirePermission } from "../../middleware/auth.js";

export const onboardingRouter = Router();

onboardingRouter.use(requireAuth, requirePermission("admin:*"));

onboardingRouter.get("/", asyncHandler(async (req, res) => {
  const organizationId = req.user!.organizationId;
  const [organization, products, customers, employees, legalAcceptances] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId } }),
    prisma.product.count({ where: { organizationId } }),
    prisma.customer.count({ where: { organizationId } }),
    prisma.employee.count({ where: { organizationId } }),
    prisma.legalAcceptance.count({ where: { organizationId } })
  ]);
  const steps = [
    { key: "workspace", title: "Confirm workspace settings", completed: Boolean(organization.name && organization.currency && organization.timezone), actionUrl: "/preferences" },
    { key: "product", title: "Add your first product or service", completed: products > 0, actionUrl: "/inventory" },
    { key: "customer", title: "Add your first customer", completed: customers > 0, actionUrl: "/crm" },
    { key: "employee", title: "Invite or add a team member", completed: employees > 0, actionUrl: "/employees" },
    { key: "legal", title: "Record required legal acceptance", completed: legalAcceptances >= 2, actionUrl: "/legal/terms" }
  ];
  ok(res, {
    completedAt: organization.onboardingCompletedAt,
    completedSteps: steps.filter((step) => step.completed).length,
    totalSteps: steps.length,
    steps
  });
}));

onboardingRouter.post("/complete", asyncHandler(async (req, res) => {
  const organization = await prisma.organization.update({
    where: { id: req.user!.organizationId },
    data: { onboardingCompletedAt: new Date() }
  });
  ok(res, { completedAt: organization.onboardingCompletedAt });
}));
