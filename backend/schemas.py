from pydantic import BaseModel, Field


class CompanyUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class TrainRequest(BaseModel):
    dataset_id: int
    target_column: str = Field(min_length=1, max_length=120)
    model_type: str = Field(default="random_forest")
    test_size: float = Field(default=0.2, ge=0.1, le=0.4)
    model_name: str = Field(min_length=1, max_length=80)
