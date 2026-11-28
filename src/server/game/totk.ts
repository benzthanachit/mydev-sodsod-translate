import type { CharacterNote, GameProfile, GlossaryEntry } from "../types";
import { botw } from "./botw";

/**
 * Notes for The Legend of Zelda: Tears of the Kingdom. A first draft: the Thai renderings are our own
 * conventions (there is no official Thai release), written from memory and not checked against the game,
 * so edit them freely. Names shared with Breath of the Wild reuse its spelling on purpose.
 */
const fromBotw = (terms: string[]): GlossaryEntry[] =>
  terms.map((t) => {
    const e = [...botw.glossary, ...(botw.reference?.names ?? [])].find((g) => g.term === t);
    if (!e) throw new Error(`BOTW glossary has no "${t}"`);
    return e;
  });

const characterFromBotw = (name: string): CharacterNote => {
  const c = botw.characters.find((x) => x.name === name);
  if (!c) throw new Error(`BOTW has no character "${name}"`);
  return c;
};

export const totk: GameProfile = {
  title: "The Legend of Zelda: Tears of the Kingdom",
  summary:
    "Set after Breath of the Wild. Link and Zelda investigate a mysterious force beneath Hyrule Castle; Zelda vanishes and a Demon King awakens. Link gains new abilities, explores the Sky Islands, the surface and the Depths, and learns the history of the ancient Zonai and Hyrule's founding. Text comes from NPC dialogue, cutscenes, memories, signs, quests and menus.",

  rules: [
    "Keep button names and icons (A, B, X, Y, L, R, ZL, ZR, +, -) exactly as they are.",
    "Keep numbers as digits; keep units such as Rupees and hearts consistent.",
    "Translate meaning and tone, not word for word. Use natural spoken Thai that reads quickly.",
    "Do not add information, jokes or spoilers that are not in the source text.",
    "Ability names (Ultrahand, Fuse, Ascend, Recall, Autobuild) are fixed terms: always use the glossary spelling.",
    "Catchphrases and laughs are transliterated, not explained.",
    "Ancient or solemn speakers (Rauru, Sonia, the Light Dragon) may sound slightly formal but must stay easy to read.",
  ],

  glossary: [
    ...fromBotw([
      "Link",
      "Zelda",
      "Hyrule",
      "Hyrule Castle",
      "Hylian",
      "Ganon",
      "Sheikah",
      "Master Sword",
      "Korok",
      "Korok Seed",
      "Hestu",
      "Rupee",
      "Heart Container",
      "Stamina Vessel",
      "Zora",
      "Goron",
      "Gerudo",
      "Rito",
      "Lynel",
      "Bokoblin",
      "Moblin",
      "Hinox",
      "Riju",
      "Tulin",
      "Yunobo",
      "Hudson",
    ]),
    // BOTW lists these three as characters only: reuse the Thai name given there.
    ...["Purah", "Robbie", "Sidon"].map((n): GlossaryEntry => ({ term: n, thai: characterFromBotw(n).thaiName })),
    { term: "Ultrahand", thai: "อัลตราแฮนด์", note: "Link's ability to pick up and attach objects" },
    { term: "Fuse", thai: "ฟิวส์", note: "attach an item to a weapon or shield" },
    { term: "Ascend", thai: "แอสเซนด์", note: "rise up through a ceiling" },
    { term: "Recall", thai: "รีคอล", note: "rewind an object's movement" },
    { term: "Autobuild", thai: "ออโตบิลด์", note: "rebuild a saved creation" },
    { term: "Zonai", thai: "โซไน" },
    { term: "Zonai Device", thai: "อุปกรณ์โซไน" },
    { term: "Zonaite", thai: "โซไนต์" },
    { term: "Zonai Charge", thai: "ประจุโซไน" },
    { term: "Construct", thai: "คอนสตรัก", note: "Zonai guardian machines" },
    { term: "Sky Islands", thai: "เกาะลอยฟ้า" },
    { term: "Great Sky Island", thai: "เกาะลอยฟ้าใหญ่" },
    { term: "The Depths", thai: "ห้วงลึก", note: "the underground world beneath Hyrule" },
    { term: "Chasm", thai: "หุบเหว" },
    { term: "Gloom", thai: "กลูม", note: "the red substance in the Depths that harms Link" },
    { term: "Lightroot", thai: "รากแสง", note: "lights up the Depths" },
    { term: "Shrine of Light", thai: "ศาลเจ้าแห่งแสง" },
    { term: "Sage", thai: "เซจ" },
    { term: "Dragon's Tear", thai: "น้ำตามังกร" },
    { term: "Geoglyph", thai: "จีโอกลิฟ" },
    { term: "Light Dragon", thai: "มังกรแสง" },
    { term: "Demon King", thai: "จอมมาร" },
    { term: "Ganondorf", thai: "กานอนดอร์ฟ" },
    { term: "Upheaval", thai: "เหตุการณ์แผ่นดินปั่นป่วน", note: "the disaster that shook Hyrule" },
    { term: "Imprisoning War", thai: "สงครามผนึก", note: "ancient war against the Demon King" },
    { term: "Regional Phenomena", thai: "ปรากฏการณ์ประจำภูมิภาค" },
    { term: "Bargainer Statue", thai: "รูปปั้นผู้ต่อรอง" },
    { term: "Bubbul Gem", thai: "อัญมณีบับบูล" },
    { term: "Lookout Landing", thai: "ลุคเอาต์แลนดิง" },
    { term: "Skyview Tower", thai: "หอคอยสกายวิว" },
    { term: "Zonai Dispenser", thai: "ตู้จ่ายอุปกรณ์โซไน" },
    { term: "Battery", thai: "แบตเตอรี่", note: "powers Zonai devices" },
    { term: "Capsule", thai: "แคปซูล" },
    { term: "Sages' Will", thai: "เจตจำนงเซจ" },
    { term: "Rauru", thai: "ราอูรู", note: "ancient king of Hyrule" },
    { term: "Sonia", thai: "โซเนีย", note: "Rauru's queen" },
    { term: "Mineru", thai: "มิเนรู", note: "Sage of Spirit" },
    { term: "Josha", thai: "โจชา" },
    { term: "Hudson Construction", thai: "บริษัทฮัดสันก่อสร้าง" },
  ].filter((e, i, all) => all.findIndex((x) => x.term.toLowerCase() === e.term.toLowerCase()) === i),

  characters: [
    {
      name: "Zelda",
      thaiName: "เซลดา",
      style:
        "Princess and scholar; earnest and brave, more resolved than before. Polite female register (ฉัน/เธอ, ค่ะ/คะ), dignified but warm. In the ancient past she speaks with calm, gentle authority.",
    },
    {
      name: "Rauru",
      thaiName: "ราอูรู",
      style:
        "Ancient king of Hyrule; wise, kind and steady, with a fatherly, commanding calm. Dignified and slightly formal; refers to himself as ข้า. Never playful or slangy.",
    },
    {
      name: "Sonia",
      thaiName: "โซเนีย",
      style: "Ancient queen of Hyrule; gentle, graceful and warm. Soft, polite female register, slightly formal.",
    },
    {
      name: "Mineru",
      thaiName: "มิเนรู",
      style:
        "Sage of Spirit; sweet, dreamy and curious about the world, with a childlike wonder. Soft, friendly female register; speaks simply and kindly.",
    },
    {
      name: "Ganondorf",
      thaiName: "กานอนดอร์ฟ",
      style:
        "The Demon King; arrogant, cold and menacing, certain of his own power. Commanding, contemptuous register (ข้า/เจ้า/แก); short, heavy sentences. Never polite.",
    },
    {
      name: "Tulin",
      thaiName: "ทูลิน",
      style: "Young Rito boy; earnest, eager and a little shy. Simple, youthful, polite speech (ผม/ครับ); gets excited about flying.",
    },
    {
      name: "Riju",
      thaiName: "ริจู",
      style:
        "Young chief of the Gerudo; proud and mature for her age, with a formal, dignified manner softened by warmth toward her friends. Female register (ฉัน/เธอ), composed.",
    },
    {
      name: "Yunobo",
      thaiName: "ยูโนโบ",
      style:
        "Goron; loud, enthusiastic and friendly, simple and direct. Casual, hearty speech, calls Link a friend (เพื่อน/พี่) and gets excited easily.",
    },
    characterFromBotw("Purah"),
    characterFromBotw("Robbie"),
    characterFromBotw("Sidon"),
  ],
};
