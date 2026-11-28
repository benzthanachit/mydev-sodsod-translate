import type { TranslateMode, Turn } from "../types";

export interface EvalCase {
  id: string;
  /** Short description shown in the test sheet. */
  label: string;
  mode: TranslateMode;
  speaker?: string;
  /** Earlier boxes of the same conversation (dialogue only). */
  history?: Turn[];
  /** English text exactly as it would appear on screen. */
  source: string;
  /** Thai phrases the answer must contain (optional, for catchphrases). */
  mustInclude?: string[];
}

/**
 * Test lines written for this project in the style of the game (not copied from it):
 * one or more per main character, continuation boxes, a button prompt, and quest / item screens.
 */
export const EVAL_CASES: EvalCase[] = [
  // ---- dialogue: one box ----
  {
    id: "impa-awakened",
    label: "Impa: ปลุกลิงก์ (ผู้อาวุโส สุภาพ)",
    mode: "dialogue",
    speaker: "Impa",
    source: "Link... you have finally awakened. The kingdom has waited a hundred years for this day.",
  },
  {
    id: "impa-intro-ctx",
    label: "Impa: ต่อจากกล่องก่อนหน้า (ตรวจสรรพนามต่อเนื่อง)",
    mode: "dialogue",
    speaker: "Impa",
    history: [{ speaker: "Impa", en: "Link... you have finally awakened.", th: "ลิงก์... ในที่สุดท่านก็ตื่นขึ้นมาแล้ว" }],
    source: "I am the elder of Kakariko Village. Princess Zelda still holds the Calamity at bay.",
  },
  {
    id: "impa-slate",
    label: "Impa: ศัพท์เฉพาะ Sheikah Slate / Shrine",
    mode: "dialogue",
    speaker: "Impa",
    source: "Place the Sheikah Slate upon the pedestal, and the Shrine will awaken.",
  },
  {
    id: "revali-taunt",
    label: "Revali: เหน็บแนม หยิ่ง",
    mode: "dialogue",
    speaker: "Revali",
    source: "Hmph. Do not expect me to wait while you fumble with that Sheikah Slate. Keep up, if you can.",
  },
  {
    id: "revali-grudge",
    label: "Revali: ประชด",
    mode: "dialogue",
    speaker: "Revali",
    source: "I suppose even a hero needs a moment to catch his breath. Not that I would know.",
  },
  {
    id: "daruk-laugh",
    label: "Daruk: ร่าเริง เสียงดัง",
    mode: "dialogue",
    speaker: "Daruk",
    source: "Hah hah! Don't look so glum, little buddy! A Goron never lets a little rockslide ruin his appetite!",
  },
  {
    id: "mipha-gentle",
    label: "Mipha: อ่อนโยน",
    mode: "dialogue",
    speaker: "Mipha",
    source: "Please do not push yourself so hard, Link. If you are hurt, I will be right here to heal you.",
  },
  {
    id: "urbosa-tease",
    label: "Urbosa: อบอุ่น หยอกเย้า",
    mode: "dialogue",
    speaker: "Urbosa",
    source: "You look like you could use a good meal and a better plan, little hero. Sit, and let us talk.",
  },
  {
    id: "sidon-excited",
    label: "Sidon: ตื่นเต้น สุภาพมาก",
    mode: "dialogue",
    speaker: "Sidon",
    source: "Link! My friend! The people of Zora's Domain will sing of your courage for a thousand years!",
  },
  {
    id: "zelda-curt",
    label: "Zelda: ห้วน เครียด",
    mode: "dialogue",
    speaker: "Zelda",
    source: "I do not need your help with this. Please, just stay out of the way until I have finished my research.",
  },
  {
    id: "zelda-warm",
    label: "Zelda: จริงใจ อบอุ่น",
    mode: "dialogue",
    speaker: "Zelda",
    source: "Thank you, Link. For everything. I know I have not made it easy to stand beside me.",
  },
  {
    id: "purah-quirky",
    label: "Purah: ซนๆ เหมือนเด็ก",
    mode: "dialogue",
    speaker: "Purah",
    source: "Ooh, is that a Sheikah Slate?! Hand it over, quick! I promise I will only poke it a little.",
  },
  {
    id: "robbie-nerd",
    label: "Robbie: นักวิทย์คลั่งเทคโนโลยี",
    mode: "dialogue",
    speaker: "Robbie",
    source: "Fascinating! The Guardian's core is a marvel of ancient engineering. I could study it for a hundred years!",
  },
  {
    id: "paya-shy",
    label: "Paya: ขี้อาย สุภาพ",
    mode: "dialogue",
    speaker: "Paya",
    source: "Um, excuse me, Link... Grandmother says you are heading to Hateno Village. Please be careful on the road.",
  },
  {
    id: "rhoam-stern",
    label: "King Rhoam: กษัตริย์ เคร่งขรึม",
    mode: "dialogue",
    speaker: "King Rhoam",
    source: "A king does not have the luxury of fear. Remember that when the Calamity finally comes.",
  },
  {
    id: "deku-solemn",
    label: "Great Deku Tree: โบราณ ช้า สงบ",
    mode: "dialogue",
    speaker: "Great Deku Tree",
    source: "Child of the forest, the Korok Seeds you carry are the hopes of many small hearts.",
  },
  {
    id: "kass-rhyme",
    label: "Kass: กลอน (ต้องมีสัมผัส)",
    mode: "dialogue",
    speaker: "Kass",
    source: "A hero walks the winding road,\nthe Divine Beasts await their load.",
  },
  {
    id: "kass-rhyme-2",
    label: "Kass: กลอนอีกบท",
    mode: "dialogue",
    speaker: "Kass",
    source: "When the moon is high and the wind is still,\nthe song of the Rito carries over the hill.",
  },
  {
    id: "beedle-pitch",
    label: "Beedle: พ่อค้า คำติดปาก",
    mode: "dialogue",
    speaker: "Beedle",
    source: "Hyah ha ha ha! Welcome, little guy! Looking for arrows? I've got a great deal for you today!",
    mustInclude: ["ฮิยาฮาฮาฮา"],
  },
  {
    id: "hestu-yahaha",
    label: "Hestu: เด็กซน คำติดปาก",
    mode: "dialogue",
    speaker: "Hestu",
    source: "Yahaha! You found me! Bring me a Korok Seed and I will make your pack bigger!",
    mustInclude: ["ยาฮาฮา"],
  },
  // ---- dialogue: continuation across two boxes ----
  {
    id: "continuation-1",
    label: "ประโยคยาวข้ามกล่อง (กล่องที่ 1)",
    mode: "dialogue",
    speaker: "Impa",
    source: "The road to Hateno is long, and the Guardians",
  },
  {
    id: "continuation-2",
    label: "ประโยคยาวข้ามกล่อง (กล่องที่ 2: ต้องต่อประโยคได้)",
    mode: "dialogue",
    speaker: "Impa",
    history: [
      { speaker: "Impa", en: "The road to Hateno is long, and the Guardians", th: "ทางไปหมู่บ้านฮาเทโนะนั้นยาวไกล และพวกการ์เดียน" },
    ],
    source: "have been known to wander near the old bridge. Take care.",
  },
  // ---- dialogue: no speaker ----
  {
    id: "button-prompt",
    label: "ข้อความสอนเล่น: ปุ่ม + ตัวเลข",
    mode: "dialogue",
    source: "Press A to open your map. You can place up to 5 stamps on it.",
  },
  {
    id: "idiom-daruk",
    label: "สำนวน: don't get your hopes up",
    mode: "dialogue",
    speaker: "Daruk",
    source: "Don't get your hopes up, little buddy. Even a Goron has to run twice as fast to catch his dinner.",
  },
  {
    id: "zelda-long",
    label: "Zelda: ยาวหลายประโยค",
    mode: "dialogue",
    speaker: "Zelda",
    source:
      "The Divine Beasts were built to seal the Calamity. When the Guardians turned against us, I understood that the very tools of our salvation could be used as weapons. I only wish I had listened sooner.",
  },
  // ---- screen: items, quests, tips, compendium ----
  {
    id: "item-claymore",
    label: "ไอเทม: อาวุธ (Attack/Durability)",
    mode: "screen",
    source:
      "Royal Claymore\nA two-handed sword once wielded by the royal family.\nIts damage is high, but it swings slowly.\nAttack 52\nDurability 80",
  },
  {
    id: "item-armor",
    label: "ไอเทม: ชุดเกราะ (Defense/Set Bonus)",
    mode: "screen",
    source: "Zora Armor\nWear this and you can swim up waterfalls.\nDefense 10\nSet Bonus: Swim speed up",
  },
  {
    id: "item-food",
    label: "ไอเทม: อาหาร",
    mode: "screen",
    source: "Fruitcake\nRestores 4 Hearts.\nSweet and filling. A staple of any traveler's pack.",
  },
  {
    id: "quest-main",
    label: "ภารกิจหลัก",
    mode: "screen",
    source:
      "Main Quest\nFind Impa\nHead to Kakariko Village and speak with Impa.\nFollow the road north from the Great Plateau and beware of the Guardians.",
  },
  {
    id: "quest-side",
    label: "ภารกิจเสริม",
    mode: "screen",
    source: "Side Adventure\nThe Lost Merchant\nBeedle has lost his cart near the river. Help him find it before nightfall.",
  },
  {
    id: "quest-shrine",
    label: "ภารกิจศาลเจ้า (ปริศนา)",
    mode: "screen",
    source: "Shrine Quest\nThe Silent Pedestal\nA Shrine lies hidden where the moon meets the old tree. Wait for nightfall.",
  },
  {
    id: "tutorial-tip",
    label: "คำแนะนำ: ปุ่มกด",
    mode: "screen",
    source: "Tip\nHold ZL to aim your bow. Press ZR to fire.\nArrows are limited, so choose your shots carefully.",
  },
  {
    id: "compendium-bokoblin",
    label: "สารานุกรมมอนสเตอร์",
    mode: "screen",
    source:
      "Bokoblin\nA weak monster that travels in groups. It is easily startled and will flee if its leader is defeated.\nCommon in Hyrule Field.",
  },
];
