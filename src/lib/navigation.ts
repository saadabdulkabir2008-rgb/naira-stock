// What appears in each area's menu. A menu is only ever drawn from the signed-in
// person's role, which the database supplies; hiding a page is a convenience, and the
// database rules remain the real boundary.
import { Award, BarChart3, ClipboardList, BadgeDollarSign, BellRing, BookOpen, Briefcase, CalendarDays, ClipboardCheck, FileText, GraduationCap, Inbox, Landmark, LayoutDashboard, Library, LifeBuoy, LineChart, ListChecks, Megaphone, MessageSquareText, ScrollText, Settings2, ShieldCheck, UserRound, Users, Video, Wallet, type LucideIcon } from "lucide-react";
import { routes } from "./config";
import type { Role } from "./types";

export const ROLE_LABEL: Record<Role, string> = { student: "Student", instructor: "Instructor", support: "Support officer", finance: "Finance officer", admin: "Admin", ceo: "Main admin" };

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  group: string;
  /** When set, only these roles see the item. */
  roles?: Role[];
}

export const STUDENT_NAV: NavItem[] = [
 {to:"/app/studio",label:"Branding Studio",icon:Megaphone,group:"Overview"},
  { to: routes.app, label: "Dashboard", icon: LayoutDashboard, group: "Overview" },
  { to: routes.payments, label: "Payments & enrolment", icon: BadgeDollarSign, group: "Overview" },
  { to: routes.curriculumApp, label: "Curriculum", icon: BookOpen, group: "Learn" },
  { to: routes.classes, label: "Live classes", icon: CalendarDays, group: "Learn" },
  { to: routes.assignments, label: "Assignments", icon: ClipboardList, group: "Learn" },
  { to: routes.assessments, label: "Quizzes", icon: ClipboardCheck, group: "Learn" },
  { to: routes.discussions, label: "Discussions", icon: MessageSquareText, group: "Learn" },
  { to: routes.mentorship, label: "Mentorship", icon: GraduationCap, group: "Practise", roles: ["student"] },
  { to: `${routes.classes}?kind=trading`, label: "Live trading room", icon: LineChart, group: "Practise" },
  { to: "/app/workspaces", label: "Analysis workspaces", icon: BarChart3, group: "Practise" },
  { to: routes.portfolio, label: "Portfolio", icon: Wallet, group: "Practise" },
  { to: routes.capstone, label: "Capstone project", icon: FileText, group: "Complete" },
  { to: routes.certificates, label: "Certificate", icon: Award, group: "Complete" },
  { to: routes.career, label: "Career & internship", icon: Briefcase, group: "Complete" },
  { to: routes.support, label: "Support", icon: LifeBuoy, group: "Help" },
  { to: routes.profile, label: "My profile", icon: UserRound, group: "Help" },
];

export const INSTRUCTOR_NAV: NavItem[] = [
  { to: routes.instructor, label: "My cohorts", icon: Users, group: "Teaching" },
  { to: "/instructor/grading", label: "Assignments & quizzes", icon: ListChecks, group: "Teaching" },
  { to: "/instructor/sessions", label: "Live sessions · Go live", icon: Video, group: "Teaching" },
  { to: "/instructor/mentorship", label: "Mentorship", icon: GraduationCap, group: "Teaching" },
  { to: "/instructor/guidance", label: "Student guidance", icon: BellRing, group: "Teaching" },
  { to: "/instructor/discussions", label: "Moderate discussions", icon: MessageSquareText, group: "Teaching" },
  { to: "/instructor/market-data", label: "Market data", icon: BarChart3, group: "Teaching" },
  { to: "/instructor/profile", label: "My profile", icon: UserRound, group: "My account" },
];

export const FINANCE_NAV: NavItem[] = [
  { to: routes.finance, label: "Payments to verify", icon: BadgeDollarSign, group: "Finance" },
  { to: "/finance/history", label: "Payment history", icon: ScrollText, group: "Finance" },
  { to: "/finance/summary", label: "Summary", icon: Landmark, group: "Finance" },
  { to: "/finance/profile", label: "My profile", icon: UserRound, group: "My account" },
];

export const ADMIN_NAV: NavItem[] = [
 {to:"/admin/research",label:"Review analysis",icon:BarChart3,group:"Academy"},
 {to:"/admin/studio",label:"Branding Studio",icon:Megaphone,group:"Academy"},
 {to:"/admin/originals",label:"Cohort 1 certificates",icon:Award,group:"Academy"},
  { to: routes.admin, label: "Dashboard", icon: LayoutDashboard, group: "Academy" },
  { to: "/admin/students", label: "Students", icon: GraduationCap, group: "Academy" },
  { to: "/admin/staff", label: "Accounts", icon: Users, group: "Academy" },
  { to: "/admin/cohorts", label: "Cohorts", icon: CalendarDays, group: "Academy" },
  { to: "/admin/curriculum", label: "Curriculum", icon: Library, group: "Academy" },
  { to: "/admin/videos", label: "Lesson content", icon: Video, group: "Academy" },
  { to: "/admin/packages", label: "Packages & offers", icon: BadgeDollarSign, group: "Academy" },
  { to: "/admin/history", label: "Cohort 1 & history", icon: Award, group: "Academy" },
  { to: "/admin/website", label: "Website content", icon: Megaphone, group: "Academy" },
  { to: "/admin/market-data", label: "Market data", icon: BarChart3, group: "Academy" },
  { to: "/admin/certificates", label: "Certificates", icon: Award, group: "Outcomes" },
  { to: "/admin/internships", label: "Internships", icon: Briefcase, group: "Outcomes" },
  { to: "/admin/audit", label: "Audit log", icon: ScrollText, group: "Trust", roles: ["ceo"] },
  { to: "/admin/settings", roles: ["ceo"], label: "Payment settings", icon: ShieldCheck, group: "Trust" },
  { to: "/admin/profile", label: "My profile", icon: UserRound, group: "My account" },
];

export const SUPPORT_NAV: NavItem[] = [
  { to: "/support", label: "Overview", icon: LayoutDashboard, group: "Support" },
  { to: "/support/requests", label: "Student requests", icon: LifeBuoy, group: "Support" },
  { to: "/support/messages", label: "Website messages", icon: Inbox, group: "Support" },
  { to: "/support/profile", label: "My profile", icon: UserRound, group: "My account" },
];


export const PORTAL_NAV = [
  ...ADMIN_NAV,
  ...INSTRUCTOR_NAV.filter(item=>!item.to.endsWith("/profile")&&!item.to.endsWith("/market-data")),
  ...FINANCE_NAV.filter(item=>!item.to.endsWith("/profile")),
  ...SUPPORT_NAV.filter(item=>item.to.startsWith("/support/")&&!item.to.endsWith("/profile"))
];
export const AREA_TITLES = { student: "Student portal", instructor: "Admin portal", finance: "Admin portal", support: "Admin portal", admin: "Admin portal" } as const;
