import os
import tempfile
import sys
from pathlib import Path
from datetime import datetime, timedelta, timezone
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
_TEST_DATABASE_DIRECTORY = tempfile.TemporaryDirectory()
os.environ["NAIRASTOCK_DATABASE_URL"] = f"sqlite:///{Path(_TEST_DATABASE_DIRECTORY.name, 'test.db').as_posix()}"

from fastapi.testclient import TestClient

import app.main as main
from app.database import SessionLocal, engine
from app import video_storage


client = TestClient(main.app)


@pytest.fixture(scope="session", autouse=True)
def dispose_test_database():
    yield
    engine.dispose()
    _TEST_DATABASE_DIRECTORY.cleanup()


def test_health_is_demo_only():
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["mode"] == "demonstration"
    assert response.json()["real_payments"] is False
    assert response.json()["real_trades"] is False


def test_public_programmes_are_database_backed():
    response = client.get("/api/programmes")
    assert response.status_code == 200
    assert any(row["title"] == "Stock Market & Investment Bootcamp" for row in response.json())
    assert all(row["title"] != "Financial Literacy Foundations" for row in response.json())
    assert client.get("/api/internships").json() == []


def test_public_academy_uses_flyer_package_terms_and_configured_promotion():
    response = client.get("/api/public/academy")
    assert response.status_code == 200
    academy = response.json()
    assert academy["programme"]["title"] == "Stock Market & Investment Bootcamp"
    assert academy["programme"]["duration"] == "3 months"
    assert academy["programme"]["sessions_per_week"] == 2
    assert academy["promotion"]["discount_percent"] == 50
    assert academy["promotion"]["partner_name"] == "PSA Investment"
    assert [package["price"] for package in academy["packages"]] == [5000, 10000]
    assert "bank" not in response.text.lower()


def test_admin_package_changes_are_persisted_and_student_cannot_edit_them():
    student_login = client.post(
        "/api/auth/login",
        json={"email": "student@demo.nairastock.com", "password": "Demo1234!"},
    )
    denied = client.patch(
        "/api/admin/site/packages/standard",
        headers={"Authorization": f"Bearer {student_login.json()['token']}"},
        json={"base_price": 12000},
    )
    assert denied.status_code == 403

    admin_login = client.post(
        "/api/auth/login",
        json={"email": "admin@demo.nairastock.com", "password": "Demo1234!"},
    )
    headers = {"Authorization": f"Bearer {admin_login.json()['token']}"}
    changed = client.patch(
        "/api/admin/site/packages/standard",
        headers=headers,
        json={"base_price": 12000, "features": ["Updated demo benefit"]},
    )
    assert changed.status_code == 200
    standard = next(row for row in changed.json()["packages"] if row["code"] == "standard")
    assert standard["base_price"] == 12000
    assert standard["price"] == 6000
    assert standard["features"] == ["Updated demo benefit"]

    restored = client.patch(
        "/api/admin/site/packages/standard",
        headers=headers,
        json={
            "base_price": 10000,
            "features": [
                "Live online classes",
                "Structured learning materials",
                "Group discussions and practical education",
                "Access to the learning community",
                "Certificate after successful completion",
            ],
        },
    )
    assert restored.status_code == 200


def test_expired_promotion_returns_base_prices_and_rejects_invalid_dates():
    admin_login = client.post(
        "/api/auth/login",
        json={"email": "admin@demo.nairastock.com", "password": "Demo1234!"},
    )
    headers = {"Authorization": f"Bearer {admin_login.json()['token']}"}
    try:
        expired = client.patch(
            "/api/admin/site/promotion",
            headers=headers,
            json={
                "is_enabled": True,
                "discount_percent": 50,
                "starts_at": "2020-01-01T00:00:00Z",
                "ends_at": "2020-01-31T23:59:59Z",
            },
        )
        assert expired.status_code == 200
        assert expired.json()["promotion"]["is_active"] is False
        assert [row["price"] for row in expired.json()["packages"]] == [10000, 20000]

        invalid = client.patch(
            "/api/admin/site/promotion",
            headers=headers,
            json={
                "starts_at": "2027-01-01T00:00:00Z",
                "ends_at": "2026-12-31T00:00:00Z",
            },
        )
        assert invalid.status_code == 422
    finally:
        client.patch(
            "/api/admin/site/promotion",
            headers=headers,
            json={
                "discount_percent": 50,
                "partner_name": "PSA Investment",
                "starts_at": "2026-12-01T00:00:00Z",
                "ends_at": "2026-12-31T22:59:59Z",
                "is_enabled": True,
            },
        )


def test_admin_programme_content_updates_public_schedule():
    admin_login = client.post(
        "/api/auth/login",
        json={"email": "admin@demo.nairastock.com", "password": "Demo1234!"},
    )
    headers = {"Authorization": f"Bearer {admin_login.json()['token']}"}
    original = client.get("/api/admin/site", headers=headers).json()
    try:
        updated = client.patch(
            "/api/admin/site/settings",
            headers=headers,
            json={
                "tagline": "Learn markets through guided practice.",
                "sessions_per_week": 3,
                "delivery_mode": "Hybrid classes",
            },
        )
        assert updated.status_code == 200
        assert updated.json()["programme"]["sessions_per_week"] == 3
        programme = next(
            row for row in client.get("/api/programmes").json()
            if row["id"] == updated.json()["programme"]["id"]
        )
        assert programme["delivery"] == "Hybrid classes"
    finally:
        client.patch(
            "/api/admin/site/settings",
            headers=headers,
            json={
                "tagline": original["programme"]["tagline"],
                "sessions_per_week": original["programme"]["sessions_per_week"],
                "delivery_mode": original["programme"]["delivery"],
                "internship_eligibility": original["internship_eligibility"],
                "certificate_requirement": original["certificate_requirement"],
            },
        )


def test_website_content_draft_publish_edit_delete_workflow():
    student_login = client.post(
        "/api/auth/login",
        json={"email": "student@demo.nairastock.com", "password": "Demo1234!"},
    )
    denied = client.post(
        "/api/admin/site/content",
        headers={"Authorization": f"Bearer {student_login.json()['token']}"},
        json={"kind": "faq", "title": "Test question", "body": "A private draft.", "is_published": True},
    )
    assert denied.status_code == 403

    admin_login = client.post(
        "/api/auth/login",
        json={"email": "admin@demo.nairastock.com", "password": "Demo1234!"},
    )
    headers = {"Authorization": f"Bearer {admin_login.json()['token']}"}
    created = client.post(
        "/api/admin/site/content",
        headers=headers,
        json={
            "kind": "faq",
            "title": "Demo FAQ workflow",
            "category": "Testing",
            "body": "Draft answer.",
            "is_published": False,
        },
    )
    assert created.status_code == 201
    content_id = created.json()["id"]
    assert all(row["title"] != "Demo FAQ workflow" for row in client.get("/api/public/content").json()["faqs"])

    published = client.patch(
        f"/api/admin/site/content/{content_id}",
        headers=headers,
        json={"body": "Published answer.", "is_published": True},
    )
    assert published.status_code == 200
    public_faq = next(
        row for row in client.get("/api/public/content").json()["faqs"]
        if row["id"] == content_id
    )
    assert public_faq["body"] == "Published answer."

    deleted = client.delete(f"/api/admin/site/content/{content_id}", headers=headers)
    assert deleted.status_code == 200
    assert deleted.json()["deleted"] is True


def test_demo_login_and_student_dashboard():
    response = client.post("/api/auth/login", json={"email": "student@demo.nairastock.com", "password": "Demo1234!"})
    assert response.status_code == 200
    token = response.json()["token"]
    dashboard = client.get("/api/student/dashboard", headers={"Authorization": f"Bearer {token}"})
    assert dashboard.status_code == 200
    assert dashboard.json()["cohort"]


def test_inactive_internships_are_not_listed_or_open_to_applications():
    assert client.get("/api/internships").json() == []
    student_login = client.post(
        "/api/auth/login",
        json={"email": "student@demo.nairastock.com", "password": "Demo1234!"},
    )
    response = client.post(
        "/api/internships/1/apply",
        headers={"Authorization": f"Bearer {student_login.json()['token']}"},
    )
    assert response.status_code == 404


def test_role_permission_is_enforced():
    login = client.post("/api/auth/login", json={"email": "student@demo.nairastock.com", "password": "Demo1234!"})
    token = login.json()["token"]
    response = client.get("/api/ceo/overview", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 403


def test_virtual_order_is_demo_only_and_validated():
    login = client.post("/api/auth/login", json={"email": "student@demo.nairastock.com", "password": "Demo1234!"})
    token = login.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}
    response = client.post("/api/student/portfolio/orders", headers=headers, json={"symbol": "MTNN", "side": "BUY", "quantity": 1})
    assert response.status_code == 200
    assert response.json()["demo"] is True


def test_video_upload_publish_access_playback_progress_and_delete(monkeypatch, tmp_path, request):
    monkeypatch.setattr(video_storage, "MEDIA_ROOT", tmp_path)
    admin_login = client.post("/api/auth/login", json={"email": "admin@demo.nairastock.com", "password": "Demo1234!"})
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['token']}"}
    video_id = None

    def cleanup():
        if video_id:
            client.patch(f"/api/admin/video-library/videos/{video_id}", headers=admin_headers, json={"status": "Unpublished"})
            client.delete(f"/api/admin/video-library/videos/{video_id}", headers=admin_headers)

    request.addfinalizer(cleanup)
    student_login = client.post("/api/auth/login", json={"email": "student@demo.nairastock.com", "password": "Demo1234!"})
    student_headers = {"Authorization": f"Bearer {student_login.json()['token']}"}
    structure = client.get("/api/admin/video-library/structure", headers=admin_headers).json()
    lesson = structure["lessons"][0]
    category = next(row for row in structure["categories"] if row["name"] == "Course lesson")
    mp4 = b"\x00\x00\x00\x18ftypisom" + b"\x00" * 32

    upload = client.post(
        "/api/admin/video-library/videos",
        headers=admin_headers,
        data={
            "title": "Demo access-controlled lesson",
            "description": "Fictional test content",
            "lesson_id": str(lesson["id"]),
            "category_id": str(category["id"]),
            "package_access": "Premium",
            "status": "Draft",
            "sort_order": "1",
        },
        files={"video_file": ("lesson.mp4", mp4, "video/mp4")},
    )
    assert upload.status_code == 200, upload.text
    video_id = upload.json()["id"]

    premium = client.patch(
        f"/api/admin/video-library/videos/{video_id}",
        headers=admin_headers,
        json={"status": "Published"},
    )
    assert premium.status_code == 200
    denied = client.get(f"/api/student/videos/{video_id}", headers=student_headers)
    assert denied.status_code == 404

    published = client.patch(
        f"/api/admin/video-library/videos/{video_id}",
        headers=admin_headers,
        json={"package_access": "Standard"},
    )
    assert published.status_code == 200
    detail = client.get(f"/api/student/videos/{video_id}", headers=student_headers)
    assert detail.status_code == 200
    playback = detail.json()["playback_url"]
    stream = client.get(playback, headers={"Range": "bytes=4-11"})
    assert stream.status_code == 206
    assert stream.content == mp4[4:12]
    assert stream.headers["content-range"] == f"bytes 4-11/{len(mp4)}"

    progress = client.put(
        f"/api/student/videos/{video_id}/progress",
        headers=student_headers,
        json={"position_seconds": 84, "duration_seconds": 100, "notes": "Risk first", "bookmarked": True},
    )
    assert progress.status_code == 200
    assert progress.json()["completed"] is False
    completed = client.put(
        f"/api/student/videos/{video_id}/progress",
        headers=student_headers,
        json={"position_seconds": 85, "duration_seconds": 100},
    )
    assert completed.json()["completed"] is True

    blocked_delete = client.delete(f"/api/admin/video-library/videos/{video_id}", headers=admin_headers)
    assert blocked_delete.status_code == 409
    unpublished = client.patch(
        f"/api/admin/video-library/videos/{video_id}",
        headers=admin_headers,
        json={"status": "Unpublished"},
    )
    assert unpublished.status_code == 200
    deleted = client.delete(f"/api/admin/video-library/videos/{video_id}", headers=admin_headers)
    assert deleted.status_code == 200
    video_id = None


def test_invalid_video_file_is_rejected_and_upload_failure_is_recorded():
    login = client.post("/api/auth/login", json={"email": "admin@demo.nairastock.com", "password": "Demo1234!"})
    headers = {"Authorization": f"Bearer {login.json()['token']}"}
    structure = client.get("/api/admin/video-library/structure", headers=headers).json()
    lesson = structure["lessons"][0]
    category = next(row for row in structure["categories"] if row["name"] == "Course lesson")
    response = client.post(
        "/api/admin/video-library/videos",
        headers=headers,
        data={"title": "Invalid media test", "lesson_id": lesson["id"], "category_id": category["id"]},
        files={"video_file": ("not-a-video.mp4", b"not an mp4 file", "video/mp4")},
    )
    assert response.status_code == 415
    library = client.get("/api/admin/video-library", headers=headers)
    assert library.status_code == 200
    assert library.json()["stats"]["Failed"] >= 1


def test_instructor_recordings_are_assigned_cohort_drafts(request):
    login = client.post("/api/auth/login", json={"email": "instructor@demo.nairastock.com", "password": "Demo1234!"})
    headers = {"Authorization": f"Bearer {login.json()['token']}"}
    admin_login = client.post("/api/auth/login", json={"email": "admin@demo.nairastock.com", "password": "Demo1234!"})
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['token']}"}
    video_id = None

    def cleanup():
        if video_id:
            client.delete(f"/api/admin/video-library/videos/{video_id}", headers=admin_headers)

    request.addfinalizer(cleanup)
    structure = client.get("/api/instructor/recording-structure", headers=headers)
    assert structure.status_code == 200
    assert structure.json()["lessons"]
    lesson = structure.json()["lessons"][0]
    mp4 = b"\x00\x00\x00\x18ftypisom" + b"\x00" * 24
    uploaded = client.post(
        "/api/admin/video-library/videos",
        headers=headers,
        data={
            "title": "Instructor review draft",
            "lesson_id": str(lesson["id"]),
            "category_id": str(structure.json()["recording_category"]),
            "cohort_id": str(lesson["cohort_id"]),
            "status": "Draft",
        },
        files={"video_file": ("class.mp4", mp4, "video/mp4")},
    )
    assert uploaded.status_code == 200, uploaded.text
    video_id = uploaded.json()["id"]
    forbidden = client.patch(
        f"/api/admin/video-library/videos/{video_id}",
        headers=headers,
        json={"status": "Published"},
    )
    assert forbidden.status_code == 403
    deleted = client.delete(f"/api/admin/video-library/videos/{video_id}", headers=admin_headers)
    assert deleted.status_code == 200
    video_id = None


def test_scheduled_video_publishes_when_its_time_arrives(monkeypatch, tmp_path, request):
    monkeypatch.setattr(video_storage, "MEDIA_ROOT", tmp_path)
    admin_login = client.post("/api/auth/login", json={"email": "admin@demo.nairastock.com", "password": "Demo1234!"})
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['token']}"}
    student_login = client.post("/api/auth/login", json={"email": "student@demo.nairastock.com", "password": "Demo1234!"})
    student_headers = {"Authorization": f"Bearer {student_login.json()['token']}"}
    video_id = None

    def cleanup():
        if video_id:
            client.patch(f"/api/admin/video-library/videos/{video_id}", headers=admin_headers, json={"status": "Unpublished"})
            client.delete(f"/api/admin/video-library/videos/{video_id}", headers=admin_headers)

    request.addfinalizer(cleanup)
    structure = client.get("/api/admin/video-library/structure", headers=admin_headers).json()
    lesson = structure["lessons"][0]
    category = next(row for row in structure["categories"] if row["name"] == "Course lesson")
    mp4 = b"\x00\x00\x00\x18ftypisom" + b"\x00" * 24
    uploaded = client.post(
        "/api/admin/video-library/videos",
        headers=admin_headers,
        data={
            "title": "Scheduled publication test",
            "lesson_id": str(lesson["id"]),
            "category_id": str(category["id"]),
            "package_access": "Standard",
        },
        files={"video_file": ("scheduled.mp4", mp4, "video/mp4")},
    )
    assert uploaded.status_code == 200, uploaded.text
    video_id = uploaded.json()["id"]
    future_time = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()
    scheduled = client.patch(
        f"/api/admin/video-library/videos/{video_id}",
        headers=admin_headers,
        json={"status": "Scheduled", "publish_at": future_time},
    )
    assert scheduled.status_code == 200
    assert scheduled.json()["status"] == "Scheduled"

    from app.database import SessionLocal
    from app.models import LessonVideo
    db = SessionLocal()
    try:
        video = db.get(LessonVideo, video_id)
        video.publish_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        db.commit()
    finally:
        db.close()

    student_videos = client.get("/api/student/videos", headers=student_headers)
    assert student_videos.status_code == 200
    assert any(row["id"] == video_id and row["status"] == "Published" for row in student_videos.json())
    client.patch(f"/api/admin/video-library/videos/{video_id}", headers=admin_headers, json={"status": "Unpublished"})
    assert client.delete(f"/api/admin/video-library/videos/{video_id}", headers=admin_headers).status_code == 200
    video_id = None
