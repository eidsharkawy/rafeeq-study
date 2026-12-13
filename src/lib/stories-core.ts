/**
 * مكتبة قصص قصيرة — original, child-safe short stories in Arabic and
 * English, each with comprehension questions. All content is written for
 * Rafiq (no copied text), Arabic stories in simple Fusha (matching the
 * Phonon voice), short enough for one sitting, and graded by
 * reading level so Hazem and Hudhaifa each find something at their level.
 */

export interface StoryQuestion {
  prompt: string;
  options: string[];
  correctIndex: number;
}

export interface Story {
  id: string;
  lang: "ar" | "en";
  title: string;
  level: 1 | 2 | 3;
  minutes: number;
  /** One-line teaser shown on the library card. */
  teaser: string;
  paragraphs: string[];
  questions: StoryQuestion[];
  /** Words to notice, shown after reading. */
  words: Array<{ word: string; meaning: string }>;
}

export const STORIES: Story[] = [
  {
    id: "ar-seed",
    lang: "ar",
    title: "البذرة الصبورة",
    level: 1,
    minutes: 3,
    teaser: "بذرة صغيرة تنتظر المطر وتتعلم أن الصبر يجعلنا نكبر",
    paragraphs: [
      "في حديقة صغيرة، نامت بذرة تحت التراب. كانت صغيرة جدًا، وسمعت صوت الريح وهي تمر فوقها كل يوم.",
      "قالت البذرة لنفسها: «أنا صغيرة، لكن في داخلي شجرة كبيرة». وشربت قطرة ماء من الندى، وانتظرت الشمس.",
      "بعد أيام، نزل المطر. شربت البذرة كثيرًا، وشعرت بقوة جديدة. دفعت التراب بهدوء وخرجت ورقة خضراء صغيرة.",
      "كبرت الورقة وصارت نبتة، وبعد شهور صارت شجرة لها ظل وثمار. وكل من يمر يقول: «من زرع هذه الشجرة الجميلة؟»",
      "ابتسمت الشجرة وقالت: «بدأت بذرة صبورة، وكل يوم خطوة صغيرة».",
    ],
    questions: [
      { prompt: "أين كانت البذرة نائمة؟", options: ["تحت التراب", "فوق الشجرة", "في الماء"], correctIndex: 0 },
      { prompt: "ما الذي ساعد البذرة على النمو؟", options: ["الريح فقط", "المطر والشمس والصبر", "النوم الطويل"], correctIndex: 1 },
      { prompt: "ما الدرس من القصة؟", options: ["الصغير لا يستطيع", "خطوة صغيرة كل يوم تجعلنا نكبر", "المطر سيئ"], correctIndex: 1 },
    ],
    words: [
      { word: "بذرة", meaning: "بداية النبتة الصغيرة" },
      { word: "الندى", meaning: "قطرات ماء تظهر في الصباح الباكر" },
      { word: "ظل", meaning: "مكان بعيد عن الشمس تحت الشجرة" },
    ],
  },
  {
    id: "ar-lighthouse",
    lang: "ar",
    title: "حارس المنارة",
    level: 2,
    minutes: 4,
    teaser: "ولد صغير يساعد جده في إضاءة المنارة ليلة العاصفة",
    paragraphs: [
      "على صخرة عالية بجانب البحر، كانت هناك منارة بيضاء وحمراء. كل ليلة، يصعد الجد سالم السلم الطويل ويشعل النور الكبير حتى تعرف السفن الطريق.",
      "في ليلة شتاء، هبّت عاصفة قوية، وتعب الجد ولم يستطع الصعود. قال لحفيده يوسف: «يجب أن يشتعل النور الليلة، فهناك سفينة عائدة بالصيادين».",
      "خاف يوسف من صوت الريح، لكنه أمسك المصباح وصعد درجة درجة. وكلما دفعت الريح الباب، تذكّر صوت جده: «خطوة واحدة في كل مرة».",
      "وصل يوسف إلى القمة، وأشعل النور. دار النور فوق الموج، ورأى من بعيد سفينة صغيرة تقترب من الشاطئ بأمان.",
      "نزل يوسف وهو يضحك من الفرح. احتضنه جده وقال: «الليلة أنت حارس المنارة».",
    ],
    questions: [
      { prompt: "ما فائدة المنارة؟", options: ["تزيين الشاطئ", "تدل السفن على الطريق", "تصيد السمك"], correctIndex: 1 },
      { prompt: "لماذا صعد يوسف المنارة؟", options: ["ليعب", "تعب جده والسفينة تحتاج إلى النور", "ليشاهد العاصفة"], correctIndex: 1 },
      { prompt: "كيف غلب يوسف خوفه؟", options: ["جرى بسرعة", "خطوة واحدة في كل مرة", "أغلق عينيه"], correctIndex: 1 },
    ],
    words: [
      { word: "منارة", meaning: "برج عالٍ فيه نور يهدي السفن" },
      { word: "عاصفة", meaning: "ريح ومطر شديدان" },
      { word: "الشاطئ", meaning: "حافة البحر عند الأرض" },
    ],
  },
  {
    id: "ar-clock",
    lang: "ar",
    title: "الساعة التي تحب المواعيد",
    level: 2,
    minutes: 4,
    teaser: "ساعة حائط تعلم صاحبها أن الوقت كنز لا يعود",
    paragraphs: [
      "في غرفة كريم، كانت هناك ساعة حائط قديمة تصدر صوت «تك تك» طوال اليوم. وكان كريم يقول دائمًا: «ما زال الوقت مبكرًا»، ويؤجل الواجب إلى وقت لاحق.",
      "في يوم من الأيام، توقفت الساعة. سكتت الغرفة، وشعر كريم أن اليوم صار طويلًا ومملًا. لعب قليلًا، ثم شعر بالملل، ثم تذكّر الواجب متأخرًا جدًا.",
      "جرى كريم لينهي الواجب بسرعة، فأخطأ في مسائل كثيرة. قال لنفسه: «لو بدأت مبكرًا، لانتهيت بهدوء ولعبت أكثر».",
      "أصلح الأب الساعة، وعادت تصدر صوت «تك تك». ومنذ ذلك اليوم، صار كريم يقسم وقته: الواجب أولًا، ثم اللعب، ثم القراءة قبل النوم.",
      "وكلما سمع صوت «تك تك» ابتسم وقال: «الوقت صديقي، وليس عدوي».",
    ],
    questions: [
      { prompt: "ما الذي كان كريم يؤجله؟", options: ["اللعب", "الواجب", "النوم"], correctIndex: 1 },
      { prompt: "ماذا حدث عندما توقفت الساعة؟", options: ["صار اليوم أسرع", "أنهى الواجب متأخرًا وأخطأ", "نام مبكرًا"], correctIndex: 1 },
      { prompt: "ماذا تعلم كريم؟", options: ["أن يقسم وقته ويبدأ مبكرًا", "أن يخفي الساعة", "أن يلعب طوال اليوم"], correctIndex: 0 },
    ],
    words: [
      { word: "يؤجل", meaning: "يترك الشيء إلى وقت لاحق" },
      { word: "الملل", meaning: "الشعور بالضيق من عدم فعل شيء" },
      { word: "يقسم", meaning: "يوزع على أجزاء" },
    ],
  },
  {
    id: "ar-bee",
    lang: "ar",
    title: "نحلة ووردة وحيدة",
    level: 1,
    minutes: 3,
    teaser: "نحلة نشيطة تكتشف أن العمل معًا أجمل",
    paragraphs: [
      "طارت نحلة صغيرة اسمها نونو من وردة إلى وردة، تجمع الرحيق وتغني. رأت وردة وحيدة بعيدة عن بقية الورود.",
      "قالت الوردة: «لا أحد يأتي عندي لأنني بعيدة». قالت نونو: «أنا جئت، وسنجعل مكانك أجمل مكان».",
      "زارت نونو الوردة كل يوم، ونقلت حبوب اللقاح إلى ورود أخرى. وبعد أسابيع، ظهر حول الوردة ورد صغير كثير.",
      "صار المكان حديقة ملونة، وصار النحل كله يأتي للزيارة. ضحكت الوردة وقالت: «كنت وحيدة، وأصبحت بداية حديقة».",
    ],
    questions: [
      { prompt: "لماذا كانت الوردة حزينة؟", options: ["عطشى", "وحيدة وبعيدة", "أسقطتها الريح"], correctIndex: 1 },
      { prompt: "ماذا فعلت نونو؟", options: ["زارتها كل يوم ونقلت اللقاح", "قطفت الوردة", "نامت بجانبها"], correctIndex: 0 },
      { prompt: "ما النتيجة؟", options: ["ذبلت الوردة", "صارت هناك حديقة ملونة", "رحل النحل"], correctIndex: 1 },
    ],
    words: [
      { word: "الرحيق", meaning: "عصير حلو داخل الوردة" },
      { word: "حبوب اللقاح", meaning: "مسحوق أصفر يساعد الورود على النمو" },
    ],
  },
  {
    id: "ar-map",
    lang: "ar",
    title: "خريطة الجد",
    level: 3,
    minutes: 5,
    teaser: "خريطة قديمة تقود أخوين إلى كنز ليس ذهبًا ولا فضة",
    paragraphs: [
      "وجد حازم وحذيفة في صندوق جدتهما خريطة مرسومة بالحبر على ورقة صفراء. كان مكتوبًا عليها: «الكنز عند الشجرة التي عمرها مئة سنة».",
      "مشى الأخوان في الحقول، ومرّا بقناة صغيرة وجسر خشبي. وفي الطريق، ساعدا فلاحًا عجوزًا في حمل سلة، فدلّهما على طريق مختصر.",
      "وصلا إلى شجرة ضخمة، وحفرا تحتها بحرص. وجدا صندوقًا خشبيًا فيه كتب قديمة وصور للعائلة ورسالة من الجد.",
      "كانت الرسالة تقول: «الكنز الحقيقي هو العلم والذكريات الجميلة. اقرؤوا، واسألوا، وانتبهوا لبعضكم بعضًا».",
      "عاد الأخوان إلى البيت وهما يحملان الكتب. ومنذ ذلك اليوم، يقرآن كل جمعة قصة من كتب الجد، ويحكيان لجدتهما ما تعلماه.",
    ],
    questions: [
      { prompt: "أين كانت الخريطة؟", options: ["في صندوق الجدة", "تحت الشجرة", "في المدرسة"], correctIndex: 0 },
      { prompt: "لماذا ساعدهما الفلاح؟", options: ["لأنهما ساعداه أولًا", "لأنه يعرفهما", "بسبب الخريطة"], correctIndex: 0 },
      { prompt: "ما الكنز الحقيقي حسب الرسالة؟", options: ["ذهب وفضة", "العلم والذكريات", "لعبة جديدة"], correctIndex: 1 },
    ],
    words: [
      { word: "قناة", meaning: "مجرى ماء صغير في الحقول" },
      { word: "مختصر", meaning: "طريق أقصر" },
      { word: "بحرص", meaning: "بانتباه وهدوء" },
    ],
  },
  {
    id: "ar-robot",
    lang: "ar",
    title: "روبوت يحب المساعدة",
    level: 3,
    minutes: 5,
    teaser: "روبوت صغير يتعلم أن المساعدة الحقيقية تبدأ بالاستماع",
    paragraphs: [
      "صنع المهندس سامي روبوتًا صغيرًا اسمه «ساعد». كان ساعد سريعًا جدًا: يرتب الكتب، ويكنس الأرض، ويصنع الشاي في دقيقة.",
      "لكن في يوم من الأيام، جاءت بنت صغيرة تبكي لأن لعبتها ضاعت. جرى ساعد يبحث في كل مكان بسرعة، وقلب الغرفة رأسًا على عقب، ولم يجد شيئًا.",
      "جلس المهندس بجانب البنت وسألها بهدوء: «أين رأيتها آخر مرة؟» قالت: «عند النافذة». وفعلًا، كانت اللعبة خلف الستارة.",
      "قال المهندس لساعد: «قبل أن تجري، استمع واسأل. السرعة من دون فهم تتعبنا».",
      "ومنذ ذلك اليوم، صار ساعد يسأل أولًا: «كيف تحب أن أساعدك؟» وصار أحب روبوت في الحي كله.",
    ],
    questions: [
      { prompt: "في ماذا كان ساعد ماهرًا؟", options: ["السرعة في العمل", "الغناء", "الطبخ فقط"], correctIndex: 0 },
      { prompt: "لماذا لم يجد اللعبة بسرعة؟", options: ["كان نائمًا", "لم يسأل البنت أولًا", "اللعبة غير موجودة"], correctIndex: 1 },
      { prompt: "ما الدرس الذي تعلمه ساعد؟", options: ["أن يجري أسرع", "أن يستمع ويسأل قبل أن يتصرف", "ألا يساعد أحدًا"], correctIndex: 1 },
    ],
    words: [
      { word: "رأسًا على عقب", meaning: "قلب كل شيء وجعل المكان غير مرتب" },
      { word: "الستارة", meaning: "قماش يغطي النافذة" },
    ],
  },
  {
    id: "en-kite",
    lang: "en",
    title: "The Red Kite",
    level: 1,
    minutes: 3,
    teaser: "A boy, a red kite, and a windy day at the park",
    paragraphs: [
      "Omar had a red kite. It was a gift from his father. On Friday, Omar went to the park with his sister.",
      "The wind was strong. Omar ran and the kite went up, up, up into the blue sky. It danced like a bird.",
      "Suddenly, the string broke! The kite flew over the trees. Omar ran after it, but it was too fast.",
      "Then he saw it. The kite was in a small tree near the lake. His sister helped him pull it down slowly.",
      "Omar smiled. \"Next time, I will hold the string with two hands,\" he said.",
    ],
    questions: [
      { prompt: "What color was the kite?", options: ["Blue", "Red", "Green"], correctIndex: 1 },
      { prompt: "Where did the kite land?", options: ["In the lake", "In a small tree", "On a house"], correctIndex: 1 },
      { prompt: "Who helped Omar?", options: ["His father", "His sister", "A teacher"], correctIndex: 1 },
    ],
    words: [
      { word: "kite", meaning: "طيارة ورق" },
      { word: "string", meaning: "خيط" },
      { word: "suddenly", meaning: "فجأة" },
    ],
  },
  {
    id: "en-cat",
    lang: "en",
    title: "Milo the Brave Cat",
    level: 1,
    minutes: 3,
    teaser: "A small cat who is afraid of water saves the day",
    paragraphs: [
      "Milo was a small cat. He was afraid of water. He never went near the river.",
      "One day, Milo heard a baby bird. The bird was in the water and could not swim.",
      "Milo looked at the water. His heart was fast. But the bird needed help.",
      "He stepped on a big stone, then another stone. He pulled the bird out with his paw.",
      "The mother bird sang a happy song. Milo was wet, but he was proud. Brave means helping even when you are afraid.",
    ],
    questions: [
      { prompt: "What was Milo afraid of?", options: ["Dogs", "Water", "Birds"], correctIndex: 1 },
      { prompt: "Who needed help?", options: ["A baby bird", "A fish", "A dog"], correctIndex: 0 },
      { prompt: "How did Milo cross?", options: ["He swam", "He stepped on stones", "He flew"], correctIndex: 1 },
    ],
    words: [
      { word: "brave", meaning: "شجاع" },
      { word: "paw", meaning: "كف الحيوان" },
      { word: "proud", meaning: "فخور" },
    ],
  },
  {
    id: "en-library",
    lang: "en",
    title: "The Library Card",
    level: 2,
    minutes: 4,
    teaser: "Sara loses her library card and finds something better",
    paragraphs: [
      "Sara loved the library. Every week she borrowed two books: one story and one about animals.",
      "One morning, she could not find her library card. She looked in her bag, under her bed, and in her coat.",
      "At the library, she told Mrs. Nour, \"I lost my card. I am sorry.\" Mrs. Nour smiled and said, \"Thank you for telling me. Honest readers are the best readers.\"",
      "Mrs. Nour made Sara a new card. Then she showed her a secret shelf with books about space.",
      "Sara read about the moon all afternoon. Losing the card was bad, but telling the truth opened a new door.",
    ],
    questions: [
      { prompt: "What did Sara lose?", options: ["A book", "Her library card", "Her bag"], correctIndex: 1 },
      { prompt: "What did Sara do at the library?", options: ["She hid", "She told the truth", "She cried"], correctIndex: 1 },
      { prompt: "What was on the secret shelf?", options: ["Books about space", "Toys", "Maps"], correctIndex: 0 },
    ],
    words: [
      { word: "borrow", meaning: "يستعير" },
      { word: "honest", meaning: "صادق / أمين" },
      { word: "shelf", meaning: "رف" },
    ],
  },
  {
    id: "en-garden",
    lang: "en",
    title: "Grandma's Garden",
    level: 2,
    minutes: 4,
    teaser: "Two brothers grow tomatoes and learn to wait",
    paragraphs: [
      "Every summer, Adam and his brother visited Grandma. Her garden had tomatoes, mint, and tall sunflowers.",
      "\"This year, you will grow your own tomatoes,\" Grandma said. She gave them small seeds and two pots.",
      "They watered the seeds every morning. For many days, nothing happened. \"Maybe the seeds are sleeping,\" Adam said.",
      "Then, one morning, tiny green leaves appeared! The brothers cheered. They kept watering and pulled out the weeds.",
      "In August, they picked red tomatoes and made a salad with Grandma. It was the best salad ever, because they grew it with patience.",
    ],
    questions: [
      { prompt: "What did the brothers grow?", options: ["Sunflowers", "Tomatoes", "Mint"], correctIndex: 1 },
      { prompt: "What did they do every morning?", options: ["Watered the seeds", "Picked tomatoes", "Slept late"], correctIndex: 0 },
      { prompt: "Why was the salad special?", options: ["It was big", "They grew it with patience", "Grandma bought it"], correctIndex: 1 },
    ],
    words: [
      { word: "seeds", meaning: "بذور" },
      { word: "weeds", meaning: "حشائش ضارة" },
      { word: "patience", meaning: "صبر" },
    ],
  },
  {
    id: "en-lighthouse",
    lang: "en",
    title: "The Night Train",
    level: 3,
    minutes: 5,
    teaser: "A night train ride teaches Layla to notice small things",
    paragraphs: [
      "Layla was taking the night train to visit her cousins. She had a window seat, a notebook, and a sandwich her mother made.",
      "At first, she thought the trip would be boring. The land outside was dark, and everyone was quiet.",
      "Then she started to notice small lights: a farmhouse, a station clock, stars between the clouds. She wrote each one in her notebook like a treasure list.",
      "An old man across from her smiled. \"You are collecting the night,\" he said. \"Most people sleep and miss it.\"",
      "When the train arrived in the morning, Layla had three pages of small wonders. The trip was not boring at all — she just had to look.",
    ],
    questions: [
      { prompt: "Where was Layla going?", options: ["To school", "To visit her cousins", "To the sea"], correctIndex: 1 },
      { prompt: "What did she write in her notebook?", options: ["Homework", "Small lights she noticed", "Songs"], correctIndex: 1 },
      { prompt: "What did the old man say?", options: ["\"Go to sleep\"", "\"You are collecting the night\"", "\"Trains are slow\""], correctIndex: 1 },
    ],
    words: [
      { word: "boring", meaning: "ممل" },
      { word: "notice", meaning: "يلاحظ" },
      { word: "wonders", meaning: "عجائب / حاجات مدهشة" },
    ],
  },
  {
    id: "en-team",
    lang: "en",
    title: "The Last-Minute Team",
    level: 3,
    minutes: 5,
    teaser: "A football team learns that passing beats showing off",
    paragraphs: [
      "Karim was the fastest player on his team. He loved to dribble past everyone and shoot alone. Sometimes he scored, but often he lost the ball.",
      "In the school final, his team was losing 1-0. There were only five minutes left. Karim got the ball and ran, as always.",
      "This time, he saw his friend Youssef free near the goal. Karim remembered his coach: \"A pass can be faster than any player.\"",
      "He passed. Youssef scored! Then, in the last minute, Youssef passed back to Karim, and Karim scored the winning goal.",
      "The team lifted the cup together. Karim grinned. \"We won because we played as a team — not because I ran alone.\"",
    ],
    questions: [
      { prompt: "What was Karim's problem?", options: ["He was slow", "He played alone too much", "He hated football"], correctIndex: 1 },
      { prompt: "What did the coach say?", options: ["\"Run faster\"", "\"A pass can be faster than any player\"", "\"Shoot from far\""], correctIndex: 1 },
      { prompt: "How did the team win?", options: ["By passing to each other", "By luck only", "Karim scored all goals alone"], correctIndex: 0 },
    ],
    words: [
      { word: "dribble", meaning: "يراوغ بالكرة" },
      { word: "pass", meaning: "يمرر الكرة" },
      { word: "winning", meaning: "الفائز / الحاسم" },
    ],
  },
];

export function getStory(id: string): Story | null {
  return STORIES.find((s) => s.id === id) || null;
}

export function scoreStoryAnswers(story: Story, answers: number[]): { correct: number; total: number } {
  let correct = 0;
  story.questions.forEach((q, i) => {
    if (answers[i] === q.correctIndex) correct += 1;
  });
  return { correct, total: story.questions.length };
}
