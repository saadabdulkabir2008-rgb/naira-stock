// A small path router with no dependency. Links are ordinary anchors, so opening in a
// new tab, copying the address and the browser's back button all behave normally.
import { createContext, useContext, useEffect, useState, type AnchorHTMLAttributes, type MouseEvent } from "react";

interface Location {
  path: string;
  query: URLSearchParams;
}

const RouterContext = createContext<Location>({ path: "/", query: new URLSearchParams() });

const read = (): Location => {
  const url = new URL(window.location.href);
  // "" and "/" are the same page; "/packages/" is the same as "/packages".
  const path = url.pathname.replace(/\/+$/, "") || "/";
  return { path, query: url.searchParams };
};

export function RouterProvider({ children }: { children: React.ReactNode }) {
  const [location, setLocation] = useState<Location>(read);
  useEffect(() => {
    const onChange = () => setLocation(read());
    window.addEventListener("popstate", onChange);
    return () => window.removeEventListener("popstate", onChange);
  }, []);
  // Each navigation starts at the top of the new page, as a person expects.
  useEffect(() => {
    if (!window.location.hash) window.scrollTo({ top: 0 });
  }, [location.path]);
  return <RouterContext.Provider value={location}>{children}</RouterContext.Provider>;
}

export const useRouter = () => useContext(RouterContext);

export function navigate(to: string, { replace = false }: { replace?: boolean } = {}) {
  if (replace) window.history.replaceState({}, "", to);
  else window.history.pushState({}, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { to: string };

export function Link({ to, onClick, children, ...rest }: LinkProps) {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    // Let the browser handle new tabs, new windows and "copy link" in the usual way.
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (to.startsWith("http") || to.startsWith("mailto:") || to.startsWith("tel:")) return;
    event.preventDefault();
    navigate(to);
  };
  return (
    <a href={to} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}

/** Matches "/app/lessons/:id" against "/app/lessons/abc". */
export function matchRoute(pattern: string, path: string): Record<string, string> | null {
  const expected = pattern.split("/");
  const actual = path.split("/");
  if (expected.length !== actual.length) return null;
  const params: Record<string, string> = {};
  for (let index = 0; index < expected.length; index += 1) {
    if (expected[index].startsWith(":")) params[expected[index].slice(1)] = decodeURIComponent(actual[index]);
    else if (expected[index] !== actual[index]) return null;
  }
  return params;
}

export interface Route {
  pattern: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  component: (props: Record<string, string>) => React.ReactElement | null;
}

export function resolveRoute<R extends Route>(routes: R[], path: string): { route: R; params: Record<string, string> } | null {
  for (const route of routes) {
    const params = matchRoute(route.pattern, path);
    if (params) return { route, params };
  }
  return null;
}
