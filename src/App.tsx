import {Campaign} from "./components/Studio";import {GalleryPage} from "./components/Archive";
// The root of the application: which page answers each address, and who may open it.
// The menu only hides pages as a convenience; the database's access rules are the
// real boundary, and every page works the same if an address is typed by hand.
import { useEffect } from "react";
import { Compass, Lock } from "lucide-react";
import BrandLogo from "./components/BrandLogo";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { SetPasswordForm } from "./components/SetPasswordForm";
import { EmptyState, Loading, ToastProvider } from "./components/ui";
import { AppShell } from "./components/layout/AppShell";
import { Link, RouterProvider, navigate, resolveRoute, useRouter } from "./lib/router";
import { ACADEMY_NAME, routes } from "./lib/config";
import { SessionProvider, homeFor, useSession } from "./lib/session";
import { ROLE_LABEL } from "./lib/navigation";
import { usePageTitle } from "./lib/title";
import type { AppRoute, Area } from "./lib/appRoute";
import type { Role } from "./lib/types";
import HomePage from "./pages/public/HomePage";
import ProgrammePage from "./pages/public/ProgrammePage";
import PackagesPage from "./pages/public/PackagesPage";
import CurriculumPage from "./pages/public/CurriculumPage";
import AboutPage from "./pages/public/AboutPage";
import ContactPage from "./pages/public/ContactPage";
import RegisterPage from "./pages/public/RegisterPage";
import LoginPage from "./pages/public/LoginPage";
import VerifyPage from "./pages/public/VerifyPage";
import NotFoundPage from "./pages/public/NotFoundPage";
import { STUDENT_ROUTES } from "./pages/student/routes";
import { INSTRUCTOR_ROUTES } from "./pages/instructor/routes";
import { FINANCE_ROUTES } from "./pages/finance/routes";
import { SUPPORT_ROUTES } from "./pages/support/routes";
import { ADMIN_ROUTES } from "./pages/admin/routes";

const PUBLIC_ROUTES: AppRoute[] = [
 {pattern:"/campaign/:id",component:({id})=><Campaign id={id}/>,title:"Campaign"},
 {pattern:"/recognition/:id",component:({id})=><Campaign id={id} receipt/>,title:"Check announcement"},
 {pattern:"/achievements",component:()=> <GalleryPage/>,title:"First cohort achievements"},
  { pattern: routes.home, component: () => <HomePage />, title: "Stock Market & Investment Bootcamp" },
  { pattern: routes.programme, component: () => <ProgrammePage />, title: "The programme" },
  { pattern: routes.packages, component: () => <PackagesPage />, title: "Packages & prices" },
  { pattern: routes.curriculum, component: () => <CurriculumPage />, title: "Curriculum" },
  { pattern: routes.about, component: () => <AboutPage />, title: "About us" },
  { pattern: routes.contact, component: () => <ContactPage />, title: "Contact" },
  { pattern: routes.register, component: () => <RegisterPage />, title: "Apply" },
  { pattern: routes.login, component: () => <LoginPage />, title: "Sign in" },
  { pattern: routes.verify, component: () => <VerifyPage />, title: "Verify a certificate" },
];

const AREAS: Array<[string, Area]> = [
  [routes.app, "student"],
  [routes.instructor, "instructor"],
  [routes.finance, "finance"],
  ["/support", "support"],
  [routes.admin, "admin"],
];

/** Who each area is for. The CEO and Administrators reach the staff areas as well. */
const AREA_ROLES: Record<Area, readonly Role[]> = {
  student: ["student"],
  instructor: ["ceo", "admin"],
  finance: ["ceo", "admin"],
  support: ["ceo", "admin"],
  admin: ["ceo", "admin"],
};

const AREA_ROUTES: Record<Area, readonly AppRoute[]> = {
  student: STUDENT_ROUTES,
  instructor: INSTRUCTOR_ROUTES,
  finance: FINANCE_ROUTES,
  support: SUPPORT_ROUTES,
  admin: ADMIN_ROUTES,
};

const AREA_NAME: Record<Area, string> = {
  student: "the student portal",
  instructor: "the admin portal",
  finance: "the admin portal",
  support: "the admin portal",
  admin: "the command centre",
};

export default function App() {
  return (
    <ErrorBoundary>
      <SessionProvider>
        <ToastProvider>
          <RouterProvider>
            <Pages />
          </RouterProvider>
        </ToastProvider>
      </SessionProvider>
    </ErrorBoundary>
  );
}

function Pages() {
  const { path } = useRouter();
  const area = AREAS.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`));
  const publicMatch = area ? null : resolveRoute(PUBLIC_ROUTES, path);
  usePageTitle(publicMatch ? publicMatch.route.title : area || publicMatch ? null : "Page not found");
  if (area) return <SignedInArea area={area[1]} path={path} />;
  if (publicMatch) return publicMatch.route.component(publicMatch.params);
  return <NotFoundPage />;
}

/** A signed-in area: only for the roles it belongs to, and only after any temporary password is replaced. */
function SignedInArea({ area, path }: { area: Area; path: string }) {
  const session = useSession();
  const match = resolveRoute([...AREA_ROUTES[area]], path);
  usePageTitle(match ? match.route.title : null);

  if (session.status === "loading") return <Splash label="Signing you in…" />;
  if (session.status === "anonymous") return <SignInFirst path={path} />;
  if (session.profile?.must_change_password || session.recovery) {
    return (
      <div className="splash">
        <div className="auth-card" style={{ maxWidth: 520, width: "100%" }}>
          <SetPasswordForm title="Choose your own password" description="You only do this once, before using the application." temporary={Boolean(session.profile?.must_change_password)} onDone={() => undefined} />
        </div>
      </div>
    );
  }
  const role = session.role;
  if (role === null || !AREA_ROLES[area].includes(role)) return <NotYourArea area={area} role={role} />;
  if (!match) {
    return (
      <AppShell area={area} title="Page not found" back={{ to: area === "student" ? routes.app : `/${area}`, label: "Back to the start of this area" }}>
        <EmptyState icon={<Compass size={24} />} title="There is no page at this address" description="It may be mistyped, or the page may have moved." action={<Link to={area === "student" ? routes.app : `/${area}`} className="btn btn--primary">Go back</Link>} />
      </AppShell>
    );
  }
  return match.route.component(match.params);
}

function Splash({ label }: { label: string }) {
  return (
    <div className="splash">
      <div className="splash__box">
        <BrandLogo />
        <Loading label={label} />
      </div>
    </div>
  );
}

function SignInFirst({ path }: { path: string }) {
  useEffect(() => {
    navigate(`${routes.login}?next=${encodeURIComponent(path)}`, { replace: true });
  }, [path]);
  return <Splash label="Taking you to the sign-in page…" />;
}

function NotYourArea({ area, role }: { area: Area; role: Role | null }) {
  return (
    <div className="auth-page">
      <div className="auth-card">
        <span className="feature__icon" style={{ marginBottom: 16 }}><Lock size={20} aria-hidden /></span>
        <h1>This is not your area</h1>
        <p>You are signed in{role ? ` as ${ROLE_LABEL[role].toLowerCase() === "ceo" ? "the CEO" : `a ${ROLE_LABEL[role].toLowerCase()}`}` : ""}. {AREA_NAME[area][0].toUpperCase() + AREA_NAME[area].slice(1)} is for other accounts.</p>
        <Link to={homeFor(role)} className="btn btn--primary btn--lg btn--block">Go to my area</Link>
        <p className="auth-switch"><Link to={routes.home}>Back to the website</Link></p>
      </div>
    </div>
  );
}
