// groceryDataset.js
// Source: NRIOL "Indian Grocery Translations" tables
//   https://www.nriol.com/resources/grocery/kannada.asp
//   https://www.nriol.com/resources/grocery/hindi.asp
// Rows are joined on the English name. "" = the source had no usable value.
// I left out rows where the source translation is clearly wrong
// (e.g. Hindi "Papaya", Kannada "Guava"/"Sesame", Hindi "Red Gram").
//
// Row: [english, unit, kannada_latin, kannada, hindi_latin, hindi, extra_english_names?]

export const GROCERY = [
  // ---- cereals, pulses, seeds ----
  [
    "Bengal Gram",
    "kg",
    "Kadale Bhele",
    "ಕಡಲೇ ಬೇಳೆ",
    "Channa dhal",
    "चना दाल",
    ["chana dal"],
  ],
  ["Green Gram", "kg", "Hesuru Kalu", "ಹೆಸರು ಕಾಳು", "", "", ["moong"]],
  ["Red Gram", "kg", "Togari Bhele", "ತೊಗರಿ ಬೇಳೆ", "", "", ["toor dal"]],
  [
    "Black Gram",
    "kg",
    "Uddhina Bhele",
    "ಉದ್ದಿನ ಬೇಳೆ",
    "Urada ki dala",
    "उरद की दाल",
    ["urad dal"],
  ],
  ["Poppy seeds", "kg", "Gasagase", "ಗಸಗಸೆ", "Khus-Khus", "खसखस"],
  ["Coriander seeds", "kg", "Kothambari beeja", "ಕೋತಂಬರಿ ಬೀಜ", "Dhana", "धन"],
  ["Mustard seeds", "kg", "Sasive", "ಸಾಸಿವೆ", "Rai", "राय"],
  ["Cumin seeds", "kg", "Jirige", "ಜೀರಿಗೆ", "Jeera", "जीरा"],
  ["Turmeric", "kg", "Arisina", "ಅರಿಶಿನ", "Haldee", "हल्दी"],
  ["Fenugreek Seeds", "kg", "Mentya", "ಮೆಂತ್ಯ", "Methee beej", "मेथी के बीज"],
  ["Sago", "kg", "Sabbakki", "ಸಬ್ಬಕ್ಕಿ", "Saaboodaana", "साबूदाना"],
  ["Rice Flakes", "kg", "Avalakki", "ಅವಲಕ್ಕಿ", "", "", ["flattened rice"]],
  ["Millet", "kg", "Jola", "ಜೋಳ", "Baajara", "बाजरा"],
  ["Maize", "kg", "Mekke Jola", "", "Makka", "मक्का"],
  ["Salt", "kg", "Uppu", "ಉಪ್ಪು", "Namak", "नमक"],
  ["Kidney beans", "kg", "Capparadavare", "ಚಪ್ಪರದವರೇ", "Rajma", "राजमा"],
  ["Barley", "kg", "", "", "Jau", "जौ"],
  ["Horse Gram", "kg", "Huralikaalu", "ಹುರಳಿ ಕಾಳು", "", ""],
  ["Ajowan", "kg", "Om beejagalu", "ಓಂ ಬೀಜಗಳು", "", ""],
  ["Peanut", "kg", "Kadalekayi", "ಕಡಲೆಕಾಯಿ", "", "", ["groundnut"]],
  ["Black-eyed beans", "kg", "Alasande kalu", "ಅಲಸಂದೆ ಕಾಳು", "", ""],
  ["Rice", "kg", "Akki", "ಅಕ್ಕಿ", "Cavala", "चावल"],
  ["Semolina", "kg", "Rave", "ರವೇ", "Sojee", "सूजी", ["rava", "sooji"]],
  ["Vermicelli", "kg", "Shaavige", "ಶಾವಿಗೆ", "Sevee", "सेवई"],
  ["Jaggery", "kg", "Bella", "ಬೆಲ್ಲಾ", "Gud", "गुड़"],
  ["Honey", "kg", "Jenu", "ಜೇನು", "Sahada", "शहद"],

  // ---- flours ----
  ["Gram Flour", "kg", "Kadale Hittu", "ಕಡಲೆ ಹಿಟ್ಟು", "Besan", "बेसन"],
  [
    "Wheat Flour",
    "kg",
    "Godhi Hittu",
    "ಗೋಧಿ ಹಿಟ್ಟು",
    "Gehum ka ata",
    "गेहूँ का आटा",
    ["atta"],
  ],
  [
    "Rice Flour",
    "kg",
    "Akki Hittu",
    "ಅಕ್ಕಿ ಹಿಟ್ಟು",
    "Chaaval ka aata",
    "चावल का आटा",
  ],
  [
    "Finger Millet flour",
    "kg",
    "Ragi Hittu",
    "ರಾಗಿ ಹಿಟ್ಟು",
    "",
    "",
    ["ragi flour"],
  ],
  ["Jowar Flour", "kg", "Jola Hittu", "ಜೋಳ ಹಿಟ್ಟು", "", ""],
  ["Corn Flour", "kg", "", "", "Nakke ka aata", "मक्के का आटा"],
  ["Moong Flour", "kg", "Hesaru hittu", "ಹೆಸರು ಹಿಟ್ಟು", "", ""],

  // ---- vegetables ----
  [
    "Brinjal",
    "kg",
    "Badhanekayi",
    "ಬದನೆಕಾಯಿ",
    "Baingan",
    "बैंगन",
    ["eggplant"],
  ],
  ["Ridge Gourd", "kg", "Herekayi", "ಹೀರೆಕಾಯಿ", "", ""],
  ["Snake Gourd", "kg", "Padavala Kayyi", "ಪಡವಲಕಾಯಿ", "", ""],
  ["Cabbage", "kg", "Elekosu", "ಎಲೆಕೊಸು", "Kobi", "कोबी"],
  ["Cauliflower", "kg", "Hookosu", "ಹುಕೊಸು", "Phul Kobi", "फूल कोबी"],
  ["Carrot", "kg", "Gajjari", "ಗಜ್ಜರಿ", "Gajar", "गाजर"],
  ["Green Peas", "kg", "Bataani", "ಬಟಾಣಿ", "Mattar", "मटर"],
  ["Lemon", "kg", "Nimbe hannu", "ನಿಂಬೆ ಹಣ್ಣು", "Nimbu", "नींबू"],
  ["Onion", "kg", "Eerulli", "ಈರುಳ್ಳಿ", "Pyaaj", "प्याज"],
  ["Garlic", "kg", "Bellulli", "ಬೆಳ್ಳುಳ್ಳಿ", "Lahasun", "लहसुन"],
  ["Potato", "kg", "Alugedde", "ಆಲೂಗಡ್ಡೆ", "Aaloo", "आलू"],
  ["Tomato", "kg", "Tomaato Hannu", "ಟೊಮೇಟೊ ಹಣ್ಣು", "Tamaatar", "टमाटर"],
  ["Cucumber", "kg", "Southekayi", "ಸೌತೇಕಾಯಿ", "Kheera", "खीरा"],
  ["Drum Stick", "kg", "Nuggekayi", "ನುಗ್ಗೆ ಕಾಯಿ", "", ""],
  [
    "Ladies Finger",
    "kg",
    "Bendekayi",
    "ಬೆಂಡೆಕಾಯಿ",
    "Bhindee",
    "भिन्डी",
    ["okra"],
  ],
  ["Radish", "kg", "Moolangi", "ಮೂಲಂಗಿ", "Muli", "मूली"],
  [
    "Green Chilli",
    "kg",
    "Hasiru Menasinakayi",
    "ಹಸಿರು ಮೆಣಸಿನಕಾಯಿ",
    "Haree mirca",
    "हरी मिर्च",
  ],
  ["Bitter Gourd", "kg", "Hagalakayi", "ಹಾಗಲಕಾಯಿ", "Karela", "करेला"],
  ["Bottle Gourd", "kg", "Sorekayi", "ಸೋರೆಕಾಯಿ", "Laukee", "लौकी"],
  ["Pumpkin", "kg", "Kumbalakai", "ಕುಂಬಳಕಾಯಿ", "Kaddoo", "कद्दू"],
  ["Beetroot", "kg", "Beetroot", "ಬೀಟ್ರೂಟ್", "Chukandar", "चुकंदर"],
  ["Sweet Potato", "kg", "Genasu", "ಗೆಣಸು", "", ""],
  ["Mushroom", "kg", "Anabe", "ಅಣಬೆ", "", ""],
  [
    "Capsicum",
    "kg",
    "Dodda menasinakayi",
    "ದೊಡ್ಡ ಮೆಣಸಿನಕಾಯಿ",
    "Mota marcha",
    "मोटा मिर्च",
  ],

  // ---- fruits ----
  ["Banana", "kg", "Bale hannu", "ಬಾಳೆಹಣ್ಣು", "Kela", "केला"],
  ["Mango", "kg", "Mavina Hannu", "ಮಾವಿನ ಹಣ್ಣು", "Aam", "आम"],
  ["Grapes", "kg", "Dhrakshi", "ದ್ರಾಕ್ಷಿ", "Angoor", "अंगूर"],
  ["Apple", "kg", "Sebu", "ಸೇಬು", "Seb", "सेब"],
  ["Orange", "kg", "Kittale hannu", "ಕಿತ್ತಳೆ ಹಣ್ಣು", "Narangee", "नारंगी"],
  ["Pomegranate", "kg", "Daalimbae Hannu", "ದಾಳಿಂಬೆ ಹಣ್ಣು", "Anaar", "अनार"],
  ["Pineapple", "kg", "Ananas", "ಅನಾನಸ್", "Anannas", "अनानास"],
  [
    "Water Melon",
    "kg",
    "Kallangadi Hannu",
    "ಕಲ್ಲಂಗಡಿ ಹಣ್ಣು",
    "Tarabuj",
    "तरबूज",
  ],
  ["Guava", "kg", "", "", "Amarud", "अमरूद"],
  ["Papaya", "kg", "Parangi Hannu", "ಪರಂಗಿ ಹಣ್ಣು", "", ""],
  ["Dates", "kg", "Kharjoora", "ಖರ್ಜೂರ", "Khajoor", "खजूर"],
  ["Coconut", "piece", "Tengina kayi", "ತೆಂಗಿನ ಕಾಯಿ", "Neriyala", "नारियल"],

  // ---- spices, dry fruits ----
  ["Asafoetida", "kg", "Ingu", "ಇಂಗು", "Hinga", "हींग", ["hing"]],
  ["Bay Leaf", "kg", "Palav leaf", "ಪಲಾವ್ ಎಲೆ", "Tej patti", "तेज पत्ता"],
  ["Black Pepper", "kg", "Menasu", "ಮೆಣಸು", "Kali mirca", "काली मिर्च"],
  ["Cardamom", "kg", "Yalakki", "ಏಲಕ್ಕಿ", "Ilaayachee", "इलायची"],
  ["Cinnamon", "kg", "Dalchini", "ದಾಲ್ಚಿನ್ನಿ", "Daalacheenee", "दालचीनी"],
  ["Cloves", "kg", "Lavanga", "ಲವಂಗ", "Launga", "लौंग"],
  ["Fennel", "kg", "Sompu", "ಸೊಂಪು", "Saumfa", "सौंफ"],
  ["Ginger", "kg", "Shunti", "ಶುಂಠಿ", "Adaraka", "अदरक"],
  [
    "Red Chillies",
    "kg",
    "Ona Menasinakayi",
    "ಒಣ ಮೆಣಸಿನಕಾಯಿ",
    "Laal mirch",
    "लाल मिर्च",
  ],
  ["Tamarind", "kg", "Hunse Hannu", "ಹುನ್ಸೆ ಹನು", "Imali", "इमली"],
  [
    "Turmeric powder",
    "kg",
    "Arishana pudi",
    "ಅರಿಶಿನ ಪುಡಿ",
    "Haldi pa udara",
    "हल्दी पाउडर",
  ],
  ["Cashewnuts", "kg", "Godambi", "ಗೊಡಾಂಬಿ", "Kaju", "काजू"],
  ["Raisins", "kg", "Ona Dhrakshi", "ಒಣದ್ರಾಕ್ಷಿ", "Kisamisa", "किशमिश"],
  ["Almond", "kg", "Badhami", "ಬಾದಾಮಿ", "", ""],
  ["Walnut", "kg", "Akroot", "ಅಕ್ರೂಟ್", "Akharot", "अखरोट"],
  ["Pistachio", "kg", "Pista", "ಪಿಸ್ತಾ", "Pista", "पिस्ता"],
  ["Flax seeds", "kg", "Agase bijagalu", "ಅಗಸೆ ಬೀಜಗಳು", "Alasi", "अलसी"],
  ["Sesame seeds", "kg", "", "", "Til", "टिल"],

  // ---- greens ----
  [
    "Fenugreek leaves",
    "bunch",
    "Mentya soppu",
    "ಮೆಂತ್ಯ ಸೋಪ್ಪು",
    "Methi ke patte",
    "मेंथी के पत्ते",
  ],
  ["Curry leaves", "bunch", "Karibevu", "ಕರಿಬೀವು", "Kari patte", "करी पत्ते"],
  [
    "Coriander leaves",
    "bunch",
    "Kottambari",
    "ಕೊಟ್ಟಂಬರಿ",
    "Dhaniya patte",
    "धनिया पत्ते",
  ],
  ["Spinach", "bunch", "Palaka", "ಪಾಲಕ", "Palaka", "पालक"],
  [
    "Mint leaves",
    "bunch",
    "Pudina",
    "ಪುಡಿನಾ",
    "Pudeene kee pattiyaan",
    "पुदीने की पत्तियां",
  ],

  // ---- egg, meat, dairy ----
  ["Egg", "piece", "Motte", "ಮೊಟೆ", "Anda", "अंडा"],
  ["Chicken", "kg", "Koli", "ಕೋಳಿ", "Murgee", "मुर्गी"],
  ["Mutton", "kg", "Mamsa", "ಮಾಂಸ", "Bhede ka maans", "भेड़े का मांस"],
  ["Fish", "kg", "Minu", "ಮಿನು", "Machhalee", "मछली"],
  ["Yogurt", "kg", "Mosaru", "ಮೊಸರು", "Dahi", "दही", ["curd"]],
];

// The two source pages have no sugar, oil or wheat (only wheat flour), and
// the products in seed.js use them, so these few are hand-written.
// Row: [product name, unit, [[alias, lang], ...]]
export const SUPPLEMENT = [
  [
    "Rice",
    "kg",
    [
      ["chawal", "hi-latn"],
      ["chaval", "hi-latn"],
    ],
  ],
  [
    "Sugar",
    "kg",
    [
      ["sugar", "en"],
      ["sakkare", "kn-latn"],
      ["ಸಕ್ಕರೆ", "kn"],
      ["cheeni", "hi-latn"],
      ["chini", "hi-latn"],
      ["चीनी", "hi"],
      ["shakkar", "hi-latn"],
      ["शक्कर", "hi"],
    ],
  ],
  [
    "Oil",
    "litre",
    [
      ["oil", "en"],
      ["cooking oil", "en"],
      ["edible oil", "en"],
      ["enne", "kn-latn"],
      ["ಎಣ್ಣೆ", "kn"],
      ["tel", "hi-latn"],
      ["तेल", "hi"],
    ],
  ],
  [
    "Wheat",
    "kg",
    [
      ["wheat", "en"],
      ["godhi", "kn-latn"],
      ["ಗೋಧಿ", "kn"],
      ["gehu", "hi-latn"],
      ["gehun", "hi-latn"],
      ["गेहूं", "hi"],
    ],
  ],
  [
    "Turmeric",
    "kg",
    [
      ["haldi", "hi-latn"],
      ["haldi powder", "hi-latn"],
    ],
  ],
  [
    "Wheat Flour",
    "kg",
    [
      ["atta", "hi-latn"],
      ["aata", "hi-latn"],
      ["gehu ka atta", "hi-latn"],
    ],
  ],
  [
    "Gram Flour",
    "kg",
    [
      ["besan", "hi-latn"],
    ],
  ],
  [
    "Cumin seeds",
    "kg",
    [
      ["jeera", "hi-latn"],
      ["jira", "hi-latn"],
    ],
  ],
  [
    "Green Gram",
    "kg",
    [
      ["moong dal", "hi-latn"],
      ["mung dal", "hi-latn"],
    ],
  ],
  [
    "Red Gram",
    "kg",
    [
      ["toor dal", "hi-latn"],
      ["tur dal", "hi-latn"],
      ["arhar dal", "hi-latn"],
    ],
  ],
  [
    "Black Gram",
    "kg",
    [
      ["urad dal", "hi-latn"],
    ],
  ],
  [
    "Bengal Gram",
    "kg",
    [
      ["chana dal", "hi-latn"],
    ],
  ],
  [
    "Kidney beans",
    "kg",
    [
      ["rajma", "hi-latn"],
    ],
  ],
  [
    "A4 sheets",
    "ream",
    [
      ["A4 paper", "en"],
      ["a4 rim", "hi-latn"],
      ["printing paper", "en"],
    ],
  ],
  [
    "Ball Pen Box",
    "box",
    [
      ["ball pen", "en"],
      ["blue pen box", "en"],
      ["pen box", "en"],
    ],
  ],
];
