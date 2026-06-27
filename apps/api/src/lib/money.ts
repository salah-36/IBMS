import { Prisma } from "@prisma/client";

export function toMoney(value: number | string | Prisma.Decimal) {
  return new Prisma.Decimal(value).toDecimalPlaces(2);
}

export function lineTotal(quantity: number, unitPrice: number, taxRate = 0, discountTotal = 0) {
  const net = quantity * unitPrice - discountTotal;
  const tax = net * taxRate;
  return {
    subtotal: toMoney(net),
    taxTotal: toMoney(tax),
    total: toMoney(net + tax)
  };
}
