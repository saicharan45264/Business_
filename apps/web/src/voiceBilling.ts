import { useCallback, useEffect, useRef, useState } from 'react';

export type PickerOption = { value: string; label: string };

export type ParsedFruitCommand = {
  fruitQuery: string;
  quantity: string;
  unitPrice: string;
  complete: boolean;
};

type SpeechRecognitionAlternativeLike = {
  transcript: string;
  confidence: number;
};

type SpeechRecognitionResultLike = {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
};

type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
};

type SpeechRecognitionErrorEventLike = {
  error: string;
};

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function normalizeVoiceText(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

function similarityScore(a: string, b: string): number {
  const na = normalizeVoiceText(a);
  const nb = normalizeVoiceText(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const maxLen = Math.max(na.length, nb.length);
  return 1 - levenshtein(na, nb) / maxLen;
}

/**
 * Find exact normalized label match (case-insensitive, collapsed spaces).
 */
export function findExactOption(options: PickerOption[], query: string): PickerOption | undefined {
  const target = normalizeVoiceText(query);
  if (!target) return undefined;
  return options.find((opt) => normalizeVoiceText(opt.label) === target);
}

/**
 * Filter and rank options for a query, falling back to fuzzy matching
 * when exact substring word matching yields no results (e.g. "durga mvp" -> "Durga MDP").
 */
export function filterPickerOptions(
  options: PickerOption[],
  query: string,
  allowFuzzyFallback = false
): PickerOption[] {
  const words = normalizeVoiceText(query).split(' ').filter(Boolean);
  if (!words.length) return options;

  const direct = options.filter((opt) => {
    const label = opt.label.toLocaleLowerCase();
    return words.every((w) => label.includes(w));
  });

  if (direct.length > 0 || !allowFuzzyFallback) {
    return direct;
  }

  // Fuzzy fallback: score each option by best token alignment + overall similarity.
  const scored = options
    .map((opt) => {
      const labelTokens = normalizeVoiceText(opt.label).split(' ').filter(Boolean);
      const tokenScore =
        words.reduce((sum, qw) => {
          const best = labelTokens.reduce((mx, lt) => {
            if (lt.includes(qw) || qw.includes(lt)) return Math.max(mx, 0.9);
            return Math.max(mx, similarityScore(qw, lt));
          }, 0);
          return sum + best;
        }, 0) / words.length;

      const wholeScore = similarityScore(query, opt.label);
      const score = Math.max(tokenScore * 0.8 + wholeScore * 0.2, wholeScore);
      return { opt, score };
    })
    .filter((item) => item.score >= 0.45)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, 8).map((item) => item.opt);
}

const WORD_NUMBERS: Record<string, string> = {
  zero: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  eleven: '11',
  twelve: '12',
  thirteen: '13',
  fourteen: '14',
  fifteen: '15',
  sixteen: '16',
  seventeen: '17',
  eighteen: '18',
  nineteen: '19',
  twenty: '20',
};

function normalizeSpokenNumbers(raw: string): string {
  // Remove commas inside formatted numbers like 3,200 -> 3200
  let s = raw.replace(/(\d),(\d)/g, '$1$2');
  // Fix common Web Speech homophone "to/too into 3200" -> "2 into 3200"
  s = s.replace(/\b(?:to|too)\s+(?=(?:\*|x|×|into|times|by|buy|at|@)\s*\d)/gi, '2 ');
  // Convert standalone number words when they appear near the multiplier
  s = s.replace(
    /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b(?=\s*(?:\*|x|×|into|times|by|buy|at|@|$|\d))/gi,
    (m) => WORD_NUMBERS[m.toLowerCase()] ?? m
  );
  return s.trim();
}

/**
 * Parse a spoken fruit line such as:
 *   "apple sp 18 kg 2 into 3200"
 *   "apple sp 18 kg 2 * 3200"
 *   "apple sp 18 kg 2 3200"
 * Keeps numbers inside the fruit name (like "18 kg") intact while extracting
 * the trailing quantity and unit price.
 */
export function parseFruitLineCommand(rawTranscript: string): ParsedFruitCommand {
  const cleaned = normalizeSpokenNumbers(rawTranscript);
  if (!cleaned) {
    return { fruitQuery: '', quantity: '', unitPrice: '', complete: false };
  }

  // 1. Full match with explicit separator: "<fruit> <qty> by <price>"
  const fullSep = cleaned.match(
    /^(.*?)\s+(\d+(?:\.\d+)?)\s*(?:\*|x|×|into|times|by|buy|at|@)\s*(\d+(?:\.\d+)?)\s*$/i
  );
  if (fullSep) {
    return {
      fruitQuery: fullSep[1].trim(),
      quantity: fullSep[2],
      unitPrice: fullSep[3],
      complete: Boolean(fullSep[1].trim()),
    };
  }

  // 2. Partial match while user is mid-sentence: "<fruit> <qty> by"
  const partialSep = cleaned.match(
    /^(.*?)\s+(\d+(?:\.\d+)?)\s*(?:\*|x|×|into|times|by|buy|at|@)\s*$/i
  );
  if (partialSep) {
    return {
      fruitQuery: partialSep[1].trim(),
      quantity: partialSep[2],
      unitPrice: '',
      complete: false,
    };
  }

  // 3. Fallback without separator: "<fruit> <qty> <price>"
  const twoTrailing = cleaned.match(/^(.*?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*$/);
  if (twoTrailing && twoTrailing[1].trim()) {
    return {
      fruitQuery: twoTrailing[1].trim(),
      quantity: twoTrailing[2],
      unitPrice: twoTrailing[3],
      complete: true,
    };
  }

  return {
    fruitQuery: cleaned,
    quantity: '',
    unitPrice: '',
    complete: false,
  };
}

/**
 * Parse a spoken quantity + price when a fruit is already selected, e.g.:
 *   "2 * 3200", "2 into 3200", "30 44", or a single number "30".
 */
export function parseQtyPriceCommand(
  rawTranscript: string
): { quantity: string; unitPrice: string; singleNumber: string } | null {
  const cleaned = normalizeSpokenNumbers(rawTranscript);
  if (!cleaned) return null;

  const pairSep = cleaned.match(
    /^(\d+(?:\.\d+)?)\s*(?:\*|x|×|into|times|by|buy|at|@)\s*(\d+(?:\.\d+)?)\s*$/i
  );
  if (pairSep) {
    return { quantity: pairSep[1], unitPrice: pairSep[2], singleNumber: '' };
  }

  const partialPairSep = cleaned.match(
    /^(\d+(?:\.\d+)?)\s*(?:\*|x|×|into|times|by|buy|at|@)\s*$/i
  );
  if (partialPairSep) {
    return { quantity: partialPairSep[1], unitPrice: '', singleNumber: '' };
  }

  const pairSpace = cleaned.match(/^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*$/);
  if (pairSpace) {
    return { quantity: pairSpace[1], unitPrice: pairSpace[2], singleNumber: '' };
  }

  const single = cleaned.match(/^(\d+(?:\.\d+)?)\s*$/);
  if (single) {
    return { quantity: '', unitPrice: '', singleNumber: single[1] };
  }

  return null;
}

export type VoiceTranscriptEvent = {
  transcript: string;
  isFinal: boolean;
  utteranceId: number;
};

/**
 * Continuous Web Speech API hook with auto-restart while active.
 */
export function useVoiceRecognition(onTranscript: (event: VoiceTranscriptEvent) => void) {
  const [supported] = useState(() => getSpeechRecognitionCtor() !== null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const shouldListenRef = useRef(false);
  const utteranceIdRef = useRef(1);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  const stop = useCallback(() => {
    shouldListenRef.current = false;
    setListening(false);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors if recognition already ended
      }
      recognitionRef.current = null;
    }
  }, []);

  const startSession = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError('Voice input is not supported in this browser. Please use Chrome or Edge.');
      return;
    }

    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-IN';

    recognition.onresult = (event) => {
      let combined = '';
      let anyFinal = false;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        combined += res[0]?.transcript || '';
        if (res.isFinal) anyFinal = true;
      }
      const text = combined.trim();
      if (!text) return;

      const currentUtteranceId = utteranceIdRef.current;
      onTranscriptRef.current({
        transcript: text,
        isFinal: anyFinal,
        utteranceId: currentUtteranceId,
      });

      if (anyFinal) {
        utteranceIdRef.current += 1;
      }
    };

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setError('Microphone permission denied. Please allow microphone access in your browser.');
        shouldListenRef.current = false;
        setListening(false);
        return;
      }
      if (event.error === 'no-speech' || event.error === 'aborted') {
        return;
      }
      setError(`Voice error: ${event.error}`);
    };

    recognition.onend = () => {
      if (shouldListenRef.current) {
        // Chrome stops continuous recognition after short silences; restart seamlessly.
        try {
          startSession();
        } catch {
          shouldListenRef.current = false;
          setListening(false);
        }
      } else {
        setListening(false);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      // Ignore if already started
    }
  }, []);

  const start = useCallback(() => {
    setError('');
    if (!getSpeechRecognitionCtor()) {
      setError('Voice input is not supported in this browser. Please use Chrome or Edge.');
      return;
    }
    if (shouldListenRef.current) return;
    shouldListenRef.current = true;
    setListening(true);
    startSession();
  }, [startSession]);

  const toggle = useCallback(() => {
    if (shouldListenRef.current) {
      stop();
    } else {
      start();
    }
  }, [start, stop]);

  useEffect(() => stop, [stop]);

  return { supported, listening, error, start, stop, toggle };
}
