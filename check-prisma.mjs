import { PrismaClient } from './src/generated/client/index.js';
const prisma = new PrismaClient();
console.log(Object.keys(prisma).filter(k => !k.startsWith('_')));
