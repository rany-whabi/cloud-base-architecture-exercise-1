// ⚠️ Replace with your Lambda Function URL (keep the trailing slash as given by AWS)
const FUNCTION_URL = "https://xmj46ny6tiuqesp7ypb2ljiv6e0tdzmu.lambda-url.us-east-1.on.aws/";

// ---- user id (conversation key in DynamoDB) ----
function getUserId() {
  let id = localStorage.getItem("chat_user_id");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("chat_user_id", id);
  }
  return id;
}
let userId = getUserId();

// ---- DOM ----
const messagesEl = document.getElementById("messages");
const form = document.getElementById("chat-form");
const promptInput = document.getElementById("prompt");
const sendBtn = document.getElementById("send");
const avgTotalEl = document.getElementById("avg-total");
const avgOpenaiEl = document.getElementById("avg-openai");

function addMessage(role, text, meta) {
  const div = document.createElement("div");
  div.className = `msg ${role}`;
  div.textContent = text;
  if (meta) {
    const span = document.createElement("span");
    span.className = "meta";
    span.textContent = meta;
    div.appendChild(span);
  }
  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return div;
}

// ---- timing chart (session only, not stored) ----
const totalTimes = [];
const openaiTimes = [];

const chart = new Chart(document.getElementById("timing-chart"), {
  type: "line",
  data: {
    labels: [],
    datasets: [
      { label: "Total Request Time (ms)", data: totalTimes, borderColor: "#2563eb", backgroundColor: "#2563eb", tension: 0.2 },
      { label: "OpenAI API Time (ms)", data: openaiTimes, borderColor: "#f59e0b", backgroundColor: "#f59e0b", tension: 0.2 },
    ],
  },
  options: {
    responsive: true,
    scales: {
      x: { title: { display: true, text: "Request #" } },
      y: { beginAtZero: true, title: { display: true, text: "ms" } },
    },
  },
});

const avg = (arr) => (arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0);

function recordTiming(totalMs, openaiMs) {
  totalTimes.push(totalMs);
  openaiTimes.push(openaiMs);
  chart.data.labels.push(String(totalTimes.length));
  chart.update();
  avgTotalEl.textContent = `${avg(totalTimes)} ms`;
  avgOpenaiEl.textContent = `${avg(openaiTimes)} ms`;
}

// ---- send ----
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = promptInput.value.trim();
  if (!text) return;

  addMessage("user", text);
  promptInput.value = "";
  sendBtn.disabled = true;
  const typing = addMessage("assistant", "…");

  const start = performance.now();
  try {
    const res = await fetch(FUNCTION_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_prompt: text, user_id: userId }),
    });
    const data = await res.json();
    const totalMs = Math.round(performance.now() - start);
    typing.remove();

    if (!res.ok) {
      addMessage("error", data.error || `HTTP ${res.status}`);
      return;
    }

    const openaiMs = Number(data.openai_response_time_ms) || 0;
    addMessage("assistant", data.ai_reply, `Total: ${totalMs} ms · OpenAI: ${openaiMs} ms`);
    recordTiming(totalMs, openaiMs);
  } catch (err) {
    typing.remove();
    addMessage("error", `Request failed: ${err.message}`);
  } finally {
    sendBtn.disabled = false;
    promptInput.focus();
  }
});

// ---- new conversation = new user_id (fresh history in DynamoDB) ----
document.getElementById("new-chat").addEventListener("click", () => {
  localStorage.removeItem("chat_user_id");
  userId = getUserId();
  messagesEl.innerHTML = "";
});
