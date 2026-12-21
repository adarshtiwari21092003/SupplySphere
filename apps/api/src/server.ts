import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { PrismaClient, Role } from "@prisma/client";
import { z } from "zod";

const app = express();
const db = new PrismaClient();
const secret = process.env.JWT_SECRET || "unsafe-local-only-secret-change-me";
app.use(helmet());
app.use(cors({origin: process.env.WEB_ORIGIN || "http://localhost:3000"}));
app.use(express.json({limit:"1mb"}));
app.use(rateLimit({windowMs:60_000,max:180}));
type AuthRequest = express.Request & { user?: {id:string;role:Role} };
const auth = (req:AuthRequest,res:express.Response,next:express.NextFunction) => {
  const token = req.headers.authorization?.replace(/^Bearer\s+/,"");
  if (!token) return res.status(401).json({error:"Authentication required"});
  try { req.user = jwt.verify(token,secret) as any; next(); } catch { return res.status(401).json({error:"Invalid or expired token"}); }
};
const allow = (...roles:Role[]) => (req:AuthRequest,res:express.Response,next:express.NextFunction) => {
  if (!req.user || !roles.includes(req.user.role)) return res.status(403).json({error:"Insufficient permissions"});
  next();
};
app.get("/health",(_req,res)=>res.json({status:"ok",service:"supplysphere-api"}));
app.get("/ready",async(_req,res)=>{try{await db.$queryRaw`SELECT 1`;res.json({status:"ready",database:"connected"});}catch{res.status(503).json({status:"not_ready"});}});
app.post("/api/v1/auth/login",async(req,res)=>{
  const parsed=z.object({email:z.string().email(),password:z.string().min(8)}).safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:"Invalid login input"});
  const user=await db.user.findUnique({where:{email:parsed.data.email}});
  if(!user || !(await bcrypt.compare(parsed.data.password,user.passwordHash)))return res.status(401).json({error:"Invalid credentials"});
  const token=jwt.sign({id:user.id,role:user.role},secret,{expiresIn:"30m"});
  res.json({data:{token,user:{id:user.id,name:user.name,email:user.email,role:user.role}}});
});
app.get("/api/v1/me",auth,async(req:AuthRequest,res)=>{const u=await db.user.findUnique({where:{id:req.user!.id},select:{id:true,name:true,email:true,role:true}});res.json({data:u});});

app.get("/api/v1/dashboard",auth,async(_req,res)=>{
  const [suppliers,items,orders,workOrders,quality,dispatches]=await Promise.all([
    db.supplier.count(),db.item.count(),db.purchaseOrder.count(),db.workOrder.count(),
    db.qualityInspection.count({where:{status:"PENDING"}}),db.dispatch.count()
  ]);
  const stock=await db.item.aggregate({ _sum:{stock:true}});
  res.json({data:{suppliers,items,purchaseOrders:orders,workOrders,pendingInspections:quality,dispatches,totalStock:stock._sum.stock||0}});
});
app.get("/api/v1/suppliers",auth,async(_req,res)=>res.json({data:await db.supplier.findMany({orderBy:{createdAt:"desc"}})}));
app.post("/api/v1/suppliers",auth,allow(Role.ADMIN,Role.PROCUREMENT),async(req,res)=>{
  const p=z.object({code:z.string().min(2),name:z.string().min(2),email:z.string().email().optional(),leadTimeDays:z.number().int().min(1).max(365).optional()}).safeParse(req.body);
  if(!p.success)return res.status(400).json({error:"Invalid supplier",issues:p.error.issues});
  try{res.status(201).json({data:await db.supplier.create({data:p.data})});}catch{res.status(409).json({error:"Supplier code already exists"});}
});
app.get("/api/v1/items",auth,async(_req,res)=>res.json({data:await db.item.findMany({orderBy:{sku:"asc"}})}));
app.post("/api/v1/items/:id/adjust",auth,allow(Role.ADMIN,Role.WAREHOUSE),async(req,res)=>{
  const p=z.object({quantityDelta:z.number().finite().refine(v=>v!==0),reason:z.string().min(3),warehouseId:z.string().min(1)}).safeParse(req.body);
  if(!p.success)return res.status(400).json({error:"Invalid stock adjustment"});
  try {
    const result=await db.$transaction(async tx=>{
      const item=await tx.item.findUnique({where:{id:String(req.params.id)}});
      if(!item)throw new Error("NOT_FOUND");
      if(item.stock+p.data.quantityDelta<0)throw new Error("INSUFFICIENT_STOCK");
      const updated=await tx.item.update({where:{id:item.id},data:{stock:{increment:p.data.quantityDelta}}});
      await tx.stockLedger.create({data:{itemId:item.id,warehouseId:p.data.warehouseId,quantityDelta:p.data.quantityDelta,reason:p.data.reason}});
      await tx.auditEvent.create({data:{actorId:(req as AuthRequest).user?.id,action:"STOCK_ADJUSTED",entityType:"Item",entityId:item.id,details:p.data}});
      return updated;
    });
    res.json({data:result});
  } catch(e:any){res.status(e.message==="NOT_FOUND"?404:e.message==="INSUFFICIENT_STOCK"?409:400).json({error:e.message==="INSUFFICIENT_STOCK"?"Stock cannot become negative":e.message==="NOT_FOUND"?"Item not found":"Adjustment failed"});}
});
app.get("/api/v1/purchase-orders",auth,async(_req,res)=>res.json({data:await db.purchaseOrder.findMany({include:{supplier:true,lines:true},orderBy:{createdAt:"desc"}})}));
app.post("/api/v1/purchase-orders",auth,allow(Role.ADMIN,Role.PROCUREMENT),async(req,res)=>{
 const p=z.object({number:z.string().min(3),supplierId:z.string(),lines:z.array(z.object({itemId:z.string(),quantity:z.number().positive()})).min(1)}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:"Invalid purchase order"});
 try{res.status(201).json({data:await db.purchaseOrder.create({data:{number:p.data.number,supplierId:p.data.supplierId,lines:{create:p.data.lines}} ,include:{lines:true,supplier:true}})});}catch{res.status(409).json({error:"Could not create purchase order; verify unique number and supplier"});}
});
app.get("/api/v1/boms",auth,async(_req,res)=>res.json({data:await db.bom.findMany()}));
app.post("/api/v1/boms",auth,allow(Role.ADMIN,Role.PRODUCTION),async(req,res)=>{
 const p=z.object({code:z.string().min(2),productSku:z.string().min(2),version:z.number().int().positive(),components:z.array(z.object({itemId:z.string(),quantity:z.number().positive()})).min(1)}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:"Invalid BOM"});
 try{res.status(201).json({data:await db.bom.create({data:{...p.data,components:p.data.components}})});}catch{res.status(409).json({error:"BOM code already exists"});}
});
app.get("/api/v1/work-orders",auth,async(_req,res)=>res.json({data:await db.workOrder.findMany({orderBy:{createdAt:"desc"}})}));
app.post("/api/v1/work-orders",auth,allow(Role.ADMIN,Role.PRODUCTION),async(req,res)=>{
 const p=z.object({number:z.string().min(3),productSku:z.string().min(2),quantity:z.number().positive(),bomId:z.string().optional()}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:"Invalid work order"});
 try{res.status(201).json({data:await db.workOrder.create({data:p.data})});}catch{res.status(409).json({error:"Work order number already exists"});}
});
app.get("/api/v1/quality",auth,async(_req,res)=>res.json({data:await db.qualityInspection.findMany({orderBy:{inspectedAt:"desc"}})}));
app.post("/api/v1/quality",auth,allow(Role.ADMIN,Role.QUALITY),async(req,res)=>{
 const p=z.object({batchId:z.string(),status:z.enum(["PENDING","PASSED","FAILED","ON_HOLD"]),notes:z.string().max(1000).optional()}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:"Invalid inspection"});
 res.status(201).json({data:await db.qualityInspection.create({data:{...p.data,inspectorId:(req as AuthRequest).user?.id}})});
});
app.get("/api/v1/dispatches",auth,async(_req,res)=>res.json({data:await db.dispatch.findMany({orderBy:{createdAt:"desc"}})}));
app.post("/api/v1/dispatches",auth,allow(Role.ADMIN,Role.WAREHOUSE,Role.FINANCE),async(req,res)=>{
 const p=z.object({dispatchNo:z.string().min(3),batchId:z.string(),destination:z.string().min(3)}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:"Invalid dispatch"});
 try{res.status(201).json({data:await db.dispatch.create({data:p.data})});}catch{res.status(409).json({error:"Dispatch number already exists"});}
});
app.use((err:any,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{res.status(500).json({error:"Unexpected server error"});});
const port=Number(process.env.API_PORT||4000);
app.listen(port,()=>console.log(`SupplySphere API listening on ${port}`));

