const LIMIT = 3900;

export class TelegramNotifier {
  constructor(private readonly botToken: string) {}

  async send(chatIds: string[], blocks: string[]): Promise<void> {
    const messages: string[] = [];
    let message = "";
    for (const block of blocks) {
      if (message && message.length + block.length > LIMIT) {
        messages.push(message);
        message = "";
      }
      message += (message ? "\n\n" : "") + block.slice(0, LIMIT);
    }
    if (message) messages.push(message);

    for (const chatId of chatIds) {
      for (const text of messages) await this.post(chatId, text);
    }
  }

  private async post(chatId: string, text: string): Promise<void> {
    const response = await fetch(`https://api.telegram.org/bot${this.botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", link_preview_options: { is_disabled: true } }),
    });
    if (!response.ok) throw new Error(`Telegram HTTP ${response.status}`);
  }
}
