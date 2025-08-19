// mcp-client-stdio.js
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

async function main() {
  // Start Playwright MCP as a child process via stdio.
  // You can add flags like "--headless", "--browser=chromium", "--vision", etc.
  const transport = new StdioClientTransport({
    command: "npx",
    args: ["@playwright/mcp@latest", "--browser=msedge"]
  });

  const client = new Client({
    name: "pw-mcp-demo",
    version: "1.0.0"
  });

  await client.connect(transport);
  console.log("✅ Connected to Playwright MCP");

  // (Optional) discover available tools
  const tools = await client.listTools();
  console.log("🧰 Tools:", tools.tools.map(t => t.name));

  // --- browser_navigate ---
  const nav = await client.callTool({
    name: "browser_navigate",
    arguments: { url: "https://askomdch.com" }
  });
  console.log("🌍 navigate ->", JSON.stringify(nav, null, 2));

//   // --- browser_click --- (click first link on example.com)
//   const click = await client.callTool({
//     name: "browser_click",
//     arguments: { selector: "a" }
//   });
//   console.log("🖱️ click ->", JSON.stringify(click, null, 2));

//   // --- browser_type --- (navigate to a page with an input first)
//   await client.callTool({
//     name: "browser_navigate",
//     arguments: { url: "https://duckduckgo.com" }
//   });
//   const type = await client.callTool({
//     name: "browser_type",
//     arguments: { selector: "input[name='q']", text: "Playwright MCP" }
//   });
//   console.log("⌨️ type ->", JSON.stringify(type, null, 2));

//   // (Optional) grab page content
//   const content = await client.callTool({
//     name: "browser_get_page_content",
//     arguments: {}
//   });
//   console.log("📄 content len:", content?.content?.[0]?.text?.length ?? 0);

  // Clean exit
  await client.close();
}

main().catch(err => {
  console.error("❌ Error:", err);
  process.exit(1);
});
