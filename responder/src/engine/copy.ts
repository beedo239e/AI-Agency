/**
 * Fixed customer-facing texts (Iraqi Arabic). Kept in one place so they can be
 * reviewed and later moved to per-business overrides.
 */
export const copy = {
  welcome: (name: string) => `هلا بيك بـ ${name} 👋\nأني المساعد الذكي، أگدر أساعدك بالحجز والأسعار والمواعيد. شتحتاج؟`,
  buttons: { book: "حجز / طلب", info: "الأسعار والخدمات", human: "كلم موظف" },
  handoff: "تمام، حوّلت محادثتك لفريقنا وراح يرد عليك موظف بأقرب وقت 🙏",
  handoffClosed: "حوّلت محادثتك لفريقنا. هسة خارج أوقات الدوام، وراح نرد عليك أول ما نفتح 🙏",
  bookPrompt: "حاضر 🌷 اكتبلي اسمك، والخدمة اللي تريدها، واليوم والوقت المناسب إلك.",
  aiUnavailable: "وصلت رسالتك 👍 راح يرد عليك موظف من فريقنا بأقرب وقت.",
};

export const HUMAN_KEYWORDS = ["موظف", "انسان", "إنسان", "شخص حقيقي", "اكلم احد", "أكلم أحد", "احجي ويا", "agent", "human", "real person"];
export const GREETINGS = ["سلام", "السلام عليكم", "هلا", "هلو", "مرحبا", "مساء الخير", "صباح الخير", "hi", "hello", "hey"];
