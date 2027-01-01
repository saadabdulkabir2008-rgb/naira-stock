import {StudentLabs} from "../../components/Labs"
import {Studio} from "../../components/Studio";import {ManageArchive} from "../../components/Archive";
import Guide from "../../components/Guide";
// The pages of the student portal, and the title of each in the browser tab. Pages that
// pass null set their own title (a lesson shows its own name, for example).
import type { AppRoute } from "../../lib/appRoute";
import { routes } from "../../lib/config";
import DashboardPage from "./DashboardPage";
import PaymentsPage from "./PaymentsPage";
import CurriculumPage from "./CurriculumPage";
import LessonPage from "./LessonPage";
import ProfilePage from "./ProfilePage";
import ClassesPage from "./ClassesPage";
import ClassroomPage from "./ClassroomPage";
import DiscussionsPage from "./DiscussionsPage";
import AssignmentsPage from "./AssignmentsPage";
import AssessmentsPage from "./AssessmentsPage";
import MentorshipPage from "./MentorshipPage";
import PortfolioPage from "./PortfolioPage";
import SupportPage from "./SupportPage";
import { CapstonePage, CareerPage, CertificatesPage } from "./CompletionPages";

export const STUDENT_ROUTES: AppRoute[] = [
 {pattern:"/app/studio",component:()=> <Studio/>,title:"Personalized Branding Studio"},
 {pattern:"/app/guide",component:()=> <Guide/>,title:"Portal guide"},
  { pattern: routes.app, component: () => <DashboardPage />, title: null },
  { pattern: routes.payments, component: () => <PaymentsPage />, title: null },
  { pattern: routes.curriculumApp, component: () => <CurriculumPage />, title: "Curriculum" },
  { pattern: routes.lesson(":id"), component: ({ id }) => <LessonPage id={id} />, title: null },
  { pattern: routes.classes, component: () => <ClassesPage />, title: null },
  { pattern: routes.classroom(":id"), component: ({ id }) => <ClassroomPage id={id} />, title: null },
  { pattern: routes.discussions, component: () => <DiscussionsPage />, title: "Discussions" },
  { pattern: routes.assignments, component: () => <AssignmentsPage />, title: "Assignments" },
  { pattern: routes.assessments, component: () => <AssessmentsPage />, title: "Quizzes" },
  { pattern: routes.mentorship, component: () => <MentorshipPage />, title: "Mentorship" },
  { pattern: routes.portfolio, component: () => <PortfolioPage />, title: "Portfolio" },
  { pattern: routes.support, component: () => <SupportPage />, title: "Support" },
  { pattern: routes.capstone, component: () => <CapstonePage />, title: "Capstone" },
  { pattern: routes.certificates, component: () => <CertificatesPage />, title: "Certificates" },
  { pattern: routes.career, component: () => <CareerPage />, title: "Career & internship" },
  { pattern: "/app/workspaces", component: () => <StudentLabs />, title: "Analysis workspaces" },
  { pattern: routes.profile, component: () => <ProfilePage />, title: null },
];
