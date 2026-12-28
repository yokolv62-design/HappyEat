// 100% JSON-style data-driven configuration for 《干饭小饕餮：深夜光盘大作战》
// Zero prohibited keywords (strictly compliant with Douyin food-waste & content audit rules)

export const GAME_CONFIG = {
  title: "干饭小饕餮：深夜光盘大作战",
  durationSeconds: 60,
  overtimeSeconds: 15,
  gracePeriodSeconds: 8, // First 8s pure joy protection period
  feverDurationSeconds: 6,
  feverTriggerMinHeat: 45, // Can drink anytime > 15, >= 70 triggers SUPER FEVER, >= 45 triggers FEVER
  superFeverThreshold: 72,
  rhythmPeriodSec: 1.15,
  rhythmSweetHalfWidth: 0.27, // ~0.54s generous reward-only sweet window
};

export const SAUCES = [
  {
    id: "chili",
    name: "秘制红油",
    shortName: "红油",
    icon: "🌶️",
    color: "#e63928",
    highlight: "#ff8c42",
    scoreMult: 1.45,
    heatDelta: 11,
    sfxWord: "香辣!!",
    banter: ["这勺红油直接灵魂升天！", "隔着屏幕闻到花椒香了", "老板再浇一勺红油！"],
  },
  {
    id: "cheese",
    name: "芝士瀑布",
    shortName: "芝士",
    icon: "🧀",
    color: "#ffc533",
    highlight: "#fff3b0",
    scoreMult: 1.5,
    heatDelta: 12,
    sfxWord: "浓郁!!",
    banter: ["芝士就是力量！！", "这挂汁厚得太犯规了", "热量归你，快乐归我！"],
  },
  {
    id: "houttuynia",
    name: "灵魂折耳根",
    shortName: "折耳根",
    icon: "🌿",
    color: "#52b788",
    highlight: "#b7e4c7",
    scoreMult: 1.65,
    heatDelta: 8,
    isWeird: true,
    sfxWord: "上头!!",
    banter: ["折耳根派站起来了！！", "云贵川DNA瞬间觉醒", "这是真·狠人干饭法"],
  },
  {
    id: "milk",
    name: "魔性炼乳",
    shortName: "炼乳",
    icon: "🥛",
    color: "#fff8e8",
    highlight: "#ffffff",
    scoreMult: 1.6,
    heatDelta: 10,
    isWeird: true,
    sfxWord: "甜糯!!",
    banter: ["甜咸永动机启动！", "炼乳配夜宵居然看着很香？", "甜口星人狂喜！"],
  },
];

export const DISHES = [
  {
    id: "chicken",
    name: "爆汁脆皮鸡排",
    subtitle: "轻点开啃 · 酥脆爆汁",
    asset: "assets/dish_chicken.webp",
    mode: "bite", // Tap to carve crescent bites
    totalBites: 5,
    baseScore: 220,
    heatPerBite: 5, // Kept gentle in Dish 1 grace period
    skewerCount: 0,
    plateColor: "#f2e9dc",
    plateRim: "#c94c38",
    crumbColors: ["#e89c31", "#f6cb5a", "#b85c1b", "#fff1c1"],
    juiceColor: "#ffcf4d",
    soundType: "crunch",
    sfxWords: ["咔哧!!", "酥脆!!", "爆汁!!", "好香!!"],
    hintText: "点一下，咔哧开炫！",
    bestSauce: "cheese",
    tableSlot: { x: 0.5, y: 0.45, scale: 1.0 },
    entryBanter: ["刚出锅还冒热气，听饿了！", "这金黄酥皮谁顶得住啊"],
    clearBanter: ["第一盘秒光！清盘太治愈了✨", "光盘+1，这节奏好爽！"],
  },
  {
    id: "skewers",
    name: "炭烤焦香五花肉串",
    subtitle: "踩节拍轻点撸串 · 越蘸越香",
    asset: "assets/dish_skewers.webp",
    mode: "skewer", // Tap to strip meat & launch 3 bamboo skewers
    totalBites: 9, // 3 bites per skewer
    baseScore: 190,
    heatPerBite: 8.5,
    skewerCount: 3,
    plateColor: "#3a322d",
    plateRim: "#d49b54",
    crumbColors: ["#a63d20", "#d97a36", "#f4d58d", "#5e2112"],
    juiceColor: "#e85d2a",
    soundType: "skewer",
    sfxWords: ["滋滋!!", "焦香!!", "撸串!!", "叮!"],
    hintText: "踩光环轻点撸串 · 点左下蘸酱！",
    bestSauce: "chili",
    tableSlot: { x: 0.19, y: 0.27, scale: 0.42 },
    entryBanter: ["五花肉滋滋冒油！快蘸红油！", "这炭火香气透屏而出了"],
    clearBanter: ["三根竹签叮叮插满！强迫症极度舒适", "光盘+1！下一盘快端上来！"],
  },
  {
    id: "coldnoodle",
    name: "爆浆拉丝烤冷面",
    subtitle: "长按拉出黄金芝士丝 · 金区松手",
    asset: "assets/dish_coldnoodle.webp",
    mode: "stretch", // Hold to pull Bezier cheese strands, release in gold zone (tap fallback works too)
    totalBites: 4,
    baseScore: 340,
    heatPerBite: 14,
    skewerCount: 0,
    plateColor: "#efe7d6",
    plateRim: "#2b5c6b",
    crumbColors: ["#ffc93c", "#d96528", "#ffec99", "#b33a22"],
    juiceColor: "#ffd23f",
    soundType: "chewy",
    sfxWords: ["拉丝!!", "爆浆!!", "绝了!!", "拉满!!"],
    hintText: "长按拉起黄金芝士丝，金光区松手！",
    bestSauce: "cheese",
    tableSlot: { x: 0.81, y: 0.27, scale: 0.42 },
    entryBanter: ["里面全是流心芝士，快长按拉丝！", "油辣条要满啦，准备灌冰可乐！"],
    clearBanter: ["这拉丝长度直接封神（误）太顶了！", "光盘+1！热气腾腾真解压"],
  },
  {
    id: "squid",
    name: "锡纸蒜蓉粉丝烤大鱿鱼",
    subtitle: "长按连续吸溜粉丝 · 接住老板点菜",
    asset: "assets/dish_squid.webp",
    mode: "slurp", // Hold to continuously slurp vermicelli & clear squid
    totalBites: 100, // Percentage progress 0..100
    baseScore: 16,
    heatPerBite: 0.65,
    skewerCount: 0,
    plateColor: "#c8cfd6",
    plateRim: "#8a949e",
    crumbColors: ["#f2d08a", "#c95b2a", "#fff3cc", "#d99b43"],
    juiceColor: "#e69f38",
    soundType: "slurp",
    sfxWords: ["滋溜~", "吸溜!!", "蒜香!!", "满口!!"],
    hintText: "长按屏幕，疯狂吸溜蒜蓉粉丝！",
    bestSauce: "houttuynia",
    tableSlot: { x: 0.16, y: 0.37, scale: 0.38 },
    entryBanter: ["蒜蓉粉丝配烤鱿鱼，长按吸溜！", "深夜刷到这个谁能睡得着啊"],
    clearBanter: ["连锡纸里的粉丝都吸得干干净净！", "光盘+1！还剩最后一串冲刺！"],
  },
  {
    id: "tanghulu",
    name: "晶莹冰糖脆山楂串",
    subtitle: "零负担高频轻点 · 玻璃脆冲刺光盘！",
    asset: "assets/dish_tanghulu.webp",
    mode: "crystal", // 5 rapid crunchy pops + slow-mo finale
    totalBites: 5,
    baseScore: 280,
    heatPerBite: -6, // Refreshing sweet-sour cuts grease!
    skewerCount: 1,
    plateColor: "#f7f3eb",
    plateRim: "#d63e3e",
    crumbColors: ["#ffffff", "#ff6b6b", "#ffd166", "#e63946"],
    juiceColor: "#ff4d5a",
    soundType: "crystal",
    sfxWords: ["咔嚓!!", "清脆!!", "酸甜!!", "清口!!"],
    hintText: "高频狂点！玻璃脆冲刺终结光盘！",
    bestSauce: "milk",
    tableSlot: { x: 0.84, y: 0.37, scale: 0.36 },
    entryBanter: ["最后来串冰糖山楂解腻！咔嚓咔嚓！", "冲刺光盘！桌上就剩这一串了！"],
    clearBanter: ["全桌光盘达成！！桌面反光太治愈了！！", "这声玻璃脆直接把我看通透了✨"],
  },
];

export const WEIRD_ORDER_EVENT = {
  id: "weird_combo_squid",
  triggerDishIndex: 3, // Fires on Dish 4 (Garlic Squid, ~35-45s)
  title: "🥟 邻桌点菜挑战",
  desc: "10秒内淋上【🌿折耳根 + 🥛炼乳】双倍灵魂酱！",
  requiredSauces: ["houttuynia", "milk"],
  durationSec: 11,
  rewardBadge: "🏅 舌尖上的勇士",
  rewardScore: 1800,
  successBanter: [
    "折耳根+炼乳真淋上去了！勇士请收下膝盖！",
    "折耳根派站起来了！！居然莫名想尝一口？",
    "老板豪气加菜：冰可乐直接给你续满！！",
  ],
};

export const BANTER_POOL = {
  perfect: [
    "这节拍踩得像敲木鱼一样上头！",
    "绝佳脆响！耳朵怀孕了",
    "这咬合节奏太丝滑了～",
    "隔着屏幕听得直咽口水",
  ],
  fever: [
    "这一口冰可乐给我看通透了！！❄️",
    "吨吨吨太解压了！油腻瞬间清零！",
    "暴风干饭模式启动！根本停不下来！",
    "冰爽气泡冲刷屏幕，爽翻了！！",
  ],
  hotWarning: [
    "屏幕都要辣冒烟啦，快长按喝冰可乐！",
    "右下角冰可乐救场啊！急死我了！",
    "红油叠太猛了，喝口冰的压一压！",
  ],
  spicyFire: [
    "哈哈哈小饕餮辣成喷火龙啦🔥",
    "快长按冰可乐降温！！",
  ],
};

export const RESULT_TITLES = [
  { minScore: 0, title: "深夜微醺干饭芽", desc: "细嚼慢咽，粒米不浪费的优雅食客" },
  { minScore: 4500, title: "脆响ASMR鉴赏官", desc: "每一声咔哧都精准踩在全桌心巴上" },
  { minScore: 7800, title: "冰可乐解腻大师", desc: "油辣拉满再一饮清零，节奏拿捏得死死的" },
  { minScore: 11000, title: "深夜光盘强迫症天花板", desc: "盘子舔得反光、签子堆成高塔，极度治愈" },
];

export const NEXT_EPISODES = [
  { id: "luosifen", icon: "🍜", name: "加臭爆辣螺蛳粉", votes: 1842 },
  { id: "hotpot", icon: "🥘", name: "成都九宫格毛肚", votes: 2319 },
  { id: "pizza", icon: "🍕", name: "三重芝士瀑布披萨", votes: 1594 },
];
