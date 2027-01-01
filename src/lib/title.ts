import { useEffect } from "react";
import { ACADEMY_NAME } from "./config";

/** Sets the browser tab's title. Pass null to leave the title to the page itself. */
export function usePageTitle(title: string | null): void {
  useEffect(() => {
    if (title === null) return;
    document.title = title === ACADEMY_NAME ? title : `${title} · ${ACADEMY_NAME}`;
  }, [title]);
}
