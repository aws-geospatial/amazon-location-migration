// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

// E2E suite for @aws/amazon-location-migration-sdk, run the way the README's
// script-tag example uses it: a page loads the SDK's browser bundle with the
// API key, region and a callback in the query string, then calls Maps,
// Places and Routes through the google.maps namespace the SDK provides. No
// Google code is loaded and no request goes to Google.
//
// scripts/run-e2e.sh installs Playwright in a temp directory, copies this file
// there, and sets BUNDLE_URL (a CDN URL) or BUNDLE_DIR (the dist folder of an
// `npm pack` tarball, served locally with the MapLibre worker files next to the
// bundle).

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";

import { chromium, firefox, webkit } from "playwright";

const REGION = process.env.AWS_REGION ?? "us-east-1";
const BROWSER = process.env.BROWSER ?? "chromium";
const { BUNDLE_URL, BUNDLE_DIR, API_KEY } = process.env;

// Positions are {lat, lng}, as the Google Maps API takes them.
const DOWNTOWN_AUSTIN = { lat: 30.2672, lng: -97.7431 };
const UT_AUSTIN_TOWER = { lat: 30.2862, lng: -97.7394 };
const AUSTIN_AIRPORT = { lat: 30.1975, lng: -97.6664 };

// Time allowed for the map style and its first tiles to load.
const MAP_LOAD_TIMEOUT_MS = 30_000;

let server;
let browser;
let page;
const pageErrors = [];

/** The page's console errors since the last call, for an assertion message. */
function takePageErrors() {
  // Redact API keys, which appear in URLs as key=<value> or apiKey=<value>.
  const errors = pageErrors.splice(0).map((e) => e.replace(/key=[^&\s'"]+/gi, "key=REDACTED"));
  return errors.length ? ` Page errors: ${errors.join(" | ")}` : "";
}

before(async () => {
  assert.ok(BUNDLE_URL || BUNDLE_DIR, "BUNDLE_URL or BUNDLE_DIR env var must be provided");
  assert.ok(API_KEY, "API_KEY env var must be provided");
  const query = new URLSearchParams({ callback: "onMigrationReady", region: REGION, apiKey: API_KEY });
  const src = `${BUNDLE_DIR ? "/dist/amazonLocationMigrationSDK.js" : BUNDLE_URL}?${query}`;
  const html = `<!doctype html><html><head>
<style>#map { width: 640px; height: 480px; }</style>
<script>window.migrationReady = new Promise((resolve) => { window.onMigrationReady = resolve; });</script>
</head><body>
<div id="map"></div>
<script async defer src="${src}"></script>
</body></html>`;

  // Serve the page over http, bound to loopback only, so requests carry a
  // normal web origin, as they do on a customer's site. With BUNDLE_DIR, also
  // serve the bundle and the MapLibre worker files that sit next to it.
  server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    if (BUNDLE_DIR && url.pathname.startsWith("/dist/")) {
      const name = path.basename(url.pathname);
      try {
        const body = await readFile(path.join(BUNDLE_DIR, name));
        res.writeHead(200, { "content-type": "application/javascript; charset=utf-8" });
        res.end(body);
      } catch {
        res.writeHead(404);
        res.end();
      }
    } else {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(html);
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  // HEADED=1 runs a headed browser. scripts/run-e2e.sh sets it for Firefox on
  // Linux CI, where headless Firefox has no WebGL, which MapLibre needs.
  browser = await { chromium, firefox, webkit }[BROWSER].launch({ headless: process.env.HEADED !== "1" });
  page = await browser.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error") pageErrors.push(msg.text());
  });
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);

  // The SDK calls the callback from the query string once google.maps is ready.
  await page.evaluate(() => window.migrationReady);
  const hasMap = await page.evaluate(() => typeof globalThis.google?.maps?.Map);
  assert.equal(hasMap, "function", "expected the SDK to define google.maps.Map" + takePageErrors());
});

after(async () => {
  await browser?.close();
  server?.close();
});

test("google.maps.Map loads its style and tiles (Maps)", async () => {
  const loaded = await page.evaluate(
    ({ center, timeoutMs }) =>
      new Promise((resolve) => {
        const map = new google.maps.Map(document.getElementById("map"), { center, zoom: 12 });
        const timer = setTimeout(() => resolve(false), timeoutMs);
        map.addListener("tilesloaded", () => {
          clearTimeout(timer);
          resolve(true);
        });
      }),
    { center: DOWNTOWN_AUSTIN, timeoutMs: MAP_LOAD_TIMEOUT_MS },
  );
  assert.ok(loaded, "expected the map to fire tilesloaded" + takePageErrors());
});

test("Place.searchByText (Places)", async () => {
  const names = await page.evaluate(async (bias) => {
    const { Place } = await google.maps.importLibrary("places");
    const { places } = await Place.searchByText({
      textQuery: "tacos in Austin",
      fields: ["displayName", "location"],
      locationBias: bias,
      language: "en-US",
      maxResultCount: 5,
    });
    return places.map((place) => place.displayName);
  }, DOWNTOWN_AUSTIN);
  assert.ok(names.length > 0, "expected searchByText to return places for tacos in Austin" + takePageErrors());
  assert.ok(names[0], "expected the first place to have a display name" + takePageErrors());
});

test("DirectionsService.route (Routes)", async () => {
  const result = await page.evaluate(
    async ({ origin, destination }) => {
      const response = await new google.maps.DirectionsService().route({
        origin,
        destination,
        travelMode: google.maps.TravelMode.DRIVING,
      });
      const leg = response.routes[0]?.legs[0];
      return { routeCount: response.routes.length, distanceMeters: leg?.distance?.value };
    },
    { origin: UT_AUSTIN_TOWER, destination: AUSTIN_AIRPORT },
  );
  assert.ok(result.routeCount > 0, "expected a driving route from the UT Tower to the airport" + takePageErrors());
  assert.ok(result.distanceMeters > 0, "expected the route's first leg to have a distance" + takePageErrors());
});
