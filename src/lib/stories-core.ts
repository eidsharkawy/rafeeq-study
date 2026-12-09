/**
 * مكتبة قصص قصيرة — original, child-safe short stories in Arabic and
 * English, each with comprehension questions. All content is written for
 * Rafiq (no copied text), short enough for one sitting, and graded by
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
    teaser: "بذرة صغيرة تستنى المطر وتتعلم إن الصبر بيكبر",
    paragraphs: [
      "في حديقة صغيرة، نامت بذرة تحت التراب. كانت صغيرة جداً، وسمعت صوت الريح وهي بتعدي فوقها كل يوم.",
      "قالت البذرة لنفسها: «أنا صغيرة، بس جوايا شجرة كبيرة». وشربت نقطة مية من الندى، واستنت الشمس.",
      "بعد أيام، نزل المطر. شربت البذرة كتير، وحست بقوة جديدة. دفعت التراب براحة وطلعت ورقة خضرا صغيرة.",
      "كبرت الورقة وبقت نبتة، وبعد شهور بقت شجرة لها ظل وثمار. وكل اللي يعدي يقول: «مين زرع الشجرة الجميلة دي؟»",
      "ابتسمت الشجرة وقالت: «بدأت بذرة صبورة، وكل يوم خطوة صغيرة».",
    ],
    questions: [
      { prompt: "البذرة كانت نايمة فين؟", options: ["تحت التراب", "فوق الشجرة", "في المية"], correctIndex: 0 },
      { prompt: "إيه اللي ساعد البذرة تكبر؟", options: ["الريح بس", "المطر والشمس والصبر", "النوم الطويل"], correctIndex: 1 },
      { prompt: "إيه الدرس من القصة؟", options: ["الصغير ما يقدرش", "خطوة صغيرة كل يوم تكبرنا", "المطر وحش"], correctIndex: 1 },
    ],
    words: [
      { word: "بذرة", meaning: "بداية النبتة الصغيرة" },
      { word: "الندى", meaning: "نقط مية بتظهر الصبح بدري" },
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
      "على صخرة عالية جنب البحر، كانت منارة بيضا وحمرا. كل ليلة، الجد سالم يطلع السلم الطويل ويولع النور الكبير عشان السفن تعرف الطريق.",
      "في ليلة شتا، هبت عاصفة قوية، والجد تعب وما قدرش يطلع. قال لحفيده يوسف: «النور لازم يولع الليلة، في سفينة راجعة بالصيادين».",
      "خاف يوسف من صوت الريح، بس مسك الكشاف وطلع درجة درجة. كل ما الريح تزق الباب، يفتكر صوت جده: «خطوة واحدة في المرة».",
      "وصل يوسف للقمة، وولع النور. دار النور فوق الموج، وشاف من بعيد سفينة صغيرة بتقرب من الشط بأمان.",
      "نزل يوسف وهو بيضحك من الفرحة. حضنه جده وقال: «الليلة إنت حارس المنارة».",
    ],
    questions: [
      { prompt: "المنارة فايدتها إيه؟", options: ["تزيين الشط", "تدل السفن على الطريق", "تصيد السمك"], correctIndex: 1 },
      { prompt: "ليه يوسف طلع المنارة؟", options: ["عشان يلعب", "جده تعب والسفينة محتاجة النور", "عشان يشوف العاصفة"], correctIndex: 1 },
      { prompt: "يوسف غلب خوفه إزاي؟", options: ["جري بسرعة", "خطوة واحدة في المرة", "قفل عينيه"], correctIndex: 1 },
    ],
    words: [
      { word: "منارة", meaning: "برج عالي فيه نور يهدي السفن" },
      { word: "عاصفة", meaning: "ريح ومطر شديد" },
      { word: "الشط", meaning: "حافة البحر عند الأرض" },
    ],
  },
  {
    id: "ar-clock",
    lang: "ar",
    title: "الساعة اللي بتحب المواعيد",
    level: 2,
    minutes: 4,
    teaser: "ساعة حائط تعلم صاحبها إن الوقت كنز ما بيرجعش",
    paragraphs: [
      "في أوضة كريم، كانت ساعة حائط قديمة بتعمل «تك تك» طول اليوم. كريم كان دايماً يقول: «لسه بدري»، ويأجل الواجب لبعدين.",
      "في يوم، الساعة وقفت. سكتت الأوضة، وكريم حس إن اليوم بقى طويل وممل. لعب شوية، وبعدين زهق، وبعدين افتكر الواجب متأخر جداً.",
      "جري كريم يخلص الواجب بسرعة، وغلط في مسائل كتير. قال لنفسه: «لو بدأت بدري، كنت خلصت براحة ولعبت أكتر».",
      "صلح بابا الساعة، ورجعت تعمل «تك تك». من يومها، كريم بقى يقسم وقته: واجب الأول، وبعدين لعب، وبعدين قراءة قبل النوم.",
      "وكل ما يسمع «تك تك» يبتسم ويقول: «الوقت صاحبي، مش عدوي».",
    ],
    questions: [
      { prompt: "كريم كان بيأجل إيه؟", options: ["اللعب", "الواجب", "النوم"], correctIndex: 1 },
      { prompt: "إيه اللي حصل لما الساعة وقفت؟", options: ["اليوم بقى أسرع", "خلص الواجب متأخر وغلط", "نام بدري"], correctIndex: 1 },
      { prompt: "كريم اتعلم إيه؟", options: ["يقسم وقته ويبدأ بدري", "يخبي الساعة", "يلعب طول اليوم"], correctIndex: 0 },
    ],
    words: [
      { word: "يأجل", meaning: "يخلي الحاجة لبعدين" },
      { word: "زهق", meaning: "حس بالملل" },
      { word: "يقسم", meaning: "يوزع على أجزاء" },
    ],
  },
  {
    id: "ar-bee",
    lang: "ar",
    title: "نحلة ووردة وحيدة",
    level: 1,
    minutes: 3,
    teaser: "نحلة نشيطة تكتشف إن الشغل مع بعض أحلى",
    paragraphs: [
      "طارت نحلة صغيرة اسمها نونو من وردة لوردة، تجمع الرحيق وتغني. شافت وردة وحيدة بعيدة عن باقي الورد.",
      "قالت الوردة: «محدش بييجي عندي عشان أنا بعيدة». قالت نونو: «أنا جيت، وهنخلي مكانك أحلى مكان».",
      "زارت نونو الوردة كل يوم، ونقلت حبوب اللقاح لورد تاني. بعد أسابيع، طلع حوالين الوردة ورد صغير كتير.",
      "بقى المكان حديقة ملونة، والنحل كله بقى ييجي يزور. ضحكت الوردة وقالت: «كنت وحيدة، وبقيت بداية حديقة».",
    ],
    questions: [
      { prompt: "الوردة كانت حزينة ليه؟", options: ["عطشانة", "وحيدة وبعيدة", "الريح وقعتها"], correctIndex: 1 },
      { prompt: "نونو عملت إيه؟", options: ["زارتها كل يوم ونقلت اللقاح", "قطفت الوردة", "نامت جنبها"], correctIndex: 0 },
      { prompt: "النتيجة كانت إيه؟", options: ["الوردة دبلت", "بقى في حديقة ملونة", "النحل مشي"], correctIndex: 1 },
    ],
    words: [
      { word: "الرحيق", meaning: "عصير حلو جوه الوردة" },
      { word: "حبوب اللقاح", meaning: "بودرة صفرا تساعد الورد يكبر" },
    ],
  },
  {
    id: "ar-map",
    lang: "ar",
    title: "خريطة الجد",
    level: 3,
    minutes: 5,
    teaser: "خريطة قديمة تقود أخوين لكنز مش دهب ولا فضة",
    paragraphs: [
      "لقى حازم وحذيفة في صندوق جدتهم خريطة مرسومة بالحبر على ورقة صفرا. كان مكتوب عليها: «الكنز عند الشجرة اللي عمرها مية سنة».",
      "مشي الأخوين في الحقول، وعدوا على ترعة صغيرة وجسر خشب. في الطريق، ساعدوا فلاحاً عجوزاً في حمل سلة، فدلهم على طريق مختصر.",
      "وصلوا لشجرة ضخمة، وحفروا تحتها بحرص. لقوا صندوق خشب فيه كتب قديمة وصور للعيلة ورسالة من الجد.",
      "كانت الرسالة بتقول: «الكنز الحقيقي هو العلم والذكريات الحلوة. اقرأوا، واسألوا، وخلوا بالكم من بعض».",
      "رجع الأخوين البيت وهم شايلين الكتب. من يومها، كل جمعة يقروا قصة من كتب الجد، ويحكوا لجدتهم اللي اتعلموه.",
    ],
    questions: [
      { prompt: "الخريطة كانت فين؟", options: ["في صندوق الجدة", "تحت الشجرة", "في المدرسة"], correctIndex: 0 },
      { prompt: "الفلاح ساعدهم ليه؟", options: ["عشان هم ساعدوه الأول", "عشان يعرفهم", "عشان الخريطة"], correctIndex: 0 },
      { prompt: "الكنز الحقيقي كان إيه حسب الرسالة؟", options: ["دهب وفضة", "العلم والذكريات", "لعبة جديدة"], correctIndex: 1 },
    ],
    words: [
      { word: "ترعة", meaning: "مجرى مية صغير في الحقول" },
      { word: "مختصر", meaning: "طريق أقصر" },
      { word: "بحرص", meaning: "بانتباه وهدوء" },
    ],
  },
  {
    id: "ar-robot",
    lang: "ar",
    title: "روبوت بيحب يساعد",
    level: 3,
    minutes: 5,
    teaser: "روبوت صغير يتعلم إن المساعدة الحقيقية تبدأ بالسمع",
    paragraphs: [
      "صنع المهندس سامي روبوتاً صغيراً اسمه «ساعد». كان ساعد سريعاً جداً: يرتب الكتب، ويكنس الأرض، ويعمل الشاي في دقيقة.",
      "بس في يوم، جت بنت صغيرة تبكي عشان لعبتها ضاعت. جري ساعد يدور في كل مكان بسرعة، وقلب الأوضة رأساً على عقب، وما لقاش حاجة.",
      "قعد المهندس جنب البنت وسألها بهدوء: «آخر مرة شفتيها فين؟» قالت: «عند الشباك». وفعلاً، كانت اللعبة ورا الستارة.",
      "قال المهندس لساعد: «قبل ما تجري، اسمع واسأل. السرعة من غير فهم بتتعبنا».",
      "من يومها، بقى ساعد يسأل الأول: «تحب أساعدك إزاي؟» وبقى أحب روبوت في الحي كله.",
    ],
    questions: [
      { prompt: "ساعد كان شاطر في إيه؟", options: ["السرعة في الشغل", "الغنا", "الطبخ بس"], correctIndex: 0 },
      { prompt: "ليه ما لقاش اللعبة بسرعة؟", options: ["كان نايم", "ما سألش البنت الأول", "اللعبة مش موجودة"], correctIndex: 1 },
      { prompt: "الدرس اللي اتعلمه ساعد؟", options: ["يجري أسرع", "يسمع ويسأل قبل ما يتصرف", "ما يساعدش حد"], correctIndex: 1 },
    ],
    words: [
      { word: "رأساً على عقب", meaning: "قلب كل حاجة وبهدل المكان" },
      { word: "الستارة", meaning: "قماش بيغطي الشباك" },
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
