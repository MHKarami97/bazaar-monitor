const LIMIT = 3900;

export class TelegramNotifier {
  constructor(private readonly botToken: string, private readonly chatId: string) {}

  async send(blocks: string[]): Promise<void> {
    let message = "";
    for (const block of blocks) {
      if (message && message.length + block.length > LIMIT) {
        await this.post(message);
        message = "";
      }
      message += (message ? "\n\n" : "") + block.slice(0, LIMIT);
    }
    if (message) await this.post(message);
  }

  private async post(text: string): Promise<void> {
    const response = await fetch(`https://api.telegram.org/bot${this.botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: this.chatId, text, link_preview_options: { is_disabled: true } }),
    });
    if (!response.ok) throw new Error(`Telegram HTTP ${response.status}`);
  }
}
