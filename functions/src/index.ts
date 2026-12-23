import { initializeApp, getApps } from "firebase-admin/app";
import { onRequest } from "firebase-functions/v2/https";
import { processTelegramUpdate } from "./telegramService";

if (!getApps().length) {
    initializeApp();
}

export const telegramWebhook = onRequest(
    { secrets: ["TELEGRAM_WEBHOOK_SECRET", "TELEGRAM_BOT_TOKEN", "GEMINI_API_KEY"] },
    async (req, res) => {

        const expectedSecret = process.env['TELEGRAM_WEBHOOK_SECRET'];
        if (expectedSecret) {
            const incomingSecret = req.headers['x-telegram-bot-api-secret-token'];
            if (incomingSecret !== expectedSecret) {
                res.status(403).send("No autorizado");
                return;
            }
        }

        res.status(200).send("OK");

        try {
            await processTelegramUpdate(req.body);
        } catch (err) {
            console.error("Error al procesar update de Telegram:", err);
        }
    }
);