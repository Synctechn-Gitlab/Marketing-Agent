import dotenv from 'dotenv';
dotenv.config();

import pkg from './src/generated/client/index.js';
const { PrismaClient } = pkg;
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';

const connectionString = process.env.DATABASE_URL;
const pool = new pg.Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log('Starting migration to Legacy Organization...');

  // 1. Create Legacy Organization
  const legacyOrg = await prisma.organization.create({
    data: {
      name: 'Legacy Projects (Pre-Auth)',
    },
  });
  console.log(`Created Legacy Organization with ID: ${legacyOrg.id}`);

  // 2. Assign all existing projects
  const result = await prisma.project.updateMany({
    where: {
      organization_id: null,
    },
    data: {
      organization_id: legacyOrg.id,
    },
  });

  console.log(`Successfully migrated ${result.count} existing projects to the Legacy Organization.`);
}

main()
  .catch((e) => {
    console.error('Migration failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
