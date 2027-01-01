/** Pages live after the # so that the site works from any static host. */
import { useSyncExternalStore } from "react";

export interface Route {
  /** "#/mandate/12" gives ["mandate", "12"]. */
  path: string[];
  query: URLSearchParams;
}

export function parseRoute(hash: string): Route {
  const [path = "", query = ""] = hash.replace(/^#\/?/, "").split("?", 2);
  return { path: path.split("/").filter(Boolean), query: new URLSearchParams(query) };
}

/** A link to a page of this app. Use it with `href`, or to share. */
export function link(path: string[], query: Record<string, string> = {}): string {
  const search = new URLSearchParams(query).toString();
  return `#/${path.join("/")}${search ? `?${search}` : ""}`;
}

/** The same link with the site in front, for sending to someone. */
export const shareable = (hash: string) => location.href.split("#", 1)[0] + hash;

export function go(hash: string): void {
  location.hash = hash;
}

function subscribe(changed: () => void): () => void {
  addEventListener("hashchange", changed);
  return () => removeEventListener("hashchange", changed);
}

export function useRoute(): Route {
  return parseRoute(useSyncExternalStore(subscribe, () => location.hash));
}
