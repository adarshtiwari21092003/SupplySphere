import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";
const db = new PrismaClient();
async function main() {
  const passwordHash = await bcrypt.hash("ChangeMe123!", 12);
  await db.user.upsert({where:{email:"admin@supplysphere.local"},update:{},create:{name:"SupplySphere Admin",email:"admin@supplysphere.local",passwordHash,role:Role.ADMIN}});
  await db.supplier.upsert({where:{code:"SUP-001"},update:{},create:{code:"SUP-001",name:"Apex Industrial Components",email:"supplier@example.local",leadTimeDays:5}});
  await db.item.upsert({where:{sku:"RM-STEEL-01"},update:{},create:{sku:"RM-STEEL-01",name:"Mild Steel Sheet",unit:"KG",stock:1250,reorderPoint:300}});
  await db.item.upsert({where:{sku:"RM-BOLT-02"},update:{},create:{sku:"RM-BOLT-02",name:"Hex Bolt M8",unit:"EA",stock:800,reorderPoint:200}});
  await db.warehouse.upsert({where:{code:"WH-A"},update:{},create:{code:"WH-A",name:"Main Raw Materials Warehouse"}});
}
main().finally(()=>db.$disconnect());
