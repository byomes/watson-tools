import type { NextConfig } from "next";

// Personal and family apps live on the Beelink, reachable only over
// Tailscale (see the private instance: systemd user service
// watson-tools-private, port 10001, built with PRIVATE_HTTP=1). On the
// public Vercel build these paths just forward to a static page that
// explains how to reach them; the same repo built on the Beelink serves
// the real pages (VERCEL is unset there, so no redirects).
// /books and /ged join this list once their PINs are set on the private instance.
const PRIVATE_PATHS = ["/voice-editor", "/kitfy", "/chi", "/money", "/xmas", "/family", "/launcher", "/scratch", "/tmux", "/news", "/prep", "/meds", "/sermonplan", "/bc", "/home"]; // /upload is public again (2026-10-22, Bill)

const nextConfig: NextConfig = {
  // Watson chat uploads go up to 25 MB; the default proxy body cap is 10 MB.
  experimental: { proxyClientMaxBodySize: "30mb" },
  // Church tech handouts (2026-12-08): public PDF, saved to the phone instead of just previewed.
  async headers() {
    const download = [{ key: "Content-Disposition", value: 'attachment; filename="church-tech-handouts.pdf"' }];
    return ["/handouts", "/handouts/church-tech-handouts.pdf"].map((source) => ({ source, headers: download }));
  },
  async redirects() {
    if (!process.env.VERCEL) return [];
    // 2026-11-04: the Catalyst connect card now lives on the 9e9 server. Temporary (307)
    // so it is easy to undo; /api/cat/connect is left in place for forms already open.
    const connectCard = { source: "/cat/connect", destination: "https://catalyst.9e9.app/f/connect-card", permanent: false };
    // 2026-11-10: easy-to-remember shortcut to the 9e9 sandbox (tailnet only; works on a phone running Tailscale).
    const sandbox = { source: "/sandbox", destination: "https://watson.tail0243ff.ts.net:10034/", permanent: false };
    // 2026-11-12: Adelphos LMS trial (Frappe LMS on the Beelink, tailnet only).
    const lms = { source: "/lms", destination: "https://watson.tail0243ff.ts.net:10041/lms", permanent: false };
    // 2026-11-12: Watson chat (tailnet only). /chat is the shortcut; /watson kept for old links.
    const chat = { source: "/chat", destination: "https://watson.tail0243ff.ts.net:10000/watson", permanent: false };
    const watson = { source: "/watson", destination: "https://watson.tail0243ff.ts.net:10000/watson", permanent: false };
    // 2026-12-07: family helper parent console (tailnet only; no PIN, so redirect, never rewrite/proxy).
    const parent = { source: "/parent", destination: "http://100.117.237.96:10072/", permanent: false };
    // 2026-11-19: /news keeps its sub-path and query so /news/breaking?id=3 opens that page (Telegram alerts use it).
    const news = [
      { source: "/news", destination: "/private-forward.html?app=news", permanent: false },
      { source: "/news/:path*", destination: "/private-forward.html?app=news&p=:path*", permanent: false },
    ];
    // 2026-11-25: leaders move to the 9e9 web app (Bill). Temporary (307) so each is easy to undo. NOT redirected on purpose:
    // /cat/group (tokenized links), /cat/papercards, /cat/events, /cat/attsched, /cat/xmasb, /cat/tableaccess, /cat/social, /cat/scratch.
    const N = "https://catalyst.9e9.app";
    const catTo = (from: string[], to: string) => from.map((source) => ({ source, destination: N + to, permanent: false }));
    const catToNine = [
      { source: "/cat/9e9", destination: N + "/", permanent: false },
      { source: "/cat/9e9/:path*", destination: N + "/:path*", permanent: false },
      ...catTo(["/cat/dashboard"], "/"),
      ...catTo(["/cat/catalystdb/login"], "/login"),
      ...catTo(["/cat/catalystdb", "/cat/duplicates"], "/people/"),
      ...catTo(["/cat/tracker", "/cat/attendance"], "/attendance/checkin"),
      ...catTo(["/cat/kidsatt"], "/kids/"),
      ...catTo(["/cat/kidstoday"], "/kids/servants"),
      ...catTo(["/cat/groups"], "/groups/"),
      ...catTo(["/cat/serving"], "/serving/"),
      ...catTo(["/cat/deaconapp", "/cat/deaconapp-bill", "/cat/deaconapp/login"], "/shepherd/app"),
      ...catTo(["/cat/shepcheck", "/cat/shepcheck/login", "/cat/shepherdingreport", "/cat/connection"], "/shepherd/"),
      ...catTo(["/cat/bday"], "/dates/"),
      ...catTo(["/cat/event-duplicates"], "/events/duplicates"),
    ];
    // 2026-12-14: /upload is the public "send Bill a file" page on the Beelink (watson jobs/filedrop). It replaces the
    // old PIN upload page at this address; delete these two lines to bring that back.
    const drop = ["/upload", "/upload/:path*"].map((source) => ({ source, destination: "https://watson.tail0243ff.ts.net:8443/drop/bw402-lfHd6K", permanent: false }));
    return [connectCard, ...drop, ...catToNine, sandbox, lms, parent, chat, watson, ...news, ...PRIVATE_PATHS.flatMap((p) => {
      const app = p.slice(1);
      return [
        { source: p, destination: `/private-forward.html?app=${app}`, permanent: false },
        // /chi/train is the one public page under /chi (church training guide, 2026-10-23).
        { source: p === "/chi" ? "/chi/:path((?!train$|train/).*)" : `${p}/:path*`, destination: `/private-forward.html?app=${app}`, permanent: false },
        { source: `/api${p}/:path*`, destination: `/private-forward.html?app=${app}`, permanent: false },
      ];
    })];
  },
  // hamprep (Technician exam prep) lives as its own separate Vercel
  // project/Neon DB, not folded into this app's public_tools registry.
  // It's built with basePath: "/ham", so its own links/assets already
  // carry this prefix — the destination just needs to match.
  async rewrites() {
    return [
      { source: "/handouts", destination: "/handouts/church-tech-handouts.pdf" },
      // GED Study Coach: a static, client-side app served from public/ged/.
      // /ged has no file of its own, so map it to the page; assets are
      // referenced by absolute /ged/* paths.
      {
        source: "/ged",
        destination: "/ged/index.html",
      },
      // ChiUnited tech training guide: public static page + printable PDF
      // under public/chi-train/. Lives at /chi/train, which is carved out of
      // the /chi private forward above.
      {
        source: "/chi/train",
        destination: "/chi-train/index.html",
      },
      // Thrift (Emily's resale business app) runs on the Beelink and is
      // reachable ONLY over Tailscale, so Vercel cannot proxy it. /thrift
      // serves a tiny static page that sends the phone to the tailnet
      // address, with a "turn on Tailscale" hint if it cannot connect.
      {
        source: "/thrift",
        destination: "/thrift/index.html",
      },
      // Baby cam (2026-12-03): private forward to the Kit camera on the home LAN. The video never touches Vercel.
      {
        source: "/babycam",
        destination: "/babycam/index.html",
      },
      // Exact-match /ham separately: "/ham/:path*" alone rewrites a bare
      // /ham request to ".../ham/" (trailing slash), which hamprep then
      // 308s back to "/ham" — a redirect loop on the primary entry URL.
      {
        source: "/ham",
        destination: "https://hamprep-phi.vercel.app/ham",
      },
      {
        source: "/ham/:path+",
        destination: "https://hamprep-phi.vercel.app/ham/:path*",
      },
      // micah-tasks (shared task manager for Micah and Bill) — self-hosted
      // on the Beelink as of 2026-09-24 (Next.js app + local Postgres,
      // systemd service micah-tasks.service on :3300) to drop the Neon
      // quota/cost dependency. Exposed via Tailscale Funnel on a dedicated
      // port (8443, root-mounted) rather than a path under the existing
      // :443 Funnel host, because `tailscale serve/funnel --set-path`
      // strips the mount prefix before proxying — this app's basePath
      // "/m/task" needs the full path preserved end to end. Exact-match
      // entry avoids the trailing-slash 308 loop, same as hamprep above.
      {
        source: "/m/task",
        destination: "https://watson.tail0243ff.ts.net:8443/m/task",
      },
      {
        source: "/m/task/:path+",
        destination: "https://watson.tail0243ff.ts.net:8443/m/task/:path*",
      },
      // Emily's and Khaela's task apps (family, same app as /m/task, own
      // database, cookie and home-screen name). Funnel paths on :8443 keep
      // the /e/task and /k/task prefix (the app's basePath), so no stripping.
      {
        source: "/e/task",
        destination: "https://watson.tail0243ff.ts.net:8443/e/task",
      },
      {
        source: "/e/task/:path+",
        destination: "https://watson.tail0243ff.ts.net:8443/e/task/:path*",
      },
      {
        source: "/k/task",
        destination: "https://watson.tail0243ff.ts.net:8443/k/task",
      },
      {
        source: "/k/task/:path+",
        destination: "https://watson.tail0243ff.ts.net:8443/k/task/:path*",
      },
      // curator (book-tracking app for Mel + daughters) — same pattern as
      // hamprep/micah-tasks above: own Vercel project/SQLite-via-Watson
      // backend, basePath "/curator", exact-match entry to avoid the
      // trailing-slash 308 loop. curator-watson.vercel.app (not the
      // formerly-documented curator-iota.vercel.app) is the canonical
      // alias as of 2026-09-04 — Vercel now 307s curator-iota to this one,
      // and a rewrite destination that itself redirects would leak the
      // raw .vercel.app host to the browser instead of proxying cleanly.
      {
        source: "/curator",
        destination: "https://curator-watson.vercel.app/curator",
      },
      {
        source: "/curator/:path+",
        destination: "https://curator-watson.vercel.app/curator/:path*",
      },
      // Winter Clothing Check (Micah, Emily, Khaela): app runs on the Beelink
      // (winter-app.service :10037); Funnel path /winter-app on :8443 strips
      // its prefix. The page uses relative API URLs so /winter works here.
      {
        source: "/winter",
        destination: "https://watson.tail0243ff.ts.net:8443/winter-app/",
      },
      {
        source: "/winter/:path+",
        destination: "https://watson.tail0243ff.ts.net:8443/winter-app/:path*",
      },
    ];
  },
};

export default nextConfig;
