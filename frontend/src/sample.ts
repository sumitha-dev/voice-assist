import type { Lang } from "./languages";

/** Scripted fever visit. Same UI and speech path as live mode; only recognition and model are canned. */
export type Step =
  | { kind: "staff"; text: string; patientMeaning: string; coaching: string; nudge?: string }
  | { kind: "noisy"; who: "staff" }
  | { kind: "patient"; text: string; readback?: string; staffMeaning: string };

export interface Sample {
  steps: Step[];
  recap: string;
}

const NOISY_TA = "சத்தம் அதிகமாக உள்ளது, மீண்டும் சொல்லுங்கள்.";
export const noisyStaffLine = NOISY_TA;

export const SAMPLES: Record<Exclude<Lang, "ta">, Sample> = {
  hi: {
    steps: [
      { kind: "noisy", who: "staff" },
      {
        kind: "staff", text: "எத்தனை நாளா காய்ச்சல் இருக்கு?",
        patientMeaning: "आपको बुखार कितने दिन से है?",
        coaching: "बताइए कि कितने दिन से है।",
        nudge: "डॉक्टर शायद एलर्जी के बारे में पूछेंगे।",
      },
      {
        kind: "patient", text: "तीन दिन से बुखार है, बदन दर्द भी है।",
        readback: "मैंने सुना: तीन दिन से बुखार। सही है? हाँ बोलिए या नहीं बोलिए।",
        staffMeaning: "மூன்று நாளா காய்ச்சல், உடம்பு வலியும் இருக்கு.",
      },
      {
        kind: "staff", text: "ஏதாவது அலர்ஜி இருக்கா?",
        patientMeaning: "क्या आपको किसी चीज़ से एलर्जी है?",
        coaching: "बताइए कि है या नहीं।",
      },
      {
        kind: "patient", text: "नहीं, कोई एलर्जी नहीं है।",
        readback: "मैंने सुना: कोई एलर्जी नहीं। सही है? हाँ बोलिए या नहीं बोलिए।",
        staffMeaning: "இல்லை, எனக்கு அலர்ஜி எதுவும் இல்லை.",
      },
      {
        kind: "staff", text: "இந்த மாத்திரையை தினமும் ரெண்டு வேளை, சாப்பிட்ட பிறகு சாப்பிடுங்க.",
        patientMeaning: "यह गोली दिन में दो बार, खाना खाने के बाद लेनी है।",
        coaching: "समझ आया तो बोलिए: खत्म।",
      },
      { kind: "patient", text: "खत्म", staffMeaning: "" },
    ],
    recap: "यह गोली दिन में दो बार, खाना खाने के बाद लेनी है। बुखार बढ़े तो फिर आइए।",
  },
  te: {
    steps: [
      {
        kind: "staff", text: "எத்தனை நாளா காய்ச்சல் இருக்கு?",
        patientMeaning: "మీకు జ్వరం ఎన్ని రోజులుగా ఉంది?",
        coaching: "ఎన్ని రోజులో చెప్పండి.",
        nudge: "డాక్టర్ గారు బహుశా అలెర్జీ గురించి అడుగుతారు.",
      },
      {
        kind: "patient", text: "మూడు రోజులుగా జ్వరం ఉంది.",
        readback: "నేను విన్నాను: మూడు రోజులుగా జ్వరం. సరేనా? అవును అనండి లేదా కాదు అనండి.",
        staffMeaning: "மூன்று நாளா காய்ச்சல்.",
      },
      {
        kind: "staff", text: "இந்த மாத்திரையை தினமும் ரெண்டு வேளை, சாப்பிட்ட பிறகு சாப்பிடுங்க.",
        patientMeaning: "ఈ మాత్ర రోజుకు రెండుసార్లు, భోజనం తర్వాత వేసుకోండి.",
        coaching: "అర్థమైతే చెప్పండి: అయింది.",
      },
      { kind: "patient", text: "అయింది", staffMeaning: "" },
    ],
    recap: "ఈ మాత్ర రోజుకు రెండుసార్లు, భోజనం తర్వాత వేసుకోండి.",
  },
};

/** Spoken "yes" in the sample's read-back step. */
export const YES: Record<Exclude<Lang, "ta">, string> = { hi: "हाँ", te: "అవును" };
