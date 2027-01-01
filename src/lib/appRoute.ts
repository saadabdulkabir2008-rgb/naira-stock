import type { Route } from "./router";

/** A page the application can show, with the title for the browser tab. */
export interface AppRoute extends Route {
  /** Null when the page sets its own title (for example, a lesson's name). */
  title: string | null;
}

export type Area = "student" | "instructor" | "finance" | "support" | "admin";
