import express from "express";
import session from "express-session";
import SQLiteStoreFactory from "better-sqlite3";
import bcrypt from "bcryptjs";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";

dotenv.config();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";
const dataDir = path.join(__dirname, "data");
fs.mkdirSync(dataDir, { recursive: true });

const db = new SQLiteStoreFactory(path.join(dataDir, "mishan.sqlite"));
db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "30kb" }));
app.use(session({
  name: "mishan.sid",
  secret: process.env.SESSION_SECRET || "development-only-change-this-secret",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction,
    maxAge: 1000 * 60 * 60 * 24 * 7
  }
}));

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: true, legacyHeaders: false });
const aiLimiter = rateLimit({ windowMs: 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false });
const emailOk = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email });

app.post("/api/auth/register", authLimiter, async (req, res) => {
  const name = String(req.body?.name || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  if (name.length < 2 || name.length > 70 || !emailOk(email) || password.length < 10 || password.length > 200) {
    return res.status(400).json({ error: "تحقق من الاسم والبريد، واجعل كلمة المرور 10 أحرف على الأقل." });
  }
  try {
    const hash = await bcrypt.hash(password, 12);
    const result = db.prepare("INSERT INTO users (name,email,password_hash) VALUES (?,?,?)").run(name, email, hash);
    req.session.userId = Number(result.lastInsertRowid);
    res.status(201).json({ user: { id: Number(result.lastInsertRowid), name, email } });
  } catch (e) {
    if (String(e.code).includes("SQLITE_CONSTRAINT")) return res.status(409).json({ error: "هذا البريد مسجل بالفعل." });
    res.status(500).json({ error: "تعذر إنشاء الحساب حالياً." });
  }
});

app.post("/api/auth/login", authLimiter, async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    return res.status(401).json({ error: "البريد أو كلمة المرور غير صحيحة." });
  }
  req.session.userId = user.id;
  res.json({ user: publicUser(user) });
});

app.get("/api/auth/me", (req, res) => {
  if (!req.session.userId) return res.json({ user: null });
  const user = db.prepare("SELECT id,name,email FROM users WHERE id = ?").get(req.session.userId);
  res.json({ user: user || null });
});

app.post("/api/auth/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("mishan.sid");
    res.json({ ok: true });
  });
});

// Deliberately does not fake AI output. Configure a server-side provider before enabling.
app.post("/api/ai/chat", aiLimiter, async (req, res) => {
  const message = String(req.body?.message || "").trim();
  if (!message || message.length > 4000) return res.status(400).json({ error: "اكتب رسالة لا تتجاوز 4000 حرف." });
  if (!process.env.AI_API_KEY || !process.env.AI_API_URL || !process.env.AI_MODEL) {
    return res.status(503).json({ error: "مساعد MISHAN AI غير مفعّل بعد. ستتم إضافته عند ربط مزوّد ذكاء اصطناعي آمن من الخادم." });
  }
  try {
    const response = await fetch(process.env.AI_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${process.env.AI_API_KEY}` },
      body: JSON.stringify({ model: process.env.AI_MODEL, messages: [{ role: "user", content: message }] })
    });
    if (!response.ok) return res.status(502).json({ error: "تعذر الوصول إلى مزوّد الذكاء الاصطناعي." });
    const data = await response.json();
    const reply = data?.choices?.[0]?.message?.content;
    if (!reply) return res.status(502).json({ error: "وصل رد غير متوقع من المزوّد." });
    res.json({ reply });
  } catch {
    res.status(502).json({ error: "حدث خطأ أثناء الاتصال بمزوّد الذكاء الاصطناعي." });
  }
});

app.use(express.static(path.join(__dirname, "public")));
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, () => console.log(`MISHAN WORLD running at http://localhost:${PORT}`));
