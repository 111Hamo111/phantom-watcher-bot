import dotenv from "dotenv";
dotenv.config();

import TelegramBot from "node-telegram-bot-api";
import { Connection, PublicKey, clusterApiUrl } from "@solana/web3.js";

const { TELEGRAM_TOKEN, CHAT_ID, WALLET, RPC_URL } = process.env;

if (!TELEGRAM_TOKEN || !CHAT_ID || !WALLET) {
  console.error("❌ Պակասում է TELEGRAM_TOKEN կամ CHAT_ID կամ WALLET (.env)");
  process.exit(1);
}

const bot = new TelegramBot(TELEGRAM_TOKEN, { polling: false });

const connection = new Connection(RPC_URL || clusterApiUrl("mainnet-beta"), {
  commitment: "confirmed",
});

const WALLET_PK = new PublicKey(WALLET);

let lastSig = null;
let initialized = false;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function initBaseline() {
  const sigs = await connection.getSignaturesForAddress(WALLET_PK, { limit: 1 });
  lastSig = sigs?.[0]?.signature || null;
  initialized = true;
  console.log("✅ Baseline set:", lastSig ?? "(no tx yet)");
}

async function notifyNewTxs() {
  try {
    const sigs = await connection.getSignaturesForAddress(WALLET_PK, { limit: 1 });
    const latest = sigs?.[0];
    if (!latest) return;

    if (!initialized) {
      await initBaseline();
      return;
    }

    if (latest.signature !== lastSig) {
      lastSig = latest.signature;

      const when = latest.blockTime ? new Date(latest.blockTime * 1000).toISOString() : "unknown time";
      const link = `https://solscan.io/tx/${latest.signature}`;
      const msg =
        `🔔 Նոր գործարք քո Phantom-ում\n\n` +
        `• Hash: \`${latest.signature}\`\n` +
        `• Time: ${when}\n` +
        `• Status: ${latest.err ? "❌ failed" : "✅ confirmed"}\n` +
        `• Explorer: ${link}`;

      await bot.sendMessage(CHAT_ID, msg, { parse_mode: "Markdown" });
    }
  } catch (e) {
    // rate-limit կամ ցանցային սխալ՝ հանգիստ հետքաշում
    const msg = String(e?.message || e);
    console.warn("RPC issue:", msg);
    if (msg.includes("429") || msg.toLowerCase().includes("too many")) {
      await sleep(3000); // փոքր backoff
    }
  }
}

async function mainLoop() {
  console.log("🚀 PhantomWatcherBot running… Watching:", WALLET);
  await initBaseline();
  while (true) {
    await notifyNewTxs();
    await sleep(10000); // ամեն 10 վրկը մեկ
  }
}

mainLoop().catch((e) => {
  console.error("fatal:", e);
  process.exit(1);
});
