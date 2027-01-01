import asyncio
import os
from pathlib import Path
from typing import Optional

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .auth import audit, create_session, get_current_user, require_roles, verify_password
from .database import Base, engine, get_db, initialize_database
from .models import (
    AcademySettings,
    Application,
    Assignment,
    Certificate,
    Cohort,
    Enrolment,
    Holding,
    Lesson,
    Notification,
    Payment,
    Portfolio,
    Programme,
    Submission,
    SupportTicket,
    SessionToken,
    Assessment,
    AssessmentResult,
    InternshipOpportunity,
    InternshipApplication,
    CmsPage,
    Course,
    Module,
    LessonVideo,
    VideoAsset,
    VideoCategory,
    VideoProgress,
    VideoView,
    VideoUpload,
    CohortInstructor,
    User,
    VirtualOrder,
)
from .seed import seed_demo

initialize_database()

from .database import SessionLocal
_seed_db = SessionLocal()
try:
    seed_demo(_seed_db)
finally:
    _seed_db.close()

app = FastAPI(title="NairaStock Academy Demo API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:5173").split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
from .video_routes import _promote_scheduled, router as video_router
app.include_router(video_router)
from .routes.academy_site import admin_router as academy_admin_router
from .routes.academy_site import public_router as academy_public_router
app.include_router(academy_public_router)
app.include_router(academy_admin_router)
_video_scheduler_task: asyncio.Task | None = None


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class ApplicationRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=255)
    email: EmailStr
    phone: str = Field(min_length=5, max_length=50)
    programme_id: int
    package: str = Field(pattern="^(Standard|Premium)$")


class PaymentStatusRequest(BaseModel):
    status: str = Field(pattern="^(Awaiting Verification|Verified|Rejected|Refunded)$")


class TicketRequest(BaseModel):
    subject: str = Field(min_length=3, max_length=255)
    message: str = Field(min_length=3, max_length=5000)


class OrderRequest(BaseModel):
    symbol: str = Field(min_length=1, max_length=20, pattern=r"^[A-Z0-9.-]+$")
    side: str = Field(pattern="^(BUY|SELL)$")
    quantity: int = Field(gt=0, le=10000)


class SubmissionRequest(BaseModel):
    assignment_id: int
    content: str = Field(min_length=3, max_length=10000)


@app.on_event("startup")
async def startup_seed():
    global _video_scheduler_task
    from .database import SessionLocal
    db = SessionLocal()
    try:
        seed_demo(db)
    finally:
        db.close()
    _video_scheduler_task = asyncio.create_task(_scheduled_video_worker())


async def _scheduled_video_worker():
    while True:
        db = SessionLocal()
        try:
            _promote_scheduled(db)
        finally:
            db.close()
        await asyncio.sleep(30)


@app.on_event("shutdown")
async def stop_video_scheduler():
    if _video_scheduler_task:
        _video_scheduler_task.cancel()
        try:
            await _video_scheduler_task
        except asyncio.CancelledError:
            pass


@app.get("/api/health")
def health():
    return {"status": "ok", "mode": "demonstration", "real_payments": False, "real_trades": False}


@app.post("/api/auth/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.lower()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        audit(db, None, "failed_login", f"user:{payload.email}")
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token = create_session(db, user.id)
    audit(db, user.id, "login", f"user:{user.id}")
    return {"token": token, "user": {"id": user.id, "name": user.full_name, "email": user.email, "role": user.role}}


@app.post("/api/auth/logout")
def logout(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.query(SessionToken).filter_by(user_id=user.id).delete()
    db.commit()
    audit(db, user.id, "logout", f"user:{user.id}")
    return {"status": "logged_out"}


@app.get("/api/auth/me")
def me(user: User = Depends(get_current_user)):
    return {"id": user.id, "name": user.full_name, "email": user.email, "role": user.role}


@app.get("/api/programmes")
def programmes(db: Session = Depends(get_db)):
    rows = db.query(Programme).filter(Programme.is_active == True).all()
    settings = db.get(AcademySettings, 1)
    return [
        {
            "id": row.id,
            "title": row.title,
            "description": row.description,
            "duration": row.duration,
            "delivery": settings.delivery_mode
            if settings and settings.programme_id == row.id
            else row.delivery,
        }
        for row in rows
    ]


@app.post("/api/applications")
def submit_application(payload: ApplicationRequest, db: Session = Depends(get_db)):
    if not db.get(Programme, payload.programme_id):
        raise HTTPException(status_code=404, detail="Programme not found")
    application = Application(
        full_name=payload.full_name,
        email=str(payload.email).lower(),
        phone=payload.phone,
        programme_id=payload.programme_id,
        package=payload.package,
        status="Submitted",
        is_demo=True,
    )
    db.add(application)
    db.commit()
    db.refresh(application)
    audit(db, None, "demo_application_submitted", f"application:{application.id}")
    return {"id": application.id, "status": application.status, "demo": True}


@app.get("/api/student/dashboard")
def student_dashboard(user: User = Depends(require_roles("Student"))):
    db = next(get_db())
    try:
        enrolment = db.query(Enrolment).filter(Enrolment.student_id == user.id).first()
        portfolio = db.query(Portfolio).filter(Portfolio.student_id == user.id).first()
        lessons = db.query(Lesson).all()[:3]
        assignments = db.query(Assignment).all()[:3]
        notifications = db.query(Notification).filter(Notification.user_id == user.id).all()[:5]
        return {
            "progress": enrolment.progress if enrolment else 0,
            "cohort": db.query(Cohort).filter(Cohort.id == enrolment.cohort_id).first().name if enrolment else None,
            "cash_balance": float(portfolio.cash_balance) if portfolio else 0,
            "lessons": [{"id": r.id, "title": r.title, "scheduled_at": r.scheduled_at} for r in lessons],
            "assignments": [{"id": r.id, "title": r.title, "due_at": r.due_at} for r in assignments],
            "notifications": [{"id": r.id, "title": r.title, "message": r.message, "is_read": r.is_read} for r in notifications],
        }
    finally:
        db.close()


@app.get("/api/ceo/overview")
def ceo_overview(user: User = Depends(require_roles("CEO", "Super Admin")) , db: Session = Depends(get_db)):
    applications = db.query(Application).count()
    active_students = db.query(Enrolment).filter(Enrolment.status == "Active").count()
    verified = db.query(Payment).filter(Payment.status == "Verified").all()
    revenue = sum(float(r.amount) for r in verified)
    open_tickets = db.query(SupportTicket).filter(SupportTicket.status == "Open").count()
    return {
        "applications": applications,
        "active_students": active_students,
        "demo_verified_revenue": revenue,
        "open_support_tickets": open_tickets,
        "programmes": db.query(Programme).filter(Programme.is_active == True).count(),
        "cohorts": db.query(Cohort).count(),
    }


@app.get("/api/admin/students")
def admin_students(user: User = Depends(require_roles("CEO", "Super Admin", "Administrator")), db: Session = Depends(get_db)):
    students = db.query(User).filter(User.role == "Student").all()
    return [{"id": s.id, "name": s.full_name, "email": s.email, "active": s.is_active} for s in students]


@app.get("/api/admin/applications")
def applications(user: User = Depends(require_roles("CEO", "Super Admin", "Administrator")), db: Session = Depends(get_db)):
    return [{"id": r.id, "name": r.full_name, "email": r.email, "package": r.package, "status": r.status} for r in db.query(Application).all()]


@app.patch("/api/admin/applications/{application_id}/status")
def application_status(application_id: int, status: str, user: User = Depends(require_roles("CEO", "Super Admin", "Administrator")), db: Session = Depends(get_db)):
    if status not in {"Submitted", "Admitted", "Rejected", "Waitlisted"}:
        raise HTTPException(status_code=400, detail="Invalid application status")
    record = db.get(Application, application_id)
    if not record:
        raise HTTPException(status_code=404, detail="Application not found")
    record.status = status
    db.commit()
    audit(db, user.id, "admission_decision", f"application:{application_id}", {"status": status})
    return {"id": record.id, "status": record.status}


@app.get("/api/finance/payments")
def finance_payments(user: User = Depends(require_roles("CEO", "Super Admin", "Finance Officer")), db: Session = Depends(get_db)):
    return [{"id": r.id, "amount": float(r.amount), "package": r.package, "status": r.status, "reference": r.reference, "demo": r.is_demo} for r in db.query(Payment).all()]


@app.patch("/api/finance/payments/{payment_id}")
def payment_status(payment_id: int, payload: PaymentStatusRequest, user: User = Depends(require_roles("CEO", "Super Admin", "Finance Officer")), db: Session = Depends(get_db)):
    payment = db.get(Payment, payment_id)
    if not payment:
        raise HTTPException(status_code=404, detail="Payment not found")
    payment.status = payload.status
    db.commit()
    audit(db, user.id, "payment_verification", f"payment:{payment_id}", {"status": payload.status})
    return {"id": payment.id, "status": payment.status}


@app.get("/api/student/portfolio")
def student_portfolio(user: User = Depends(require_roles("Student")), db: Session = Depends(get_db)):
    portfolio = db.query(Portfolio).filter(Portfolio.student_id == user.id).first()
    if not portfolio:
        raise HTTPException(status_code=404, detail="Portfolio not found")
    holdings = db.query(Holding).filter(Holding.portfolio_id == portfolio.id).all()
    market = {"MTNN": 252, "DANGCEM": 318, "AAPL": 196, "GTCO": 68, "ZENITH": 44}
    holdings_data = [
        {"symbol": h.symbol, "quantity": h.quantity, "average_price": float(h.average_price), "market_price": market.get(h.symbol, 100)}
        for h in holdings
    ]
    return {"cash_balance": float(portfolio.cash_balance), "holdings": holdings_data}


@app.post("/api/student/portfolio/orders")
def execute_virtual_order(payload: OrderRequest, user: User = Depends(require_roles("Student")), db: Session = Depends(get_db)):
    portfolio = db.query(Portfolio).filter(Portfolio.student_id == user.id).first()
    if not portfolio:
        raise HTTPException(status_code=404, detail="Portfolio not found")
    market = {"MTNN": 252, "DANGCEM": 318, "AAPL": 196, "GTCO": 68, "ZENITH": 44}
    price = market.get(payload.symbol, 100)
    cost = price * payload.quantity
    holding = db.query(Holding).filter(Holding.portfolio_id == portfolio.id, Holding.symbol == payload.symbol).first()
    if payload.side == "BUY":
        if float(portfolio.cash_balance) < cost:
            raise HTTPException(status_code=400, detail="Insufficient virtual cash")
        portfolio.cash_balance = float(portfolio.cash_balance) - cost
        if holding:
            total_quantity = holding.quantity + payload.quantity
            holding.average_price = ((float(holding.average_price) * holding.quantity) + cost) / total_quantity
            holding.quantity = total_quantity
        else:
            db.add(Holding(portfolio_id=portfolio.id, symbol=payload.symbol, quantity=payload.quantity, average_price=price))
    else:
        if not holding or holding.quantity < payload.quantity:
            raise HTTPException(status_code=400, detail="Insufficient virtual holdings")
        holding.quantity -= payload.quantity
        portfolio.cash_balance = float(portfolio.cash_balance) + cost
        if holding.quantity == 0:
            db.delete(holding)
    db.add(VirtualOrder(portfolio_id=portfolio.id, symbol=payload.symbol, side=payload.side, quantity=payload.quantity, price=price, is_demo=True))
    db.commit()
    audit(db, user.id, "virtual_trade", f"{payload.side}:{payload.symbol}", {"quantity": payload.quantity, "demo": True})
    return {"status": "executed", "symbol": payload.symbol, "side": payload.side, "quantity": payload.quantity, "price": price, "demo": True}


@app.get("/api/student/certificates")
def student_certificates(user: User = Depends(require_roles("Student")), db: Session = Depends(get_db)):
    rows = db.query(Certificate).filter(Certificate.student_id == user.id).all()
    return [{"id": r.id, "certificate_number": r.certificate_number, "status": r.status, "issued_at": r.issued_at} for r in rows]


@app.get("/api/support/tickets")
def tickets(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role in {"Support Staff", "Administrator", "CEO", "Super Admin"}:
        rows = db.query(SupportTicket).all()
    else:
        rows = db.query(SupportTicket).filter(SupportTicket.student_id == user.id).all()
    return [{"id": r.id, "subject": r.subject, "message": r.message, "status": r.status} for r in rows]


@app.post("/api/support/tickets")
def create_ticket(payload: TicketRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ticket = SupportTicket(student_id=user.id, subject=payload.subject, message=payload.message)
    db.add(ticket)
    db.commit()
    db.refresh(ticket)
    audit(db, user.id, "support_ticket_created", f"ticket:{ticket.id}")
    return {"id": ticket.id, "status": ticket.status}


@app.get("/api/audit")
def audit_log(user: User = Depends(require_roles("CEO", "Super Admin")), db: Session = Depends(get_db)):
    from .models import AuditLog
    rows = db.query(AuditLog).order_by(AuditLog.id.desc()).limit(100).all()
    return [{"id": r.id, "actor_id": r.actor_id, "action": r.action, "resource": r.resource, "metadata": r.metadata_json, "created_at": r.created_at.isoformat()} for r in rows]


@app.get("/api/certificates/verify/{certificate_number}")
def verify_certificate(certificate_number: str, db: Session = Depends(get_db)):
    certificate = db.query(Certificate).filter(Certificate.certificate_number == certificate_number).first()
    if not certificate:
        raise HTTPException(status_code=404, detail="Certificate not found")
    return {"certificate_number": certificate.certificate_number, "status": certificate.status, "demo": True, "issued_at": certificate.issued_at or None}


@app.post("/api/student/assignments/submit")
def submit_assignment(payload: SubmissionRequest, user: User = Depends(require_roles("Student")), db: Session = Depends(get_db)):
    assignment = db.get(Assignment, payload.assignment_id)
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")
    existing = db.query(Submission).filter(Submission.assignment_id == payload.assignment_id, Submission.student_id == user.id).first()
    if existing:
        existing.content = payload.content
        existing.status = "Submitted"
    else:
        db.add(Submission(assignment_id=payload.assignment_id, student_id=user.id, content=payload.content))
    db.commit()
    audit(db, user.id, "assignment_submission", f"assignment:{payload.assignment_id}")
    return {"status": "submitted", "demo": True}


@app.get("/api/internships")
def internships(db: Session = Depends(get_db)):
    return [{"id": r.id, "title": r.title, "organisation": r.organisation, "description": r.description, "status": r.status} for r in db.query(InternshipOpportunity).filter(InternshipOpportunity.status == "Open").all()]


@app.post("/api/internships/{opportunity_id}/apply")
def apply_internship(opportunity_id: int, user: User = Depends(require_roles("Student")), db: Session = Depends(get_db)):
    opportunity = db.get(InternshipOpportunity, opportunity_id)
    if not opportunity or opportunity.status != "Open":
        raise HTTPException(status_code=404, detail="Opportunity not found")
    existing = db.query(InternshipApplication).filter(InternshipApplication.opportunity_id == opportunity_id, InternshipApplication.student_id == user.id).first()
    if existing:
        return {"status": existing.status, "demo": True}
    db.add(InternshipApplication(opportunity_id=opportunity_id, student_id=user.id))
    db.commit()
    audit(db, user.id, "internship_application", f"internship:{opportunity_id}")
    return {"status": "Submitted", "demo": True}


@app.get("/api/cms/{slug}")
def cms_page(slug: str, db: Session = Depends(get_db)):
    page = db.query(CmsPage).filter(CmsPage.slug == slug, CmsPage.is_published == True).first()
    if not page:
        raise HTTPException(status_code=404, detail="Page not found")
    return {"slug": page.slug, "title": page.title, "content": page.content}


@app.post("/api/demo/reset")
def reset_demo(user: User = Depends(require_roles("CEO", "Super Admin")), db: Session = Depends(get_db)):
    for table in reversed(Base.metadata.sorted_tables):
        db.execute(table.delete())
    db.commit()
    seed_demo(db)
    audit(db, user.id, "demo_reset", "system")
    return {"status": "reset", "demo": True}


frontend_dist = Path(__file__).resolve().parents[2] / "dist"
if frontend_dist.exists():
    app.mount("/", StaticFiles(directory=str(frontend_dist), html=True), name="frontend")
