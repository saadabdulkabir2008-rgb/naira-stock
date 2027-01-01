from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy.orm import Session

from ..auth import audit, require_roles
from ..database import get_db
from ..models import AcademySettings, PackagePlan, Programme, PromotionCampaign, User, WebsiteContent

public_router = APIRouter(prefix="/api/public", tags=["public academy"])
admin_router = APIRouter(prefix="/api/admin/site", tags=["academy site management"])
ADMIN_ROLES = ("CEO", "Super Admin", "Administrator")


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _reject_explicit_nulls(model: BaseModel) -> None:
    null_fields = [field for field in model.model_fields_set if getattr(model, field) is None]
    if null_fields:
        raise ValueError(f"Fields cannot be null: {', '.join(sorted(null_fields))}")


def _academy_payload(db: Session) -> dict:
    settings = db.get(AcademySettings, 1)
    if not settings:
        raise HTTPException(status_code=503, detail="Academy programme settings are not configured")
    programme = db.get(Programme, settings.programme_id)
    if not programme:
        raise HTTPException(status_code=503, detail="The configured academy programme is unavailable")

    campaign = db.get(PromotionCampaign, 1)
    now = datetime.now(timezone.utc)
    promotion_active = bool(
        campaign
        and campaign.is_enabled
        and campaign.discount_percent > 0
        and _as_utc(campaign.starts_at) <= now <= _as_utc(campaign.ends_at)
    )
    discount_percent = campaign.discount_percent if promotion_active and campaign else 0
    packages = []
    for package in db.query(PackagePlan).filter(PackagePlan.is_active.is_(True)).order_by(PackagePlan.order_index, PackagePlan.id):
        price = int(
            (Decimal(package.base_price) * Decimal(100 - discount_percent) / Decimal(100))
            .quantize(Decimal("1"), rounding=ROUND_HALF_UP)
        )
        packages.append({
            "code": package.code,
            "name": package.name,
            "base_price": package.base_price,
            "price": price,
            "features": package.features,
        })

    return {
        "programme": {
            "id": programme.id,
            "title": programme.title,
            "description": programme.description,
            "duration": programme.duration,
            "delivery": settings.delivery_mode,
            "tagline": settings.tagline,
            "sessions_per_week": settings.sessions_per_week,
        },
        "packages": packages,
        "promotion": {
            "is_enabled": campaign.is_enabled if campaign else False,
            "is_active": promotion_active,
            "discount_percent": campaign.discount_percent if campaign else 0,
            "partner_name": campaign.partner_name if campaign else "",
            "starts_at": _as_utc(campaign.starts_at).isoformat() if campaign else None,
            "ends_at": _as_utc(campaign.ends_at).isoformat() if campaign else None,
        },
        "internship_eligibility": settings.internship_eligibility,
        "certificate_requirement": settings.certificate_requirement,
        "demo_disclosures": {
            "real_payments": False,
            "real_trades": False,
            "integrated_live_classroom": False,
        },
    }


def _content_rows(db: Session, published_only: bool = False) -> dict[str, list[dict]]:
    query = db.query(WebsiteContent)
    if published_only:
        query = query.filter(WebsiteContent.is_published.is_(True))
    rows = query.order_by(WebsiteContent.kind, WebsiteContent.sort_order, WebsiteContent.id).all()
    content: dict[str, list[dict]] = {
        "curriculum": [],
        "articles": [],
        "faqs": [],
        "instructors": [],
    }
    key_by_kind = {
        "curriculum": "curriculum",
        "article": "articles",
        "faq": "faqs",
        "instructor": "instructors",
    }
    for row in rows:
        key = key_by_kind.get(row.kind)
        if key:
            content[key].append({
                "id": row.id,
                "title": row.title,
                "category": row.category,
                "summary": row.summary,
                "body": row.body,
                "sort_order": row.sort_order,
                "is_published": row.is_published,
            })
    return content


ContentKind = Literal["curriculum", "article", "faq", "instructor"]


class WebsiteContentCreate(BaseModel):
    kind: ContentKind
    title: str = Field(min_length=2, max_length=255)
    category: str = Field(default="", max_length=100)
    summary: str = Field(default="", max_length=2000)
    body: str = Field(min_length=2, max_length=10000)
    sort_order: int = Field(default=0, ge=0, le=10000)
    is_published: bool = False

    @field_validator("title", "category", "summary", "body")
    @classmethod
    def trim_text(cls, value: str) -> str:
        return value.strip()


class WebsiteContentUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=255)
    category: str | None = Field(default=None, max_length=100)
    summary: str | None = Field(default=None, max_length=2000)
    body: str | None = Field(default=None, min_length=2, max_length=10000)
    sort_order: int | None = Field(default=None, ge=0, le=10000)
    is_published: bool | None = None

    @field_validator("title", "category", "summary", "body")
    @classmethod
    def trim_optional_text(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None

    @model_validator(mode="after")
    def require_non_null_updates(self):
        _reject_explicit_nulls(self)
        return self


class PackageUpdate(BaseModel):
    base_price: int | None = Field(default=None, ge=1, le=100_000_000)
    features: list[str] | None = Field(default=None, min_length=1, max_length=20)

    @field_validator("features")
    @classmethod
    def clean_features(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        cleaned = [feature.strip() for feature in value]
        if any(not feature or len(feature) > 250 for feature in cleaned):
            raise ValueError("Package benefits must be between 1 and 250 characters")
        return cleaned

    @model_validator(mode="after")
    def require_non_null_updates(self):
        _reject_explicit_nulls(self)
        return self


class PromotionUpdate(BaseModel):
    discount_percent: int | None = Field(default=None, ge=0, le=90)
    partner_name: str | None = Field(default=None, min_length=1, max_length=255)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    is_enabled: bool | None = None

    @model_validator(mode="after")
    def validate_window(self):
        _reject_explicit_nulls(self)
        if self.starts_at and self.ends_at and _as_utc(self.ends_at) <= _as_utc(self.starts_at):
            raise ValueError("Promotion end date must be after its start date")
        return self


class AcademySettingsUpdate(BaseModel):
    tagline: str | None = Field(default=None, min_length=10, max_length=255)
    sessions_per_week: int | None = Field(default=None, ge=1, le=14)
    delivery_mode: str | None = Field(default=None, min_length=2, max_length=100)
    internship_eligibility: str | None = Field(default=None, min_length=10, max_length=2000)
    certificate_requirement: str | None = Field(default=None, min_length=10, max_length=2000)

    @model_validator(mode="after")
    def require_non_null_updates(self):
        _reject_explicit_nulls(self)
        return self


@public_router.get("/academy")
def public_academy(db: Session = Depends(get_db)):
    return _academy_payload(db)


@public_router.get("/content")
def public_website_content(db: Session = Depends(get_db)):
    return _content_rows(db, published_only=True)


@admin_router.get("")
def admin_academy(
    user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    return _academy_payload(db)


@admin_router.get("/content")
def admin_website_content(
    user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    return _content_rows(db)


@admin_router.post("/content", status_code=201)
def create_website_content(
    payload: WebsiteContentCreate,
    user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    row = WebsiteContent(**payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    audit(db, user.id, "create_website_content", f"website_content:{row.id}", {"kind": row.kind})
    return {"id": row.id, "kind": row.kind, "is_published": row.is_published}


@admin_router.patch("/content/{content_id}")
def update_website_content(
    content_id: int,
    payload: WebsiteContentUpdate,
    user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    row = db.get(WebsiteContent, content_id)
    if not row:
        raise HTTPException(status_code=404, detail="Website content not found")
    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        setattr(row, field, value)
    db.commit()
    audit(db, user.id, "update_website_content", f"website_content:{row.id}", {"fields": list(updates)})
    return {"id": row.id, "kind": row.kind, "is_published": row.is_published}


@admin_router.delete("/content/{content_id}")
def delete_website_content(
    content_id: int,
    user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    row = db.get(WebsiteContent, content_id)
    if not row:
        raise HTTPException(status_code=404, detail="Website content not found")
    db.delete(row)
    db.commit()
    audit(db, user.id, "delete_website_content", f"website_content:{content_id}")
    return {"id": content_id, "deleted": True}


@admin_router.patch("/packages/{code}")
def update_package(
    code: str,
    payload: PackageUpdate,
    user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    package = db.query(PackagePlan).filter_by(code=code).first()
    if not package:
        raise HTTPException(status_code=404, detail="Package not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(package, field, value)
    db.commit()
    audit(db, user.id, "update_site_package", f"package:{code}", payload.model_dump(exclude_unset=True))
    return _academy_payload(db)


@admin_router.patch("/promotion")
def update_promotion(
    payload: PromotionUpdate,
    user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    campaign = db.get(PromotionCampaign, 1)
    if not campaign:
        raise HTTPException(status_code=503, detail="Promotion settings are not configured")
    updates = payload.model_dump(exclude_unset=True)
    starts_at = updates.get("starts_at", campaign.starts_at)
    ends_at = updates.get("ends_at", campaign.ends_at)
    if _as_utc(ends_at) <= _as_utc(starts_at):
        raise HTTPException(status_code=422, detail="Promotion end date must be after its start date")
    for field, value in updates.items():
        setattr(campaign, field, value)
    db.commit()
    audit(db, user.id, "update_site_promotion", "promotion:1", updates)
    return _academy_payload(db)


@admin_router.patch("/settings")
def update_academy_settings(
    payload: AcademySettingsUpdate,
    user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    settings = db.get(AcademySettings, 1)
    if not settings:
        raise HTTPException(status_code=503, detail="Academy programme settings are not configured")
    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        setattr(settings, field, value)
    db.commit()
    audit(db, user.id, "update_academy_settings", "academy:1", updates)
    return _academy_payload(db)
