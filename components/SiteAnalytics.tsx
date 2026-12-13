"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";

/**
 * Vercel Web Analytics (cookieless page views). A shared trip lives in the URL hash (#t=...), with its
 * stop names and dates; the site promises nothing about a trip is uploaded, so drop the hash from every
 * event before it leaves the browser.
 */
function stripHash(event: BeforeSendEvent): BeforeSendEvent {
  const i = event.url.indexOf("#");
  return i === -1 ? event : { ...event, url: event.url.slice(0, i) };
}

export default function SiteAnalytics() {
  return <Analytics beforeSend={stripHash} />;
}
