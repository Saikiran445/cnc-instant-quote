"""
Custom exception handlers to guarantee a consistent ErrorResponse shape
across both Pydantic validation errors and domain validation errors.
"""
from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.schemas import ErrorResponse, FieldError


async def validation_exception_handler(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    """Transform FastAPI/Pydantic RequestValidationError into ErrorResponse."""
    errors: list[FieldError] = []
    for err in exc.errors():
        loc_parts = [str(part) for part in err.get("loc", ()) if part != "body"]
        field = ".".join(loc_parts) if loc_parts else "request"
        msg = err.get("msg", "Invalid value.")
        # Strip Pydantic's "Value error, " prefix for cleaner messages
        if msg.startswith("Value error, "):
            msg = msg[len("Value error, "):]
        errors.append(FieldError(field=field, message=msg))

    return JSONResponse(
        status_code=422,
        content=ErrorResponse(errors=errors).model_dump(),
    )
