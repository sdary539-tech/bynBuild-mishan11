const $ = (s) => document.querySelector(s);
let language = "ar";
let authMode = "login";
let currentUser = null;

function setLanguage(lang) {
  language = lang;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  $("#langToggle").textContent = lang === "ar" ? "EN" : "AR";
  document.querySelectorAll("[data-ar][data-en]").forEach(el => {
    el.innerHTML = el.dataset[lang];
  });
  $("#chatInput").placeholder = lang === "ar" ? "اكتب سؤالك هنا..." : "Type your question here...";
}
$("#langToggle").addEventListener("click", () => setLanguage(language === "ar" ? "en" : "ar"));
$("#menuToggle").addEventListener("click", () => $("#mainNav").classList.toggle("menu-open"));
$("#mainNav").querySelectorAll("a").forEach(a => a.addEventListener("click", () => $("#mainNav").classList.remove("menu-open")));

const dialog = $("#accountDialog");
function openAccount() {
  dialog.showModal();
  renderAuthState();
}
$("#accountBtn").addEventListener("click", openAccount);
$("#accountCard").addEventListener("click", openAccount);
$("#closeDialog").addEventListener("click", () => dialog.close());
document.querySelectorAll(".auth-tabs button").forEach(btn => btn.addEventListener("click", () => {
  authMode = btn.dataset.mode;
  document.querySelectorAll(".auth-tabs button").forEach(b => b.classList.toggle("active", b === btn));
  $("#nameLabel").classList.toggle("hidden", authMode !== "register");
  $("#authPassword").autocomplete = authMode === "register" ? "new-password" : "current-password";
  $("#dialogTitle").textContent = authMode === "register" ? "إنشاء حساب" : "مرحباً بعودتك";
  $("#authForm").querySelector("button").textContent = authMode === "register" ? "إنشاء الحساب" : "تسجيل الدخول";
  $("#authNotice").textContent = "";
}));
function renderAuthState() {
  $("#authForm").classList.toggle("hidden", !!currentUser);
  $("#signedIn").classList.toggle("hidden", !currentUser);
  $("#userInfo").textContent = currentUser ? `مرحباً ${currentUser.name} — ${currentUser.email}` : "";
}
$("#authForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = { email: $("#authEmail").value, password: $("#authPassword").value };
  if (authMode === "register") payload.name = $("#authName").value;
  const endpoint = authMode === "register" ? "/api/auth/register" : "/api/auth/login";
  $("#authNotice").textContent = "جارٍ المعالجة...";
  try {
    const r = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || "تعذر إكمال العملية.");
    currentUser = data.user;
    renderAuthState();
    $("#accountBtn").textContent = currentUser.name.split(" ")[0];
  } catch (err) { $("#authNotice").textContent = err.message; }
});
$("#logoutBtn").addEventListener("click", async () => {
  await fetch("/api/auth/logout", { method: "POST" });
  currentUser = null;
  $("#accountBtn").textContent = "حساب المستخدم";
  renderAuthState();
});
fetch("/api/auth/me").then(r => r.json()).then(data => {
  currentUser = data.user;
  if (currentUser) $("#accountBtn").textContent = currentUser.name.split(" ")[0];
}).catch(() => {});

$("#chatForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const message = $("#chatInput").value.trim();
  if (!message) return;
  $("#chatNotice").textContent = "جارٍ التحقق من إعداد المساعد...";
  try {
    const r = await fetch("/api/ai/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message }) });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || "تعذر إرسال الرسالة.");
    $("#chatNotice").textContent = data.reply;
    $("#chatInput").value = "";
  } catch (err) { $("#chatNotice").textContent = err.message; }
});
