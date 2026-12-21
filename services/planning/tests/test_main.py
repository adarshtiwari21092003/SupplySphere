from fastapi.testclient import TestClient
from app.main import app
client=TestClient(app)
def test_health():
    assert client.get("/health").json()["status"]=="ok"
def test_mrp_shortage():
    response=client.post("/mrp/requirements",json={"product_sku":"P-1","planned_quantity":10,
      "components":[{"sku":"RM-1","quantity_per_unit":2,"available_stock":10,"safety_stock":0}]})
    assert response.status_code==200
    assert response.json()["requirements"][0]["net_requirement"]==10
def test_mrp_rejects_negative_quantity():
    response=client.post("/mrp/requirements",json={"product_sku":"P-1","planned_quantity":-1,"components":[]})
    assert response.status_code==422
