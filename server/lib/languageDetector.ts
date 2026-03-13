const LIBRETRANSLATE_HOST = process.env.LIBRETRANSLATE_HOST || "http://65.108.253.194:5000";
const LIBRETRANSLATE_API_KEY = process.env.LIBRETRANSLATE_API_KEY || "my-secret-key";
const TIMEOUT_MS = 2000;

interface DetectionResult {
  language: string;
  confidence: number;
}

export async function detectLanguage(text: string): Promise<string | null> {
  if (!text || text.trim().length === 0) {
    return null;
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

    const response = await fetch(`${LIBRETRANSLATE_HOST}/detect`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        q: text.substring(0, 1000),
        api_key: LIBRETRANSLATE_API_KEY,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      console.error(`[LanguageDetector] API returned status ${response.status}`);
      return null;
    }

    const results: DetectionResult[] = await response.json();
    
    if (results && results.length > 0 && results[0].language) {
      console.log(`[LanguageDetector] Detected language: ${results[0].language} (confidence: ${results[0].confidence}%)`);
      return results[0].language;
    }

    return null;
  } catch (error: any) {
    if (error.name === "AbortError") {
      console.error("[LanguageDetector] Request timed out after 2s");
    } else {
      console.error("[LanguageDetector] Detection failed:", error.message);
    }
    return null;
  }
}
