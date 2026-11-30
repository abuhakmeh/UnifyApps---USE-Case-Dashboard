// Standalone Orbit server: `npm run orbit` → UI on /orbit, MCP on /mcp.
import express from "express";
import { mountOrbit } from "./router.js";
import { aiEnabled, MODEL } from "./ai.js";

const app = express();
app.disable("x-powered-by");
app.get("/", (_req, res) => res.redirect("/orbit"));
app.get("/api/health", (_req, res) => res.json({ ok: true }));
mountOrbit(app);
const PORT = Number(process.env.PORT || 8790);
app.listen(PORT, () => console.log(`Orbit Command Center on http://localhost:${PORT}/orbit · MCP http://localhost:${PORT}/mcp · AI ${aiEnabled() ? `on (${MODEL})` : "off – rules/template mode"}`));
