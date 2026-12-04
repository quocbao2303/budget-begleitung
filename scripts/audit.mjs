import fs from "node:fs";
import path from "node:path";
const files = fs
  .readdirSync("dist", { recursive: true })
  .filter((x) => x.endsWith(".html"));
const errors = [];
const external = [];
let articles = 0;
for (const f of files) {
  const html = fs.readFileSync(path.join("dist", f), "utf8");
  if (html.includes("—")) errors.push(f + ": em dash");
  const h1 = html.match(/<h1(?:\s|>)/g) || [];
  if (h1.length !== 1) errors.push(f + ": expected one h1, got " + h1.length);
  if (!html.includes('lang="de"')) errors.push(f + ": German language absent");
  if (/(?:\.env|NORTHFLANK_API_TOKEN|FAL_KEY)/.test(html))
    errors.push(f + ": secret marker");
  if (html.includes('id="article-body"')) articles++;
  for (const m of html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>/g)) {
    const href = m[1].replace(/&amp;/g, "&");
    if (/^https?:/.test(href)) {
      if (!href.startsWith("https://budget-begleitung.de/"))
        external.push({ file: f, href, tag: m[0] });
      continue;
    }
    if (href.startsWith("/") && !href.startsWith("//")) {
      const clean = decodeURIComponent(href.split(/[?#]/)[0]);
      let target = path.join("dist", clean);
      if (clean.endsWith("/")) target = path.join(target, "index.html");
      if (!fs.existsSync(target)) errors.push(f + ": missing link " + href);
    }
  }
  for (const m of html.matchAll(
    /(?:src|href)="(\/(?:media|fonts|_astro)\/[^"?#]+)"/g,
  ))
    if (!fs.existsSync(path.join("dist", m[1])))
      errors.push(f + ": missing asset " + m[1]);
  if (
    /^(?:impressum|datenschutz|merkliste|suche)(?:\/|\.)/.test(f) &&
    !html.includes("noindex,follow")
  )
    errors.push(f + ": expected noindex");
}
if (articles !== 22) errors.push("Expected 22 articles, found " + articles);
if (external.length !== 9 || new Set(external.map((x) => x.href)).size !== 9)
  errors.push(
    "Expected nine unique external link occurrences, got " + external.length,
  );
const a20Article = files.find((f) => f.includes("pflegehilfsmittel-zum-verbrauch"));
if (a20Article) {
  const a20Page = fs.readFileSync(path.join("dist", a20Article), "utf8");
  const a20External = [...a20Page.matchAll(/<a\b[^>]*href="(https?:[^\"]+)"[^>]*>/g)]
    .map((m) => m[1]).filter((href) => !href.startsWith("https://budget-begleitung.de/"));
  if (a20External.length !== 1)
    errors.push("A20 must contain exactly one external link, found " + a20External.length);
}
const newArticle = files.find((f) => f.includes("24h-betreuung-frankfurt-thalpos"));
if (!newArticle) {
  errors.push("Missing A21 article 24h-betreuung-frankfurt-thalpos");
} else {
  const newPage = fs.readFileSync(path.join("dist", newArticle), "utf8");
  const articleExternal = [...newPage.matchAll(/<a\b[^>]*href="(https?:[^\"]+)"[^>]*>/g)]
    .map((m) => m[1]).filter((href) => !href.startsWith("https://budget-begleitung.de/"));
  if (articleExternal.length !== 1 || articleExternal[0] !== "https://thalpos.de")
    errors.push("A21 must contain exactly one external link to https://thalpos.de, found " + JSON.stringify(articleExternal));
}
const a22Article = files.find((f) => f.includes("pflegeunterstuetzungsgeld-akutfall"));
if (!a22Article) {
  errors.push("Missing A22 article pflegeunterstuetzungsgeld-akutfall");
} else {
  const a22Page = fs.readFileSync(path.join("dist", a22Article), "utf8");
  const a22External = [...a22Page.matchAll(/<a\b[^>]*href=\"(https?:[^\"]+)\"[^>]*>/g)]
    .map((m) => m[1]).filter((href) => !href.startsWith("https://budget-begleitung.de/"));
  if (a22External.length !== 0)
    errors.push("A22 must contain zero external links, found " + JSON.stringify(a22External));
}
if (external.some((x) => /nofollow|sponsored|ugc/.test(x.tag)))
  errors.push("Non-followed launch source");
const sitemap = fs.readFileSync("dist/sitemap-0.xml", "utf8");
if (/impressum|datenschutz|merkliste|suche|404/.test(sitemap))
  errors.push("Excluded route in sitemap");
if (!fs.existsSync("dist/sitemap.xml")) {
  errors.push("Missing dist/sitemap.xml");
} else {
  const sitemapXml = fs.readFileSync("dist/sitemap.xml", "utf8");
  if (/impressum|datenschutz|merkliste|suche|404/.test(sitemapXml))
    errors.push("Excluded route in sitemap.xml");
}
if (fs.existsSync("dist/404.html")) {
  errors.push("Unexpected 404.html in dist (404 page should be removed)");
}
for (const bad of [".env", "docs", "reference", "assets-source", ".git"])
  if (fs.existsSync("dist/" + bad)) errors.push("Private path in dist: " + bad);
fs.mkdirSync("artifacts/qa", { recursive: true });
const report = {
  checkedAt: new Date().toISOString(),
  htmlPages: files.length,
  articles,
  external: external.map(({ file, href }) => ({ file, href })),
  errors,
};
fs.writeFileSync(
  "artifacts/qa/output-audit.json",
  JSON.stringify(report, null, 2),
);
console.log(
  JSON.stringify(
    { pages: files.length, articles, externalLinks: external.length, errors },
    null,
    2,
  ),
);
if (errors.length) process.exitCode = 1;
