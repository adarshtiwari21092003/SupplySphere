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
const secret = process.env.JWT_SECRET || (process.env.NODE_ENV === "production" ? "" : "unsafe-local-only-secret-change-me");
if (process.env.NODE_ENV === "production" && secret.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters in production");
}
app.use(helmet());
app.use(cors({origin: process.env.WEB_ORIGIN || "http://localhost:3000"}));
app.use(express.json({limit:"1mb"}));
app.use(rateLimit({windowMs:60_000,max:180}));
type AuthRequest = express.Request & { user?: {id:string;role:Role} };
const auth = (req:AuthRequest,res:express.Response,next:express.NextFunction) => {
  const token = req.headers.authorization?.replace(/^Bearer\s+/,"");
  if (!token) return res.status(401).json({error:"Authentication required"});
  try {
    const payload = jwt.verify(token, secret, { algorithms: ["HS256"] });
    if (
      typeof payload !== "object" ||
      !payload ||
      typeof payload.id !== "string" ||
      !Object.values(Role).includes(payload.role as Role)
    ) {
      return res.status(401).json({ error: "Invalid token claims" });
    }
    req.user = { id: payload.id, role: payload.role as Role };
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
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

app.get("/api/v1/integrations/status", auth, async (_req, res) => {
  const integrations = [
    { name: "Stripe", category: "payments", configured: Boolean(process.env.STRIPE_SECRET_KEY), status: process.env.STRIPE_SECRET_KEY ? "configured" : "not_configured" },
    { name: "Razorpay", category: "payments", configured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET), status: process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET ? "configured" : "not_configured" },
    { name: "S3-compatible storage", category: "documents", configured: Boolean(process.env.S3_BUCKET && process.env.S3_REGION && process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY), status: process.env.S3_BUCKET && process.env.S3_REGION && process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY ? "configured" : "not_configured" },
    { name: "Webhook signing", category: "events", configured: Boolean(process.env.WEBHOOK_SECRET), status: process.env.WEBHOOK_SECRET ? "configured" : "not_configured" }
  ];
  res.json({ data: { integrations, configured: integrations.filter(x => x.configured).length, total: integrations.length, note: "Configuration checks only; live connectivity and webhook delivery are not verified." } });
});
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
      const warehouse=await tx.warehouse.findUnique({where:{id:p.data.warehouseId}});
      if(!warehouse)throw new Error("WAREHOUSE_NOT_FOUND");
      const current=await tx.warehouseStock.findUnique({
        where:{itemId_warehouseId:{itemId:item.id,warehouseId:warehouse.id}}
      });
      if((current?.quantity||0)+p.data.quantityDelta<0)throw new Error("INSUFFICIENT_STOCK");
      if(item.stock+p.data.quantityDelta<0)throw new Error("INSUFFICIENT_STOCK");
      await tx.warehouseStock.upsert({
        where:{itemId_warehouseId:{itemId:item.id,warehouseId:warehouse.id}},
        create:{itemId:item.id,warehouseId:warehouse.id,quantity:p.data.quantityDelta},
        update:{quantity:{increment:p.data.quantityDelta}}
      });
      const updated=await tx.item.update({where:{id:item.id},data:{stock:{increment:p.data.quantityDelta}}});
      await tx.stockLedger.create({data:{itemId:item.id,warehouseId:warehouse.id,quantityDelta:p.data.quantityDelta,reason:p.data.reason}});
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
app.post("/api/v1/purchase-orders/:id/receipts",auth,allow(Role.ADMIN,Role.WAREHOUSE),async(req:AuthRequest,res)=>{
  const p=z.object({
    receiptNo:z.string().min(3),
    idempotencyKey:z.string().min(8),
    warehouseId:z.string().min(1),
    lines:z.array(z.object({
      purchaseLineId:z.string().min(1),
      quantity:z.number().finite().positive()
    })).min(1)
  }).safeParse(req.body);

  if(!p.success)return res.status(400).json({error:"Invalid goods receipt",issues:p.error.issues});

  try {
    const result=await db.$transaction(async tx=>{
      const duplicate=await tx.goodsReceipt.findUnique({
        where:{idempotencyKey:p.data.idempotencyKey}
      });
      if(duplicate)throw new Error("DUPLICATE_RECEIPT");

      const po=await tx.purchaseOrder.findUnique({
        where:{id:String(req.params.id)},
        include:{lines:true}
      });
      if(!po)throw new Error("PO_NOT_FOUND");
      if(po.status==="CANCELLED" || po.status==="RECEIVED")
        throw new Error("PO_CLOSED");

      const warehouse=await tx.warehouse.findUnique({
        where:{id:p.data.warehouseId}
      });
      if(!warehouse)throw new Error("WAREHOUSE_NOT_FOUND");

      const seen=new Set<string>();
      for(const line of p.data.lines){
        if(seen.has(line.purchaseLineId))throw new Error("DUPLICATE_LINE");
        seen.add(line.purchaseLineId);

        const ordered=po.lines.find(x=>x.id===line.purchaseLineId);
        if(!ordered)throw new Error("PO_LINE_NOT_FOUND");
        if(ordered.received+line.quantity>ordered.quantity)
          throw new Error("OVER_RECEIPT");
      }

      const receipt=await tx.goodsReceipt.create({
        data:{
          receiptNo:p.data.receiptNo,
          purchaseOrderId:po.id,
          idempotencyKey:p.data.idempotencyKey
        }
      });

      for(const line of p.data.lines){
        const ordered=po.lines.find(x=>x.id===line.purchaseLineId)!;

        await tx.purchaseLine.update({
          where:{id:ordered.id},
          data:{received:{increment:line.quantity}}
        });

        await tx.item.update({
          where:{id:ordered.itemId},
          data:{stock:{increment:line.quantity}}
        });

        await tx.warehouseStock.upsert({
          where:{itemId_warehouseId:{itemId:ordered.itemId,warehouseId:p.data.warehouseId}},
          create:{itemId:ordered.itemId,warehouseId:p.data.warehouseId,quantity:line.quantity},
          update:{quantity:{increment:line.quantity}}
        });

        await tx.stockLedger.create({
          data:{
            itemId:ordered.itemId,
            warehouseId:p.data.warehouseId,
            quantityDelta:line.quantity,
            reason:"GOODS_RECEIPT",
            reference:receipt.id
          }
        });
      }

      const refreshed=await tx.purchaseLine.findMany({
        where:{purchaseOrderId:po.id}
      });
      const fullyReceived=refreshed.every(x=>x.received>=x.quantity);
      const anyReceived=refreshed.some(x=>x.received>0);

      await tx.purchaseOrder.update({
        where:{id:po.id},
        data:{status:fullyReceived?"RECEIVED":anyReceived?"PART_RECEIVED":po.status}
      });

      await tx.auditEvent.create({
        data:{
          actorId:(req as AuthRequest).user!.id,
          action:"GOODS_RECEIVED",
          entityType:"PurchaseOrder",
          entityId:po.id,
          details:{
            receiptId:receipt.id,
            warehouseId:p.data.warehouseId,
            lines:p.data.lines
          }
        }
      });

      return receipt;
    });

    res.status(201).json({data:result});
  } catch(e:any) {
    const errors:Record<string,[number,string]>={
      DUPLICATE_RECEIPT:[409,"Receipt already processed"],
      PO_NOT_FOUND:[404,"Purchase order not found"],
      PO_CLOSED:[409,"Purchase order is closed"],
      WAREHOUSE_NOT_FOUND:[404,"Warehouse not found"],
      PO_LINE_NOT_FOUND:[400,"Purchase order line not found"],
      DUPLICATE_LINE:[400,"Duplicate purchase order line"],
      OVER_RECEIPT:[409,"Received quantity exceeds ordered quantity"]
    };
    const [status,message]=errors[e.message]||[400,"Goods receipt failed"];
    res.status(status).json({error:message});
  }
});
app.get("/api/v1/boms",auth,async(_req,res)=>res.json({data:await db.bom.findMany()}));
app.post("/api/v1/boms",auth,allow(Role.ADMIN,Role.PRODUCTION),async(req,res)=>{
 const p=z.object({code:z.string().min(2),productSku:z.string().min(2),version:z.number().int().positive(),components:z.array(z.object({itemId:z.string(),quantity:z.number().positive()})).min(1)}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:"Invalid BOM"});
 try{res.status(201).json({data:await db.bom.create({data:{...p.data,components:p.data.components}})});}catch{res.status(409).json({error:"BOM code already exists"});}
});
app.post("/api/v1/work-orders/:id/release",auth,allow(Role.ADMIN,Role.PRODUCTION,Role.WAREHOUSE),async(req:AuthRequest,res)=>{
  const p=z.object({warehouseId:z.string().min(1)}).safeParse(req.body);
  if(!p.success)return res.status(400).json({error:"A valid warehouseId is required"});
  try {
    const result=await db.$transaction(async tx=>{
      const warehouse=await tx.warehouse.findUnique({where:{id:p.data.warehouseId}});
      if(!warehouse)throw new Error("WAREHOUSE_NOT_FOUND");
      const wo=await tx.workOrder.findUnique({
        where:{id:String(req.params.id)}
      });
      if(!wo)throw new Error("WO_NOT_FOUND");
      if(wo.status!=="PLANNED")throw new Error("WO_NOT_PLANNED");
      if(!wo.bomId)throw new Error("BOM_REQUIRED");

      const bom=await tx.bom.findUnique({where:{id:wo.bomId}});
      if(!bom || !Array.isArray(bom.components) || bom.components.length===0)
        throw new Error("INVALID_BOM");

      const requirements=new Map<string,number>();

      for(const component of bom.components as any[]){
        if(
          !component ||
          typeof component.itemId!=="string" ||
          typeof component.quantity!=="number" ||
          !Number.isFinite(component.quantity) ||
          component.quantity<=0
        )throw new Error("INVALID_BOM");

        requirements.set(
          component.itemId,
          (requirements.get(component.itemId)||0)+component.quantity*wo.quantity
        );
      }

      const reservations=[];
      for(const [itemId,quantity] of requirements){
        const item=await tx.item.findUnique({where:{id:itemId}});
        if(!item)throw new Error("ITEM_NOT_FOUND");

        const warehouseStock=await tx.warehouseStock.findUnique({
          where:{itemId_warehouseId:{itemId,warehouseId:warehouse.id}}
        });
        const existing=await tx.materialReservation.findMany({
          where:{itemId,warehouseId:warehouse.id,status:"RESERVED"}
        });
        const reserved=existing.reduce((sum,r)=>sum+r.quantity,0);
        const available=(warehouseStock?.quantity||0)-reserved;

        if(available<quantity)throw new Error("INSUFFICIENT_MATERIAL");

        reservations.push(await tx.materialReservation.create({
          data:{
            workOrderId:wo.id,
            itemId,
            warehouseId:warehouse.id,
            quantity,
            status:"RESERVED"
          }
        }));
      }

      const updated=await tx.workOrder.update({
        where:{id:wo.id},
        data:{status:"RELEASED"}
      });

      await tx.auditEvent.create({
        data:{
          actorId:(req as AuthRequest).user!.id,
          action:"WORK_ORDER_RELEASED",
          entityType:"WorkOrder",
          entityId:wo.id,
          details:{reservations:reservations.map(r=>({id:r.id,itemId:r.itemId,quantity:r.quantity}))}
        }
      });

      return {workOrder:updated,reservations};
    },{isolationLevel:"Serializable"});

    res.json({data:result});
  } catch(e:any) {
    const errors:Record<string,[number,string]>={
      WO_NOT_FOUND:[404,"Work order not found"],
      WO_NOT_PLANNED:[409,"Work order is not in PLANNED status"],
      BOM_REQUIRED:[400,"Work order requires a BOM"],
      INVALID_BOM:[400,"BOM components are invalid"],
      ITEM_NOT_FOUND:[404,"BOM item not found"],
      WAREHOUSE_NOT_FOUND:[404,"Warehouse not found"],
      INSUFFICIENT_MATERIAL:[409,"Insufficient available material"]
    };
    const [status,message]=errors[e.message]||[409,"Work order release failed; retry if a concurrent update occurred"];
    res.status(status).json({error:message});
  }
});
app.post("/api/v1/work-orders/:id/consume",auth,allow(Role.ADMIN,Role.PRODUCTION,Role.WAREHOUSE),async(req:AuthRequest,res)=>{
  const p=z.object({reservationIds:z.array(z.string().min(1)).min(1)}).safeParse(req.body);
  if(!p.success)return res.status(400).json({error:"At least one reservationId is required"});
  try {
    const result=await db.$transaction(async tx=>{
      const wo=await tx.workOrder.findUnique({where:{id:String(req.params.id)}});
      if(!wo)throw new Error("WO_NOT_FOUND");
      if(wo.status!=="RELEASED")throw new Error("WO_NOT_RELEASED");

      const reservations=await tx.materialReservation.findMany({
        where:{id:{in:p.data.reservationIds},workOrderId:wo.id,status:"RESERVED"}
      });
      if(reservations.length!==p.data.reservationIds.length)throw new Error("RESERVATION_INVALID");

      for(const r of reservations){
        if(!r.warehouseId)throw new Error("WAREHOUSE_REQUIRED");
        const stock=await tx.warehouseStock.findUnique({
          where:{itemId_warehouseId:{itemId:r.itemId,warehouseId:r.warehouseId}}
        });
        if(!stock || stock.quantity<r.quantity)throw new Error("INSUFFICIENT_STOCK");

        await tx.warehouseStock.update({
          where:{itemId_warehouseId:{itemId:r.itemId,warehouseId:r.warehouseId}},
          data:{quantity:{decrement:r.quantity}}
        });
        await tx.item.update({
          where:{id:r.itemId},
          data:{stock:{decrement:r.quantity}}
        });
        await tx.stockLedger.create({
          data:{itemId:r.itemId,warehouseId:r.warehouseId,quantityDelta:-r.quantity,
            reason:"WORK_ORDER_CONSUMPTION",reference:wo.id}
        });
        await tx.materialReservation.update({
          where:{id:r.id},data:{status:"CONSUMED"}
        });
      }
      return {workOrderId:wo.id,consumedReservations:reservations.length};
    },{isolationLevel:"Serializable"});
    return res.json({data:result});
  } catch(e:any) {
    const errors:Record<string,[number,string]>={
      WO_NOT_FOUND:[404,"Work order not found"],
      WO_NOT_RELEASED:[409,"Work order must be released before consumption"],
      RESERVATION_INVALID:[409,"One or more reservations are invalid or already consumed"],
      WAREHOUSE_REQUIRED:[409,"Reservation has no warehouse"],
      INSUFFICIENT_STOCK:[409,"Insufficient warehouse stock"]
    };
    const [status,message]=errors[e.message]||[409,"Material consumption failed; retry if a concurrent update occurred"];
    return res.status(status).json({error:message});
  }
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
 try{
  const result=await db.$transaction(async tx=>{
   const batch=await tx.productionBatch.findUnique({where:{id:p.data.batchId}});
   if(!batch)throw new Error("BATCH_NOT_FOUND");
   const inspection=await tx.qualityInspection.findFirst({
    where:{batchId:batch.id},orderBy:{inspectedAt:"desc"}
   });
   if(!inspection || inspection.status!=="PASSED")throw new Error("QUALITY_NOT_PASSED");
   const existing=await tx.dispatch.findFirst({where:{batchId:batch.id}});
   if(existing)throw new Error("BATCH_ALREADY_DISPATCHED");
   const dispatch=await tx.dispatch.create({data:p.data});
   await tx.auditEvent.create({data:{
    actorId:(req as AuthRequest).user!.id,
    action:"BATCH_DISPATCHED",entityType:"Dispatch",entityId:dispatch.id,
    details:{batchId:batch.id,destination:p.data.destination}
   }});
   return dispatch;
  },{isolationLevel:"Serializable"});
  return res.status(201).json({data:result});
 }catch(e:any){
  const errors:Record<string,[number,string]>={
   BATCH_NOT_FOUND:[404,"Production batch not found"],
   QUALITY_NOT_PASSED:[409,"Latest quality inspection must be PASSED before dispatch"],
   BATCH_ALREADY_DISPATCHED:[409,"Production batch already dispatched"]
  };
  const [status,message]=errors[e.message]||[409,"Dispatch could not be created; check dispatch number"];
  return res.status(status).json({error:message});
 }
});
app.use((err:any,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{res.status(500).json({error:"Unexpected server error"});});
if (process.env.VERCEL !== "1") {
  const port = Number(process.env.PORT || process.env.API_PORT || 4000);
  app.listen(port, () => console.log(`SupplySphere API listening on ${port}`));
}

export default app;
