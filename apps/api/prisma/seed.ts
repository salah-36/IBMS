import { prisma } from "../src/config/prisma.js";
import { ensureReferenceData } from "../src/services/bootstrap.service.js";

async function main() {
  await ensureReferenceData();
  console.log("Production-safe reference data seed completed.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
