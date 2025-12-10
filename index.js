import http from "node:http";
import https from "node:https";
import url from "node:url";
import dotenv from "dotenv";

dotenv.config();

// ---------------- CONFIG ----------------
const BITRIX_WEBHOOK = process.env.BITRIX_WEBHOOK; // пример: https://your-domain.bitrix24.ru/rest/1/XXXXXXXXX/
const PORT = process.env.PORT || 3000;
const TARGET_COUNT = 10000;

if (!BITRIX_WEBHOOK) {
  console.error("❌ BITRIX_WEBHOOK не указан в .env");
  process.exit(1);
}

// ---------------- HTTP GET для JSON ----------------
function getJson(requestUrl) {
  return new Promise((resolve, reject) => {
    const client = requestUrl.startsWith("https") ? https : http;

    client.get(requestUrl, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(new Error(`Ошибка парсинга JSON: ${e.message}\nОтвет сервера: ${data}`));
        }
      });
    }).on("error", reject);
  });
}

// ---------------- Async generator постранично ----------------
async function* bitrixCompanyPages() {
  let start = 0;

  while (true) {
    const endpoint = `${BITRIX_WEBHOOK}crm.company.list.json?start=${start}&SELECT[]=ID&SELECT[]=TITLE&SELECT[]=PHONE&SELECT[]=EMAIL&SELECT[]=WEB`;
    const res = await getJson(endpoint);

    if (!res.result) return;

    yield res.result;

    if (!res.next) return;
    start = res.next;

    // небольшая пауза, чтобы не перегружать API
    await new Promise((r) => setTimeout(r, 50));
  }
}

// ---------------- Сбор компаний ----------------
async function fetchCompanies(limit = TARGET_COUNT) {
  const result = [];
  console.log(`→ Start fetching up to ${limit} companies...\n`);

  for await (const page of bitrixCompanyPages()) {
    result.push(...page);
    console.log(`   collected: ${result.length}/${limit}`);
    if (result.length >= limit) break;
  }

  console.log("\n✓ Completed.\n");
  return result.slice(0, limit);
}

// ---------------- HTTP сервер ----------------
const server = http.createServer(async (req, res) => {
  const pathName = url.parse(req.url).pathname;

  if (pathName === "/companies") {
    try {
      const companies = await fetchCompanies();

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ total: companies.length, companies }, null, 2));
    } catch (err) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.toString() }));
    }
    return;
  }

  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("Use /companies to fetch companies from Bitrix24");
});

// ---------------- Запуск ----------------
server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log("Webhook:", BITRIX_WEBHOOK);
});