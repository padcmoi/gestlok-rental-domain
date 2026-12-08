// Checks what a running POC answers. Exits 1 on the first expectation it does not meet.
//   node expect.mjs wait   <url> <pid>     until the server answers, while its process is alive
//   node expect.mjs report <url>           a JSON report: { runtime, ok, results[] }
//   node expect.mjs page   <url> <label>   an HTML page rendered with data-rental-domain-status
//   node expect.mjs same-instance <route url> <page url>   both report the same data-rental-domain-instance

const [mode, url, extra] = process.argv.slice(2);

function fail(message) {
  console.log(message);
  process.exit(1);
}

async function wait(pid) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      process.kill(Number(pid), 0);
    } catch {
      fail(`[wait] the server process ${pid} has exited before answering ${url}`);
    }
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  fail(`[wait] ${url} did not answer within 60 s`);
}

function printResults(label, results) {
  for (const result of results) {
    console.log(`[${label}] ${result.ok ? "ok    " : "FAILED"} ${result.name}`);
    if (!result.ok) {
      console.log(`         expected ${JSON.stringify(result.expected)}`);
      console.log(`         actual   ${JSON.stringify(result.actual)}`);
      if (result.error) {
        console.log(`         error    ${result.error}`);
      }
    }
  }
}

async function report() {
  const response = await fetch(url);
  const body = await response.text();
  if (!response.ok) {
    fail(`[report] GET ${url} answered ${response.status}: ${body.slice(0, 500)}`);
  }
  const parsed = JSON.parse(body);
  const label = parsed.runtime ?? url;
  const results = Array.isArray(parsed.results) ? parsed.results : [];
  printResults(label, results);
  if (parsed.ok !== true || results.length === 0) {
    fail(`[${label}] FAILED, ${results.length} scenario(s)`);
  }
  console.log(`[${label}] PASSED, ${results.length} scenario(s), GET ${new URL(url).pathname}`);
}

async function page(label) {
  const response = await fetch(url);
  const html = await response.text();
  if (!response.ok) {
    fail(`[${label}] GET ${url} answered ${response.status}`);
  }
  const passed = html.match(/data-scenario-status="ok"/g)?.length ?? 0;
  const failed = html.match(/data-scenario-status="failed"/g)?.length ?? 0;
  for (const [, status, name] of html.matchAll(/data-scenario-status="(ok|failed)"[^>]*>\s*(?:ok|FAILED)\s+([^<]*?)\s*</g)) {
    console.log(`[${label}] ${status === "ok" ? "ok    " : "FAILED"} ${name}`);
  }
  if (!html.includes('data-rental-domain-status="ok"') || passed === 0 || failed > 0) {
    fail(`[${label}] FAILED, ${passed} ok and ${failed} failed in the server-rendered page`);
  }
  console.log(`[${label}] PASSED, ${passed} scenario(s) rendered by the server, GET ${new URL(url).pathname}`);
}

async function sameInstance(pageUrl) {
  const route = await (await fetch(url)).json();
  const html = await (await fetch(pageUrl)).text();
  const pageInstance = Number(html.match(/data-rental-domain-instance="(\d+)"/)?.[1]);
  if (!Number.isInteger(route.instance) || route.instance !== pageInstance) {
    fail(`[same instance] FAILED the Nitro route holds domain #${route.instance}, the page holds #${pageInstance}`);
  }
  console.log(`[same instance] PASSED the Nitro route and the page both hold domain #${pageInstance}`);
}

if (mode === "wait") {
  await wait(extra);
} else if (mode === "report") {
  await report();
} else if (mode === "page") {
  await page(extra);
} else if (mode === "same-instance") {
  await sameInstance(extra);
} else {
  fail(`unknown mode ${mode}`);
}
