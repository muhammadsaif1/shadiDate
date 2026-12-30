/** Key UI strings EN/UR. Full content localisation is incremental by design. */
export const STRINGS = {
  en: { vendors:"Vendors", plan:"AI Planner", planner:"Planner", notifications:"Notifications", compare:"Compare", verifyNic:"Verify NIC", dashboard:"Dashboard", login:"Login",
    heroTitle:"Pick your wedding date. See only vendors free that day.",
    heroSub:"Halls, photographers, makeup, decor and caterers in Hyderabad, Sukkur, Larkana, Nawabshah and Mirpurkhas — token booking with a digital contract.",
    city:"City", category:"Category", date:"Wedding date", search:"Search available", allCategories:"All categories",
    how:"How it works", featured:"Featured vendors", viewAll:"View all", bookToken:"Book with token", available:"Available on your date", booked:"Booked on your date" },
  ur: { vendors:"وینڈرز", plan:"AI پلانر", planner:"پلانر", notifications:"اطلاعات", compare:"موازنہ", verifyNic:"NIC تصدیق", dashboard:"ڈیش بورڈ", login:"لاگ ان",
    heroTitle:"اپنی شادی کی تاریخ چنیں۔ صرف وہی وینڈرز دیکھیں جو اس دن فارغ ہوں۔",
    heroSub:"حیدرآباد، سکھر، لاڑکانہ، نوابشاہ اور میرپورخاص میں ہال، فوٹوگرافر، میک اپ، ڈیکور اور کیٹررز — ڈیجیٹل معاہدے کے ساتھ ٹوکن بکنگ۔",
    city:"شہر", category:"قسم", date:"شادی کی تاریخ", search:"دستیاب تلاش کریں", allCategories:"تمام اقسام",
    how:"طریقہ کار", featured:"نمایاں وینڈرز", viewAll:"سب دیکھیں", bookToken:"ٹوکن سے بک کریں", available:"آپ کی تاریخ پر دستیاب", booked:"آپ کی تاریخ پر بک ہے" },
} as const;
export type Lang = keyof typeof STRINGS;
export type StringKey = keyof typeof STRINGS.en;
