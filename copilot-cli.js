import readline from "node:readline";
import fetch from "node-fetch";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { byRole } from "./helpers/byRole.js";

const LLM_ENDPOINT = process.env.LLM_ENDPOINT ?? "http://localhost:8080/llm";

// ---- Minimal prompt contract ------------------------------------------------
function systemPromptWithTools(tools) {
  const toolList = tools
    .map((t) => `- ${t.name}: ${(t.description ?? "").slice(0, 100)}`)
    .join("\n");
  return `You are a browser automation copilot. You must respond with EXACTLY ONE JSON object per turn.

Return ONE of:
1) {"tool":"browser_navigate","args":{"url":"https://..."}}
2) {"tool":"browser_click","args":{"selector":"<selector>"}}
3) {"tool":"browser_type","args":{"selector":"<selector>","text":"..."}}
4) {"final":"<what to tell the user>"}

Rules:
- Use ROLE-BASED SELECTORS whenever possible (Playwright role engine):
  Examples:
    role=button[name="Sign in"]
    role=textbox[name=/search/i]
    role=link[name="Documentation"]
- Prefer the most stable role+name. Avoid nth-child or brittle CSS.
- If the user asks to go somewhere, use browser_navigate.
- If the user asks to click a control, use browser_click with role selector.
- If the user asks to type, use browser_type with role selector + text.
- Only ONE JSON object. No explanations, no backticks.

Available tools:
${toolList}
`;
}

function toSingleLineJSON(obj) {
  return JSON.stringify(obj);
}

function tryParseJSON(s) {
  const cleaned = s.replace(/```json|```/g, "").trim();
  return JSON.parse(cleaned);
}

// ---- Your LLM call ----------------------------------------------------------
async function callLLM({ system, history, user }) {
  const text = [
    { role: "system", content: system },
    ...history,
    { role: "user", content: user },
  ]
    .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
    .join("\n\n");

  const res = await fetch(LLM_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ input: text, history: [], user: null }),
  });

  if (!res.ok) throw new Error(`LLM HTTP ${res.status}: ${await res.text()}`);
  const data = await res.json().catch(() => ({}));
  return typeof data === "string"
    ? data
    : data.output ?? data.text ?? JSON.stringify(data);
}

// ---- MCP client bootstrap ---------------------------------------------------
async function createMcpClient() {
  const transport = new StdioClientTransport({
    command: "npx",
    args: ["@playwright/mcp@latest", "--browser=msedge"],
  });
  const client = new Client({ name: "pw-copilot", version: "1.0.0" });
  await client.connect(transport);
  return client;
}

// ---- Simple pretty log ------------------------------------------------------
function logStep(title, obj) {
  const json = JSON.stringify(obj, null, 2);
  console.log(`\n=== ${title} ===\n${json}\n`);
}

// ---- REPL chat loop ---------------------------------------------------------
async function main() {
  const client = await createMcpClient();
  console.log("✅ Connected to Playwright MCP");

  // discover tools but we'll only allow a small safe set
  const { tools } = await client.listTools();
  const allow = new Set([
    "browser_navigate",
    "browser_click",
    "browser_type",
    "browser_get_page_content",
    "browser_snapshot",
  ]);
  const allowedTools = tools.filter((t) => allow.has(t.name));
  const SYSTEM = systemPromptWithTools(allowedTools);

  const history = []; // keep a short chat history for your LLM

  // Optional: a helper you can expose to your LLM messages if you want to feed
  // examples of role selectors:
  history.push({
    role: "assistant",
    content: [
      "Selector cheatsheet examples (you can 'emit' them in your JSON args):",
      toSingleLineJSON({ selector: byRole("button", { name: "Sign in" }) }),
      toSingleLineJSON({ selector: byRole("textbox", { name: /search/i }) }),
      toSingleLineJSON({ selector: byRole("link", { name: /docs/i }) }),
    ].join("\n"),
  });

  // Small REPL
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  console.log(
    "\nType a goal, e.g.:  navigate to https://duckduckgo.com and search for Playwright MCP"
  );
  console.log("Type 'exit' to quit.\n");

  for await (const line of rl) {
    const goal = line.trim();
    if (!goal) continue;
    if (goal.toLowerCase() === "exit") break;

    // 1) Ask LLM for ONE action
    const raw = await callLLM({ system: SYSTEM, history, user: goal });

    let decision;
    try {
      decision = tryParseJSON(raw);
    } catch (e) {
      console.error("❌ LLM did not return valid JSON. Raw:", raw);
      continue;
    }

    if (decision.final) {
      console.log("💬", decision.final);
      history.push({ role: "assistant", content: raw });
      continue;
    }

    const { tool, args = {} } = decision;
    if (!allow.has(tool)) {
      console.error(
        `❌ Tool "${tool}" not allowed. Allowed: ${[...allow].join(", ")}`
      );
      continue;
    }

    // 2) Execute the tool
    try {
      logStep(`Executing ${tool}`, args);
      const result = await client.callTool({ name: tool, arguments: args });

      // Optional: fetch content to give LLM context next turn
      let pageText = "";
      if (allow.has("browser_get_page_content")) {
        const res = await client.callTool({
          name: "browser_get_page_content",
          arguments: {},
        });
        pageText = res?.content?.[0]?.text ?? "";
      }

      // 3) Record minimal observation in history
      history.push({
        role: "assistant",
        content: toSingleLineJSON({ tool, args, ok: true }),
      });
      history.push({
        role: "user",
        content: `Observation: ${toSingleLineJSON({
          result: typeof result === "string" ? result.slice(0, 2000) : result,
          pageTextPreview: pageText.slice(0, 2000),
        })}`,
      });

      console.log("✅ Done. You can type the next instruction.");
    } catch (err) {
      console.error("⚠️ Tool error:", err?.message ?? String(err));
      history.push({
        role: "assistant",
        content: toSingleLineJSON({
          tool,
          args,
          ok: false,
          error: String(err?.message ?? err),
        }),
      });
    }
  }

  await client.close();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
