import type { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { ApiError } from "../../lib/errors.js";
import { getPagination, pageResult } from "../../lib/pagination.js";
import type { attendanceCreateSchema, employeeCreateSchema, employeeQuerySchema, employeeUpdateSchema, payrollRunCreateSchema, performanceReviewCreateSchema } from "./employees.schemas.js";

function toNumber(value: unknown) {
  return Number(value ?? 0);
}

export async function listEmployees(organizationId: string, query: z.infer<typeof employeeQuerySchema>) {
  const pagination = getPagination(query);
  const where = {
    organizationId,
    department: query.department,
    status: query.status,
    OR: pagination.search
      ? [
          { firstName: { contains: pagination.search, mode: "insensitive" as const } },
          { lastName: { contains: pagination.search, mode: "insensitive" as const } },
          { email: { contains: pagination.search, mode: "insensitive" as const } },
          { title: { contains: pagination.search, mode: "insensitive" as const } }
        ]
      : undefined
  };

  const [items, total] = await Promise.all([
    prisma.employee.findMany({
      where,
      include: {
        manager: { select: { id: true, firstName: true, lastName: true } },
        performanceReviews: { orderBy: { createdAt: "desc" }, take: 1 }
      },
      orderBy: [{ department: "asc" }, { lastName: "asc" }],
      skip: pagination.skip,
      take: pagination.take
    }),
    prisma.employee.count({ where })
  ]);
  return pageResult(items, total, pagination.page, pagination.pageSize);
}

export async function createEmployee(organizationId: string, input: z.infer<typeof employeeCreateSchema>) {
  if (input.userId) {
    const user = await prisma.user.findFirst({ where: { id: input.userId, organizationId } });
    if (!user) throw new ApiError(400, "User does not belong to this organization");
  }
  if (input.managerId) {
    const manager = await prisma.employee.findFirst({ where: { id: input.managerId, organizationId } });
    if (!manager) throw new ApiError(400, "Manager does not belong to this organization");
  }

  return prisma.employee.create({ data: { organizationId, ...input } });
}

export async function updateEmployee(organizationId: string, id: string, input: z.infer<typeof employeeUpdateSchema>) {
  const employee = await prisma.employee.findFirst({ where: { id, organizationId } });
  if (!employee) throw new ApiError(404, "Employee not found");
  return prisma.employee.update({ where: { id }, data: input });
}

export async function deleteEmployee(organizationId: string, id: string) {
  const employee = await prisma.employee.findFirst({
    where: { id, organizationId },
    include: {
      _count: { select: { attendanceRecords: true, payrollLines: true, performanceReviews: true, directReports: true } }
    }
  });
  if (!employee) throw new ApiError(404, "Employee not found");
  if (employee._count.directReports) {
    throw new ApiError(409, "Employee manages direct reports and cannot be deleted");
  }
  const hasHistory = employee._count.attendanceRecords + employee._count.payrollLines + employee._count.performanceReviews > 0;
  if (hasHistory) {
    const terminated = await prisma.employee.update({ where: { id }, data: { status: "TERMINATED" } });
    return { deleted: false, archived: true, employee: terminated };
  }
  await prisma.employee.delete({ where: { id } });
  return { deleted: true, archived: false };
}

export async function listRoles(organizationId: string) {
  return prisma.role.findMany({
    where: { organizationId },
    orderBy: { name: "asc" },
    include: { _count: { select: { assignments: true } } }
  });
}

export async function recordAttendance(organizationId: string, input: z.infer<typeof attendanceCreateSchema>) {
  const employee = await prisma.employee.findFirst({ where: { id: input.employeeId, organizationId } });
  if (!employee) throw new ApiError(404, "Employee not found");
  return prisma.attendance.upsert({
    where: { employeeId_date: { employeeId: input.employeeId, date: input.date } },
    update: {
      status: input.status,
      checkIn: input.checkIn,
      checkOut: input.checkOut,
      notes: input.notes
    },
    create: {
      organizationId,
      ...input
    }
  });
}

export async function createPerformanceReview(organizationId: string, reviewerId: string, input: z.infer<typeof performanceReviewCreateSchema>) {
  const employee = await prisma.employee.findFirst({ where: { id: input.employeeId, organizationId } });
  if (!employee) throw new ApiError(404, "Employee not found");
  return prisma.performanceReview.create({
    data: {
      organizationId,
      reviewerId,
      ...input,
      goals: input.goals as Prisma.InputJsonValue | undefined
    }
  });
}

export async function createPayrollRun(organizationId: string, input: z.infer<typeof payrollRunCreateSchema>) {
  const employees = await prisma.employee.findMany({ where: { organizationId, status: "ACTIVE" } });
  if (!employees.length) throw new ApiError(400, "Payroll cannot run because there are no active employees");
  const existing = await prisma.payrollRun.findFirst({
    where: { organizationId, periodStart: input.periodStart, periodEnd: input.periodEnd, status: { not: "FAILED" } }
  });
  if (existing) throw new ApiError(409, "Payroll has already been run for this period");
  const lines = employees.map((employee) => {
    const grossPay = toNumber(employee.salary);
    const deductions = Math.round(grossPay * input.deductionRate * 100) / 100;
    return {
      employeeId: employee.id,
      grossPay,
      deductions,
      netPay: grossPay - deductions
    };
  });
  const totalGross = lines.reduce((sum, line) => sum + line.grossPay, 0);
  const totalNet = lines.reduce((sum, line) => sum + line.netPay, 0);

  return prisma.payrollRun.create({
    data: {
      organizationId,
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      status: "COMPLETED",
      totalGross,
      totalNet,
      lines: { create: lines }
    },
    include: { lines: { include: { employee: true } } }
  });
}

export async function listPayrollRuns(organizationId: string) {
  return prisma.payrollRun.findMany({
    where: { organizationId },
    include: { lines: { include: { employee: { select: { id: true, firstName: true, lastName: true, employeeNumber: true } } } } },
    orderBy: { createdAt: "desc" },
    take: 24
  });
}

export async function listAttendance(organizationId: string) {
  return prisma.attendance.findMany({
    where: { organizationId },
    include: { employee: { select: { id: true, firstName: true, lastName: true, employeeNumber: true } } },
    orderBy: { date: "desc" },
    take: 100
  });
}

export async function listPerformanceReviews(organizationId: string) {
  return prisma.performanceReview.findMany({
    where: { organizationId },
    include: { employee: { select: { id: true, firstName: true, lastName: true, employeeNumber: true } } },
    orderBy: { createdAt: "desc" },
    take: 100
  });
}
