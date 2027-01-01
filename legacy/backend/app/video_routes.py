import hashlib
import hmac
import mimetypes
import os
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from .auth import SESSION_HOURS, SESSION_SECRET, audit, get_current_user, require_roles
from .database import get_db
from .models import (
    Cohort,
    CohortInstructor,
    Course,
    Enrolment,
    Lesson,
    LessonVideo,
    Module,
    Programme,
    User,
    VideoAsset,
    VideoCategory,
    VideoProgress,
    VideoUpload,
    VideoView,
)
from .video_storage import MEDIA_ROOT, new_storage_key, storage_path, storage_usage

router = APIRouter(prefix="/api")
VIDEO_ROLES = ("CEO", "Super Admin", "Administrator")
VIDEO_UPLOAD_ROLES = (*VIDEO_ROLES, "Instructor")
MAX_VIDEO_BYTES = int(os.getenv("NAIRASTOCK_MAX_VIDEO_BYTES", str(500 * 1024 * 1024)))
MAX_THUMBNAIL_BYTES = 10 * 1024 * 1024
MAX_CAPTION_BYTES = 5 * 1024 * 1024
MAX_MATERIAL_BYTES = 30 * 1024 * 1024

VIDEO_EXTENSIONS = {".mp4": ("video/mp4", b"ftyp"), ".webm": ("video/webm", b"\x1aE\xdf\xa3")}
IMAGE_SIGNATURES = {
    ".jpg": (b"\xff\xd8\xff", "image/jpeg"),
    ".jpeg": (b"\xff\xd8\xff", "image/jpeg"),
    ".png": (b"\x89PNG\r\n\x1a\n", "image/png"),
    ".webp": (b"RIFF", "image/webp"),
}
MATERIAL_TYPES = {
    ".pdf": "application/pdf",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".ppt": "application/vnd.ms-powerpoint",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".txt": "text/plain",
}


class CourseRequest(BaseModel):
    programme_id: int
    title: str = Field(min_length=2, max_length=255)
    description: str = Field(default="", max_length=5000)
    order_index: int = Field(default=0, ge=0)


class CourseUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=255)
    description: Optional[str] = Field(default=None, max_length=5000)
    order_index: Optional[int] = Field(default=None, ge=0)


class ModuleRequest(BaseModel):
    course_id: int
    title: str = Field(min_length=2, max_length=255)
    order_index: int = Field(default=0, ge=0)


class ModuleUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=255)
    order_index: Optional[int] = Field(default=None, ge=0)


class LessonRequest(BaseModel):
    cohort_id: int
    module_id: int
    title: str = Field(min_length=2, max_length=255)
    content: str = Field(default="", max_length=10000)
    scheduled_at: str = Field(default="", max_length=30)
    order_index: int = Field(default=0, ge=0)


class LessonUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=255)
    content: Optional[str] = Field(default=None, max_length=10000)
    scheduled_at: Optional[str] = Field(default=None, max_length=30)
    order_index: Optional[int] = Field(default=None, ge=0)


class CategoryRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)


class VideoUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=255)
    description: Optional[str] = Field(default=None, max_length=10000)
    lesson_id: Optional[int] = None
    category_id: Optional[int] = None
    cohort_id: Optional[int] = None
    package_access: Optional[str] = Field(default=None, pattern="^(All|Standard|Premium)$")
    sort_order: Optional[int] = Field(default=None, ge=0)
    status: Optional[str] = Field(default=None, pattern="^(Draft|Published|Unpublished|Scheduled|Archived)$")
    publish_at: Optional[datetime] = None


class ProgressUpdate(BaseModel):
    position_seconds: Optional[float] = Field(default=None, ge=0)
    duration_seconds: Optional[float] = Field(default=None, gt=0)
    notes: Optional[str] = Field(default=None, max_length=10000)
    bookmarked: Optional[bool] = None


def _filename(upload: UploadFile) -> tuple[str, str]:
    original = (upload.filename or "").replace("\\", "/").split("/")[-1].strip()
    extension = Path(original).suffix.lower()
    if not original or len(original) > 255:
        raise HTTPException(status_code=400, detail="A valid filename is required")
    return original, extension


async def _store_upload(
    upload: UploadFile,
    folder: str,
    allowed: dict[str, object],
    max_bytes: int,
    kind: str,
) -> tuple[str, str, str, int]:
    original, extension = _filename(upload)
    if extension not in allowed:
        raise HTTPException(status_code=415, detail=f"Unsupported {kind} format")
    key = new_storage_key(folder, extension.lstrip("."))
    target = storage_path(key)
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_suffix(target.suffix + ".part")
    size = 0
    prefix = b""
    try:
        with temporary.open("wb") as output:
            while chunk := await upload.read(1024 * 1024):
                size += len(chunk)
                if size > max_bytes:
                    raise HTTPException(status_code=413, detail=f"{kind.capitalize()} exceeds the {max_bytes // (1024 * 1024)} MB limit")
                if len(prefix) < 16:
                    prefix += chunk[: 16 - len(prefix)]
                output.write(chunk)
        if size == 0:
            raise HTTPException(status_code=400, detail=f"{kind.capitalize()} cannot be empty")
        mime_type = allowed[extension]
        if extension == ".webp":
            mime_type = allowed[extension][1]
            valid_signature = prefix.startswith(b"RIFF") and prefix[8:12] == b"WEBP"
        elif isinstance(mime_type, tuple):
            mime_type, signature = mime_type
            if extension == ".mp4":
                valid_signature = signature in prefix[4:12]
            else:
                valid_signature = prefix.startswith(signature)
        elif extension == ".pdf":
            valid_signature = prefix.startswith(b"%PDF-")
        elif extension in {".jpg", ".jpeg", ".png"}:
            valid_signature = prefix.startswith(allowed[extension][0])
        elif extension == ".webp":
            valid_signature = prefix.startswith(b"RIFF") and prefix[8:12] == b"WEBP"
        else:
            valid_signature = True
        if not valid_signature:
            raise HTTPException(status_code=415, detail=f"File contents do not match the selected {kind} format")
        os.replace(temporary, target)
        return key, original, str(mime_type), size
    except Exception:
        temporary.unlink(missing_ok=True)
        target.unlink(missing_ok=True)
        raise
    finally:
        await upload.close()


def _safe_delete(keys: list[str]):
    for key in keys:
        path = storage_path(key)
        if path.exists():
            path.unlink()


def _assert_structure(lesson_id: int, cohort_id: int | None, db: Session):
    lesson = db.get(Lesson, lesson_id)
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    if not lesson.module_id:
        raise HTTPException(status_code=400, detail="Lesson must be assigned to a module before adding videos")
    module = db.get(Module, lesson.module_id)
    course = db.get(Course, module.course_id) if module else None
    cohort = db.get(Cohort, cohort_id) if cohort_id else db.get(Cohort, lesson.cohort_id)
    if not course or not cohort or cohort.programme_id != course.programme_id:
        raise HTTPException(status_code=400, detail="Lesson, programme and cohort assignments do not match")
    return lesson, course, cohort


def _student_enrolments(user: User, db: Session):
    return (
        db.query(Enrolment, Cohort)
        .join(Cohort, Enrolment.cohort_id == Cohort.id)
        .filter(Enrolment.student_id == user.id, Enrolment.status == "Active")
        .all()
    )


def _student_can_access(video: LessonVideo, user: User, db: Session) -> bool:
    if not user.is_active or video.status != "Published" or video.processing_status != "Ready":
        return False
    publish_at = video.publish_at
    if video.status == "Scheduled":
        return False
    lesson = db.get(Lesson, video.lesson_id)
    module = db.get(Module, lesson.module_id) if lesson and lesson.module_id else None
    course = db.get(Course, module.course_id) if module else None
    if not course:
        return False
    for enrolment, cohort in _student_enrolments(user, db):
        if cohort.programme_id != course.programme_id:
            continue
        if video.cohort_id is not None and video.cohort_id != cohort.id:
            continue
        if video.package_access == "Premium" and enrolment.package != "Premium":
            continue
        if video.package_access == "Standard" and enrolment.package not in {"Standard", "Premium"}:
            continue
        return True
    return False


def _promote_scheduled(db: Session):
    now = datetime.now(timezone.utc)
    due = db.query(LessonVideo).filter(
        LessonVideo.status == "Scheduled",
        LessonVideo.publish_at.is_not(None),
        LessonVideo.processing_status == "Ready",
    ).all()
    changed = False
    for video in due:
        publish_at = video.publish_at
        if publish_at and publish_at.tzinfo is None:
            publish_at = publish_at.replace(tzinfo=timezone.utc)
        if publish_at and publish_at <= now:
            video.status = "Published"
            video.published_at = now
            changed = True
    if changed:
        db.commit()


def _check_student_video(video_id: int, user: User, db: Session) -> LessonVideo:
    _promote_scheduled(db)
    video = db.get(LessonVideo, video_id)
    if not video or not _student_can_access(video, user, db):
        raise HTTPException(status_code=404, detail="Video not found")
    return video


def _signed_token(user_id: int, video_id: int, asset: str, asset_id: int, lifetime: int = SESSION_HOURS * 3600) -> str:
    expires = int((datetime.now(timezone.utc) + timedelta(seconds=lifetime)).timestamp())
    message = f"{user_id}:{video_id}:{asset}:{asset_id}:{expires}"
    signature = hmac.new(SESSION_SECRET.encode(), message.encode(), hashlib.sha256).hexdigest()
    return f"{expires}.{signature}"


def _verify_signed_token(token: str, user_id: int, video_id: int, asset: str, asset_id: int):
    try:
        expires_text, signature = token.split(".", 1)
        expires = int(expires_text)
    except (ValueError, AttributeError):
        raise HTTPException(status_code=401, detail="Invalid media access link")
    message = f"{user_id}:{video_id}:{asset}:{asset_id}:{expires}"
    expected = hmac.new(SESSION_SECRET.encode(), message.encode(), hashlib.sha256).hexdigest()
    if expires <= int(datetime.now(timezone.utc).timestamp()) or not hmac.compare_digest(signature, expected):
        raise HTTPException(status_code=401, detail="Media access link expired or invalid")


def _serialize_video(video: LessonVideo, db: Session):
    lesson = db.get(Lesson, video.lesson_id)
    module = db.get(Module, lesson.module_id) if lesson and lesson.module_id else None
    course = db.get(Course, module.course_id) if module else None
    programme = db.get(Programme, course.programme_id) if course else None
    category = db.get(VideoCategory, video.category_id)
    progress_count = db.query(VideoProgress).filter(VideoProgress.video_id == video.id).count()
    completed_count = db.query(VideoProgress).filter(VideoProgress.video_id == video.id, VideoProgress.completed.is_(True)).count()
    views = db.query(func.coalesce(func.sum(VideoView.view_count), 0)).filter(VideoView.video_id == video.id).scalar()
    unique_views = db.query(VideoView).filter(VideoView.video_id == video.id).count()
    return {
        "id": video.id,
        "title": video.title,
        "description": video.description,
        "lesson_id": video.lesson_id,
        "lesson_title": lesson.title if lesson else "",
        "module_id": module.id if module else None,
        "module_title": module.title if module else "",
        "course_id": course.id if course else None,
        "course_title": course.title if course else "",
        "programme_id": programme.id if programme else None,
        "programme_title": programme.title if programme else "",
        "category_id": video.category_id,
        "category": category.name if category else "",
        "cohort_id": video.cohort_id,
        "package_access": video.package_access,
        "status": video.status,
        "processing_status": video.processing_status,
        "file_size": video.file_size,
        "original_filename": video.original_filename,
        "has_thumbnail": bool(video.thumbnail_key),
        "has_captions": bool(video.captions_key),
        "sort_order": video.sort_order,
        "publish_at": video.publish_at.isoformat() if video.publish_at else None,
        "published_at": video.published_at.isoformat() if video.published_at else None,
        "views": int(views or 0),
        "unique_viewers": unique_views,
        "completions": completed_count,
        "students_started": progress_count,
        "completion_rate": round((completed_count / progress_count) * 100, 1) if progress_count else 0,
    }


async def _add_assets(
    video_id: int,
    db: Session,
    thumbnail: UploadFile | None,
    captions: UploadFile | None,
    materials: list[UploadFile] | None,
):
    video = db.get(LessonVideo, video_id)
    stored_keys = []
    old_keys = [key for key in (video.thumbnail_key, video.captions_key) if key]
    try:
        if thumbnail and thumbnail.filename:
            key, name, mime, size = await _store_upload(thumbnail, "thumbnails", IMAGE_SIGNATURES, MAX_THUMBNAIL_BYTES, "thumbnail")
            video.thumbnail_key = key
            stored_keys.append(key)
        if captions and captions.filename:
            key, name, mime, size = await _store_upload(captions, "captions", {".vtt": "text/vtt", ".srt": "application/x-subrip"}, MAX_CAPTION_BYTES, "captions")
            stored_keys.append(key)
            if Path(name).suffix.lower() == ".vtt":
                with storage_path(key).open("rb") as source:
                    if not source.read(6).startswith(b"WEBVTT"):
                        raise HTTPException(status_code=415, detail="WebVTT caption file must begin with WEBVTT")
            video.captions_key = key
        for material in materials or []:
            if not material.filename:
                continue
            _, extension = _filename(material)
            allowed = {extension: MATERIAL_TYPES[extension]} if extension in MATERIAL_TYPES else {}
            key, name, mime, size = await _store_upload(material, "materials", allowed, MAX_MATERIAL_BYTES, "supporting material")
            db.add(VideoAsset(video_id=video.id, asset_type="material", storage_key=key, filename=name, mime_type=mime, file_size=size))
            stored_keys.append(key)
        db.commit()
    except Exception:
        db.rollback()
        _safe_delete(stored_keys)
        raise
    replaced_keys = [key for key in old_keys if key not in {video.thumbnail_key, video.captions_key}]
    _safe_delete(replaced_keys)


@router.get("/admin/video-library/structure")
def video_structure(user: User = Depends(require_roles(*VIDEO_ROLES)), db: Session = Depends(get_db)):
    return {
        "programmes": [{"id": p.id, "title": p.title} for p in db.query(Programme).filter(Programme.is_active.is_(True)).order_by(Programme.title).all()],
        "cohorts": [{"id": c.id, "programme_id": c.programme_id, "name": c.name, "status": c.status} for c in db.query(Cohort).order_by(Cohort.name).all()],
        "courses": [{"id": c.id, "programme_id": c.programme_id, "title": c.title, "order_index": c.order_index} for c in db.query(Course).filter(Course.is_active.is_(True)).order_by(Course.order_index, Course.id).all()],
        "modules": [{"id": m.id, "course_id": m.course_id, "title": m.title, "order_index": m.order_index} for m in db.query(Module).filter(Module.is_active.is_(True)).order_by(Module.order_index, Module.id).all()],
        "lessons": [{"id": l.id, "module_id": l.module_id, "cohort_id": l.cohort_id, "title": l.title, "order_index": l.order_index} for l in db.query(Lesson).order_by(Lesson.order_index, Lesson.id).all()],
        "categories": [{"id": c.id, "name": c.name} for c in db.query(VideoCategory).filter(VideoCategory.is_active.is_(True)).order_by(VideoCategory.name).all()],
    }


@router.get("/instructor/recording-structure")
def instructor_recording_structure(user: User = Depends(require_roles("Instructor")), db: Session = Depends(get_db)):
    cohort_ids = [
        row.cohort_id
        for row in db.query(CohortInstructor).filter(CohortInstructor.instructor_id == user.id).all()
    ]
    cohorts = db.query(Cohort).filter(Cohort.id.in_(cohort_ids)).all() if cohort_ids else []
    programme_ids = {cohort.programme_id for cohort in cohorts}
    courses = db.query(Course).filter(Course.programme_id.in_(programme_ids), Course.is_active.is_(True)).all() if programme_ids else []
    course_ids = [course.id for course in courses]
    modules = db.query(Module).filter(Module.course_id.in_(course_ids), Module.is_active.is_(True)).all() if course_ids else []
    module_ids = [module.id for module in modules]
    lessons = db.query(Lesson).filter(Lesson.cohort_id.in_(cohort_ids), Lesson.module_id.in_(module_ids)).all() if cohort_ids and module_ids else []
    recording_category = db.query(VideoCategory).filter(VideoCategory.name == "Recorded classroom session", VideoCategory.is_active.is_(True)).first()
    if not recording_category:
        raise HTTPException(status_code=503, detail="Recorded-class category is unavailable; ask an administrator to restore it")
    return {
        "cohorts": [{"id": cohort.id, "name": cohort.name} for cohort in cohorts],
        "lessons": [{"id": lesson.id, "title": lesson.title, "cohort_id": lesson.cohort_id} for lesson in lessons],
        "recording_category": recording_category.id,
    }


@router.post("/admin/video-library/courses")
def create_video_course(payload: CourseRequest, user: User = Depends(require_roles(*VIDEO_ROLES)), db: Session = Depends(get_db)):
    if not db.get(Programme, payload.programme_id):
        raise HTTPException(status_code=404, detail="Programme not found")
    course = Course(**payload.model_dump())
    db.add(course)
    db.commit()
    db.refresh(course)
    audit(db, user.id, "video_course_created", f"course:{course.id}")
    return {"id": course.id, "title": course.title}


@router.patch("/admin/video-library/courses/{course_id}")
def update_video_course(course_id: int, payload: CourseUpdate, user: User = Depends(require_roles(*VIDEO_ROLES)), db: Session = Depends(get_db)):
    course = db.get(Course, course_id)
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(course, field, value)
    db.commit()
    audit(db, user.id, "video_course_updated", f"course:{course.id}", payload.model_dump(exclude_unset=True))
    return {"id": course.id, "title": course.title, "order_index": course.order_index}


@router.post("/admin/video-library/modules")
def create_video_module(payload: ModuleRequest, user: User = Depends(require_roles(*VIDEO_ROLES)), db: Session = Depends(get_db)):
    if not db.get(Course, payload.course_id):
        raise HTTPException(status_code=404, detail="Course not found")
    module = Module(**payload.model_dump())
    db.add(module)
    db.commit()
    db.refresh(module)
    audit(db, user.id, "video_module_created", f"module:{module.id}")
    return {"id": module.id, "title": module.title}


@router.patch("/admin/video-library/modules/{module_id}")
def update_video_module(module_id: int, payload: ModuleUpdate, user: User = Depends(require_roles(*VIDEO_ROLES)), db: Session = Depends(get_db)):
    module = db.get(Module, module_id)
    if not module:
        raise HTTPException(status_code=404, detail="Module not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(module, field, value)
    db.commit()
    audit(db, user.id, "video_module_updated", f"module:{module.id}", payload.model_dump(exclude_unset=True))
    return {"id": module.id, "title": module.title, "order_index": module.order_index}


@router.post("/admin/video-library/lessons")
def create_video_lesson(payload: LessonRequest, user: User = Depends(require_roles(*VIDEO_ROLES)), db: Session = Depends(get_db)):
    module = db.get(Module, payload.module_id)
    cohort = db.get(Cohort, payload.cohort_id)
    course = db.get(Course, module.course_id) if module else None
    if not module or not course or not cohort or course.programme_id != cohort.programme_id:
        raise HTTPException(status_code=400, detail="Module and cohort must belong to the same programme")
    lesson = Lesson(**payload.model_dump())
    db.add(lesson)
    db.commit()
    db.refresh(lesson)
    audit(db, user.id, "video_lesson_created", f"lesson:{lesson.id}")
    return {"id": lesson.id, "title": lesson.title}


@router.patch("/admin/video-library/lessons/{lesson_id}")
def update_video_lesson(lesson_id: int, payload: LessonUpdate, user: User = Depends(require_roles(*VIDEO_ROLES)), db: Session = Depends(get_db)):
    lesson = db.get(Lesson, lesson_id)
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(lesson, field, value)
    db.commit()
    audit(db, user.id, "video_lesson_updated", f"lesson:{lesson.id}", payload.model_dump(exclude_unset=True))
    return {"id": lesson.id, "title": lesson.title, "order_index": lesson.order_index}


@router.post("/admin/video-library/categories")
def create_video_category(payload: CategoryRequest, user: User = Depends(require_roles(*VIDEO_ROLES)), db: Session = Depends(get_db)):
    category = db.query(VideoCategory).filter(func.lower(VideoCategory.name) == payload.name.lower()).first()
    if category:
        if not category.is_active:
            category.is_active = True
            category.name = payload.name.strip()
            db.commit()
        else:
            raise HTTPException(status_code=409, detail="Category already exists")
    else:
        category = VideoCategory(name=payload.name.strip())
        db.add(category)
        db.commit()
        db.refresh(category)
    audit(db, user.id, "video_category_created", f"category:{category.id}")
    return {"id": category.id, "name": category.name}


@router.patch("/admin/video-library/categories/{category_id}")
def update_video_category(category_id: int, payload: CategoryRequest, user: User = Depends(require_roles(*VIDEO_ROLES)), db: Session = Depends(get_db)):
    category = db.get(VideoCategory, category_id)
    if not category:
        raise HTTPException(status_code=404, detail="Category not found")
    if category.name == "Recorded classroom session" and payload.name.strip() != category.name:
        raise HTTPException(status_code=409, detail="The recorded classroom category is reserved for instructor review uploads")
    duplicate = db.query(VideoCategory).filter(func.lower(VideoCategory.name) == payload.name.lower(), VideoCategory.id != category_id).first()
    if duplicate:
        raise HTTPException(status_code=409, detail="Category already exists")
    category.name = payload.name.strip()
    db.commit()
    audit(db, user.id, "video_category_updated", f"category:{category.id}")
    return {"id": category.id, "name": category.name}


@router.delete("/admin/video-library/categories/{category_id}")
def archive_video_category(category_id: int, user: User = Depends(require_roles(*VIDEO_ROLES)), db: Session = Depends(get_db)):
    category = db.get(VideoCategory, category_id)
    if not category:
        raise HTTPException(status_code=404, detail="Category not found")
    if category.name == "Recorded classroom session":
        raise HTTPException(status_code=409, detail="The recorded classroom category is required for instructor uploads")
    category.is_active = False
    db.commit()
    audit(db, user.id, "video_category_archived", f"category:{category.id}")
    return {"status": "archived"}


@router.get("/admin/video-library")
def video_library(
    status: str | None = Query(default=None),
    search: str | None = Query(default=None, max_length=100),
    user: User = Depends(require_roles(*VIDEO_ROLES)),
    db: Session = Depends(get_db),
):
    _promote_scheduled(db)
    query = db.query(LessonVideo)
    if status and status != "All":
        query = query.filter(LessonVideo.status == status)
    if search:
        query = query.filter(LessonVideo.title.ilike(f"%{search.strip()}%"))
    videos = query.order_by(LessonVideo.sort_order, LessonVideo.id.desc()).all()
    counts = {state: db.query(LessonVideo).filter(LessonVideo.status == state).count() for state in ("Draft", "Published", "Scheduled", "Unpublished", "Archived")}
    counts["Processing"] = db.query(LessonVideo).filter(LessonVideo.processing_status == "Processing").count()
    counts["Processing"] += db.query(VideoUpload).filter(VideoUpload.status == "Processing").count()
    counts["Failed"] = db.query(VideoUpload).filter(VideoUpload.status == "Failed").count()
    counts["total"] = db.query(LessonVideo).count()
    counts["storage_bytes"] = storage_usage()
    counts["views"] = int(db.query(func.coalesce(func.sum(VideoView.view_count), 0)).scalar() or 0)
    counts["unique_viewers"] = db.query(VideoView.student_id).distinct().count()
    counts["completions"] = db.query(VideoProgress).filter(VideoProgress.completed.is_(True)).count()
    most_watched = db.query(LessonVideo, func.sum(VideoView.view_count).label("views")).join(
        VideoView, VideoView.video_id == LessonVideo.id
    ).group_by(LessonVideo.id).order_by(func.sum(VideoView.view_count).desc()).limit(5).all()
    return {
        "stats": counts,
        "videos": [_serialize_video(video, db) for video in videos],
        "most_watched": [{"video_id": video.id, "title": video.title, "views": int(views or 0)} for video, views in most_watched],
    }


@router.post("/admin/video-library/videos")
async def upload_video(
    title: str = Form(min_length=2, max_length=255),
    description: str = Form(default="", max_length=10000),
    lesson_id: int = Form(),
    category_id: int = Form(),
    cohort_id: int | None = Form(default=None),
    package_access: str = Form(default="All", pattern="^(All|Standard|Premium)$"),
    sort_order: int = Form(default=0, ge=0),
    status: str = Form(default="Draft", pattern="^(Draft|Published|Scheduled)$"),
    publish_at: str | None = Form(default=None),
    video_file: UploadFile = File(),
    thumbnail: UploadFile | None = File(default=None),
    captions: UploadFile | None = File(default=None),
    materials: list[UploadFile] | None = File(default=None),
    user: User = Depends(require_roles(*VIDEO_UPLOAD_ROLES)),
    db: Session = Depends(get_db),
):
    filename = (video_file.filename or "unnamed").replace("\\", "/").split("/")[-1][:255]
    attempt = VideoUpload(created_by=user.id, filename=filename, status="Processing")
    db.add(attempt)
    db.commit()
    try:
        if package_access not in {"All", "Standard", "Premium"}:
            raise HTTPException(status_code=400, detail="Invalid package access")
        _, _, selected_cohort = _assert_structure(lesson_id, cohort_id, db)
        category = db.get(VideoCategory, category_id)
        if not category or not category.is_active:
            raise HTTPException(status_code=400, detail="Select an active video category")
        if user.role == "Instructor" and (
            category.name != "Recorded classroom session" or status != "Draft" or cohort_id is None
        ):
            raise HTTPException(
                status_code=403,
                detail="Instructor uploads must be cohort-specific recorded classroom drafts for administrator review",
            )
        if user.role == "Instructor" and not db.query(CohortInstructor).filter_by(
            instructor_id=user.id, cohort_id=selected_cohort.id
        ).first():
            raise HTTPException(status_code=403, detail="You are not assigned to this cohort")
        publish_datetime = None
        if status == "Scheduled":
            try:
                publish_datetime = datetime.fromisoformat((publish_at or "").replace("Z", "+00:00"))
            except ValueError:
                raise HTTPException(status_code=400, detail="A valid future publication time is required")
            if publish_datetime.tzinfo is None:
                publish_datetime = publish_datetime.replace(tzinfo=timezone.utc)
            if publish_datetime <= datetime.now(timezone.utc):
                raise HTTPException(status_code=400, detail="Scheduled publication time must be in the future")
        key, filename, mime_type, size = await _store_upload(video_file, "videos", VIDEO_EXTENSIONS, MAX_VIDEO_BYTES, "video")
    except Exception as error:
        attempt.status = "Failed"
        attempt.error = str(error.detail if isinstance(error, HTTPException) else error)[:1000]
        db.commit()
        raise
    video = LessonVideo(
        lesson_id=lesson_id,
        category_id=category_id,
        title=title.strip(),
        description=description.strip(),
        storage_key=key,
        original_filename=filename,
        mime_type=mime_type,
        file_size=size,
        package_access=package_access,
        cohort_id=cohort_id,
        status=status,
        processing_status="Ready",
        publish_at=publish_datetime,
        published_at=datetime.now(timezone.utc) if status == "Published" else None,
        sort_order=sort_order,
        created_by=user.id,
    )
    try:
        db.add(video)
        db.commit()
        db.refresh(video)
    except Exception:
        db.rollback()
        _safe_delete([key])
        attempt.status = "Failed"
        attempt.error = "Video metadata could not be saved"
        db.commit()
        raise
    attempt.status = "Completed"
    attempt.file_size = size
    db.commit()
    try:
        await _add_assets(video.id, db, thumbnail, captions, materials)
    except Exception:
        db.query(VideoAsset).filter(VideoAsset.video_id == video.id).delete(synchronize_session=False)
        db.delete(video)
        db.commit()
        attempt.status = "Failed"
        attempt.error = "Video supporting assets could not be saved"
        db.commit()
        _safe_delete([key])
        raise
    audit(db, user.id, "video_uploaded", f"video:{video.id}", {"status": video.status, "size": size})
    return _serialize_video(video, db)


@router.patch("/admin/video-library/videos/{video_id}")
def update_video(video_id: int, payload: VideoUpdate, user: User = Depends(require_roles(*VIDEO_ROLES)), db: Session = Depends(get_db)):
    video = db.get(LessonVideo, video_id)
    if not video:
        raise HTTPException(status_code=404, detail="Video not found")
    updates = payload.model_dump(exclude_unset=True)
    if "lesson_id" in updates:
        cohort_id = updates.get("cohort_id", video.cohort_id)
        _assert_structure(updates["lesson_id"], cohort_id, db)
    elif "cohort_id" in updates and updates["cohort_id"] is not None:
        _assert_structure(video.lesson_id, updates["cohort_id"], db)
    if "category_id" in updates:
        category = db.get(VideoCategory, updates["category_id"])
        if not category or not category.is_active:
            raise HTTPException(status_code=400, detail="Select an active video category")
    new_status = updates.get("status")
    if new_status == "Published":
        if video.processing_status != "Ready":
            raise HTTPException(status_code=409, detail="Video processing must be ready before publishing")
        video.published_at = datetime.now(timezone.utc)
        video.publish_at = None
    elif new_status == "Scheduled":
        publish_at = updates.get("publish_at", video.publish_at)
        if not publish_at or publish_at.tzinfo is None:
            if publish_at:
                publish_at = publish_at.replace(tzinfo=timezone.utc)
        if not publish_at or publish_at <= datetime.now(timezone.utc):
            raise HTTPException(status_code=400, detail="Scheduled publication time must be in the future")
        video.publish_at = publish_at
        video.published_at = None
    elif new_status in {"Draft", "Unpublished", "Archived"}:
        video.publish_at = None
    for field, value in updates.items():
        if field not in {"status", "publish_at"}:
            setattr(video, field, value)
        elif field == "status":
            video.status = value
    db.commit()
    audit(db, user.id, "video_updated", f"video:{video.id}", updates)
    return _serialize_video(video, db)


@router.put("/admin/video-library/videos/{video_id}/replace")
async def replace_video_file(
    video_id: int,
    video_file: UploadFile = File(),
    user: User = Depends(require_roles(*VIDEO_ROLES)),
    db: Session = Depends(get_db),
):
    video = db.get(LessonVideo, video_id)
    if not video:
        raise HTTPException(status_code=404, detail="Video not found")
    key, filename, mime_type, size = await _store_upload(video_file, "videos", VIDEO_EXTENSIONS, MAX_VIDEO_BYTES, "video")
    previous_key = video.storage_key
    video.storage_key = key
    video.original_filename = filename
    video.mime_type = mime_type
    video.file_size = size
    video.processing_status = "Ready"
    try:
        db.commit()
    except Exception:
        db.rollback()
        _safe_delete([key])
        raise
    _safe_delete([previous_key])
    audit(db, user.id, "video_file_replaced", f"video:{video.id}", {"size": size})
    return _serialize_video(video, db)


@router.post("/admin/video-library/videos/{video_id}/assets")
async def upload_video_assets(
    video_id: int,
    thumbnail: UploadFile | None = File(default=None),
    captions: UploadFile | None = File(default=None),
    materials: list[UploadFile] | None = File(default=None),
    user: User = Depends(require_roles(*VIDEO_ROLES)),
    db: Session = Depends(get_db),
):
    video = db.get(LessonVideo, video_id)
    if not video:
        raise HTTPException(status_code=404, detail="Video not found")
    await _add_assets(video.id, db, thumbnail, captions, materials)
    audit(db, user.id, "video_assets_updated", f"video:{video.id}")
    return _serialize_video(video, db)


@router.delete("/admin/video-library/videos/{video_id}")
def delete_video(video_id: int, user: User = Depends(require_roles(*VIDEO_ROLES)), db: Session = Depends(get_db)):
    video = db.get(LessonVideo, video_id)
    if not video:
        raise HTTPException(status_code=404, detail="Video not found")
    lesson = db.get(Lesson, video.lesson_id)
    assigned_cohort = video.cohort_id or (lesson.cohort_id if lesson else None)
    if video.status == "Published" and assigned_cohort and db.query(Cohort).filter(Cohort.id == assigned_cohort, Cohort.status == "Active").first():
        raise HTTPException(status_code=409, detail="Unpublish this video before deleting it from an active cohort lesson")
    keys = [video.storage_key]
    if video.thumbnail_key:
        keys.append(video.thumbnail_key)
    if video.captions_key:
        keys.append(video.captions_key)
    keys.extend(asset.storage_key for asset in db.query(VideoAsset).filter(VideoAsset.video_id == video.id).all())
    _safe_delete(keys)
    db.query(VideoProgress).filter(VideoProgress.video_id == video.id).delete(synchronize_session=False)
    db.query(VideoView).filter(VideoView.video_id == video.id).delete(synchronize_session=False)
    db.query(VideoAsset).filter(VideoAsset.video_id == video.id).delete(synchronize_session=False)
    db.delete(video)
    db.commit()
    audit(db, user.id, "video_deleted", f"video:{video_id}")
    return {"status": "deleted"}


def _playback_url(video_id: int, user: User):
    signature = _signed_token(user.id, video_id, "video", video_id)
    return f"/api/media/videos/{video_id}/stream?uid={user.id}&access={signature}"


@router.get("/admin/video-library/videos/{video_id}/preview")
def preview_video(video_id: int, user: User = Depends(require_roles(*VIDEO_ROLES)), db: Session = Depends(get_db)):
    video = db.get(LessonVideo, video_id)
    if not video:
        raise HTTPException(status_code=404, detail="Video not found")
    return {"url": _playback_url(video_id, user), "expires_in": SESSION_HOURS * 3600}


@router.get("/admin/video-library/asset-link/{video_id}/{asset_type}/{asset_id}")
def admin_asset_link(video_id: int, asset_type: str, asset_id: int, user: User = Depends(require_roles(*VIDEO_ROLES)), db: Session = Depends(get_db)):
    video = db.get(LessonVideo, video_id)
    if not video:
        raise HTTPException(status_code=404, detail="Video not found")
    return {"url": _asset_url(video, asset_type, asset_id, user), "expires_in": SESSION_HOURS * 3600}


def _asset_url(video: LessonVideo, asset_type: str, asset_id: int, user: User):
    signature = _signed_token(user.id, video.id, asset_type, asset_id)
    return f"/api/media/videos/{video.id}/assets/{asset_type}/{asset_id}?uid={user.id}&access={signature}"


@router.get("/student/videos")
def student_videos(user: User = Depends(require_roles("Student")), db: Session = Depends(get_db)):
    _promote_scheduled(db)
    videos = db.query(LessonVideo).filter(LessonVideo.status == "Published", LessonVideo.processing_status == "Ready").order_by(LessonVideo.sort_order, LessonVideo.id).all()
    available = [video for video in videos if _student_can_access(video, user, db)]
    result = []
    for video in available:
        row = _serialize_video(video, db)
        row["thumbnail_url"] = _asset_url(video, "thumbnail", video.id, user) if video.thumbnail_key else None
        progress = db.query(VideoProgress).filter(VideoProgress.video_id == video.id, VideoProgress.student_id == user.id).first()
        row["position_seconds"] = float(progress.position_seconds) if progress else 0
        row["completed"] = progress.completed if progress else False
        row["bookmarked"] = progress.bookmarked if progress else False
        row["notes"] = progress.notes if progress else ""
        result.append(row)
    return result


@router.get("/student/videos/{video_id}")
def student_video_detail(video_id: int, user: User = Depends(require_roles("Student")), db: Session = Depends(get_db)):
    video = _check_student_video(video_id, user, db)
    result = _serialize_video(video, db)
    lesson = db.get(Lesson, video.lesson_id)
    module = db.get(Module, lesson.module_id) if lesson and lesson.module_id else None
    course = db.get(Course, module.course_id) if module else None
    progress = db.query(VideoProgress).filter(VideoProgress.video_id == video.id, VideoProgress.student_id == user.id).first()
    result.update({
        "lesson_content": lesson.content if lesson else "",
        "position_seconds": float(progress.position_seconds) if progress else 0,
        "completed": progress.completed if progress else False,
        "bookmarked": progress.bookmarked if progress else False,
        "notes": progress.notes if progress else "",
        "course_title": course.title if course else "",
        "assets": [{"id": asset.id, "filename": asset.filename, "file_size": asset.file_size} for asset in db.query(VideoAsset).filter(VideoAsset.video_id == video.id).all()],
        "playback_url": _playback_url(video.id, user),
        "thumbnail_url": _asset_url(video, "thumbnail", video.id, user) if video.thumbnail_key else None,
        "captions_url": _asset_url(video, "captions", video.id, user) if video.captions_key else None,
    })
    view = db.query(VideoView).filter(VideoView.video_id == video.id, VideoView.student_id == user.id).first()
    if view:
        view.view_count += 1
        view.last_viewed_at = datetime.now(timezone.utc)
    else:
        db.add(VideoView(video_id=video.id, student_id=user.id, view_count=1))
    db.commit()
    return result


@router.get("/student/videos/{video_id}/assets/{asset_id}")
def student_video_asset(video_id: int, asset_id: int, user: User = Depends(require_roles("Student")), db: Session = Depends(get_db)):
    video = _check_student_video(video_id, user, db)
    asset = db.query(VideoAsset).filter(VideoAsset.id == asset_id, VideoAsset.video_id == video.id).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Supporting material not found")
    return {"url": _asset_url(video, "material", asset.id, user), "filename": asset.filename, "expires_in": SESSION_HOURS * 3600}


@router.put("/student/videos/{video_id}/progress")
def update_video_progress(video_id: int, payload: ProgressUpdate, user: User = Depends(require_roles("Student")), db: Session = Depends(get_db)):
    video = _check_student_video(video_id, user, db)
    progress = db.query(VideoProgress).filter(VideoProgress.video_id == video_id, VideoProgress.student_id == user.id).first()
    if not progress:
        progress = VideoProgress(video_id=video_id, student_id=user.id)
        db.add(progress)
    if payload.position_seconds is not None:
        progress.position_seconds = payload.position_seconds
    if payload.duration_seconds is not None:
        progress.duration_seconds = payload.duration_seconds
    if payload.notes is not None:
        progress.notes = payload.notes
    if payload.bookmarked is not None:
        progress.bookmarked = payload.bookmarked
    if (
        payload.position_seconds is not None
        and payload.duration_seconds
        and payload.position_seconds / payload.duration_seconds >= 0.85
    ):
        progress.completed = True
    db.commit()
    return {
        "video_id": video.id,
        "position_seconds": float(progress.position_seconds),
        "completed": progress.completed,
        "bookmarked": progress.bookmarked,
        "notes": progress.notes,
    }


@router.get("/media/videos/{video_id}/stream")
def stream_video(
    video_id: int,
    request: Request,
    access: str = Query(),
    uid: int = Query(),
    db: Session = Depends(get_db),
):
    _verify_signed_token(access, uid, video_id, "video", video_id)
    user = db.get(User, uid)
    video = db.get(LessonVideo, video_id)
    if not user or not user.is_active or not video:
        raise HTTPException(status_code=404, detail="Video not found")
    if user.role == "Student":
        _check_student_video(video_id, user, db)
    elif user.role not in VIDEO_ROLES:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    path = storage_path(video.storage_key)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Video file is unavailable")
    file_size = path.stat().st_size
    range_header = request.headers.get("range") if request else None
    start, end, status_code = 0, file_size - 1, 200
    headers = {
        "Accept-Ranges": "bytes",
        "Content-Type": video.mime_type,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
    }
    if range_header:
        match = re.fullmatch(r"bytes=(\d*)-(\d*)", range_header.strip())
        if not match or not any(match.groups()):
            return Response(status_code=416, headers={"Content-Range": f"bytes */{file_size}"})
        first, last = match.groups()
        if first:
            start = int(first)
            end = int(last) if last else file_size - 1
        elif last:
            suffix_size = int(last)
            start = max(file_size - suffix_size, 0)
        if start >= file_size or end < start:
            return Response(status_code=416, headers={"Content-Range": f"bytes */{file_size}"})
        end = min(end, file_size - 1)
        status_code = 206
        headers["Content-Range"] = f"bytes {start}-{end}/{file_size}"
    headers["Content-Length"] = str(end - start + 1)

    def read_range():
        with path.open("rb") as source:
            source.seek(start)
            remaining = end - start + 1
            while remaining:
                chunk = source.read(min(1024 * 1024, remaining))
                if not chunk:
                    break
                remaining -= len(chunk)
                yield chunk

    return StreamingResponse(read_range(), status_code=status_code, headers=headers, media_type=video.mime_type)


@router.get("/media/videos/{video_id}/assets/{asset_type}/{asset_id}")
def stream_video_asset(
    video_id: int,
    asset_type: str,
    asset_id: int,
    access: str = Query(),
    uid: int = Query(),
    db: Session = Depends(get_db),
):
    if asset_type not in {"thumbnail", "captions", "material"}:
        raise HTTPException(status_code=404, detail="Media asset not found")
    _verify_signed_token(access, uid, video_id, asset_type, asset_id)
    user = db.get(User, uid)
    video = db.get(LessonVideo, video_id)
    if not user or not user.is_active or not video:
        raise HTTPException(status_code=404, detail="Media asset not found")
    if user.role == "Student":
        _check_student_video(video_id, user, db)
    elif user.role not in VIDEO_ROLES:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    if asset_type == "thumbnail" and asset_id == video.id:
        key = video.thumbnail_key
        filename = Path(key).name if key else ""
        mime_type = mimetypes.guess_type(filename)[0] or "application/octet-stream"
        disposition = "inline"
    elif asset_type == "captions" and asset_id == video.id:
        key = video.captions_key
        filename = Path(key).name if key else ""
        mime_type = mimetypes.guess_type(filename)[0] or "text/vtt"
        disposition = "inline"
    elif asset_type == "material":
        asset = db.query(VideoAsset).filter(VideoAsset.id == asset_id, VideoAsset.video_id == video.id).first()
        if not asset:
            raise HTTPException(status_code=404, detail="Supporting material not found")
        key, filename, mime_type, disposition = asset.storage_key, asset.filename, asset.mime_type, "attachment"
    else:
        raise HTTPException(status_code=404, detail="Media asset not found")
    if not key:
        raise HTTPException(status_code=404, detail="Media asset not found")
    path = storage_path(key)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Media asset file is unavailable")
    return Response(
        content=path.read_bytes(),
        media_type=mime_type,
        headers={
            "Content-Disposition": f'{disposition}; filename="{filename}"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )
