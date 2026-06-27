import dayjs from "dayjs";
import type { z } from "zod";
import { prisma } from "../../config/prisma.js";
import { ApiError } from "../../lib/errors.js";
import { nextDocumentNumber } from "../../lib/ids.js";
import { getPagination, pageResult } from "../../lib/pagination.js";
import type { accountCreateSchema, accountingPeriodCreateSchema, expenseCreateSchema, expenseUpdateSchema, journalEntryCreateSchema, reconciliationCreateSchema, summaryQuerySchema, transactionQuerySchema } from "./accounting.schemas.js";

function toNumber(value: unknown) {
  return Number(value ?? 0);
}

export async function getFinancialSummary(organizationId: string, query: z.infer<typeof summaryQuerySchema>) {
  const from = query.from ?? dayjs().startOf("month").toDate();
  const to = query.to ?? dayjs().endOf("month").toDate();
  const [transactions, invoices, expenses] = await Promise.all([
    prisma.financialTransaction.findMany({
      where: { organizationId, occurredAt: { gte: from, lte: to } },
      orderBy: { occurredAt: "asc" }
    }),
    prisma.invoice.findMany({ where: { organizationId, issueDate: { gte: from, lte: to } } }),
    prisma.expense.groupBy({
      by: ["category"],
      where: { organizationId, expenseDate: { gte: from, lte: to } },
      _sum: { amount: true }
    })
  ]);

  const revenue = transactions.filter((tx) => tx.type === "REVENUE").reduce((sum, tx) => sum + toNumber(tx.amount), 0);
  const expenseTotal = transactions.filter((tx) => tx.type === "EXPENSE").reduce((sum, tx) => sum + toNumber(tx.amount), 0);
  const invoiced = invoices.reduce((sum, invoice) => sum + toNumber(invoice.total), 0);
  const collected = invoices.reduce((sum, invoice) => sum + toNumber(invoice.paidTotal), 0);

  return {
    period: { from, to },
    revenue,
    expenses: expenseTotal,
    grossProfit: revenue - expenseTotal,
    invoiced,
    collected,
    accountsReceivable: invoiced - collected,
    expenseBreakdown: expenses.map((item) => ({ category: item.category, amount: Number(item._sum.amount ?? 0) }))
  };
}

export async function listTransactions(organizationId: string, query: z.infer<typeof transactionQuerySchema>) {
  const pagination = getPagination(query);
  const where = {
    organizationId,
    type: query.type,
    occurredAt: {
      gte: query.from,
      lte: query.to
    }
  };
  const [items, total] = await Promise.all([
    prisma.financialTransaction.findMany({
      where,
      orderBy: { occurredAt: "desc" },
      skip: pagination.skip,
      take: pagination.take
    }),
    prisma.financialTransaction.count({ where })
  ]);
  return pageResult(items, total, pagination.page, pagination.pageSize);
}

export async function createExpense(organizationId: string, createdById: string, input: z.infer<typeof expenseCreateSchema>) {
  return prisma.$transaction(async (tx) => {
    const expense = await tx.expense.create({
      data: {
        organizationId,
        createdById,
        ...input
      }
    });
    await tx.financialTransaction.create({
      data: {
        organizationId,
        expenseId: expense.id,
        type: "EXPENSE",
        amount: input.amount,
        taxAmount: input.taxAmount,
        occurredAt: input.expenseDate,
        description: input.description,
        reference: input.vendor
      }
    });
    return expense;
  });
}

export async function listExpenses(organizationId: string) {
  return prisma.expense.findMany({
    where: { organizationId },
    orderBy: { expenseDate: "desc" },
    take: 100
  });
}

export async function updateExpense(organizationId: string, id: string, input: z.infer<typeof expenseUpdateSchema>) {
  const expense = await prisma.expense.findFirst({ where: { id, organizationId } });
  if (!expense) throw new ApiError(404, "Expense not found");
  return prisma.$transaction(async (tx) => {
    const updated = await tx.expense.update({ where: { id }, data: input });
    await tx.financialTransaction.updateMany({
      where: { organizationId, expenseId: id },
      data: {
        amount: input.amount,
        taxAmount: input.taxAmount,
        occurredAt: input.expenseDate,
        description: input.description,
        reference: input.vendor
      }
    });
    return updated;
  });
}

export async function deleteExpense(organizationId: string, id: string) {
  const expense = await prisma.expense.findFirst({ where: { id, organizationId } });
  if (!expense) throw new ApiError(404, "Expense not found");
  await prisma.$transaction([
    prisma.financialTransaction.deleteMany({ where: { organizationId, expenseId: id } }),
    prisma.expense.delete({ where: { id } })
  ]);
  return { deleted: true };
}

export async function listAccounts(organizationId: string) {
  return prisma.account.findMany({ where: { organizationId }, orderBy: { code: "asc" } });
}

export async function createAccount(organizationId: string, input: z.infer<typeof accountCreateSchema>) {
  if (input.parentId) {
    const parent = await prisma.account.findFirst({ where: { id: input.parentId, organizationId } });
    if (!parent) throw new ApiError(400, "Parent account does not belong to this organization");
  }
  return prisma.account.create({ data: { organizationId, ...input } });
}

export async function createJournalEntry(organizationId: string, input: z.infer<typeof journalEntryCreateSchema>) {
  const debit = input.lines.reduce((sum, line) => sum + line.debit, 0);
  const credit = input.lines.reduce((sum, line) => sum + line.credit, 0);
  if (Math.abs(debit - credit) > 0.001) throw new ApiError(400, "Journal entry must balance");

  const accountIds = [...new Set(input.lines.map((line) => line.accountId))];
  const accountCount = await prisma.account.count({ where: { organizationId, id: { in: accountIds } } });
  if (accountCount !== accountIds.length) throw new ApiError(400, "One or more accounts do not belong to this organization");
  const closedPeriod = await prisma.accountingPeriod.findFirst({
    where: { organizationId, status: "COMPLETED", startsAt: { lte: input.entryDate }, endsAt: { gte: input.entryDate } }
  });
  if (closedPeriod) throw new ApiError(409, `Accounting period ${closedPeriod.name} is closed`);

  return prisma.journalEntry.create({
    data: {
      organizationId,
      entryNumber: nextDocumentNumber("JE"),
      entryDate: input.entryDate,
      memo: input.memo,
      status: input.status,
      postedAt: input.status === "POSTED" ? new Date() : undefined,
      lines: { create: input.lines }
    },
    include: { lines: { include: { account: true } } }
  });
}

export async function getTrialBalance(organizationId: string) {
  const accounts = await prisma.account.findMany({
    where: { organizationId },
    include: { journalLines: { include: { journalEntry: true } } },
    orderBy: { code: "asc" }
  });

  const rows = accounts.map((account) => {
    const lines = account.journalLines.filter((line) => line.journalEntry.status === "POSTED");
    const debit = lines.reduce((sum, line) => sum + toNumber(line.debit), 0);
    const credit = lines.reduce((sum, line) => sum + toNumber(line.credit), 0);
    return { accountId: account.id, code: account.code, name: account.name, type: account.type, debit, credit, balance: debit - credit };
  });

  return {
    rows,
    totalDebit: rows.reduce((sum, row) => sum + row.debit, 0),
    totalCredit: rows.reduce((sum, row) => sum + row.credit, 0)
  };
}

export async function getFinancialStatements(organizationId: string) {
  const [trialBalance, transactions] = await Promise.all([
    getTrialBalance(organizationId),
    prisma.financialTransaction.findMany({ where: { organizationId }, orderBy: { occurredAt: "asc" } })
  ]);
  const byType = (type: "ASSET" | "LIABILITY" | "EQUITY" | "REVENUE" | "EXPENSE") => trialBalance.rows.filter((row) => row.type === type);
  const debitBalance = (rows: typeof trialBalance.rows) => rows.reduce((total, row) => total + row.debit - row.credit, 0);
  const creditBalance = (rows: typeof trialBalance.rows) => rows.reduce((total, row) => total + row.credit - row.debit, 0);
  const revenue = creditBalance(byType("REVENUE"));
  const expenses = debitBalance(byType("EXPENSE"));
  const netIncome = revenue - expenses;
  const assets = debitBalance(byType("ASSET"));
  const liabilities = creditBalance(byType("LIABILITY"));
  const equity = creditBalance(byType("EQUITY"));
  const operatingCashFlow = transactions.reduce((total, transaction) => {
    if (transaction.type === "REVENUE") return total + toNumber(transaction.amount);
    if (transaction.type === "EXPENSE") return total - toNumber(transaction.amount);
    return total;
  }, 0);
  return {
    generatedAt: new Date(),
    profitAndLoss: { revenue, expenses, netIncome },
    balanceSheet: { assets, liabilities, equity, currentEarnings: netIncome, balanced: Math.abs(assets - liabilities - equity - netIncome) < 0.01 },
    cashFlow: { operating: operatingCashFlow, investing: 0, financing: 0, netChange: operatingCashFlow },
    trialBalance
  };
}

export async function listReconciliations(organizationId: string) {
  return prisma.reconciliation.findMany({ where: { organizationId }, include: { account: true }, orderBy: { statementDate: "desc" }, take: 100 });
}

export async function createReconciliation(organizationId: string, input: z.infer<typeof reconciliationCreateSchema>) {
  const account = await prisma.account.findFirst({
    where: { id: input.accountId, organizationId },
    include: { journalLines: { include: { journalEntry: true } } }
  });
  if (!account) throw new ApiError(404, "Account not found");
  const systemBalance = account.journalLines
    .filter((line) => line.journalEntry.status === "POSTED" && line.journalEntry.entryDate <= input.statementDate)
    .reduce((total, line) => total + toNumber(line.debit) - toNumber(line.credit), 0);
  const difference = input.statementBalance - systemBalance;
  return prisma.reconciliation.create({
    data: {
      organizationId,
      accountId: account.id,
      statementDate: input.statementDate,
      statementBalance: input.statementBalance,
      systemBalance,
      difference,
      status: Math.abs(difference) < 0.01 ? "RECONCILED" : "EXCEPTION",
      notes: input.notes
    },
    include: { account: true }
  });
}

export async function listAccountingPeriods(organizationId: string) {
  return prisma.accountingPeriod.findMany({ where: { organizationId }, orderBy: { startsAt: "desc" } });
}

export async function createAccountingPeriod(organizationId: string, input: z.infer<typeof accountingPeriodCreateSchema>) {
  const overlap = await prisma.accountingPeriod.findFirst({
    where: { organizationId, startsAt: { lte: input.endsAt }, endsAt: { gte: input.startsAt } }
  });
  if (overlap) throw new ApiError(409, `Accounting period overlaps ${overlap.name}`);
  return prisma.accountingPeriod.create({ data: { organizationId, ...input } });
}

export async function closeAccountingPeriod(organizationId: string, id: string) {
  const period = await prisma.accountingPeriod.findFirst({ where: { id, organizationId } });
  if (!period) throw new ApiError(404, "Accounting period not found");
  if (period.status === "COMPLETED") return period;
  const draftCount = await prisma.journalEntry.count({
    where: { organizationId, status: "DRAFT", entryDate: { gte: period.startsAt, lte: period.endsAt } }
  });
  if (draftCount) throw new ApiError(409, `Cannot close period with ${draftCount} draft journal entries`);
  return prisma.accountingPeriod.update({ where: { id }, data: { status: "COMPLETED", closedAt: new Date() } });
}
