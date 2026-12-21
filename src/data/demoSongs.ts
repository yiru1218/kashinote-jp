import type { Song } from "../types/song";

/**
 * 內建原創示範曲（非商業版權歌詞），讓使用者未填 API Key 時也能體驗完整互動介面
 */
export const demoSongs: Song[] = [
  {
    id: "demo-morning-station",
    title: "朝露のホーム（示範曲）",
    artist: "KashiNote 原創例句",
    sourceType: "demo",
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
    moodGuide: {
      moodTags: ["清晨微光", "未竟之言", "溫柔前行"],
      themeZh:
        "以早晨月台與窗邊晨光為起點，描寫把沒能說出口的思念收進口袋、帶著難以忘懷的聲音繼續邁向下一步的心境。",
      toneStyleZh:
        "全曲多用柔和的第一人稱獨白與日常動詞複合形（〜そびれる、〜てみよう），呈現收斂卻富餘韻的日系抒情語感。",
      keyMotifs: [
        { term: "朝の光", meaningZh: "象徵新的一天與溫柔喚醒現實的清晨光線" },
        { term: "ポケット", meaningZh: "承載未說出口話語與私密回憶的貼身空間" },
        { term: "次の駅", meaningZh: "代表告別停滯、試著往前再走一段的人生轉折" },
      ],
      generatedAt: "2025-01-01T00:00:00.000Z",
    },
    lines: [
      {
        id: "demo-line-1",
        startTimeMs: 0,
        endTimeMs: 6200,
        originalText: "朝の光が窓を叩いている",
        rubySegments: [
          { text: "朝", reading: "あさ" },
          { text: "の" },
          { text: "光", reading: "ひかり" },
          { text: "が" },
          { text: "窓", reading: "まど" },
          { text: "を" },
          { text: "叩", reading: "たた" },
          { text: "いている" },
        ],
        translationZh: "清晨的光線正輕輕敲打著窗戶",
        analyzed: true,
        tokens: [
          {
            surface: "朝",
            reading: "あさ",
            baseForm: "朝",
            partOfSpeech: "名詞",
            meaningZh: "早晨、清晨",
            jlptLevel: "N5",
          },
          {
            surface: "光",
            reading: "ひかり",
            baseForm: "光",
            partOfSpeech: "名詞",
            meaningZh: "光芒、光線",
            jlptLevel: "N4",
          },
          {
            surface: "窓",
            reading: "まど",
            baseForm: "窓",
            partOfSpeech: "名詞",
            meaningZh: "窗戶",
            jlptLevel: "N5",
          },
          {
            surface: "叩いている",
            reading: "たたいている",
            baseForm: "叩く",
            partOfSpeech: "動詞",
            meaningZh: "正在敲打（原形：叩く，五段動詞）",
            jlptLevel: "N3",
          },
        ],
        grammarPoints: [
          {
            pattern: "〜ている（進行中／持續狀態）",
            explanationZh:
              "動詞て形加上「いる」，這裡描寫陽光持續照映並輕拍窗戶的當下畫面。歌詞中常會省略「い」寫成口語的「叩いてる」。",
            exampleInLine: "叩いている",
          },
          {
            pattern: "A が B を〜",
            explanationZh:
              "「が」標示動作主體（光），「を」標示他動詞「叩く」的受詞（窓）。",
            exampleInLine: "光が窓を叩いている",
          },
        ],
      },
      {
        id: "demo-line-2",
        startTimeMs: 6500,
        endTimeMs: 12700,
        originalText: "言いそびれた言葉をポケットにしまった",
        rubySegments: [
          { text: "言", reading: "い" },
          { text: "いそびれた" },
          { text: "言葉", reading: "ことば" },
          { text: "をポケットにしまった" },
        ],
        translationZh: "把沒能說出口的話語收進了口袋裡",
        analyzed: true,
        tokens: [
          {
            surface: "言いそびれた",
            reading: "いいそびれた",
            baseForm: "言いそびれる",
            partOfSpeech: "動詞",
            meaningZh: "錯過時機沒能說出口",
            jlptLevel: "N2",
          },
          {
            surface: "言葉",
            reading: "ことば",
            baseForm: "言葉",
            partOfSpeech: "名詞",
            meaningZh: "話語、詞彙",
            jlptLevel: "N5",
          },
          {
            surface: "ポケット",
            reading: "ぽけっと",
            baseForm: "ポケット",
            partOfSpeech: "名詞",
            meaningZh: "口袋（外來語 pocket）",
            jlptLevel: "N5",
          },
          {
            surface: "しまった",
            reading: "しまった",
            baseForm: "仕舞う",
            partOfSpeech: "動詞",
            meaningZh: "收起來、放進",
            jlptLevel: "N3",
          },
        ],
        grammarPoints: [
          {
            pattern: "動詞ます形 + そびれる",
            explanationZh:
              "表示「錯過機會而沒能做到某事」。這裡「言いそびれる」是常見的抒情歌詞表達，比「言えなかった」更帶有猶豫與遺憾感。",
            exampleInLine: "言いそびれた言葉",
          },
          {
            pattern: "〜にしまう",
            explanationZh:
              "表示把物品「收進」某處；這裡的「しまった」是實詞「仕舞う（收起來）」的過去式，並非表示遺憾的補助動詞「〜てしまう」。",
            exampleInLine: "ポケットにしまった",
          },
        ],
      },
      {
        id: "demo-line-3",
        startTimeMs: 13000,
        endTimeMs: 19200,
        originalText: "忘れたくても忘れられない声がある",
        rubySegments: [
          { text: "忘", reading: "わす" },
          { text: "れたくても" },
          { text: "忘", reading: "わす" },
          { text: "れられない" },
          { text: "声", reading: "こえ" },
          { text: "がある" },
        ],
        translationZh: "即使想要忘記，也有怎麼也忘不了的聲音",
        analyzed: true,
        tokens: [
          {
            surface: "忘れたくても",
            reading: "わすれたくても",
            baseForm: "忘れる",
            partOfSpeech: "動詞",
            meaningZh: "即使想要忘記",
            jlptLevel: "N4",
          },
          {
            surface: "忘れられない",
            reading: "わすれられない",
            baseForm: "忘れる",
            partOfSpeech: "動詞",
            meaningZh: "無法忘記（可能形否定）",
            jlptLevel: "N4",
          },
          {
            surface: "声",
            reading: "こえ",
            baseForm: "声",
            partOfSpeech: "名詞",
            meaningZh: "聲音、嗓音",
            jlptLevel: "N5",
          },
        ],
        grammarPoints: [
          {
            pattern: "〜たくても（讓步條件）",
            explanationZh:
              "由希望表現「〜たい」變化為「〜たくても」，意思為「即使想要⋯⋯也⋯⋯」，後面常接否定或不如意的結果。",
            exampleInLine: "忘れたくても",
          },
          {
            pattern: "一段動詞可能形否定（〜られない）",
            explanationZh:
              "「忘れる」的可能形為「忘れられる」，否定即「忘れられない」。口語與歌詞有時也會簡化為「ら抜き」的「忘れれない」。",
            exampleInLine: "忘れられない",
          },
        ],
      },
      {
        id: "demo-line-4",
        startTimeMs: 19500,
        endTimeMs: 25500,
        originalText: "次の駅まであと少し歩いてみよう",
        rubySegments: [
          { text: "次", reading: "つぎ" },
          { text: "の" },
          { text: "駅", reading: "えき" },
          { text: "まであと" },
          { text: "少", reading: "すこ" },
          { text: "し" },
          { text: "歩", reading: "ある" },
          { text: "いてみよう" },
        ],
        translationZh: "試著再走一小段路，走到下一站看看吧",
        analyzed: true,
        tokens: [
          {
            surface: "次",
            reading: "つぎ",
            baseForm: "次",
            partOfSpeech: "名詞",
            meaningZh: "下一個",
            jlptLevel: "N5",
          },
          {
            surface: "駅",
            reading: "えき",
            baseForm: "駅",
            partOfSpeech: "名詞",
            meaningZh: "車站",
            jlptLevel: "N5",
          },
          {
            surface: "あと少し",
            reading: "あとすこし",
            baseForm: "あと少し",
            partOfSpeech: "副詞",
            meaningZh: "再一點點、再一下",
            jlptLevel: "N4",
          },
          {
            surface: "歩いてみよう",
            reading: "あるいてみよう",
            baseForm: "歩く",
            partOfSpeech: "動詞",
            meaningZh: "試著走看看",
            jlptLevel: "N4",
          },
        ],
        grammarPoints: [
          {
            pattern: "動詞て形 + みる（意向形：〜てみよう）",
            explanationZh:
              "「〜てみる」表示「嘗試做⋯⋯」，加上意向形「みよう」代表對自己或對方的提議「試著做看看吧」。",
            exampleInLine: "歩いてみよう",
          },
        ],
      },
    ],
  },
];
