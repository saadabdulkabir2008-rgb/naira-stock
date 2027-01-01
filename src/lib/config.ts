// Where the application runs. In production these come from the build's environment
// variables; during `npm run dev` the local environment answers on the same address
// as the website.

const env = import.meta.env;
const projectUrl = String(env.VITE_SUPABASE_URL || "").trim().replace(/\/$/, "");
const origin = window.location.origin;

if (!projectUrl && !env.DEV) {
  throw new Error(
    "VITE_SUPABASE_URL is not set. Add it in the hosting settings (Cloudflare Pages → Environment variables) and deploy again.",
  );
}

export const IS_LOCAL = !projectUrl;

/** The Supabase project address. */
export const SUPABASE_URL = projectUrl || origin;

/**
 * The publishable "anon" key. It identifies the project and is safe to publish:
 * every request is still limited by the database's own access rules.
 * (The local environment only knows this stand-in value.)
 */
export const SUPABASE_ANON_KEY = String(env.VITE_SUPABASE_ANON_KEY || "").trim() || "local-anon-key";

// A guard against a dangerous mistake: the service role key must never reach the
// browser. It is a signed token whose payload says so, which can be checked here.
(() => {
  const segments = SUPABASE_ANON_KEY.split(".");
  if (segments.length === 3) {
    try {
      const payload = JSON.parse(atob(segments[1].replace(/-/g, "+").replace(/_/g, "/")));
      if (payload.role !== "authenticated" && payload.role !== "anon") {
        throw new Error(`VITE_SUPABASE_ANON_KEY holds a "${payload.role}" key. Use the publishable anon key instead.`);
      }
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("VITE_SUPABASE_ANON_KEY")) throw error;
    }
  }
})();

export const FUNCTIONS = `${SUPABASE_URL}/functions/v1`;
export const SITE_URL = String(env.VITE_PUBLIC_SITE_URL || "").trim().replace(/\/$/, "") || origin;
export const ACADEMY_NAME = "NairaStock Academy";
export const TAGLINE = "From Zero to Your First Live Portfolio in 90 Days";

/** Every time shown to a person is in the academy's time zone. */
export const TIME_ZONE = "Africa/Lagos";

export const routes = {
  home: "/",
  programme: "/programme",
  packages: "/packages",
  curriculum: "/curriculum",
  about: "/about",
  contact: "/contact",
  register: "/register",
  login: "/login",
  verify: "/verify",
  app: "/app",
  payments: "/app/payments",
  curriculumApp: "/app/bootcamp",
  lesson: (id: string) => `/app/lessons/${id}`,
  classes: "/app/classes",
  classroom: (id: string) => `/app/classroom/${id}`,
  discussions: "/app/discussions",
  assignments: "/app/assignments",
  assessments: "/app/assessments",
  mentorship: "/app/mentorship",
  support: "/app/support",
  portfolio: "/app/portfolio",
  capstone: "/app/capstone",
  certificates: "/app/certificates",
  career: "/app/career",
  profile: "/app/profile",
  instructor: "/instructor",
  finance: "/finance",
  admin: "/admin",
};
