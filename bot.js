import fs from 'node:fs';

const BOT_NAME = 'My First Test';
const TELEGRAM_TOKEN = process.env.TELEGRAM_TOKEN;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const MODEL = 'gemini-3.5-flash-lite';
if (!TELEGRAM_TOKEN || !GEMINI_API_KEY) {
  console.error('Missing TELEGRAM_TOKEN or GEMINI_API_KEY environment variables.');
  process.exit(1);
}
const TG_API = `https://api.telegram.org/bot${TELEGRAM_TOKEN}`;
const HISTORY_FILE = './chat_history.json';

let history = fs.existsSync(HISTORY_FILE)
  ? JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'))
  : {};

function saveHistory() {
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(history, null, 2));
}

async function sendMessage(chatId, text) {
  await fetch(`${TG_API}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text }),
  });
}

async function askGemini(chatId, firstName, userText) {
  if (!history[chatId]) history[chatId] = [];
  history[chatId].push({ role: 'user', parts: [{ text: userText }] });

  if (history[chatId].length > 12) {
    history[chatId] = history[chatId].slice(-12);
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${GEMINI_API_KEY}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{
          text: `You are ${BOT_NAME}, a warm, casual, supportive close friend chatting with ${firstName || 'your friend'} on Telegram. Speak naturally like a real friend, keep replies friendly and concise, and match the language the user uses (Burmese, English, or mixed).`
        }]
      },
      contents: history[chatId],
    }),
  });

    const data = await res.json();
    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

  if (!reply) {
    console.error('Gemini API response issue:', JSON.stringify(data, null, 2));
    return 'ဟီး ခဏလေးနော်၊ ငါ အခု ပြန်ဖြေဖို့ နည်းနည်းခက်နေလို့ ထပ်ပြောကြည့်ပါလား။';
  }

  history[chatId].push({ role: 'model', parts: [{ text: reply }] });
  saveHistory();
  return reply;
}

let offset = 0;
console.log(`${BOT_NAME} (@Testing_a_friendly_bot) is running...`);

while (true) {
  try {
    const res = await fetch(`${TG_API}/getUpdates?timeout=30&offset=${offset}`);
    const data = await res.json();

    if (data.ok && data.result.length > 0) {
      for (const update of data.result) {
        offset = update.update_id + 1;
        const msg = update.message;
        if (!msg?.text) continue;

        const chatId = msg.chat.id;
        const firstName = msg.from?.first_name || '';
        const text = msg.text.trim();

        if (text === '/start') {
          await sendMessage(
            chatId,
            `ဟေး ${firstName}! ငါက ${BOT_NAME} ပါ။ သူငယ်ချင်းတစ်ယောက်လို စကားပြောလို့ရတယ်နော်—ဒီနေ့ ဘာတွေ ဖြစ်နေလဲ?`
          );
          continue;
        }

        if (text === '/clear') {
          history[chatId] = [];
          saveHistory();
          await sendMessage(chatId, 'စကားပြောမှတ်တမ်းတွေ ရှင်းလင်းပြီးပါပြီ! အသစ်ကနေ ပြန်စပြောလို့ ရပြီနော်။');
          continue;
        }

        const reply = await askGemini(chatId, firstName, text);
        await sendMessage(chatId, reply);
      }
    }
  } catch (err) {
    console.error('Polling error:', err.message);
    await new Promise((r) => setTimeout(r, 3000));
  }
}