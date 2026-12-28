import app from "../server.js";

export default function handler(req, res) {
  if (req.url) {
    const u = new URL(req.url, "http://localhost");
    if (u.searchParams.has("__path")) {
      const p = u.searchParams.get("__path") || "";
      u.searchParams.delete("__path");
      const qs = u.searchParams.toString();
      req.url = `/api/${p.replace(/^\/+/, "")}${qs ? `?${qs}` : ""}`;
    }
  }
  return app(req, res);
}
