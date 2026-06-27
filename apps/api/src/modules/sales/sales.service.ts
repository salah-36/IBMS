import { createHash } from "node:crypto";
import { FileAssetType } from "@prisma/client";
import type { z } from "zod";
import PDFDocument from "pdfkit";
import { prisma } from "../../config/prisma.js";
import { ApiError } from "../../lib/errors.js";
import { nextDocumentNumber } from "../../lib/ids.js";
import { lineTotal } from "../../lib/money.js";
import { getPagination, pageResult } from "../../lib/pagination.js";
import { putObject, runMalwareScan } from "../../services/object-storage.service.js";
import type { invoiceCreateSchema, invoiceQuerySchema, orderCreateSchema, orderQuerySchema, paymentCreateSchema } from "./sales.schemas.js";

function toNumber(value: unknown) {
  return Number(value ?? 0);
}

function pdfFileName(invoiceNumber: string) {
  return `${invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, "-")}.pdf`;
}

function objectKey(...parts: string[]) {
  return parts.join("/");
}

export type DocumentPreferences = {
  language: string;
  currency: string;
  timezone: string;
  dateFormat: string;
};

const invoiceLabels: Record<string, Record<string, string>> = {
  en: { invoice: "Invoice", issueDate: "Issue date", dueDate: "Due date", billTo: "Bill to", subtotal: "Subtotal", tax: "Tax", total: "Total", paid: "Paid" },
  fr: { invoice: "Facture", issueDate: "Date d'émission", dueDate: "Date d'échéance", billTo: "Facturé à", subtotal: "Sous-total", tax: "Taxe", total: "Total", paid: "Payé" },
  es: { invoice: "Factura", issueDate: "Fecha de emisión", dueDate: "Fecha de vencimiento", billTo: "Facturar a", subtotal: "Subtotal", tax: "Impuesto", total: "Total", paid: "Pagado" },
  ar: { invoice: "فاتورة", issueDate: "تاريخ الإصدار", dueDate: "تاريخ الاستحقاق", billTo: "فاتورة إلى", subtotal: "المجموع الفرعي", tax: "الضريبة", total: "المجموع", paid: "المدفوع" }
};

function documentLocale(language: string) {
  return ({ en: "en-US", fr: "fr-FR", ar: "ar-MA", es: "es-ES" } as Record<string, string>)[language] ?? "en-US";
}

function documentMoney(value: unknown, preferences: DocumentPreferences) {
  if (preferences.currency === "MAD") {
    return `${new Intl.NumberFormat(documentLocale(preferences.language), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value ?? 0))} DH`;
  }
  return new Intl.NumberFormat(documentLocale(preferences.language), {
    style: "currency",
    currency: preferences.currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(Number(value ?? 0));
}

function documentDate(value: Date, preferences: DocumentPreferences) {
  const options: Intl.DateTimeFormatOptions = preferences.dateFormat === "short"
    ? { year: "2-digit", month: "numeric", day: "numeric" }
    : preferences.dateFormat === "long"
      ? { year: "numeric", month: "long", day: "numeric", weekday: "long" }
      : { year: "numeric", month: "short", day: "numeric" };
  return new Intl.DateTimeFormat(documentLocale(preferences.language), { ...options, timeZone: preferences.timezone }).format(value);
}

export async function listOrders(organizationId: string, query: z.infer<typeof orderQuerySchema>) {
  const pagination = getPagination(query);
  const where = {
    organizationId,
    status: query.status,
    OR: pagination.search ? [{ orderNumber: { contains: pagination.search, mode: "insensitive" as const } }] : undefined
  };
  const [items, total] = await Promise.all([
    prisma.order.findMany({
      where,
      include: { customer: true, lines: { include: { product: true } } },
      orderBy: { createdAt: "desc" },
      skip: pagination.skip,
      take: pagination.take
    }),
    prisma.order.count({ where })
  ]);
  return pageResult(items, total, pagination.page, pagination.pageSize);
}

export async function createOrder(organizationId: string, createdById: string, input: z.infer<typeof orderCreateSchema>) {
  return prisma.$transaction(async (tx) => {
    const customer = await tx.customer.findFirst({ where: { id: input.customerId, organizationId } });
    if (!customer) throw new ApiError(404, "Customer not found");

    const productIds = input.lines.map((line) => line.productId);
    const products = await tx.product.findMany({ where: { id: { in: productIds }, organizationId } });
    if (products.length !== productIds.length) throw new ApiError(400, "One or more products were not found");

    const lines = input.lines.map((line) => {
      const product = products.find((item) => item.id === line.productId)!;
      if (input.status !== "DRAFT" && product.stockQuantity < line.quantity) {
        throw new ApiError(400, `${product.name} does not have enough stock`);
      }
      const unitPrice = line.unitPrice ?? toNumber(product.unitPrice);
      const computed = lineTotal(line.quantity, unitPrice, toNumber(product.taxRate), line.discountTotal);
      return {
        product,
        quantity: line.quantity,
        unitPrice,
        taxRate: product.taxRate,
        discountTotal: line.discountTotal,
        lineTotal: computed.subtotal
      };
    });

    const subtotal = lines.reduce((sum, line) => sum + toNumber(line.lineTotal), 0);
    const taxTotal = lines.reduce((sum, line) => sum + (toNumber(line.lineTotal) * toNumber(line.taxRate)), 0);
    const total = subtotal + taxTotal - input.discountTotal;

    const order = await tx.order.create({
      data: {
        organizationId,
        customerId: input.customerId,
        createdById,
        orderNumber: nextDocumentNumber("SO"),
        status: input.status,
        subtotal,
        taxTotal,
        discountTotal: input.discountTotal,
        total,
        lines: {
          create: lines.map((line) => ({
            productId: line.product.id,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            taxRate: line.taxRate,
            discountTotal: line.discountTotal,
            lineTotal: line.lineTotal
          }))
        }
      },
      include: { customer: true, lines: { include: { product: true } } }
    });

    if (input.status !== "DRAFT") {
      for (const line of lines) {
        await tx.product.update({
          where: { id: line.product.id },
          data: { stockQuantity: { decrement: line.quantity } }
        });
        await tx.inventoryMovement.create({
          data: {
            organizationId,
            productId: line.product.id,
            performedById: createdById,
            type: "SALE",
            quantity: -line.quantity,
            reference: order.orderNumber,
            reason: "Sales order confirmation"
          }
        });
      }
    }

    return order;
  });
}

export async function listInvoices(organizationId: string, query: z.infer<typeof invoiceQuerySchema>) {
  const pagination = getPagination(query);
  const where = {
    organizationId,
    status: query.status,
    OR: pagination.search ? [{ invoiceNumber: { contains: pagination.search, mode: "insensitive" as const } }] : undefined
  };
  const [items, total] = await Promise.all([
    prisma.invoice.findMany({
      where,
      include: { customer: true, payments: true },
      orderBy: { createdAt: "desc" },
      skip: pagination.skip,
      take: pagination.take
    }),
    prisma.invoice.count({ where })
  ]);
  return pageResult(items, total, pagination.page, pagination.pageSize);
}

export async function createInvoice(organizationId: string, input: z.infer<typeof invoiceCreateSchema>) {
  const customer = await prisma.customer.findFirst({ where: { id: input.customerId, organizationId } });
  if (!customer) throw new ApiError(404, "Customer not found");

  if (input.orderId) {
    const order = await prisma.order.findFirst({ where: { id: input.orderId, organizationId, customerId: input.customerId } });
    if (!order) throw new ApiError(400, "Order does not belong to this customer or organization");
  }

  const productIds = input.lines.map((line) => line.productId).filter(Boolean) as string[];
  if (productIds.length) {
    const productCount = await prisma.product.count({ where: { organizationId, id: { in: [...new Set(productIds)] } } });
    if (productCount !== new Set(productIds).size) throw new ApiError(400, "One or more invoice products do not belong to this organization");
  }

  const subtotal = input.lines.reduce((sum, line) => sum + line.quantity * line.unitPrice - line.discountTotal, 0);
  const taxTotal = input.lines.reduce((sum, line) => sum + (line.quantity * line.unitPrice - line.discountTotal) * line.taxRate, 0);
  return prisma.invoice.create({
    data: {
      organizationId,
      customerId: input.customerId,
      orderId: input.orderId,
      invoiceNumber: nextDocumentNumber("INV"),
      status: input.status,
      issueDate: input.issueDate,
      dueDate: input.dueDate,
      subtotal,
      taxTotal,
      total: subtotal + taxTotal,
      lines: {
        create: input.lines.map((line) => ({
          productId: line.productId,
          description: line.description,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          taxRate: line.taxRate,
          discountTotal: line.discountTotal,
          lineTotal: line.quantity * line.unitPrice - line.discountTotal
        }))
      }
    },
    include: { customer: true, lines: true }
  });
}

export async function createInvoiceFromOrder(organizationId: string, orderId: string) {
  const order = await prisma.order.findFirst({
    where: { id: orderId, organizationId },
    include: { lines: { include: { product: true } } }
  });
  if (!order) throw new ApiError(404, "Order not found");

  return createInvoice(organizationId, {
    customerId: order.customerId,
    orderId: order.id,
    status: "SENT",
    issueDate: new Date(),
    dueDate: new Date(Date.now() + 1000 * 60 * 60 * 24 * 14),
    lines: order.lines.map((line) => ({
      productId: line.productId,
      description: line.product.name,
      quantity: line.quantity,
      unitPrice: toNumber(line.unitPrice),
      taxRate: toNumber(line.taxRate),
      discountTotal: toNumber(line.discountTotal)
    }))
  });
}

export async function createPayment(organizationId: string, input: z.infer<typeof paymentCreateSchema>) {
  return prisma.$transaction(async (tx) => {
    const customer = await tx.customer.findFirst({ where: { id: input.customerId, organizationId } });
    if (!customer) throw new ApiError(404, "Customer not found");

    const invoice = input.invoiceId
      ? await tx.invoice.findFirst({ where: { id: input.invoiceId, organizationId, customerId: input.customerId } })
      : null;
    if (input.invoiceId && !invoice) throw new ApiError(400, "Invoice does not belong to this customer or organization");

    const payment = await tx.payment.create({
      data: {
        organizationId,
        customerId: input.customerId,
        invoiceId: input.invoiceId,
        amount: input.amount,
        method: input.method,
        paidAt: input.paidAt,
        reference: input.reference,
        status: "COMPLETED"
      }
    });

    if (invoice) {
      const paidTotal = toNumber(invoice.paidTotal) + input.amount;
      await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          paidTotal,
          status: paidTotal >= toNumber(invoice.total) ? "PAID" : invoice.status
        }
      });
    }

    await tx.financialTransaction.create({
      data: {
        organizationId,
        paymentId: payment.id,
        type: "REVENUE",
        amount: input.amount,
        occurredAt: input.paidAt,
        description: input.invoiceId ? `Payment for invoice ${input.invoiceId}` : `Payment from ${customer.companyName ?? customer.email ?? customer.firstName}`,
        reference: input.reference
      }
    });

    return payment;
  });
}

export async function renderInvoicePdf(organizationId: string, id: string, preferences?: DocumentPreferences) {
  const invoice = await prisma.invoice.findFirst({
    where: { id, organizationId },
    include: { organization: true, customer: true, lines: true, payments: true }
  });
  if (!invoice) throw new ApiError(404, "Invoice not found");
  const documentPreferences = preferences ?? {
    language: invoice.organization.locale,
    currency: invoice.organization.currency,
    timezone: invoice.organization.timezone,
    dateFormat: "medium"
  };
  const labels = invoiceLabels[documentPreferences.language] ?? invoiceLabels.en!;
  const alignment = documentPreferences.language === "ar" ? "left" : "right";

  const document = new PDFDocument({ size: "A4", margin: 48 });
  const chunks: Buffer[] = [];
  const finished = new Promise<void>((resolve) => document.on("end", resolve));
  document.on("data", (chunk: Buffer) => chunks.push(chunk));

  document.fontSize(22).text(invoice.organization.name, { continued: false });
  document.fontSize(16).text(`${labels.invoice} ${invoice.invoiceNumber}`, { align: alignment });
  document.moveDown();
  document.fontSize(10).text(`${labels.issueDate}: ${documentDate(invoice.issueDate, documentPreferences)}`);
  document.text(`${labels.dueDate}: ${documentDate(invoice.dueDate, documentPreferences)}`);
  document.moveDown();
  document.fontSize(12).text(labels.billTo!, { underline: true });
  document.text(invoice.customer.companyName ?? `${invoice.customer.firstName} ${invoice.customer.lastName}`);
  if (invoice.customer.email) document.text(invoice.customer.email);
  if (invoice.customer.address) document.text(invoice.customer.address);
  document.moveDown();

  invoice.lines.forEach((line) => {
    document.fontSize(10).text(`${line.description} x ${line.quantity}`, { continued: true });
    document.text(documentMoney(line.lineTotal, documentPreferences), { align: alignment });
  });
  document.moveDown();
  document.fontSize(12).text(`${labels.subtotal}: ${documentMoney(invoice.subtotal, documentPreferences)}`, { align: alignment });
  document.text(`${labels.tax}: ${documentMoney(invoice.taxTotal, documentPreferences)}`, { align: alignment });
  document.fontSize(14).text(`${labels.total}: ${documentMoney(invoice.total, documentPreferences)}`, { align: alignment });
  document.text(`${labels.paid}: ${documentMoney(invoice.paidTotal, documentPreferences)}`, { align: alignment });
  document.end();

  await finished;
  return {
    invoiceNumber: invoice.invoiceNumber,
    buffer: Buffer.concat(chunks)
  };
}

export async function storeInvoicePdf(organizationId: string, uploadedById: string, id: string, preferences?: DocumentPreferences) {
  const pdf = await renderInvoicePdf(organizationId, id, preferences);
  const originalName = pdfFileName(pdf.invoiceNumber);
  const storageKey = objectKey(organizationId, "invoice_pdf", `${id}-${Date.now()}-${originalName}`);
  const scan = await runMalwareScan(pdf.buffer, "application/pdf");
  if (scan.status === "QUARANTINED") throw new ApiError(400, "Generated PDF failed security scanning", scan.details);
  await putObject(storageKey, pdf.buffer, "application/pdf");

  const asset = await prisma.fileAsset.create({
    data: {
      organizationId,
      uploadedById,
      type: FileAssetType.INVOICE_PDF,
      originalName,
      mimeType: "application/pdf",
      sizeBytes: pdf.buffer.length,
      storageKey,
      checksum: createHash("sha256").update(pdf.buffer).digest("hex"),
      scanStatus: scan.status,
      scanDetails: scan.details
    }
  });

  const invoice = await prisma.invoice.update({
    where: { id },
    data: { pdfUrl: `/api/files/${asset.id}/download` },
    include: { customer: true, lines: true, payments: true }
  });

  return { invoice, asset };
}
