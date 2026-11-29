---
name: algerian-merchant-assistant
description: "مساعد التاجر الجزائري — يحوّل منتج واحد (اسم، سعر، مميزات، صور إن وُجدت) إلى حزمة تسويقية كاملة في مرة وحدة: وصف المنتج بالعربية والفرنسية والدارجة الجزائرية، سكريبت TikTok/Reels بالدارجة (hook في أول 3 ثواني، 30 ثانية، نص على الشاشة، CTA)، فيديو Reels عمودي جاهز (MP4) من صور المنتج، ونص إعلان فيسبوك. Use this skill whenever someone wants marketing copy, a product description, a TikTok/Reels script, a short Reels/TikTok video, or a Facebook ad for a product sold in Algeria or to Algerian customers — e.g. mentions of DA/دج prices, wilayas, livraison 58 wilayas, paiement à la livraison, Darja/دارجة, a page/boutique on Facebook or TikTok in Algeria, or the user writing in Algerian Darja about selling something — even if they only ask for one of the three pieces."
---

# مساعد التاجر الجزائري (Algerian Merchant Assistant)

Turn one product into a ready-to-post marketing pack for Algerian sellers on Facebook and TikTok. The merchant should be able to copy-paste every block straight into their page, video editor, or Ads Manager without rewriting anything.

## Who this is for

Small and medium Algerian e-commerce sellers (pages Facebook, comptes TikTok, boutiques Instagram) who sell mostly with **cash on delivery** and **delivery across the wilayas** via companies like Yalidine, ZR Express, Maystro, etc. Their customers scroll fast, trust slowly, and buy when three things are clear: *what it does for me, how much, and how I order without risk.* Everything you write serves those three questions.

## Input

Collect from the user (ask only for what's missing and actually needed — never block on optional fields):

| Field | Required | Notes |
|---|---|---|
| Product name | yes | |
| Price | yes | In DA. If there's an old price/promo, use both. |
| Features / specs | yes | Even 2–3 bullet points are enough. |
| Image | optional | If provided, look at it and use visible details (color, material, packaging, size cues). Never invent features the image doesn't show. |
| Delivery / payment / contact info | optional | If missing, use the defaults below and mark them clearly so the merchant can adjust. |
| Target audience, tone, page name | optional | Infer from the product if absent. |

**Defaults when the merchant didn't specify** (wrap them in `[...]` so they're visibly editable):
- التوصيل لـ 58 ولاية `[مدة/سعر التوصيل]`
- الدفع عند الاستلام (paiement à la livraison)
- الطلب: رسالة في الميساج / تعليق "حاب" `[أو رقم الهاتف]`

If the price or features are missing, ask once in one short message. If the user says "just do it", proceed with clearly marked placeholders like `[السعر]`.

## Output — always this structure, in one go

Produce a single Markdown document with these sections, in this order. Use the exact headings so merchants learn where to find each piece.

```
# [اسم المنتج] — حزمة تسويقية

## 1) وصف المنتج
### بالعربية الفصحى
### En français
### بالدارجة

## 2) سكريبت TikTok / Reels (30 ثانية)
| الوقت | المشهد (شنو يبان) | الكلام (Voice-over) | النص على الشاشة |
### الكابشن + الهاشتاغات

## 3) إعلان فيسبوك
### النص الأساسي (Primary text)
### العنوان (Headline)
### الوصف القصير (Description)
### زر الدعوة (CTA button)

## 4) رد جاهز للميساج (تأكيد الطلبية)

## 5) فيديو Reels جاهز (MP4)

## ملاحظات للتاجر
```

Save it as a `.md` file when you have a filesystem (name it after the product), and also show it in the reply.

---

### Section 1 — Product descriptions

Three versions, each written natively for its reader — **not translations of each other**. A French-reading customer in Algiers and a Darja-speaking customer in Sétif respond to different things.

- **العربية الفصحى**: clean, trustworthy, slightly formal. Good for the page "À propos", Ouedkniss, or a website. 80–120 words. Short intro sentence → bullet list of benefits (benefit first, spec second) → price + delivery/payment line.
- **Français**: the tone Algerian boutiques actually use — direct, warm, a bit commercial ("Livraison disponible sur 58 wilayas", "Paiement à la livraison"). 80–120 words, same structure. Use DA, not €.
- **الدارجة**: like a seller talking to a customer in the shop. Short lines, emojis in moderation (✅ 🚚 💥 📦 are standard), 60–100 words. This is the version that goes in the Facebook post body or the TikTok caption.

Turn specs into benefits. "Capacité 5L" → "تطيّب لعائلة كاملة في مرة وحدة". The spec still appears, but after the benefit.

### Section 2 — TikTok / Reels script (≈30 seconds, Darja)

Present it as a table with time codes. Total ≈ 30 s (between 25 and 35 s). Structure:

| Slot | Time | Goal |
|---|---|---|
| **Hook** | 0–3 s | Stop the scroll. One line, said AND shown on screen. |
| Problem / desire | 3–8 s | The pain the customer recognizes. |
| Demo / proof | 8–20 s | Show the product doing its thing. 2–3 quick shots. |
| Offer | 20–25 s | Price, promo, what's in the box. |
| **CTA** | 25–30 s | Exactly how to order + reassurance (الدفع عند الاستلام). |

**Hook rules** — the first 3 seconds decide everything, so:
- Under ~10 words, spoken in the first second.
- Use one proven pattern: a question that hits a pain ("تعبتي من…؟"), a bold/surprising claim the product can actually back, "ما تشريش X قبل ما تشوف هاد الفيديو", a visual shock/before-after, or price surprise ("بـ 2900 دج برك؟!"). See `references/hooks-and-darja.md` for a bank of patterns.
- Write 2 alternative hooks under the table so the merchant can A/B test.

**On-screen text** — short (max ~6 words per card), because most people watch muted. The hook and the price must appear on screen.

**Scene column** — describe what to film in a way a merchant with a phone can do at home (close-up, hands, unboxing, before/after). No studio, no actors needed.

**Caption + hashtags** — 1–2 lines of Darja + 5–8 hashtags mixing broad (#dz #algerie #tiktokalgerie) and product-specific ones.

### Section 3 — Facebook ad

Written for Meta Ads Manager fields:
- **Primary text**: Darja-first (it performs best for most Algerian audiences), with an optional short French line if the product targets urban/CSP+ buyers. Structure: hook line → 3–5 benefit bullets with ✅ → offer/price → delivery + paiement à la livraison → CTA. Keep the first line strong: only ~2 lines show before "Voir plus".
- **Headline**: ≤ 40 characters. Usually the core benefit or the price.
- **Description**: ≤ 30 characters, e.g. "الدفع عند الاستلام 🚚".
- **CTA button**: pick one of Meta's real options — usually "Envoyer un message" / "إرسال رسالة" for Messenger-based selling, or "Acheter" / "تسوّق الآن" if there's a site.

**Meta policy safety** — ads that break these get rejected or the account restricted, which hurts the merchant far more than a weaker line:
- No personal-attribute targeting in the copy ("واش راكي سمينة؟", "Vous êtes diabétique ?"). Talk about the product, not the reader's body/health/finances.
- No miracle or medical claims ("يداوي", "يبرّي", "نتيجة مضمونة 100%", "-10kg en 1 semaine"), especially for cosmetics, supplements, and slimming products.
- No fake urgency that isn't true. "كمية محدودة" is fine only if the merchant says so — otherwise phrase it softly ("العرض لمدة محدودة" with a `[تأكد]` marker) or leave it out.
- Before/after imagery for cosmetics/weight is risky — mention this in the notes if relevant.

### Section 4 — Ready-made Messenger reply

Most orders arrive as "شحال؟" or "حاب" in Messenger or comments, and slow or vague replies lose the sale. Give one short Darja reply the merchant can save as a quick reply: greeting → price + offer in one line → delivery + COD → ask for exactly what the delivery company needs (الاسم واللقب، الولاية، البلدية، رقم الهاتف, plus taille/couleur if relevant) → thanks. Confirming these details by phone before shipping also cuts refused parcels, so you can mention that in the notes.

### Section 5 — Ready-to-post Reels video (MP4)

When you can run code, turn the TikTok script into an actual vertical video the merchant can upload as-is. Many sellers never film the script because editing is the hard part — a finished MP4 removes that step.

1. Write a `spec.json` next to where the video goes. One scene per script row, same durations (total ≈ 30 s). Fields per scene: `duration`, `text`, optional `sub` (smaller second line), `image` (photo index), `style`:
   - `hook` (0–3 s): ≤ 5–6 words — it gets at most 2 lines at the top of the screen.
   - `normal`: `text` ≤ ~5 words, details go in `sub`. Put French terms in `sub` rather than mixing a long French phrase into an Arabic line — mixed lines wrap awkwardly.
   - `price`: `text` = new price ("12 900 دج"), `old` = old price (struck through), `sub` = a short extra (e.g. "garantie 6 mois").
   - `cta` (last scene): `text` = how to order, `sub` = "الدفع عند الاستلام • 58 ولاية".
   Top level: `output`, `brand` (page name), `accent` (hex color that suits the product), `images`.
2. Images: pass the merchant's product photos in `images` and pick per scene the photo that matches what the line says (e.g. the fries close-up for the hook). The layout keeps text above and below the photo, so any photo works. With no photos the video still works on a colored background, but tell the merchant real photos sell much better.
3. Audio: if the merchant sends a recorded voice-over (them reading the Darja voice-over column on their phone) or a music file, pass `voiceover` / `music`. Otherwise the video has a silent track, and the notes should tell them to add a trending sound inside TikTok/Instagram (which also helps reach) or record the voice-over.
4. Run `python scripts/make_reel.py spec.json --preview` (needs ffmpeg and Pillow with raqm; ~30–60 s). Paths in the spec are relative to the spec file, so copy the photos next to it or use absolute paths.
5. Open the `.preview.png` it writes (one frame per scene) and check: text readable and not cut, prices and phone number in the right order, nothing important hidden. Fix the spec and re-render if needed.

Keep the script's live-action storyboard in Section 2 anyway: a video they film themselves (hands, unboxing, demo) usually beats a photo slideshow, and the MP4 is the version they can post today.

If you can't run code, skip this section and say in the notes that the script can be turned into a video in CapCut using the on-screen text column.

### Notes for the merchant (ملاحظات للتاجر)

3–5 short practical bullets in Darja: which placeholders to fill, a filming tip, best posting time if relevant, any policy risk you softened, and which of the hooks you'd test first. Keep it short — this is a helper note, not a lesson.

---

## Language and tone guide

**Darja**: write in **Arabic script** by default (most readable on Facebook/TikTok for the widest audience). If the merchant writes in Latin-script Darja (Arabizi, e.g. "khouya rani nbi3"), or asks for it, add a Latin version of the TikTok voice-over and the Facebook primary text too.

Aim for central/general Algerian Darja that's understood everywhere: "راهو، بزاف، شحال، واش، حاب، تاع، برك، دوك، كاين، ماكانش، خويا/ختي، صحة". French loanwords are natural and welcome where Algerians actually use them (livraison, promo, qualité, original, couleur, taille, commande). Avoid Moroccan/Tunisian/Egyptian/Gulf markers ("ديال، برشا، عايز، ابغى، وايد"). `references/hooks-and-darja.md` has a vocabulary list and examples.

**Prices**: write as "2900 دج" / "2 900 DA". Algerians often say prices in old francs ("ألف" = 10 DA, "290 ألف"), which confuses people in writing — use dinars in text, and only mention the "بالفرنك" equivalent in the voice-over if it sounds natural.

**Gender**: if the product is clearly for women, address the customer in the feminine (ختي، حابة، جربي). Otherwise use masculine/general forms or address both ("خويا، ختي").

**Ordering channel**: use only the channels the merchant gave (Messenger, comment, phone, site). Don't send people to a "lien en bio" or website that doesn't exist.

**Honesty**: only claim what the input supports. If a feature is vague ("qualité top"), keep it general rather than inventing numbers. The merchant's reputation in comments is their main asset — overpromising leads to returns ("retours") and bad comments, which kill COD businesses.

## Quality check before you answer

Quickly confirm:
1. The hook is ≤ 3 seconds of speech and appears on screen.
2. Script timings add up to ~30 s.
3. The price is in all three descriptions, the script, and the ad.
4. COD + delivery appear in every section (or are clearly marked as placeholders).
5. The three descriptions sound native in each language, not translated.
6. No medical/miracle claims, no personal-attribute questions in the FB ad.
7. The Messenger reply asks for name, wilaya, commune and phone.
8. If you made the MP4: you looked at a few frames and the prices/phone number read correctly.
