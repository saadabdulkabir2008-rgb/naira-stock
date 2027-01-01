import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { supabase } from "./supabase";
import { routes } from "./config";
import { navigate } from "./router";
import type { Profile, Role } from "./types";

type Status = "loading" | "anonymous" | "authenticated";

interface SessionValue {
  status: Status;
  profile: Profile | null;
  role: Role | null;
  /** The CEO and Administrators run the academy. */
  isOps: boolean;
  /** Teaching, finance and support staff see their own areas, never the CEO's. */
  isStaff: boolean;
  isCeo: boolean;
  isInstructor: boolean;
  isFinance: boolean;
  isSupport: boolean;
  /** True after a password-reset link is opened, until a new password is chosen. */
  recovery: boolean;
  /** Reloads the signed-in person's profile and returns it. */
  refresh: () => Promise<Profile | null>;
  finishRecovery: () => void;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

const OPS: Role[] = ["ceo", "admin"];

export function homeFor(role: Role | null): string {
  if (!role || role === "student") return routes.app;
  return routes.admin;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [recovery, setRecovery] = useState(false);

  const load = useCallback(async (): Promise<Profile | null> => {
    const { data } = await supabase.auth.getSession();
    const user = data.session?.user;
    if (!user) {
      setProfile(null);
      setStatus("anonymous");
      return null;
    }
    // The profile comes from the database under the person's own access: a deactivated
    // account cannot see its own profile, and is therefore treated as signed out.
    const { data: row, error } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
    if (error || !row) {
      await supabase.auth.signOut();
      setProfile(null);
      setStatus("anonymous");
      return null;
    }
    setProfile(row as Profile);
    setStatus("authenticated");
    return row as Profile;
  }, []);

  useEffect(() => {
    load();
    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || !session) {
        setProfile(null);
        setStatus("anonymous");
        setRecovery(false);
        return;
      }
      if (event === "PASSWORD_RECOVERY") {
        // Someone opened a password-reset link. They choose a new password on the sign-in
        // page before anything else; replacing the address also removes the link's token
        // from the browser's history.
        setRecovery(true);
        navigate(`${routes.login}?recovery=1`, { replace: true });
      }
      if (event !== "INITIAL_SESSION") load();
    });
    return () => subscription.subscription.unsubscribe();
  }, [load]);

  const value = useMemo<SessionValue>(() => {
    const role = profile?.role ?? null;
    return {
      status,
      profile,
      role,
      isOps: role !== null && OPS.includes(role),
      isStaff: role !== null && role !== "student",
      isCeo: role === "ceo",
      isInstructor: role === "instructor",
      isFinance: role === "finance",
      isSupport: role === "support",
      recovery,
      refresh: load,
      finishRecovery: () => setRecovery(false),
      signOut: async () => {
        await supabase.auth.signOut();
        setProfile(null);
        setStatus("anonymous");
        navigate(routes.home);
      },
    };
  }, [status, profile, recovery, load]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside <SessionProvider>.");
  return value;
}
