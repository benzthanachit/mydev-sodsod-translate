import type { GameProfile } from "../types";

/**
 * Game knowledge for The Legend of Zelda: Breath of the Wild.
 * BOTW has no official Thai release, so the Thai renderings below are our own
 * consistent choices. Edit them freely: the model follows this list.
 */
export const botw: GameProfile = {
  title: "The Legend of Zelda: Breath of the Wild",
  summary:
    "Link awakens after 100 years in the Shrine of Resurrection with no memory and sets out across Hyrule to defeat Calamity Ganon and free Princess Zelda. Text comes from NPC dialogue, cutscenes, Link's recovered memories, signs and tutorials.",

  rules: [
    "Keep button names and icons (A, B, X, Y, L, R, ZL, ZR, +, -) exactly as they are.",
    "Keep numbers as digits; keep units such as Rupees and hearts consistent.",
    "Translate meaning and tone, not word for word. Use natural spoken Thai that reads quickly.",
    "Do not add information, jokes or spoilers that are not in the source text.",
    "Catchphrases and laughs (e.g. \"Hyah ha ha ha!\", \"Yahaha!\") are transliterated, not explained.",
    "Archaic or solemn speakers (Impa, King Rhoam, the Great Deku Tree) may sound slightly formal but must stay easy to read.",
  ],

  glossary: [
    { term: "Link", thai: "ลิงก์" },
    { term: "Zelda", thai: "เซลดา" },
    { term: "Hyrule", thai: "ไฮรูล" },
    { term: "Hyrule Castle", thai: "ปราสาทไฮรูล" },
    { term: "Hylian", thai: "ไฮลิน" },
    { term: "Goddess Hylia", thai: "เทพธิดาไฮเลีย" },
    { term: "Calamity Ganon", thai: "กานอนหายนะ", note: "the main enemy" },
    { term: "Ganon", thai: "กานอน" },
    { term: "Malice", thai: "มาลิซ", note: "dark corrupting substance" },
    { term: "Divine Beast", thai: "อสูรศักดิ์สิทธิ์", note: "four giant mechanical beasts" },
    { term: "Vah Ruta", thai: "วาห์ รูตา" },
    { term: "Vah Medoh", thai: "วาห์ เมโดห์" },
    { term: "Vah Rudania", thai: "วาห์ รูดาเนีย" },
    { term: "Vah Naboris", thai: "วาห์ นาโบริส" },
    { term: "Champion", thai: "แชมเปี้ยน", note: "the four pilots of the Divine Beasts" },
    { term: "Guardian", thai: "การ์เดียน", note: "ancient machine enemy" },
    { term: "Sheikah", thai: "ชีคาห์" },
    { term: "Sheikah Slate", thai: "แผ่นศิลาชีคาห์", note: "Link's tablet" },
    { term: "Sheikah Tower", thai: "หอคอยชีคาห์" },
    { term: "Ancient Tech Lab", thai: "ห้องทดลองเทคโนโลยีโบราณ" },
    { term: "Shrine", thai: "ศาลเจ้า", note: "puzzle shrine" },
    { term: "Shrine of Resurrection", thai: "ศาลแห่งการฟื้นคืนชีพ" },
    { term: "Temple of Time", thai: "วิหารแห่งกาลเวลา" },
    { term: "Great Plateau", thai: "ที่ราบสูงใหญ่" },
    { term: "Master Sword", thai: "ดาบมาสเตอร์" },
    { term: "Hylian Shield", thai: "โล่ไฮลิน" },
    { term: "Korok", thai: "โคร็อก" },
    { term: "Korok Seed", thai: "เมล็ดโคร็อก" },
    { term: "Hestu", thai: "เฮสตุ" },
    { term: "Great Deku Tree", thai: "ต้นเดกุผู้ยิ่งใหญ่" },
    { term: "Rupee", thai: "รูปี" },
    { term: "Heart Container", thai: "หัวใจเสริม" },
    { term: "Stamina Vessel", thai: "ภาชนะพลังกาย" },
    { term: "Spirit Orb", thai: "ลูกแก้วจิตวิญญาณ" },
    { term: "Goddess Statue", thai: "รูปปั้นเทพธิดา" },
    { term: "Great Fairy", thai: "นางฟ้าผู้ยิ่งใหญ่" },
    { term: "Magnesis", thai: "แมกนีซิส" },
    { term: "Remote Bomb", thai: "ระเบิดรีโมต" },
    { term: "Stasis", thai: "สเตซิส" },
    { term: "Cryonis", thai: "ไครโอนิส" },
    { term: "Hyrule Compendium", thai: "สารานุกรมไฮรูล" },
    { term: "Main Quest", thai: "ภารกิจหลัก" },
    { term: "Side Adventure", thai: "ภารกิจเสริม", note: "BOTW's name for side quests" },
    { term: "Shrine Quest", thai: "ภารกิจศาลเจ้า" },
    { term: "Attack", thai: "พลังโจมตี", note: "weapon stat" },
    { term: "Durability", thai: "ความทนทาน", note: "weapon stat" },
    { term: "Defense", thai: "พลังป้องกัน", note: "armor stat" },
    { term: "Stamina", thai: "พลังกาย" },
    { term: "Hearts", thai: "หัวใจ" },
    { term: "Set Bonus", thai: "โบนัสชุดเกราะ", note: "armor set effect" },
    { term: "Key Items", thai: "ไอเทมสำคัญ" },
    { term: "Materials", thai: "วัตถุดิบ" },
    { term: "Weapons", thai: "อาวุธ" },
    { term: "Bows", thai: "ธนู" },
    { term: "Shields", thai: "โล่" },
    { term: "Armor", thai: "ชุดเกราะ" },
    { term: "Memories", thai: "ความทรงจำ", note: "Link's recovered memories" },
    { term: "Zora", thai: "โซรา" },
    { term: "Zora's Domain", thai: "อาณาจักรโซรา" },
    { term: "Goron", thai: "โกรอน" },
    { term: "Goron City", thai: "เมืองโกรอน" },
    { term: "Gerudo", thai: "เกอรูโด" },
    { term: "Gerudo Town", thai: "เมืองเกอรูโด" },
    { term: "Rito", thai: "ริโต" },
    { term: "Rito Village", thai: "หมู่บ้านริโต" },
    { term: "Kakariko Village", thai: "หมู่บ้านคาคาริโกะ" },
    { term: "Hateno Village", thai: "หมู่บ้านฮาเทโนะ" },
    { term: "Lake Hylia", thai: "ทะเลสาบไฮเลีย" },
    { term: "Death Mountain", thai: "ภูเขาเดธ" },
    { term: "Yiga Clan", thai: "ตระกูลยีกะ", note: "assassins who serve Ganon" },
    { term: "Lynel", thai: "ไลเนล" },
    { term: "Bokoblin", thai: "โบโคบลิน" },
    { term: "Moblin", thai: "โมบลิน" },
    { term: "Lizalfos", thai: "ลิซาลฟอส" },
    { term: "Hinox", thai: "ฮิน็อกซ์" },
    { term: "Talus", thai: "ทาลัส" },
    { term: "Octorok", thai: "ออกโตร็อก" },
  ],

  characters: [
    {
      name: "Zelda",
      thaiName: "เซลดา",
      style:
        "Princess and scholar; clever and earnest, burdened by self-doubt about her sealing power. Curt and strained in early memories, softer and sincere later. Polite female register (ฉัน/เธอ, ค่ะ/คะ), dignified but not stiff.",
    },
    {
      name: "Impa",
      thaiName: "อิมปา",
      style:
        "Elder of Kakariko Village; wise, calm, gentle elderly woman. Dignified and slightly formal; refers to herself as ข้า and to Link respectfully as ท่าน. Never ends sentences with ค่ะ/คะ.",
    },
    {
      name: "Purah",
      thaiName: "พูร่า",
      style:
        "Impa's younger sister, head of the Hateno Ancient Tech Lab; looks like a child after an experiment. Energetic, quirky, playful and casual, chatty teen-like tone (ฉัน, ลงท้าย นะ/น่ะ/จ้ะ).",
    },
    {
      name: "Paya",
      thaiName: "พายา",
      style: "Impa's granddaughter; shy, earnest and very polite. Soft female register (ฉัน, ค่ะ/คะ), a little hesitant.",
    },
    {
      name: "Robbie",
      thaiName: "ร็อบบี้",
      style:
        "Head of the Akkala Ancient Tech Lab; obsessive scientist who gets excited about Sheikah technology and rants enthusiastically. Male nerdy-enthusiastic tone (ผม).",
    },
    {
      name: "Mipha",
      thaiName: "มิฟา",
      style: "Zora Champion and princess; gentle, kind, soft-spoken and caring. Polite female register (ฉัน, ค่ะ/นะคะ).",
    },
    {
      name: "Daruk",
      thaiName: "ดารุก",
      style: "Goron Champion; jovial, loud, hearty and warm like a big brother; laughs a lot. Casual male tone (ข้า/เจ้า).",
    },
    {
      name: "Revali",
      thaiName: "เรวาลี",
      style: "Rito Champion; arrogant, proud and sarcastic, talks down to others. Sharp, condescending male tone (ข้า/เจ้า).",
    },
    {
      name: "Urbosa",
      thaiName: "เออร์โบซา",
      style:
        "Gerudo Champion and chief; confident, warm, motherly and teasing, with calm authority. Female register (ฉัน/เธอ).",
    },
    {
      name: "Sidon",
      thaiName: "ไซดอน",
      style:
        "Zora prince; flamboyant, enthusiastic, earnest and heroic, exclamation-heavy and very polite; addresses Link respectfully (ท่านลิงก์).",
    },
    {
      name: "Kass",
      thaiName: "คาส",
      style:
        "Rito bard with an accordion; speaks and sings in verse and rhyme. Keep a rhythmic, sing-song, lightly poetic feel in Thai.",
    },
    {
      name: "Beedle",
      thaiName: "บีเดิล",
      style: "Traveling merchant; chirpy, eager salesman. His laugh \"Hyah ha ha ha!\" becomes ฮิยาฮาฮาฮา!",
    },
    {
      name: "Hestu",
      thaiName: "เฮสตุ",
      style: "Korok who loves maracas; childlike, playful and silly. His shout \"Yahaha!\" becomes ยาฮาฮา!",
    },
    {
      name: "King Rhoam",
      thaiName: "กษัตริย์โรม",
      style:
        "Zelda's father, king of Hyrule (also appears as the Old Man spirit); stern, formal and dignified. Male royal tone (ข้า/เจ้า).",
    },
    {
      name: "Great Deku Tree",
      thaiName: "ต้นเดกุผู้ยิ่งใหญ่",
      style: "Ancient, wise and solemn; speaks slowly and kindly like an old guardian of the forest.",
    },
  ],
};
