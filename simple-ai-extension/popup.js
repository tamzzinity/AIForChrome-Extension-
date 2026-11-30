const apiKeyInput = document.querySelector("#api-key");
const settingsStatus = document.querySelector("#settings-status");
const chat = document.querySelector("#chat");
const chatForm = document.querySelector("#chat-form");
const messageInput = document.querySelector("#message");
const sendButton = document.querySelector("#send-button");
const chatStatus = document.querySelector("#chat-status");
const historyButton = document.querySelector("#history-button");
const historyPanel = document.querySelector("#history-panel");
const historyList = document.querySelector("#history-list");
const closeHistoryButton = document.querySelector("#close-history-button");
const newChatButton = document.querySelector("#new-chat-button");
const historyNewChatButton = document.querySelector("#history-new-chat-button");

const endpoint = "https://api.groq.com/openai/v1/chat/completions";
const modelsEndpoint = "https://api.groq.com/openai/v1/models";
const defaultSettings = { apiKey: "", chatHistory: [], activeChatId: null };
let cachedModelKey = "";
let cachedModelId = "";

let chats = [];
let conversation = [];
let currentChatId = null;

async function loadSettings() {
  const saved = await chrome.storage.local.get(defaultSettings);
  apiKeyInput.value = saved.apiKey;
  chats = Array.isArray(saved.chatHistory)
    ? saved.chatHistory.filter((item) => item && typeof item.id === "string" && Array.isArray(item.messages))
    : [];
  const activeChat = saved.activeChatId
    ? chats.find((item) => item.id === saved.activeChatId) || chats[0]
    : null;
  if (activeChat) {
    currentChatId = activeChat.id;
    conversation = activeChat.messages
      .filter((message) => message && ["user", "assistant"].includes(message.role) && typeof message.content === "string")
      .map((message) => ({ role: message.role, content: message.content }));
    await chrome.storage.local.set({ activeChatId: currentChatId });
  }
  renderConversation();
  renderHistory();
}

async function saveSettings() {
  await chrome.storage.local.set({ apiKey: apiKeyInput.value.trim() });
  settingsStatus.textContent = "API key saved in this browser.";
  window.setTimeout(() => {
    settingsStatus.textContent = "";
  }, 2500);
}

function addWelcome(text) {
  const welcome = document.createElement("div");
  welcome.className = "welcome";
  const message = document.createElement("p");
  message.textContent = text;
  welcome.append(createAiLogo(), message);
  chat.append(welcome);
}

function createAiLogo() {
  const logo = document.createElement("span");
  logo.className = "ai-logo";
  logo.setAttribute("aria-hidden", "true");
  return logo;
}

function addMessage(role, text) {
  const bubble = document.createElement("div");
  bubble.className = `message ${role}`;
  bubble.textContent = text;
  if (role === "assistant") {
    const row = document.createElement("div");
    row.className = "assistant-row";
    row.append(createAiLogo(), bubble);
    chat.append(row);
  } else {
    chat.append(bubble);
  }
  chat.scrollTop = chat.scrollHeight;
}

function renderConversation() {
  chat.replaceChildren();
  if (conversation.length === 0) {
    addWelcome("Hi! Add your Groq API key above and ask me anything.");
    return;
  }
  for (const message of conversation) {
    addMessage(message.role, message.content);
  }
}

function renderHistory() {
  historyList.replaceChildren();
  const sortedChats = [...chats].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  if (sortedChats.length === 0) {
    const empty = document.createElement("p");
    empty.className = "history-empty";
    empty.textContent = "Your saved chats will appear here.";
    historyList.append(empty);
    return;
  }

  for (const item of sortedChats) {
    const row = document.createElement("div");
    row.className = "history-row";
    const button = document.createElement("button");
    button.className = `history-item${item.id === currentChatId ? " active" : ""}`;
    button.type = "button";
    button.addEventListener("click", () => {
      selectChat(item.id).catch((error) => {
        chatStatus.textContent = `Could not open chat: ${error.message}`;
      });
    });

    const title = document.createElement("span");
    title.className = "history-title";
    title.textContent = item.title || "New chat";
    const date = document.createElement("span");
    date.className = "history-date";
    const timestamp = Number(item.updatedAt || item.createdAt);
    date.textContent = Number.isFinite(timestamp) ? new Date(timestamp).toLocaleDateString() : "";
    button.append(title, date);

    const deleteButton = document.createElement("button");
    deleteButton.className = "history-delete";
    deleteButton.type = "button";
    deleteButton.textContent = "×";
    deleteButton.title = "Delete chat";
    deleteButton.setAttribute("aria-label", `Delete chat: ${item.title || "New chat"}`);
    deleteButton.addEventListener("click", () => {
      deleteChat(item.id).catch((error) => {
        chatStatus.textContent = `Could not delete chat: ${error.message}`;
      });
    });

    row.append(button, deleteButton);
    historyList.append(row);
  }
}

async function saveCurrentChat() {
  if (conversation.length === 0) {
    return;
  }

  const now = Date.now();
  let currentChat = chats.find((item) => item.id === currentChatId);
  if (!currentChat) {
    currentChatId = crypto.randomUUID();
    const firstUserMessage = conversation.find((message) => message.role === "user");
    currentChat = {
      id: currentChatId,
      title: (firstUserMessage?.content || "New chat").slice(0, 48),
      createdAt: now,
      updatedAt: now,
      messages: []
    };
    chats.push(currentChat);
  }

  currentChat.messages = conversation.map((message) => ({ ...message }));
  currentChat.updatedAt = now;
  chats.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  await chrome.storage.local.set({
    chatHistory: chats,
    activeChatId: currentChatId
  });
  renderHistory();
}

async function selectChat(chatId) {
  if (sendButton.disabled) {
    return;
  }
  const selectedChat = chats.find((item) => item.id === chatId);
  if (!selectedChat) {
    return;
  }
  await chrome.storage.local.set({ activeChatId: chatId });
  currentChatId = chatId;
  conversation = selectedChat.messages.map((message) => ({ ...message }));
  renderConversation();
  renderHistory();
  setHistoryOpen(false);
  chatStatus.textContent = "";
}

async function deleteChat(chatId) {
  if (sendButton.disabled) {
    return;
  }
  const remainingChats = chats.filter((item) => item.id !== chatId);
  if (remainingChats.length === chats.length) {
    return;
  }
  const deletingCurrentChat = currentChatId === chatId;
  await chrome.storage.local.set({
    chatHistory: remainingChats,
    activeChatId: deletingCurrentChat ? null : currentChatId
  });
  chats = remainingChats;
  if (deletingCurrentChat) {
    currentChatId = null;
    conversation = [];
    renderConversation();
    chatStatus.textContent = "";
  }
  renderHistory();
}

function setHistoryOpen(isOpen) {
  historyPanel.hidden = !isOpen;
  historyButton.setAttribute("aria-expanded", String(isOpen));
}

async function startNewChat() {
  if (sendButton.disabled) {
    return;
  }
  currentChatId = null;
  conversation = [];
  renderConversation();
  renderHistory();
  setHistoryOpen(false);
  chatStatus.textContent = "";
  await chrome.storage.local.set({ activeChatId: null });
}

async function requestHostAccess() {
  const granted = await chrome.permissions.request({
    origins: ["https://api.groq.com/*"]
  });
  if (!granted) {
    throw new Error("Allow access to Groq to send your message.");
  }
}

async function getAvailableModel(apiKey) {
  if (cachedModelKey === apiKey && cachedModelId) {
    return cachedModelId;
  }

  const response = await fetch(modelsEndpoint, {
    headers: { Authorization: `Bearer ${apiKey}` }
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(result?.error?.message || `Could not list Groq models (HTTP ${response.status}).`);
  }

  const modelIds = Array.isArray(result?.data)
    ? result.data.map((modelInfo) => modelInfo.id).filter((id) => typeof id === "string")
    : [];
  const availableModels = new Set(modelIds);
  const preferredModels = [
    "openai/gpt-oss-20b",
    "llama-3.3-70b-versatile",
    "llama-3.1-8b-instant",
    "qwen/qwen3-32b",
    "openai/gpt-oss-120b"
  ];
  const model = preferredModels.find((id) => availableModels.has(id))
    || modelIds.find((id) => !/(whisper|speech|tts|audio|guard|embedding|moderation)/i.test(id));

  if (!model) {
    throw new Error("No chat model is available to this API key. Check model access in your Groq account.");
  }

  cachedModelKey = apiKey;
  cachedModelId = model;
  return model;
}

async function sendMessage(text) {
  const apiKey = apiKeyInput.value.trim();
  if (!apiKey) {
    throw new Error("Enter your Groq API key first.");
  }
  await requestHostAccess();
  await saveSettings();
  chatStatus.textContent = "Checking available Groq models...";
  const model = await getAvailableModel(apiKey);
  chatStatus.textContent = "Thinking...";

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      messages: conversation
    })
  });

  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = result?.error?.message || result?.message || `HTTP ${response.status}`;
    throw new Error(detail);
  }

  const answer = result?.choices?.[0]?.message?.content;
  if (typeof answer !== "string" || !answer.trim()) {
    throw new Error("Groq did not return a text reply. Check your API key and account access.");
  }

  return answer;
}

apiKeyInput.addEventListener("change", () => {
  saveSettings().catch((error) => {
    settingsStatus.textContent = `Could not save API key: ${error.message}`;
  });
});
apiKeyInput.addEventListener("input", () => {
  cachedModelKey = "";
  cachedModelId = "";
  settingsStatus.textContent = "";
});

chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = messageInput.value.trim();
  if (!text || sendButton.disabled) {
    return;
  }

  chatStatus.textContent = "";
  chat.querySelector(".welcome")?.remove();
  addMessage("user", text);
  messageInput.value = "";
  sendButton.disabled = true;

  try {
    conversation.push({ role: "user", content: text });
    await saveCurrentChat();
    const answer = await sendMessage(text);
    conversation.push({ role: "assistant", content: answer });
    addMessage("assistant", answer);
    await saveCurrentChat();
    chatStatus.textContent = "";
  } catch (error) {
    chatStatus.textContent = error instanceof Error ? error.message : "Something went wrong.";
  } finally {
    sendButton.disabled = false;
    messageInput.focus();
  }
});

historyButton.addEventListener("click", () => {
  const isOpen = historyButton.getAttribute("aria-expanded") === "true";
  renderHistory();
  setHistoryOpen(!isOpen);
});

closeHistoryButton.addEventListener("click", () => setHistoryOpen(false));
newChatButton.addEventListener("click", () => {
  startNewChat().catch((error) => {
    chatStatus.textContent = `Could not start a new chat: ${error.message}`;
  });
});
historyNewChatButton.addEventListener("click", () => {
  startNewChat().catch((error) => {
    chatStatus.textContent = `Could not start a new chat: ${error.message}`;
  });
});

loadSettings().catch((error) => {
  settingsStatus.textContent = `Could not load saved chats: ${error.message}`;
});

