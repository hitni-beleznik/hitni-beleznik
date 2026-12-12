"use client";

import NextLink from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore, type ComponentProps } from "react";

let pendingFocusPath: string | undefined;
const locationEvent = "register-location";

function replaceFragment(url: URL, replace: boolean) {
  if (replace) history.replaceState(null, "", url);
  else history.pushState(null, "", url);
  window.dispatchEvent(new Event(locationEvent));
}

export function Link({ href, ...props }: Omit<ComponentProps<typeof NextLink>, "href" | "onNavigate"> & { href: string }) {
  return <NextLink {...props} href={href} onNavigate={(event) => {
    const url = new URL(href, window.location.href);
    if (url.pathname !== window.location.pathname) return;
    event.preventDefault();
    replaceFragment(url, false);
  }} />;
}

export function useRegisterRouter() {
  const router = useRouter();
  function navigate(target: string, replace: boolean) {
    const url = new URL(target, window.location.href);
    if (url.pathname === window.location.pathname) replaceFragment(url, replace);
    else {
      pendingFocusPath = url.pathname;
      if (replace) router.replace(target);
      else router.push(target);
    }
  }
  return { push: (target: string) => navigate(target, false), replace: (target: string) => navigate(target, true) };
}

function subscribe(listener: () => void) {
  const events = ["hashchange", "popstate", locationEvent];
  events.forEach((event) => window.addEventListener(event, listener));
  return () => events.forEach((event) => window.removeEventListener(event, listener));
}

export function useRouteParams() {
  // Subscribing to the pathname also updates the fragment snapshot after a Next.js navigation.
  usePathname();
  const hash = useSyncExternalStore(subscribe, () => window.location.hash, () => "");
  return new URLSearchParams(hash.slice(1));
}

export function useContentFocus(path: string) {
  useEffect(() => {
    if (pendingFocusPath !== path) return;
    pendingFocusPath = undefined;
    document.getElementById("content")?.focus({ preventScroll: true });
  }, [path]);
}
