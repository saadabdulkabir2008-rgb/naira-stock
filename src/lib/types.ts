// Shapes of the rows the interface reads and writes. Numeric columns arrive as numbers.

export type Role = "student" | "instructor" | "support" | "finance" | "admin" | "ceo";

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  headline: string | null;
  bio: string | null;
  avatar_url: string | null;
  role: Role;
  is_active: boolean;
  timezone: string;
  must_change_password: boolean;
  student_identifier?: string | null;
}

export interface Programme {
  id: string;
  code: string;
  title: string;
  tagline: string | null;
  description: string;
  duration_weeks: number | null;
  sessions_per_week: number | null;
  delivery_mode: string | null;
  admission_info: string | null;
  requirements: string | null;
  capstone_requirements: string | null;
  order_index: number;
}

export interface Cohort {
  id: string;
  programme_id: string;
  name: string;
  status: "recruiting" | "in_progress" | "completed" | "archived";
  start_date: string | null;
  end_date: string | null;
  timezone: string;
  registration_deadline: string | null;
  /** Only present once the CEO has confirmed it. */
  deadline_confirmed?: boolean;
  capacity: number | null;
  seats_remaining: number | null;
  is_published?: boolean;
}

export interface PackagePricing {
  id: string;
  code: string;
  name: string;
  tier_label: string | null;
  order_index: number;
  original_price: number;
  price: number;
  discount_percent: number;
  benefits: string[];
  includes_code: string | null;
}

export interface Promotion {
  id: string;
  name: string;
  description: string | null;
  discount_percent: number;
  /** Hidden from the public until the CEO confirms the partner. */
  partner_name: string | null;
  starts_at: string;
  ends_at: string;
}

export interface AcademyContact {
  academy_name: string;
  enquiry_phone: string | null;
  enquiry_email: string | null;
  about_text: string | null;
}

export interface PaymentInstructions {
  bank_name: string;
  account_name: string;
  account_number: string;
  note: string;
}

export interface OutlineRow {
  programme_id: string;
  programme_title: string;
  course_id: string;
  course_title: string;
  course_summary: string | null;
  course_order: number;
  module_id: string;
  module_title: string;
  module_summary: string | null;
  module_order: number;
  lesson_id: string;
  lesson_title: string;
  lesson_summary: string | null;
  lesson_order: number;
  duration_minutes: number | null;
  lesson_kind: "video" | "reading" | "exercise" | "live";
  is_premium_only: boolean;
}

export interface WebsiteContent {
  id: string;
  kind: "curriculum_theme" | "article" | "faq" | "instructor" | "programme_detail" | "admission" | "requirement" | "capstone_info" | "about_note";
  title: string;
  category: string | null;
  summary: string | null;
  body: string;
  sort_order: number;
  status: "draft" | "published" | "archived";
  published_at: string | null;
  updated_at: string;
}

export interface Enrolment {
  id: string;
  student_id: string;
  cohort_id: string;
  package_id: string;
  status: "pending_payment" | "active" | "suspended" | "completed" | "withdrawn";
  status_note: string | null;
  enrolled_at: string;
  activated_at: string | null;
  completed_at: string | null;
}

export interface Application {
  id: string;
  student_id: string;
  cohort_id: string;
  package_id: string;
  motivation: string | null;
  phone: string | null;
  status: "submitted" | "admitted" | "waitlisted" | "rejected" | "withdrawn";
  decision_note: string | null;
  decided_at: string | null;
  created_at: string;
}

export interface Payment {
  id: string;
  student_id: string;
  application_id: string;
  cohort_id: string;
  package_id: string;
  promotion_id: string | null;
  /** Set by the server from the catalogue. The browser never sends an amount. */
  amount: number;
  currency: string;
  method: string;
  reference: string;
  payer_name: string | null;
  evidence_filename: string | null;
  status: "pending_verification" | "verified" | "rejected" | "refunded";
  amount_received: number | null;
  verification_note: string | null;
  submitted_at: string;
  verified_at: string | null;
}

export interface Course { id: string; programme_id: string; title: string; summary: string | null; order_index: number; is_published: boolean }
export interface Module { id: string; course_id: string; title: string; summary: string | null; order_index: number; is_published: boolean }
export interface Lesson {
  id: string;
  module_id: string;
  title: string;
  summary: string | null;
  body: string | null;
  lesson_kind: "video" | "reading" | "exercise" | "live";
  order_index: number;
  duration_minutes: number | null;
  is_premium_only: boolean;
  is_published: boolean;
}

export interface LessonProgress { lesson_id: string; is_completed: boolean; completed_at: string | null }

export interface Video {
  id: string;
  lesson_id: string;
  title: string;
  description: string;
  storage_key: string;
  original_filename: string;
  content_type: "video/mp4" | "video/webm";
  file_size: number;
  duration_seconds: number | null;
  sort_order: number;
  is_premium_only: boolean;
  cohort_id: string | null;
  status: "draft" | "scheduled" | "published" | "unpublished" | "archived";
  processing_status: "awaiting_upload" | "verifying" | "ready" | "failed";
  processing_error: string | null;
  publish_at: string | null;
  published_at: string | null;
  created_at: string;
}

export interface VideoProgress { video_id: string; position_seconds: number; duration_seconds: number; completed: boolean; bookmarked: boolean; notes: string }

export interface ClassSession {
  id: string;
  cohort_id: string;
  lesson_id: string | null;
  host_instructor_id: string | null;
  title: string;
  description: string;
  room_kind: "class" | "trading" | "mentorship";
  starts_at: string;
  duration_minutes: number;
  capacity: number | null;
  status: "scheduled" | "live" | "ended" | "cancelled";
  chart_symbol: string | null;
  chart_state: Record<string, unknown>;
}

export interface Notification { id: string; title: string; body: string; kind: string; link: string | null; is_read: boolean; created_at: string }

export interface Assignment { id: string; cohort_id: string; title: string; instructions: string; kind: "assignment" | "practical"; due_at: string | null; max_score: number; is_premium_only: boolean; is_published: boolean }
export interface Submission { id: string; assignment_id: string; student_id: string; body: string; status: "submitted" | "under_review" | "graded" | "returned"; score: number | null; feedback: string | null; attempt: number; submitted_at: string; graded_at: string | null }
export interface Assessment { id: string; cohort_id: string; title: string; instructions: string; pass_mark: number; duration_minutes: number | null; is_premium_only: boolean; is_published: boolean }
export interface AssessmentQuestion { id: string; prompt: string; options: string[]; points: number; order_index: number }
export interface AssessmentAttempt { id: string; assessment_id: string; answers: Record<string, number>; score: number | null; passed: boolean | null; started_at: string; submitted_at: string | null }

export interface DiscussionChannel { id: string; name: string; description: string; kind: string; cohort_id: string | null }
export interface DiscussionThread { id: string; channel_id: string; author_id: string; title: string; body: string; is_pinned: boolean; is_locked: boolean; is_announcement: boolean; created_at: string; author_name?: string }
export interface DiscussionPost { id: string; thread_id: string; author_id: string; body: string; is_answer: boolean; is_removed: boolean; created_at: string; author_name?: string }

export interface MentorProfile { mentor_id: string; headline: string; bio: string; specialties: string[]; is_accepting: boolean; session_minutes: number; max_sessions_per_student: number; booking_window_days: number; timezone: string }
export interface MentorAvailability { mentor_id: string; weekday: number; start_time: string; end_time: string; is_active?: boolean }
export interface MentorshipSession { id: string; mentor_id: string; student_id: string; room_session_id: string | null; starts_at: string; duration_minutes: number; topic: string; student_notes: string; mentor_notes: string; status: "confirmed" | "completed" | "cancelled" | "no_show" }

export interface SupportRequest { id: string; student_id: string; category: string; subject: string; body: string; status: string; priority: string; assigned_to: string | null; resolution_note: string | null; created_at: string }
export interface SupportReply { id: string; request_id: string; author_id: string; body: string; is_internal_note: boolean; created_at: string }

export interface GuidanceItem { id: string; student_id: string; instructor_id: string; kind: string; title: string; body: string; status: string; due_at: string | null; created_at: string }

export interface MarketDataset {
  id: string;
  market: "NGX" | "US";
  symbol: string;
  company_name: string;
  currency: string;
  title: string;
  description: string;
  data_type: "historical" | "delayed" | "live" | "simulated" | "instructor_provided";
  source_name: string;
  source_url: string | null;
  as_of: string | null;
  interval: string;
  prices: PricePoint[];
  fundamentals: Record<string, unknown>;
  is_published: boolean;
}

export interface PricePoint { date: string; open?: number; high?: number; low?: number; close: number; volume?: number }

export interface Portfolio { id: string; student_id: string; cohort_id: string | null; name: string; description: string; kind: "record" | "simulated"; base_currency: string; starting_cash: number; cash_balance: number; is_capstone: boolean; review_status: string; reviewer_feedback: string | null; submitted_at: string | null }
export interface PortfolioHolding { id: string; portfolio_id: string; market: string; symbol: string; company_name: string; quantity: number; average_price: number; currency: string; target_allocation_percent: number; rationale: string }
export interface PortfolioTransaction { id: string; portfolio_id: string; market: string; symbol: string; side: "buy" | "sell"; quantity: number; price: number; fees: number; currency: string; traded_at: string; rationale: string | null; risk_note: string | null; source: string; broker_reference: string | null }

export interface CapstoneProject { id: string; student_id: string; cohort_id: string; title: string; sections: Record<string, string>; status: string; submitted_at: string | null; reviewer_feedback: string | null; score: number | null; reviewed_at: string | null }
export interface Certificate { id: string; student_id: string; certificate_number: string; recipient_name: string; status: "issued" | "revoked"; issue_date: string; final_score: number | null; issued_at: string; revocation_reason: string | null }

export interface InternshipOpportunity { id: string; title: string; organisation: string; description: string; positions: number | null; opens_at: string | null; closes_at: string | null; status: "draft" | "open" | "closed" }
export interface InternshipApplication { id: string; opportunity_id: string; student_id: string; statement: string; status: string; review_note: string | null; created_at: string }

export interface BrokerageGuide { id: string; market: string; broker_name: string; summary: string; body: string; website_url: string | null; status: "draft" | "approved" | "archived" }
export interface BrokerageStep { id: string; guide_id: string; step_order: number; title: string; description: string }

export interface AuditLog { id: number; actor_id: string | null; action: string; resource_type: string; resource_id: string | null; details: Record<string, unknown>; created_at: string }
