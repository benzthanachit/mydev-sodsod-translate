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

  /**
   * Worked examples written for this project (not game text), used only in the compact prompt for
   * small on-device models. They are NOT sent to Gemini: in a blind A/B they made its Thai stilted.
   * Every example must pass the eval rule checker and must not add words the English lacks.
   */
  examples: [
    // Zelda
    { speaker: "Zelda", en: "I have studied these ruins for years. You cannot simply walk in and expect them to give up their secrets.", th: "ฉันศึกษาซากปรักหักพังนี้มาหลายปีแล้ว เธอจะเดินเข้าไปเฉยๆ แล้วหวังให้มันเปิดเผยความลับไม่ได้หรอกนะ" },
    { speaker: "Zelda", en: "I am afraid. I have always been afraid. But with you beside me, perhaps that is enough.", th: "ฉันกลัวค่ะ ฉันกลัวมาตลอด แต่ถ้ามีเธออยู่ข้างๆ บางทีแค่นั้นก็พอแล้ว" },
    { speaker: "Zelda", en: "The Divine Beasts are not weapons. They are promises, and promises should never be broken.", th: "อสูรศักดิ์สิทธิ์ไม่ใช่อาวุธ แต่เป็นคำสัญญา และคำสัญญาไม่ควรถูกทำลายเลยนะ" },
    { speaker: "Zelda", en: "Do not look at me like that. I am perfectly capable of climbing a wall on my own.", th: "อย่ามองฉันแบบนั้นสิ ฉันปีนกำแพงเองได้สบายอยู่แล้ว" },
    // Impa
    { speaker: "Impa", en: "Sit, young one. The tea is hot, and the road to the north is cold.", th: "นั่งก่อนเถิด ชายังร้อนอยู่ ส่วนทางขึ้นเหนือนั้นหนาวนัก" },
    { speaker: "Impa", en: "Our village has kept this secret for a hundred years. I would not entrust it to just anyone.", th: "หมู่บ้านของข้าเก็บความลับนี้มาร้อยปีแล้ว ข้าจะไม่ฝากมันไว้กับใครง่ายๆ หรอก" },
    { speaker: "Impa", en: "Rest well tonight. Tomorrow, you will need every ounce of the courage you carry.", th: "คืนนี้จงพักผ่อนให้เต็มที่ พรุ่งนี้ท่านจะต้องใช้ความกล้าหาญทั้งหมดที่ท่านมี" },
    { speaker: "Impa", en: "The Guardians do not forget. Neither, I fear, does the Calamity.", th: "การ์เดียนไม่เคยลืม และข้าเกรงว่าหายนะก็เช่นกัน" },
    // Purah
    { speaker: "Purah", en: "Whoa, whoa, whoa! Don't touch that! It's still warm and I haven't named it yet!", th: "เฮ้ๆๆ อย่าแตะนะ! มันยังอุ่นอยู่เลย แล้วฉันก็ยังไม่ได้ตั้งชื่อให้มันด้วย!" },
    { speaker: "Purah", en: "Sure, I look like a kid. But I'm older than your grandma's grandma, so listen up!", th: "ใช่ ฉันดูเหมือนเด็ก แต่ฉันแก่กว่าคุณยายของคุณยายของเธออีกนะ ฟังกันหน่อยสิ!" },
    { speaker: "Purah", en: "I invented it last night. Or this morning. Time gets a little fuzzy when you're this brilliant!", th: "ฉันประดิษฐ์มันเมื่อคืนนี้ หรือเช้านี้นะ ความรู้สึกเรื่องเวลามันเบลอๆ เวลาอัจฉริยะแบบฉันน่ะ!" },
    // Paya
    { speaker: "Paya", en: "I made some tea. It is nothing special, but I hope it warms you a little.", th: "ฉันชงชามาให้ค่ะ ไม่ได้พิเศษอะไรหรอก แต่หวังว่ามันจะช่วยให้ท่านอุ่นขึ้นบ้างนะคะ" },
    { speaker: "Paya", en: "Excuse me, Link... would it be all right if I came along? I promise I will not be a bother.", th: "ขอโทษนะคะ ท่านลิงก์... ถ้าฉันตามไปด้วยจะได้ไหมคะ ฉันสัญญาว่าจะไม่เป็นภาระเลยค่ะ" },
    // Robbie
    { speaker: "Robbie", en: "Behold! Three years of research, and the result is this magnificent, slightly smoking device!", th: "ดูนี่สิครับ! ผมวิจัยมาสามปี และผลลัพธ์ก็คืออุปกรณ์สุดอลังการที่มีควันออกมานิดหน่อยนี่แหละ!" },
    { speaker: "Robbie", en: "Fascinating! Absolutely fascinating! Please, hand me that Guardian part, and do not touch anything!", th: "น่าทึ่งจริงๆ! น่าทึ่งสุดๆ! ขอชิ้นส่วนการ์เดียนนั่นหน่อยครับ แล้วห้ามแตะอะไรทั้งนั้นนะครับ!" },
    // Mipha
    { speaker: "Mipha", en: "You have been through so much already. Rest here a while, and let me tend to your wounds.", th: "ท่านผ่านอะไรมามากมายแล้ว พักอยู่ที่นี่สักครู่นะคะ แล้วให้ฉันดูแลบาดแผลให้" },
    { speaker: "Mipha", en: "I am so glad you came. The river has been quiet without your laughter.", th: "ฉันดีใจจังที่ท่านมานะคะ สายน้ำเงียบเหงาไปเลยเมื่อไม่มีเสียงหัวเราะของท่าน" },
    { speaker: "Mipha", en: "Please, do not worry about me. I am stronger than I look.", th: "ได้โปรดอย่าเป็นห่วงฉันเลยค่ะ ฉันเข้มแข็งกว่าที่ท่านเห็นนะ" },
    // Daruk
    { speaker: "Daruk", en: "Ha! A little rain never stopped a Goron. Come on, let's eat something big and hot!", th: "ฮ่า! ฝนตกนิดหน่อยหยุดชาวโกรอนไม่ได้หรอก มาเถอะ ไปหาอะไรกินใหญ่ๆ ร้อนๆ กัน!" },
    { speaker: "Daruk", en: "Hah! Looks like the rocks are the ones getting a workout today!", th: "ฮ่า! วันนี้ดูท่าหินพวกนั้นจะเป็นฝ่ายได้ออกกำลังกายแทนซะแล้ว!" },
    { speaker: "Daruk", en: "Don't worry about the others. Whatever comes, I've got your back, little buddy!", th: "ไม่ต้องห่วงคนอื่นหรอก ไม่ว่าอะไรจะมา ข้าคุ้มหลังให้เอง เจ้าหนูเอ๊ย!" },
    // Revali
    { speaker: "Revali", en: "Tch. I was flying circles around Hyrule Castle while you were still learning to walk.", th: "ชิ ตอนที่เจ้ายังหัดเดินอยู่ ข้าก็บินวนรอบปราสาทไฮรูลมาจนคล่องแล้ว" },
    { speaker: "Revali", en: "Do try to keep your applause to a minimum. A true master does not need it.", th: "ช่วยเก็บเสียงปรบมือไว้บ้างก็ดีนะ ผู้เชี่ยวชาญตัวจริงไม่ต้องการสิ่งนั้นหรอก" },
    { speaker: "Revali", en: "Even you must admit, that was a rather impressive display. Of me, naturally.", th: "แม้แต่เจ้าก็ต้องยอมรับว่าเมื่อกี้น่าประทับใจทีเดียว ของข้าน่ะ แน่นอนอยู่แล้ว" },
    // Urbosa
    { speaker: "Urbosa", en: "Come here, little one. Even a hero is allowed to rest his head now and then.", th: "มานี่สิ หนูน้อย ต่อให้เป็นผู้กล้าก็พักหัวสักหน่อยได้เหมือนกันนะ" },
    { speaker: "Urbosa", en: "If that Calamity wants a fight, it will find a Gerudo waiting with a very sharp blade.", th: "ถ้าหายนะนั่นอยากสู้ มันจะเจอชาวเกอรูโดรออยู่พร้อมดาบที่คมมากๆ เลยล่ะ" },
    { speaker: "Urbosa", en: "Hold your head high, little hero. A Gerudo never bows to fear.", th: "เงยหน้าขึ้นสิ วีรบุรุษตัวน้อย ชาวเกอรูโดไม่เคยก้มหัวให้ความกลัวหรอกนะ" },
    // Sidon
    { speaker: "Sidon", en: "Master Link! I have prepared a feast in your honor, and I will not accept no for an answer!", th: "ท่านลิงก์! ข้าเตรียมงานเลี้ยงเพื่อเชิดชูท่านไว้แล้ว และข้าจะไม่ยอมรับคำปฏิเสธเด็ดขาด!" },
    { speaker: "Sidon", en: "Is it not splendid? Look how the water sparkles! Truly, the world is full of wonders!", th: "งดงามเหลือเกินใช่ไหมเล่า! ดูสิว่าสายน้ำระยิบระยับเพียงใด! โลกนี้เต็มไปด้วยสิ่งมหัศจรรย์จริงๆ!" },
    { speaker: "Sidon", en: "Do not be modest, Link! Your deeds are worth a thousand songs!", th: "อย่าถ่อมตัวไปเลย ท่านลิงก์! วีรกรรมของท่านคู่ควรกับบทเพลงนับพัน!" },
    // Kass (verse: keep the rhyme)
    { speaker: "Kass", en: "The wind blows cold on the mountain's face,\nso rest your bones in this quiet place.", th: "ลมหนาวพัดโปรยบนยอดดอย\nพักกายสักน้อยอย่าเพิ่งไป" },
    { speaker: "Kass", en: "Sing a song, sing it loud,\nfor the heroes of the crowd.", th: "ขับร้องบทเพลงให้ก้องไกล\nเพื่อวีรชนผู้ยิ่งใหญ่" },
    { speaker: "Kass", en: "Oh, the road is long and the night is deep,\nyet the hero walks on, with promises to keep.", th: "ทางไกลแสนไกลและคืนแสนยาว\nวีรบุรุษก้าวเดินเคียงข้างดวงดาว" },
    // Beedle
    { speaker: "Beedle", en: "Hyah ha ha ha! Come on in, little guy! Today only, my prices are so low, I'm practically giving it away!", th: "ฮิยาฮาฮาฮา! เข้ามาเลยจ้ะเจ้าหนู! วันนี้วันเดียวเท่านั้น ราคาถูกจนเหมือนแจกฟรีเลยนะ!" },
    { speaker: "Beedle", en: "Hyah ha ha ha! You drive a hard bargain, little guy! Fine, fine, I'll throw in a free arrow!", th: "ฮิยาฮาฮาฮา! ต่อราคาเก่งจริงๆ เลยนะเจ้าหนู! ก็ได้ๆ แถมลูกธนูให้ฟรีหนึ่งดอก!" },
    { speaker: "Beedle", en: "Hyah ha ha ha! Business is booming, little guy! Take a look at my wares, you won't regret it!", th: "ฮิยาฮาฮาฮา! ช่วงนี้ขายดีสุดๆ เลยนะเจ้าหนู! เชิญดูของของฉันได้เลย รับรองไม่เสียใจแน่!" },
    // Hestu
    { speaker: "Hestu", en: "Yahaha! Shake, shake, shake! The more you shake, the happier I am!", th: "ยาฮาฮา! เขย่า เขย่า เขย่า! ยิ่งเขย่ามาก ฉันก็ยิ่งมีความสุข!" },
    { speaker: "Hestu", en: "Yahaha! You are so slow! I have been waiting here since breakfast!", th: "ยาฮาฮา! ช้าจังเลย! ฉันรออยู่ตรงนี้ตั้งแต่มื้อเช้าแล้วนะ!" },
    { speaker: "Hestu", en: "Yahaha! Found a seed, found a seed! Give it to me, and I will give you a bigger pouch!", th: "ยาฮาฮา! เจอเมล็ดแล้ว เจอเมล็ดแล้ว! เอามาให้ฉันสิ แล้วฉันจะให้กระเป๋าใบใหญ่ขึ้นเลย!" },
    // King Rhoam
    { speaker: "King Rhoam", en: "You have the strength, but strength alone will not save a kingdom. Wisdom must walk beside it.", th: "เจ้ามีพละกำลัง แต่กำลังเพียงลำพังไม่อาจช่วยราชอาณาจักรได้ ปัญญาต้องเดินเคียงข้างมันด้วย" },
    { speaker: "King Rhoam", en: "I once sat upon a throne. Now I am only a voice. Listen well, for I will not repeat myself.", th: "ครั้งหนึ่งข้าเคยประทับบนบัลลังก์ บัดนี้เหลือเพียงเสียง จงฟังให้ดี เพราะข้าจะไม่พูดซ้ำ" },
    { speaker: "King Rhoam", en: "A kingdom is built on trust. Do not squander the little that remains.", th: "ราชอาณาจักรสร้างขึ้นจากความไว้วางใจ อย่าได้สิ้นเปลืองสิ่งเล็กน้อยที่เหลืออยู่" },
    // Great Deku Tree
    { speaker: "Great Deku Tree", en: "Slowly, child. The forest has waited a thousand seasons, and it can wait a little longer.", th: "ช้าลงหน่อย เจ้าเด็กน้อย ป่าแห่งนี้รอมาพันฤดูกาลแล้ว รออีกสักนิดก็ไม่เป็นไร" },
    { speaker: "Great Deku Tree", en: "Even the smallest seed carries the whole forest within it.", th: "แม้เมล็ดที่เล็กที่สุด ก็ยังซ่อนผืนป่าทั้งผืนไว้ภายใน" },
    { speaker: "Great Deku Tree", en: "I have watched the stars turn for ten thousand years. You are a very small, very brave spark.", th: "ข้ามองดวงดาวหมุนวนมาหมื่นปี เจ้าเป็นประกายไฟดวงเล็กๆ ที่กล้าหาญยิ่งนัก" },
    // No speaker: tutorial text, shouts, numbers, a sentence continuing from a previous box
    { en: "Hold ZL to aim, then press ZR to throw. You have 3 bombs left.", th: "กด ZL ค้างเพื่อเล็ง แล้วกด ZR เพื่อขว้าง เหลือระเบิดอีก 3 ลูก" },
    { en: "Welcome to the Sheikah Tower. Press A to look at the map.", th: "ยินดีต้อนรับสู่หอคอยชีคาห์ กด A เพื่อดูแผนที่" },
    { en: "...and that is why the bridge was never finished.", th: "...และนั่นคือเหตุผลที่สะพานไม่เคยสร้างเสร็จ" },
    { en: "Hey! Over here!", th: "เฮ้! ทางนี้!" },
    { en: "That will be 30 Rupees. Thank you!", th: "ทั้งหมด 30 รูปี ขอบคุณจ้ะ!" },
  ],

  /**
   * Cached background for the Gemini dialogue prompt. The Thai renderings are our own consistent
   * transliterations (BOTW has no official Thai release): edit freely, the model follows them.
   */
  reference: {
    lore:
      "Hyrule was nearly destroyed a hundred years ago by Calamity Ganon, an ancient evil that awoke beneath Hyrule Castle. " +
      "The Sheikah built the Guardians and four Divine Beasts to stop it, and each Divine Beast was piloted by a Champion: " +
      "Mipha of the Zora, Daruk of the Gorons, Revali of the Rito and Urbosa of the Gerudo. Ganon seized the machines and the kingdom fell. " +
      "Princess Zelda, whose sealing power awoke too late, has held Ganon at bay inside Hyrule Castle ever since, while her appointed knight Link " +
      "slept and healed in the Shrine of Resurrection. " +
      "Link wakes with no memory of who he was. He is guided by a mysterious Old Man (the spirit of King Rhoam, Zelda's father), then by Impa, the elder of Kakariko Village, " +
      "and by her younger sister Purah, who runs the Hateno Ancient Tech Lab. Piece by piece he recovers his memories, frees the four Divine Beasts and confronts Calamity Ganon. " +
      "The land is divided into regions, each with its own people and customs: Hebra, Tabantha, Akkala, Eldin, Lanayru, Faron, Necluda, Gerudo and Central Hyrule. " +
      "Who is who: King Rhoam is Zelda's father. Impa and Purah are sisters, and Paya is Impa's granddaughter. Robbie runs the Akkala Ancient Tech Lab. " +
      "Prince Sidon is Mipha's younger brother, and King Dorephan is their father. Riju is the young chief of the Gerudo and Urbosa's successor. " +
      "Yunobo, a young Goron, is a descendant of Daruk. Teba is a Rito warrior and Tulin's father, and Kaneli is the elder of Rito Village. " +
      "Kass is a wandering Rito bard, Beedle a traveling merchant, and Kilton runs a monster-part shop called Fang and Bone. " +
      "Master Kohga leads the Yiga Clan, assassins who serve Ganon. Hestu is a large Korok who hands out inventory upgrades in return for Korok Seeds. " +
      "The Great Deku Tree watches over the Korok Forest. Zelda's journals and Link's recovered memories fill in the story of the Calamity a hundred years ago. " +
      "The mood is a quiet, wistful journey through a beautiful ruined world, lightened by warm and funny side characters. Link never speaks.",
    names: [
      // Places and regions
      { term: "Hyrule Field", thai: "ทุ่งไฮรูล" },
      { term: "Central Hyrule", thai: "ไฮรูลตอนกลาง" },
      { term: "Dueling Peaks", thai: "ยอดเขาดวล" },
      { term: "Lost Woods", thai: "ป่าที่สาบสูญ" },
      { term: "Korok Forest", thai: "ป่าโคร็อก" },
      { term: "Gerudo Desert", thai: "ทะเลทรายเกอรูโด" },
      { term: "Gerudo Highlands", thai: "ที่ราบสูงเกอรูโด" },
      { term: "Gerudo Canyon", thai: "หุบเขาเกอรูโด" },
      { term: "Hebra Mountains", thai: "เทือกเขาเฮบรา" },
      { term: "Tabantha Frontier", thai: "ชายแดนทาบันธา" },
      { term: "Akkala Citadel", thai: "ป้อมอักกาลา" },
      { term: "Lurelin Village", thai: "หมู่บ้านลูเรลิน" },
      { term: "Kara Kara Bazaar", thai: "ตลาดคาราคารา" },
      { term: "Tarrey Town", thai: "เมืองแทร์รี" },
      { term: "Mount Lanayru", thai: "ภูเขาลานายรู" },
      { term: "Eldin Mountains", thai: "เทือกเขาเอลดิน" },
      { term: "Lanayru", thai: "ลานายรู" },
      { term: "Faron", thai: "ฟารอน" },
      { term: "Necluda", thai: "เนคลูดา" },
      { term: "Akkala", thai: "อักกาลา" },
      { term: "Hebra", thai: "เฮบรา" },
      { term: "Tabantha", thai: "ทาบันธา" },
      { term: "Eldin", thai: "เอลดิน" },
      { term: "Eventide Island", thai: "เกาะอีฟเวนไทด์" },
      { term: "Spring of Wisdom", thai: "น้ำพุแห่งปัญญา" },
      { term: "Spring of Courage", thai: "น้ำพุแห่งความกล้าหาญ" },
      { term: "Spring of Power", thai: "น้ำพุแห่งพลัง" },
      { term: "Thyplo Ruins", thai: "ซากปรักหักพังไทโฟล" },
      { term: "Tanagar Canyon", thai: "หุบเขาทานาการ์" },
      { term: "Lake Floria", thai: "ทะเลสาบฟลอเรีย" },
      { term: "Lake Kolomo", thai: "ทะเลสาบโคโลโม" },
      { term: "Hickaly Woods", thai: "ป่าฮิคาลี" },
      { term: "Hyrule Ridge", thai: "สันเขาไฮรูล" },
      { term: "Great Hyrule Forest", thai: "ป่าใหญ่ไฮรูล" },
      { term: "Bridge of Eldin", thai: "สะพานเอลดิน" },
      { term: "Bridge of Hylia", thai: "สะพานไฮเลีย" },
      { term: "Great Fairy Fountain", thai: "น้ำพุนางฟ้าผู้ยิ่งใหญ่" },
      { term: "Hylia River", thai: "แม่น้ำไฮเลีย" },
      { term: "Zora River", thai: "แม่น้ำโซรา" },
      { term: "Akkala Ancient Tech Lab", thai: "ห้องทดลองเทคโนโลยีโบราณอักกาลา" },
      { term: "Hateno Ancient Tech Lab", thai: "ห้องทดลองเทคโนโลยีโบราณฮาเทโนะ" },
      { term: "Fang and Bone", thai: "ร้านเขี้ยวและกระดูก", note: "Kilton's monster-part shop" },
      // People
      { term: "Kilton", thai: "คิลตัน" },
      { term: "Riju", thai: "ริจู", note: "Gerudo chief" },
      { term: "Teba", thai: "เทบา", note: "Rito warrior" },
      { term: "Tulin", thai: "ทูลิน", note: "young Rito" },
      { term: "Kaneli", thai: "คาเนลี", note: "Rito elder" },
      { term: "King Dorephan", thai: "กษัตริย์โดเรฟาน", note: "Zora king" },
      { term: "Yunobo", thai: "ยูโนโบ", note: "young Goron" },
      { term: "Bludo", thai: "บลูโด", note: "Goron chief" },
      { term: "Master Kohga", thai: "มาสเตอร์โคกะ", note: "Yiga Clan leader" },
      { term: "Hudson", thai: "ฮัดสัน" },
      { term: "Rosa", thai: "โรซา" },
      { term: "Rhondson", thai: "รอนด์สัน" },
      { term: "Karson", thai: "คาร์สัน" },
      { term: "Bolson", thai: "โบลสัน" },
      { term: "Fyson", thai: "ไฟสัน" },
      { term: "Gaddison", thai: "แกดดิสัน" },
      { term: "Old Man", thai: "ชายชราปริศนา", note: "spirit of King Rhoam" },
      { term: "Rhoam Bosphoramus Hyrule", thai: "โรม บอสโฟราเมส ไฮรูล" },
      // Enemies and creatures
      { term: "Guardian Stalker", thai: "การ์เดียนสตอล์กเกอร์" },
      { term: "Guardian Scout", thai: "การ์เดียนสเกาต์" },
      { term: "Guardian Skywatcher", thai: "การ์เดียนสกายวอตเชอร์" },
      { term: "Decayed Guardian", thai: "การ์เดียนผุพัง" },
      { term: "Stalnox", thai: "สตอลน็อกซ์" },
      { term: "Stalkoblin", thai: "สตัลโคบลิน" },
      { term: "Molduga", thai: "มอลดูกา" },
      { term: "Keese", thai: "คีส" },
      { term: "Chuchu", thai: "ชูชู" },
      { term: "Wizzrobe", thai: "วิซโรบ" },
      { term: "Yiga Footsoldier", thai: "ทหารราบยีกะ" },
      { term: "Yiga Blademaster", thai: "จอมดาบยีกะ" },
      { term: "Windblight Ganon", thai: "กานอนแห่งสายลม" },
      { term: "Waterblight Ganon", thai: "กานอนแห่งสายน้ำ" },
      { term: "Fireblight Ganon", thai: "กานอนแห่งเปลวไฟ" },
      { term: "Thunderblight Ganon", thai: "กานอนแห่งสายฟ้า" },
      { term: "Dinraal", thai: "ดินราล", note: "fire dragon" },
      { term: "Naydra", thai: "เนย์ดรา", note: "ice dragon" },
      { term: "Farosh", thai: "ฟาโรช", note: "lightning dragon" },
      { term: "Sand Seal", thai: "แมวน้ำทราย" },
      { term: "Silver Bokoblin", thai: "โบโคบลินเงิน" },
      { term: "Silver Moblin", thai: "โมบลินเงิน" },
      { term: "Silver Lizalfos", thai: "ลิซาลฟอสเงิน" },
      { term: "Silver Lynel", thai: "ไลเนลเงิน" },
      { term: "Stone Talus", thai: "ทาลัสหิน" },
      { term: "Frost Talus", thai: "ทาลัสน้ำแข็ง" },
      { term: "Igneo Talus", thai: "ทาลัสลาวา" },
      { term: "Ice Keese", thai: "คีสน้ำแข็ง" },
      { term: "Fire Keese", thai: "คีสไฟ" },
      { term: "Electric Keese", thai: "คีสไฟฟ้า" },
      // Gear, items and food
      { term: "Paraglider", thai: "ร่มร่อน" },
      { term: "Epona", thai: "เอโปนา", note: "a horse" },
      { term: "Stable", thai: "คอกม้า" },
      { term: "Rune", thai: "รูน", note: "Sheikah Slate ability" },
      { term: "Camera", thai: "กล้อง", note: "Sheikah Slate camera" },
      { term: "Hestu's Gift", thai: "ของขวัญของเฮสตุ" },
      { term: "Sheikah Sensor", thai: "เซนเซอร์ชีคาห์" },
      { term: "Korok Mask", thai: "หน้ากากโคร็อก" },
      { term: "Ancient Arrow", thai: "ลูกธนูโบราณ" },
      { term: "Ancient Core", thai: "แกนโบราณ" },
      { term: "Ancient Screw", thai: "สกรูโบราณ" },
      { term: "Ancient Spring", thai: "สปริงโบราณ" },
      { term: "Ancient Gear", thai: "เฟืองโบราณ" },
      { term: "Ancient Shaft", thai: "เพลาโบราณ" },
      { term: "Cooking Pot", thai: "หม้อทำอาหาร" },
      { term: "Fire Arrow", thai: "ลูกธนูไฟ" },
      { term: "Ice Arrow", thai: "ลูกธนูน้ำแข็ง" },
      { term: "Shock Arrow", thai: "ลูกธนูฟ้าผ่า" },
      { term: "Bomb Arrow", thai: "ลูกธนูระเบิด" },
      { term: "Boomerang", thai: "บูมเมอแรง" },
      { term: "Traveler's Sword", thai: "ดาบนักเดินทาง" },
      { term: "Lightscale Trident", thai: "ตรีศูลเกล็ดแสง" },
      { term: "Hylian Hood", thai: "ฮู้ดไฮลิน" },
      { term: "Hylian Tunic", thai: "เสื้อคลุมไฮลิน" },
      { term: "Hylian Trousers", thai: "กางเกงไฮลิน" },
      { term: "Climbing Gear", thai: "ชุดไต่เขา" },
      { term: "Snowquill Set", thai: "ชุดสโนว์ควิล" },
      { term: "Flamebreaker Armor", thai: "ชุดเกราะกันไฟ" },
      { term: "Stealth Set", thai: "ชุดพรางตัว" },
      { term: "Rubber Armor", thai: "ชุดเกราะยาง" },
      { term: "Champion's Tunic", thai: "เสื้อคลุมแชมเปี้ยน" },
      { term: "Tunic of the Wild", thai: "เสื้อคลุมแห่งป่า" },
      { term: "Hearty Radish", thai: "หัวไชเท้าเสริมหัวใจ" },
      { term: "Hylian Shroom", thai: "เห็ดไฮลิน" },
      { term: "Hyrule Herb", thai: "สมุนไพรไฮรูล" },
      { term: "Hyrule Bass", thai: "ปลากะพงไฮรูล" },
      { term: "Hylian Rice", thai: "ข้าวไฮลิน" },
      { term: "Tabantha Wheat", thai: "ข้าวสาลีทาบันธา" },
      { term: "Rock Salt", thai: "เกลือหิน" },
      { term: "Goat Butter", thai: "เนยแพะ" },
      { term: "Cane Sugar", thai: "น้ำตาลอ้อย" },
      { term: "Raw Meat", thai: "เนื้อดิบ" },
      { term: "Raw Gourmet Meat", thai: "เนื้อชั้นเลิศดิบ" },
      { term: "Bokoblin Horn", thai: "เขาโบโคบลิน" },
      { term: "Lizalfos Tail", thai: "หางลิซาลฟอส" },
      { term: "Elixir", thai: "ยาโอสถ" },
      { term: "Fairy", thai: "นางฟ้า" },
      // Titles, events and concepts
      { term: "Blood Moon", thai: "จันทร์เลือด" },
      { term: "Great Calamity", thai: "มหาหายนะ" },
      { term: "Calamity", thai: "หายนะ" },
      { term: "Champion's Ballad", thai: "บัลลาดแห่งแชมเปี้ยน" },
      { term: "Trial of the Sword", thai: "บททดสอบแห่งดาบ" },
      { term: "Royal Family", thai: "ราชวงศ์ไฮรูล" },
      { term: "Royal Guard", thai: "ทหารองครักษ์หลวง" },
      { term: "Hylian Knight", thai: "อัศวินไฮลิน" },
      { term: "Sheikah Monk", thai: "นักบวชชีคาห์" },
      { term: "Princess", thai: "เจ้าหญิง" },
      { term: "Prince", thai: "เจ้าชาย" },
      { term: "King", thai: "กษัตริย์" },
      { term: "Elder", thai: "ผู้อาวุโส" },
      { term: "Chief", thai: "ผู้นำเผ่า" },
    ],
  },
};
