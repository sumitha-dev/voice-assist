export type Lang = "hi" | "ta" | "te";

export interface LangPack {
  code: Lang;
  /** BCP-47 locale for Web Speech API. */
  locale: string;
  native: string;
  /** Spoken prompts for when this language is the patient's. Native script keeps TTS correct. */
  strings: {
    welcome: string;
    noisy: string;
    silence: string;
    sayItAgain: string;
    done: string;
    listening: string;
    translating: string;
    speaking: string;
    interpreter: string;
    readback: (heard: string) => string;
    yesWords: string[];
    noWords: string[];
    doneWords: string[];
  };
}

export const LANGS: Record<Lang, LangPack> = {
  hi: {
    code: "hi", locale: "hi-IN", native: "हिन्दी",
    strings: {
      welcome: "फोन काउंटर पर रखिए। डॉक्टर बोलिए।",
      noisy: "थोड़ा शोर है, कृपया दोबारा बोलिए।",
      silence: "मैं सुन रहा हूँ। बोलिए।",
      sayItAgain: "दोबारा सुनिए",
      done: "खत्म",
      listening: "सुन रहा है", translating: "अनुवाद", speaking: "बोल रहा है",
      interpreter: "मुझे ठीक से समझ नहीं आया। कृपया दुभाषिया मांगिए।",
      readback: (t) => `मैंने सुना: ${t}। सही है? हाँ बोलिए या नहीं बोलिए।`,
      yesWords: ["हाँ", "हां", "जी", "haan", "han", "yes"],
      noWords: ["नहीं", "नही", "ना ", "nahin", "nahi", "no"],
      doneWords: ["खत्म", "खतम", "khatam"],
    },
  },
  te: {
    code: "te", locale: "te-IN", native: "తెలుగు",
    strings: {
      welcome: "ఫోన్‌ను కౌంటర్ మీద ఉంచండి. డాక్టర్ గారు మాట్లాడండి.",
      noisy: "కొంచెం శబ్దంగా ఉంది, దయచేసి మళ్లీ చెప్పండి.",
      silence: "నేను వింటున్నాను. చెప్పండి.",
      sayItAgain: "మళ్లీ వినండి",
      done: "అయింది",
      listening: "వింటోంది", translating: "అనువాదం", speaking: "మాట్లాడుతోంది",
      interpreter: "నాకు సరిగా అర్థం కాలేదు. దయచేసి ఇంటర్‌ప్రెటర్‌ను అడగండి.",
      readback: (t) => `నేను విన్నాను: ${t}. సరేనా? అవును అనండి లేదా కాదు అనండి.`,
      yesWords: ["అవును", "ఔను", "avunu", "yes"],
      noWords: ["కాదు", "లేదు", "kaadu", "no"],
      doneWords: ["అయింది", "అయిపోయింది", "ayindi"],
    },
  },
  ta: {
    code: "ta", locale: "ta-IN", native: "தமிழ்",
    strings: {
      welcome: "தொலைபேசியை கவுண்டரில் வையுங்கள். டாக்டர் பேசுங்கள்.",
      noisy: "சத்தம் அதிகமாக உள்ளது, மீண்டும் சொல்லுங்கள்.",
      silence: "நான் கேட்கிறேன். சொல்லுங்கள்.",
      sayItAgain: "மீண்டும் கேளுங்கள்",
      done: "முடிந்தது",
      listening: "கேட்கிறது", translating: "மொழிபெயர்ப்பு", speaking: "பேசுகிறது",
      interpreter: "எனக்கு சரியாகப் புரியவில்லை. மொழிபெயர்ப்பாளரைக் கேளுங்கள்.",
      readback: (t) => `நான் கேட்டது: ${t}. சரியா? ஆமா அல்லது இல்லை என்று சொல்லுங்கள்.`,
      yesWords: ["ஆமா", "ஆம்", "yes"],
      noWords: ["இல்லை", "no"],
      doneWords: ["முடிந்தது"],
    },
  },
};
