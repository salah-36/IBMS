import type { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { ApiError } from "../../lib/errors.js";
import { getPagination, pageResult } from "../../lib/pagination.js";
import type { activityCreateSchema, customerCreateSchema, customerQuerySchema, customerUpdateSchema, leadCreateSchema, leadQuerySchema, leadUpdateSchema, taskCreateSchema, taskUpdateSchema } from "./crm.schemas.js";

export async function listCustomers(organizationId: string, query: z.infer<typeof customerQuerySchema>) {
  const pagination = getPagination(query);
  const where = {
    organizationId,
    status: query.status,
    OR: pagination.search
      ? [
          { companyName: { contains: pagination.search, mode: "insensitive" as const } },
          { firstName: { contains: pagination.search, mode: "insensitive" as const } },
          { lastName: { contains: pagination.search, mode: "insensitive" as const } },
          { email: { contains: pagination.search, mode: "insensitive" as const } }
        ]
      : undefined
  };

  const [items, total] = await Promise.all([
    prisma.customer.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: pagination.skip,
      take: pagination.take
    }),
    prisma.customer.count({ where })
  ]);

  return pageResult(items, total, pagination.page, pagination.pageSize);
}

export async function getCustomer(organizationId: string, id: string) {
  const customer = await prisma.customer.findFirst({
    where: { id, organizationId },
    include: {
      leads: { orderBy: { updatedAt: "desc" } },
      activities: { orderBy: { createdAt: "desc" } },
      tasks: { orderBy: [{ status: "asc" }, { dueAt: "asc" }] },
      orders: { orderBy: { createdAt: "desc" }, take: 10 },
      invoices: { orderBy: { createdAt: "desc" }, take: 10 }
    }
  });
  if (!customer) throw new ApiError(404, "Customer not found");
  return customer;
}

export async function listTasks(organizationId: string) {
  return prisma.customerTask.findMany({
    where: { organizationId },
    include: {
      customer: { select: { id: true, firstName: true, lastName: true, companyName: true, email: true } },
      owner: { select: { id: true, name: true, email: true } }
    },
    orderBy: [{ status: "asc" }, { dueAt: "asc" }, { createdAt: "desc" }],
    take: 100
  });
}

export async function createTask(organizationId: string, ownerId: string, input: z.infer<typeof taskCreateSchema>) {
  if (input.customerId) {
    await getCustomer(organizationId, input.customerId);
  }

  return prisma.customerTask.create({
    data: {
      organizationId,
      ownerId,
      customerId: input.customerId,
      title: input.title,
      type: input.type,
      dueAt: input.dueAt
    },
    include: {
      customer: { select: { id: true, firstName: true, lastName: true, companyName: true, email: true } },
      owner: { select: { id: true, name: true, email: true } }
    }
  });
}

export async function updateTask(organizationId: string, taskId: string, input: z.infer<typeof taskUpdateSchema>) {
  const task = await prisma.customerTask.findFirst({ where: { id: taskId, organizationId } });
  if (!task) throw new ApiError(404, "CRM task not found");
  if (input.customerId) {
    await getCustomer(organizationId, input.customerId);
  }

  const data: Prisma.CustomerTaskUncheckedUpdateInput = {
    customerId: input.customerId,
    title: input.title,
    type: input.type,
    dueAt: input.dueAt,
    status: input.status
  };

  return prisma.customerTask.update({
    where: { id: task.id },
    data,
    include: {
      customer: { select: { id: true, firstName: true, lastName: true, companyName: true, email: true } },
      owner: { select: { id: true, name: true, email: true } }
    }
  });
}

export async function createCustomer(organizationId: string, input: z.infer<typeof customerCreateSchema>) {
  return prisma.customer.create({
    data: {
      organizationId,
      ...input
    }
  });
}

export async function updateCustomer(organizationId: string, id: string, input: z.infer<typeof customerUpdateSchema>) {
  await getCustomer(organizationId, id);
  return prisma.customer.update({
    where: { id },
    data: input
  });
}

export async function deleteCustomer(organizationId: string, id: string) {
  const customer = await prisma.customer.findFirst({
    where: { id, organizationId },
    include: {
      _count: { select: { orders: true, invoices: true, payments: true, leads: true, activities: true } }
    }
  });
  if (!customer) throw new ApiError(404, "Customer not found");

  const hasBusinessHistory = customer._count.orders + customer._count.invoices + customer._count.payments > 0;
  if (hasBusinessHistory) {
    const archived = await prisma.customer.update({ where: { id }, data: { status: "INACTIVE" } });
    return { deleted: false, archived: true, customer: archived };
  }

  await prisma.customer.delete({ where: { id } });
  return { deleted: true, archived: false };
}

export async function addActivity(organizationId: string, customerId: string, ownerId: string, input: z.infer<typeof activityCreateSchema>) {
  await getCustomer(organizationId, customerId);
  return prisma.customerActivity.create({
    data: {
      organizationId,
      customerId,
      ownerId,
      ...input
    }
  });
}

export async function listLeads(organizationId: string, query: z.infer<typeof leadQuerySchema>) {
  const pagination = getPagination(query);
  const where = {
    organizationId,
    status: query.status,
    OR: pagination.search
      ? [
          { title: { contains: pagination.search, mode: "insensitive" as const } },
          { notes: { contains: pagination.search, mode: "insensitive" as const } }
        ]
      : undefined
  };
  const [items, total] = await Promise.all([
    prisma.lead.findMany({
      where,
      include: { customer: true, owner: { select: { id: true, name: true, email: true } } },
      orderBy: { updatedAt: "desc" },
      skip: pagination.skip,
      take: pagination.take
    }),
    prisma.lead.count({ where })
  ]);
  return pageResult(items, total, pagination.page, pagination.pageSize);
}

export async function createLead(organizationId: string, ownerId: string, input: z.infer<typeof leadCreateSchema>) {
  return prisma.lead.create({
    data: {
      organizationId,
      ownerId: input.ownerId ?? ownerId,
      customerId: input.customerId,
      title: input.title,
      value: input.value,
      status: input.status,
      probability: input.probability,
      nextFollowUpAt: input.nextFollowUpAt,
      notes: input.notes
    }
  });
}

export async function updateLead(organizationId: string, id: string, input: z.infer<typeof leadUpdateSchema>) {
  const lead = await prisma.lead.findFirst({ where: { id, organizationId } });
  if (!lead) throw new ApiError(404, "Lead not found");
  return prisma.lead.update({
    where: { id },
    data: input
  });
}

export async function deleteLead(organizationId: string, id: string) {
  const lead = await prisma.lead.findFirst({ where: { id, organizationId } });
  if (!lead) throw new ApiError(404, "Lead not found");
  await prisma.lead.delete({ where: { id } });
  return { deleted: true };
}
