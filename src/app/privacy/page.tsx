import type { Metadata } from "next";
import Link from "next/link";
export const metadata: Metadata = { title: "Privacy policy",
  description: "How ShadiDate handles your account, NIC, booking and message data." };

const SECTIONS: [string, string[]][] = [
  ["What we collect", [
    "Account details: your name, email and profile photo (if you add one or sign in with Google).",
    "NIC verification: images of your NIC and the details read from them (name, NIC number, date of birth, expiry), used only to verify your identity before booking or listing a business.",
    "Booking details: vendor, package, event date, guest count, token payment reference and booking status.",
    "Messages you send to vendors or customers inside ShadiDate, and photos you share in those chats.",
    "Planner details you add yourself: checklist, budget amounts and guest groups.",
    "Basic device preferences stored on your own device, such as theme, language and your shortlisted vendors.",
  ]],
  ["Your NIC is private", [
    "NIC images are kept in private storage. They are never shown publicly, never put on vendor pages, and never shared with vendors or other customers.",
    "Only authorised ShadiDate reviewers can open an NIC image, and only to check your verification. The NIC number itself is stored encrypted, and other users only ever see that you are “NIC verified” — never your number.",
    "NIC images are scheduled for deletion after verification is complete, in line with the retention period shown during verification. The verified status stays on your account so you do not need to upload again.",
  ]],
  ["Vendor contact and anti-bypass", [
    "Vendor phone and WhatsApp numbers are hidden until a token booking is paid and verified. This protects both sides: the booking, contract and payment record stay in one place if anything goes wrong.",
    "After your token is verified, the vendor's contact is shown on your contract page. Please keep booking changes and payments inside ShadiDate so we can help if there is a dispute.",
  ]],
  ["Chat photos are temporary", [
    "Photos shared in chat are for quick discussion — for example a hall layout or a makeup reference. They are stored privately for the people in that conversation and are automatically deleted after a short period, so please do not rely on chat as permanent storage.",
    "Never share NIC images, bank details or one-time codes in chat.",
  ]],
  ["How we use your data", [
    "To run your account, verify identity, process token bookings, issue digital contracts, send booking reminders and notifications, and handle disputes.",
    "To show vendors their own bookings and show you your own bookings, planner and messages. Other users cannot see your private data.",
    "We do not sell your personal data, and we do not show your NIC or contact details in advertising.",
  ]],
  ["Payments", [
    "Token payments are made through the payment methods shown at booking (for example Easypaisa, JazzCash or bank transfer). We store the payment reference and amount so your booking can be verified; we never ask for your bank password or card PIN.",
  ]],
  ["Bank accounts and payment screenshots", [
    "Vendors may save bank accounts for token payments, and ShadiDate saves its own accounts for premium-plan payments. Account numbers and IBANs are stored encrypted, shown masked in lists, and revealed in full only to the person paying for that specific booking or plan at the payment stage. They are never shown publicly or on vendor pages.",
    "When you submit an offline payment we store the amount, method and transaction reference so an admin can manually verify the money was received. A payment screenshot is optional: if you upload one it goes to private storage, is viewable only by the verifying admin through a short-lived link, and is deleted after verification, rejection, cancellation or expiry. The screenshot link is not kept after deletion.",
    "We never ask for your bank password, card PIN or one-time codes (OTP), and you should never share them with anyone. Payment records (amount, reference, status, reviewer) are kept for booking, dispute and accounting purposes.",
  ]],
  ["بینک اکاؤنٹس اور ادائیگی کے سکرین شاٹ", [
    "وینڈرز ٹوکن ادائیگیوں کے لیے بینک اکاؤنٹس محفوظ کر سکتے ہیں، اور شادی ڈیٹ پریمیم پلان ادائیگیوں کے لیے اپنے اکاؤنٹس محفوظ کرتا ہے۔ اکاؤنٹ نمبر اور IBAN خفیہ (انکرپٹڈ) محفوظ ہوتے ہیں، فہرستوں میں ماسک شدہ نظر آتے ہیں، اور مکمل طور پر صرف اسی شخص کو دکھائے جاتے ہیں جو ادائیگی کے مرحلے پر اس مخصوص بکنگ یا پلان کی ادائیگی کر رہا ہو۔ یہ کبھی عوامی طور پر یا وینڈر صفحات پر نہیں دکھائے جاتے۔",
    "جب آپ آف لائن ادائیگی جمع کرواتے ہیں تو ہم رقم، ذریعہ اور ٹرانزیکشن حوالہ محفوظ کرتے ہیں تاکہ ایڈمن دستی طور پر تصدیق کر سکے کہ رقم موصول ہو گئی ہے۔ ادائیگی کا سکرین شاٹ اختیاری ہے: اگر آپ اپ لوڈ کریں تو یہ نجی اسٹوریج میں جاتا ہے، صرف تصدیق کرنے والا ایڈمن مختصر مدت کے لنک سے دیکھ سکتا ہے، اور تصدیق، مسترد ہونے، منسوخی یا مدت ختم ہونے کے بعد حذف کر دیا جاتا ہے۔ حذف کے بعد سکرین شاٹ کا لنک محفوظ نہیں رکھا جاتا۔",
    "ہم کبھی آپ کا بینک پاس ورڈ، کارڈ پن یا ون ٹائم کوڈ (OTP) نہیں مانگتے، اور آپ کو یہ کبھی کسی کے ساتھ شیئر نہیں کرنے چاہئیں۔ ادائیگی کا ریکارڈ (رقم، حوالہ، حیثیت، جائزہ لینے والا) بکنگ، تنازع اور حساب کتاب کے مقاصد کے لیے محفوظ رکھا جاتا ہے۔",
  ]],
  ["Your choices", [
    "You can update your profile in Settings, and you can ask us to correct or delete your account data through in-app messages or the help centre. Some booking and payment records may need to be kept for a period for legal and dispute reasons.",
    "If you do not complete NIC verification, you can still browse vendors, but you cannot book or list a business.",
  ]],
  ["Contact", [
    "For privacy questions, contact us through in-app messages or the help centre linked below. Please do not send NIC images or payment codes by message.",
  ]],
];

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold">Privacy policy</h1>
        <p className="mt-1 text-muted">Plain language: what we collect, why, and how we protect it —
          especially your NIC.</p>
      </div>
      {SECTIONS.map(([title, paras]) => (
        <section key={title} className="card">
          <h2 className="text-xl font-extrabold">{title}</h2>
          {paras.map((p) => <p key={p.slice(0, 40)} className="mt-2 text-sm leading-6">{p}</p>)}
        </section>))}
      <p className="text-sm text-muted">
        See also our <Link className="font-bold text-brand-700 underline dark:text-brand-100" href="/terms">terms of use</Link>{" "}
        and <Link className="font-bold text-brand-700 underline dark:text-brand-100" href="/help">help centre</Link>.
      </p>
    </div>);
}
