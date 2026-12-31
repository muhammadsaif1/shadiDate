import type { Metadata } from "next";
import Link from "next/link";
export const metadata: Metadata = { title: "Terms of use",
  description: "ShadiDate booking, token, contract, cancellation and vendor terms in plain language." };

const SECTIONS: [string, string[]][] = [
  ["What ShadiDate is", [
    "ShadiDate helps families in Sindh find wedding vendors who are free on their wedding date, and book them with a token payment and a digital contract. The wedding service itself is provided by the vendor you book, not by ShadiDate.",
    "Only real, approved businesses are listed. If a city or category has no vendors yet, we say so — we do not show sample listings.",
  ]],
  ["Accounts and NIC verification", [
    "You need an account to book, message, use the planner or list a business. Booking and vendor listing also require NIC verification, so both sides know who they are dealing with.",
    "Give correct details and keep your login safe. You are responsible for activity on your account.",
  ]],
  ["Booking and token payment", [
    "Choose a vendor, package and date, then pay the token shown at booking (20% of the package total after any deal discount) using one of the payment methods offered, and submit your transaction reference.",
    "Your date is locked once the token payment is verified. Until verification, the date is held only for the short hold period shown in your booking, and another customer may still book it.",
    "The remaining balance is due before the event, as shown on your digital contract. Keep your booking code safe — it is your receipt reference.",
  ]],
  ["Digital contract", [
    "After booking you receive a digital contract showing the vendor, package, date, total, token and balance. Please check it immediately and tell us through in-app messages if anything is wrong.",
    "The vendor's phone and WhatsApp contact unlock on the contract page after token verification.",
  ]],
  ["Keep bookings inside ShadiDate (anti-bypass)", [
    "Please do not move a ShadiDate booking outside the platform to avoid the token or commission. Bookings taken outside lose the contract record, reminders and dispute support, and accounts that repeatedly bypass bookings may be suspended.",
    "Deal codes, where offered, are valid only on ShadiDate bookings and only under the conditions shown with the code.",
  ]],
  ["Cancellation, refunds and disputes", [
    "Cancellation and refund terms for your booking are shown at booking and on your contract. If plans change, contact the vendor through in-app messages as early as possible and open a dispute from your bookings if you cannot agree.",
    "In a dispute we review the contract, payment record and in-app messages. This is one more reason to keep communication and payments inside ShadiDate.",
    "If a vendor cancels a confirmed booking, we will help you find an alternative where possible and process any refund due under the booking terms.",
  ]],
  ["Vendor responsibilities", [
    "Vendors must keep their calendar, packages and prices accurate, honour confirmed bookings, and provide the service described in the booked package.",
    "Vendor listings are approved after NIC and business checks. We may suspend or remove listings that are inaccurate, unresponsive or repeatedly disputed.",
  ]],
  ["Acceptable use", [
    "Do not post false information, impersonate another person or business, share someone else's NIC or contact details, or use ShadiDate for anything unlawful.",
    "Chat is for booking discussion. Temporary chat photos are deleted automatically after a short period — do not share NIC images, bank details or one-time codes in chat.",
  ]],
  ["Liability", [
    "We work hard to keep listings, calendars and contracts accurate, but vendors provide the actual wedding services. Nothing in these terms limits rights you have under applicable law.",
    "If something goes wrong with a booking, tell us promptly through in-app messages or the help centre so we can review the record and help.",
  ]],
  ["Offline payments and manual verification", [
    "Token and premium-plan payments are made offline, outside the app: at the payment stage you are shown the destination bank account (the vendor's account for a booking token, ShadiDate's account for a premium plan), the exact amount, and instructions. Bank account details are shown only to the person paying for that booking or plan — they are never published on vendor pages.",
    "Pay the exact amount shown, verify the account holder name and IBAN on your bank app's confirmation screen before confirming, then submit your transaction ID in the app. A payment screenshot is optional; if you upload one it is stored privately, seen only by the admin verifying your payment, and deleted after verification, rejection or expiry.",
    "Submitting a transaction ID does not by itself confirm anything. Your payment stays pending until an admin manually verifies that the money was received. Only then is your date locked / contract issued, or your premium plan started. If a payment cannot be verified, it is rejected with a reason and you may submit a new transaction reference.",
    "Never share your OTP, PIN or banking password with anyone, including anyone claiming to be from ShadiDate — we will never ask for them. Keep your payment receipt until your booking or plan is confirmed.",
    "Refunds and disputes follow the cancellation terms shown on your booking/contract. If a verified payment needs to be refunded (for example a vendor cancellation), it is processed under those terms; opening a dispute from your bookings keeps the payment record, contract and messages together for review. These terms describe how ShadiDate operates and do not limit rights you have under applicable law; they are not legal advice and should be reviewed by a qualified professional before being relied on as a legal document.",
  ]],
  ["آف لائن ادائیگی اور دستی تصدیق", [
    "ٹوکن اور پریمیم پلان کی ادائیگی ایپ سے باہر آف لائن کی جاتی ہے: ادائیگی کے مرحلے پر آپ کو منزل بینک اکاؤنٹ (بکنگ ٹوکن کے لیے وینڈر کا اکاؤنٹ، پریمیم پلان کے لیے شادی ڈیٹ کا اکاؤنٹ)، بالکل درست رقم اور ہدایات دکھائی جاتی ہیں۔ بینک اکاؤنٹ کی تفصیلات صرف اسی شخص کو دکھائی جاتی ہیں جو اس بکنگ یا پلان کی ادائیگی کر رہا ہو — یہ وینڈر صفحات پر کبھی شائع نہیں ہوتیں۔",
    "دکھائی گئی بالکل اتنی ہی رقم ادا کریں، تصدیق سے پہلے اپنے بینک ایپ کی تصدیقی سکرین پر اکاؤنٹ ہولڈر کا نام اور IBAN جانچیں، پھر ایپ میں اپنی ٹرانزیکشن آئی ڈی جمع کروائیں۔ ادائیگی کا سکرین شاٹ اختیاری ہے؛ اگر آپ اپ لوڈ کریں تو یہ نجی طور پر محفوظ رہتا ہے، صرف ادائیگی کی تصدیق کرنے والا ایڈمن دیکھتا ہے، اور تصدیق، مسترد ہونے یا مدت ختم ہونے کے بعد حذف کر دیا جاتا ہے۔",
    "صرف ٹرانزیکشن آئی ڈی جمع کروانے سے کوئی چیز کنفرم نہیں ہوتی۔ آپ کی ادائیگی اس وقت تک زیر التوا رہتی ہے جب تک ایڈمن دستی طور پر تصدیق نہ کر لے کہ رقم موصول ہو گئی ہے۔ اس کے بعد ہی آپ کی تاریخ لاک / معاہدہ جاری ہوتا ہے، یا آپ کا پریمیم پلان شروع ہوتا ہے۔ اگر ادائیگی کی تصدیق نہ ہو سکے تو وجہ کے ساتھ مسترد کر دی جاتی ہے اور آپ نیا ٹرانزیکشن حوالہ جمع کروا سکتے ہیں۔",
    "اپنا OTP، پن یا بینکنگ پاس ورڈ کبھی کسی کے ساتھ شیئر نہ کریں، بشمول شادی ڈیٹ سے ہونے کا دعویٰ کرنے والا کوئی بھی شخص — ہم کبھی یہ نہیں مانگیں گے۔ اپنی بکنگ یا پلان کنفرم ہونے تک ادائیگی کی رسید سنبھال کر رکھیں۔",
    "رقم واپسی اور تنازعات آپ کی بکنگ/معاہدے پر دکھائی گئی منسوخی شرائط کے مطابق ہوتے ہیں۔ اگر تصدیق شدہ ادائیگی واپس کرنا پڑے (مثلاً وینڈر کی منسوخی) تو یہ انہی شرائط کے تحت ہوگی؛ اپنی بکنگز سے تنازع کھولنے سے ادائیگی کا ریکارڈ، معاہدہ اور پیغامات جائزے کے لیے اکٹھے رہتے ہیں۔ یہ شرائط بیان کرتی ہیں کہ شادی ڈیٹ کیسے کام کرتا ہے اور قابل اطلاق قانون کے تحت آپ کے حقوق محدود نہیں کرتیں؛ یہ قانونی مشورہ نہیں ہیں اور قانونی دستاویز کے طور پر ان پر انحصار سے پہلے کسی اہل پیشہ ور سے جائزہ لینا چاہیے۔",
  ]],
  ["Changes and contact", [
    "We may update these terms as ShadiDate grows; the version on this page is the current one. For questions, contact us through in-app messages or the help centre below.",
  ]],
];

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold">Terms of use</h1>
        <p className="mt-1 text-muted">The simple rules for booking and listing on ShadiDate.</p>
      </div>
      {SECTIONS.map(([title, paras]) => (
        <section key={title} className="card">
          <h2 className="text-xl font-extrabold">{title}</h2>
          {paras.map((p) => <p key={p.slice(0, 40)} className="mt-2 text-sm leading-6">{p}</p>)}
        </section>))}
      <p className="text-sm text-muted">
        See also our <Link className="font-bold text-brand-700 underline dark:text-brand-100" href="/privacy">privacy policy</Link>{" "}
        and <Link className="font-bold text-brand-700 underline dark:text-brand-100" href="/help">help centre</Link>.
      </p>
    </div>);
}
