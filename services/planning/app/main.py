from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from typing import List

app = FastAPI(title="SupplySphere Planning & Analytics", version="1.0.0")

class Component(BaseModel):
    sku: str
    quantity_per_unit: float = Field(gt=0)
    available_stock: float = Field(ge=0)
    safety_stock: float = Field(ge=0, default=0)

class MRPRequest(BaseModel):
    product_sku: str
    planned_quantity: float = Field(gt=0)
    components: List[Component]

@app.get("/health")
def health():
    return {"status":"ok","service":"planning"}

@app.post("/mrp/requirements")
def material_requirements(payload: MRPRequest):
    requirements=[]
    for c in payload.components:
        gross=payload.planned_quantity*c.quantity_per_unit
        net=max(0.0,gross+c.safety_stock-c.available_stock)
        requirements.append({"sku":c.sku,"gross_requirement":gross,"available_stock":c.available_stock,
                             "safety_stock":c.safety_stock,"net_requirement":net,"shortage":net>0})
    return {"product_sku":payload.product_sku,"planned_quantity":payload.planned_quantity,
            "requirements":requirements,"shortage_count":sum(1 for x in requirements if x["shortage"])}

@app.get("/analytics/supplier-scorecard")
def supplier_scorecard():
    return {"basis":"illustrative demo dataset","suppliers":[
        {"supplier":"Apex Industrial Components","on_time_rate":0.96,"quality_acceptance":0.985},
        {"supplier":"Northstar Fasteners","on_time_rate":0.91,"quality_acceptance":0.972}]}

@app.get("/analytics/production-yield")
def production_yield():
    return {"basis":"illustrative demo dataset","produced_units":9730,"planned_units":10000,"yield_rate":0.973}
