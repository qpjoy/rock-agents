"""仅绑定本机的教学接口，只接受四个固定的合成样本。"""
from typing import Literal
from fastapi import FastAPI
from pydantic import BaseModel, ConfigDict
import quality as q

app = FastAPI()


class Audit(BaseModel):
    model_config = ConfigDict(extra="forbid")
    case: Literal["draft","fixed","variant","history"]


@app.post("/audit")
def audit(request: Audit):
    return q.agent(q.ROOT / "samples" / request.case)
