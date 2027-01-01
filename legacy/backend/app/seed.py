from datetime import date, datetime, timezone

from sqlalchemy.orm import Session

from .auth import hash_password
from .models import (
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
    User,
    VirtualOrder,
    Assessment,
    InternshipOpportunity,
    CmsPage,
    Course,
    Module,
    VideoCategory,
    CohortInstructor,
    AcademySettings,
    PackagePlan,
    PromotionCampaign,
    WebsiteContent,
)


DEMO_ACCOUNTS = {
    "ceo@demo.nairastock.com": ("Founder Demo", "CEO"),
    "admin@demo.nairastock.com": ("Operations Demo", "Administrator"),
    "finance@demo.nairastock.com": ("Finance Demo", "Finance Officer"),
    "instructor@demo.nairastock.com": ("Tutor Demo", "Instructor"),
    "student@demo.nairastock.com": ("Ada Demo", "Student"),
}


def seed_demo(db: Session):
    users = {}
    for email, (name, role) in DEMO_ACCOUNTS.items():
        user = db.query(User).filter(User.email == email).first()
        if not user:
            user = User(
                email=email,
                full_name=name,
                password_hash=hash_password("Demo1234!"),
                role=role,
                is_active=True,
            )
            db.add(user)
            db.flush()
        users[role] = user

    if db.query(Programme).count() == 0:
        programmes = [
            Programme(
                title="Stock Market & Investment Bootcamp",
                description="A three-month practical programme covering Nigerian and global markets, portfolio building, fundamental and technical analysis, risk management and charting.",
                duration="3 months",
                delivery="Online",
            ),
            Programme(
                title="Financial Literacy Foundations",
                description="A beginner-friendly introduction to personal finance, saving, investing and long-term financial decision making.",
                duration="6 weeks",
                delivery="Online",
                is_active=False,
            ),
        ]
        db.add_all(programmes)
        db.flush()
        db.add_all([
            Cohort(programme_id=programmes[0].id, name="Cohort 2 Demo", status="Active", start_date="2026-01-12"),
            Cohort(programme_id=programmes[1].id, name="Finance Foundations Demo", status="Recruiting", start_date="2027-01-18"),
        ])
        db.flush()

        bootcamp = db.query(Cohort).filter(Cohort.name == "Cohort 2 Demo").first()
        student = users["Student"]
        db.add(Enrolment(student_id=student.id, cohort_id=bootcamp.id, status="Active", progress=68))
        db.add(Lesson(cohort_id=bootcamp.id, title="Understanding Market Structure", content="Learn price action, market participants and the purpose of a stock exchange.", scheduled_at="2026-12-28 18:00"))
        db.add(Lesson(cohort_id=bootcamp.id, title="Building a Risk Framework", content="Explore position sizing, diversification and downside protection.", scheduled_at="2026-12-30 18:00"))
        db.add(Assignment(cohort_id=bootcamp.id, title="Capstone Portfolio Brief", instructions="Create a fictional diversified portfolio and explain your risk decisions.", due_at="2027-01-10"))

        portfolio = Portfolio(student_id=student.id, cash_balance=725000)
        db.add(portfolio)
        db.flush()
        db.add_all([
            Holding(portfolio_id=portfolio.id, symbol="MTNN", quantity=120, average_price=245),
            Holding(portfolio_id=portfolio.id, symbol="DANGCEM", quantity=60, average_price=320),
            Holding(portfolio_id=portfolio.id, symbol="AAPL", quantity=8, average_price=188),
        ])
        db.add(VirtualOrder(portfolio_id=portfolio.id, symbol="MTNN", side="BUY", quantity=20, price=250, is_demo=True))

    student = users["Student"]
    if db.query(Application).count() == 0:
        programme = db.query(Programme).first()
        db.add_all([
            Application(full_name="Tobi Demo", email="tobi@example.demo", phone="+234 800 000 0001", programme_id=programme.id, package="Standard", status="Submitted"),
            Application(full_name="Zainab Demo", email="zainab@example.demo", phone="+234 800 000 0002", programme_id=programme.id, package="Premium", status="Admitted"),
        ])
    if db.query(Payment).count() == 0:
        db.add_all([
            Payment(application_id=1, amount=5000, package="Standard", status="Awaiting Verification", reference="DEMO-STD-001"),
            Payment(application_id=2, amount=10000, package="Premium", status="Verified", reference="DEMO-PREM-002"),
        ])
    if db.query(Notification).count() == 0:
        db.add_all([
            Notification(user_id=student.id, title="Welcome to NairaStock Academy", message="Explore the demo learning environment and virtual portfolio."),
            Notification(user_id=student.id, title="New lesson scheduled", message="Understanding Market Structure starts on 28 December."),
        ])
    if db.query(SupportTicket).count() == 0:
        db.add(SupportTicket(student_id=student.id, subject="Demo timetable clarification", message="Where can I find the upcoming live session link?", status="Open"))
    if db.query(Certificate).count() == 0:
        db.add(Certificate(student_id=student.id, certificate_number="NSA-DEMO-2026-0001", status="Eligible", issued_at=""))
    bootcamp = db.query(Cohort).filter(Cohort.name == "Cohort 2 Demo").first()
    if bootcamp and db.query(Assessment).count() == 0:
        db.add(Assessment(cohort_id=bootcamp.id, title="Risk Management Fundamentals", instructions="Complete the fictional scenario assessment.", pass_mark=60))
    legacy_programme = db.query(Programme).filter_by(
        title="Financial Literacy Foundations",
        description="A beginner-friendly introduction to personal finance, saving, investing and long-term financial decision making.",
    ).first()
    if legacy_programme:
        legacy_programme.is_active = False
    for sample_opportunity in db.query(InternshipOpportunity).filter_by(organisation="Fictional Partner Demo", status="Open"):
        sample_opportunity.status = "Closed"
    if db.query(CmsPage).count() == 0:
        db.add_all([
            CmsPage(slug="about", title="About NairaStock Academy", content="This is demonstration content for the academy website."),
            CmsPage(slug="privacy", title="Privacy Notice", content="Demo-only information; never submit real credentials or personal data."),
        ])
    bootcamp = db.query(Cohort).filter(Cohort.name == "Cohort 2 Demo").first()
    if bootcamp:
        instructor = users["Instructor"]
        if not db.query(CohortInstructor).filter_by(instructor_id=instructor.id, cohort_id=bootcamp.id).first():
            db.add(CohortInstructor(instructor_id=instructor.id, cohort_id=bootcamp.id))
        course = db.query(Course).filter(Course.programme_id == bootcamp.programme_id).first()
        if not course:
            course = Course(programme_id=bootcamp.programme_id, title="Market Foundations", description="Core market concepts and applied portfolio learning.", order_index=1)
            db.add(course)
            db.flush()
        module = db.query(Module).filter(Module.course_id == course.id).first()
        if not module:
            module = Module(course_id=course.id, title="Market Structure", order_index=1)
            db.add(module)
            db.flush()
        for index, lesson in enumerate(db.query(Lesson).filter(Lesson.cohort_id == bootcamp.id).order_by(Lesson.id).all(), start=1):
            lesson.module_id = lesson.module_id or module.id
            lesson.order_index = lesson.order_index or index
    for category_name in (
        "Course lesson",
        "Recorded classroom session",
        "Practical demonstration",
        "Fundamental analysis",
        "Technical analysis",
        "Risk management",
        "Charting",
        "Portfolio setup",
        "Academy announcement",
    ):
        if not db.query(VideoCategory).filter(VideoCategory.name == category_name).first():
            db.add(VideoCategory(name=category_name))
    programme = db.query(Programme).filter(
        Programme.title == "Stock Market & Investment Bootcamp"
    ).first()
    if programme and not db.get(AcademySettings, 1):
        db.add(AcademySettings(
            id=1,
            programme_id=programme.id,
            tagline="Build practical understanding of Nigerian and global stock markets.",
            sessions_per_week=2,
            delivery_mode="100% online",
            internship_eligibility=(
                "Research analyst internship and industry mentorship opportunities may be "
                "available to qualifying graduates; placement is not guaranteed."
            ),
            certificate_requirement=(
                "A certificate is awarded after successful completion of the programme "
                "and its capstone requirements."
            ),
        ))
    package_defaults = (
        (
            "standard",
            "Standard",
            10000,
            [
                "Live online classes",
                "Structured learning materials",
                "Group discussions and practical education",
                "Access to the learning community",
                "Certificate after successful completion",
            ],
            1,
        ),
        (
            "premium",
            "Premium",
            20000,
            [
                "Everything in Standard",
                "One-to-one mentorship sessions",
                "Interactive live trading sessions",
                "Additional practical guidance",
                "Personalised support",
            ],
            2,
        ),
    )
    for code, name, base_price, features, order_index in package_defaults:
        if not db.query(PackagePlan).filter_by(code=code).first():
            db.add(PackagePlan(
                code=code,
                name=name,
                base_price=base_price,
                features=features,
                order_index=order_index,
            ))
    standard_package = db.query(PackagePlan).filter_by(code="standard").first()
    legacy_standard_benefits = [
        "Online classes, two sessions weekly",
        "Structured learning materials",
        "Group discussions and practical education",
        "Access to the learning community",
        "Certificate after successful completion",
    ]
    if standard_package and standard_package.features == legacy_standard_benefits:
        standard_package.features = [
            "Live online classes",
            *legacy_standard_benefits[1:],
        ]
    if not db.get(PromotionCampaign, 1):
        db.add(PromotionCampaign(
            id=1,
            discount_percent=50,
            partner_name="PSA Investment",
            starts_at=datetime(2026, 12, 1, tzinfo=timezone.utc),
            ends_at=datetime(2026, 12, 31, 22, 59, 59, tzinfo=timezone.utc),
            is_enabled=True,
        ))
    website_content_defaults = (
        (
            "curriculum",
            "Nigerian and global markets",
            "Markets",
            "Understand exchanges, market participants and listed securities.",
            "Study Nigerian and international markets, market participants, exchanges and investment instruments.",
            1,
        ),
        (
            "curriculum",
            "Fundamental analysis",
            "Company research",
            "Learn to examine businesses and the information behind investment decisions.",
            "Explore company reports, business performance and the questions investors ask before forming a view.",
            2,
        ),
        (
            "curriculum",
            "Technical analysis and charting",
            "Price and charts",
            "Use historical price structure and chart tools as aids to analysis.",
            "Study price structure and common charting tools as aids to analysis, not guarantees of future returns.",
            3,
        ),
        (
            "curriculum",
            "Risk management and portfolio practice",
            "Risk and portfolios",
            "Practise diversification, position sizing and disciplined decision-making.",
            "Learn risk management, portfolio setup, diversification and position sizing using a fictional practice environment.",
            4,
        ),
        (
            "article",
            "Start with the business, not the ticker",
            "Fundamental analysis",
            "A company name and a rising share price are not an investment thesis.",
            "Begin by understanding what the business does, how it earns revenue and what could weaken that business.",
            1,
        ),
        (
            "article",
            "Make risk part of the plan",
            "Risk management",
            "Define risk before considering a portfolio position.",
            "Before considering a position, define the amount of loss you can tolerate, how it fits with the rest of a portfolio and what evidence would change your view.",
            2,
        ),
        (
            "article",
            "Read a chart with context",
            "Technical analysis",
            "Historical price and volume help organise observations, but cannot guarantee future movement.",
            "Charts describe historical price and volume. They can help organise observations, but they do not explain every move or guarantee what happens next.",
            3,
        ),
        (
            "faq",
            "What does NairaStock Academy teach?",
            "Programme",
            "",
            "The bootcamp covers Nigerian and international markets, fundamental and technical analysis, risk management, charting and portfolio concepts.",
            1,
        ),
        (
            "faq",
            "Is this investment advice or a way to trade real money?",
            "Safety",
            "",
            "No. This is a financial-education demonstration. Portfolio activity is simulated, real trades and payments are disabled, and nothing here is a personal recommendation.",
            2,
        ),
        (
            "faq",
            "What is the difference between Standard and Premium?",
            "Packages",
            "",
            "Standard includes online classes, learning materials and the learning community. Premium adds one-to-one mentorship, interactive sessions, additional practical guidance and personalised support. Confirm current delivery details with the academy.",
            3,
        ),
        (
            "faq",
            "Are internships, mentorship and live classes guaranteed?",
            "Availability",
            "",
            "Internship and mentorship opportunities may be available to qualifying graduates; placement is not guaranteed. This demonstration does not provide an integrated live classroom.",
            4,
        ),
    )
    for kind, title, category, summary, body, sort_order in website_content_defaults:
        if not db.query(WebsiteContent).filter_by(kind=kind, title=title).first():
            db.add(WebsiteContent(
                kind=kind,
                title=title,
                category=category,
                summary=summary,
                body=body,
                sort_order=sort_order,
                is_published=True,
            ))
    db.commit()
