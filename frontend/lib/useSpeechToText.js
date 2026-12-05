"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

export const SPEECH_LANGUAGES = [
  { code: "en-IN", label: "EN-IN" },
  { code: "hi-IN", label: "हिंदी" },
  { code: "kn-IN", label: "ಕನ್ನಡ" },
];

const emptySubscribe = () => () => {};

function getSpeechRecognitionCtor() {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function getClientSpeechSupported() {
  return Boolean(getSpeechRecognitionCtor());
}

function mapSpeechError(code) {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone permission denied. Allow mic access in Chrome and try again.";
    case "no-speech":
      return "No speech detected. Try speaking closer to your microphone.";
    case "audio-capture":
      return "No microphone was found on this device.";
    case "network":
      return "Browser speech service could not be reached. Check your connection or type instead.";
    case "language-not-supported":
      return "Selected voice language is not supported by this browser.";
    default:
      return code ? `Voice input error (${code}). Please try again or type.` : "Voice input failed.";
  }
}

function joinTranscript(baseText, spokenText) {
  const base = String(baseText || "");
  const spoken = String(spokenText || "").trim();
  if (!spoken) return base;
  if (!base.trim()) return spoken;
  return /\s$/.test(base) ? `${base}${spoken}` : `${base} ${spoken}`;
}

/**
 * Browser-only speech-to-text hook using Chrome's Web Speech API
 * (SpeechRecognition / webkitSpeechRecognition).
 */
export function useSpeechToText({ onTranscript, defaultLang = "en-IN" } = {}) {
  const supported = useSyncExternalStore(
    emptySubscribe,
    getClientSpeechSupported,
    () => false,
  );
  const [listening, setListening] = useState(false);
  const [lang, setLang] = useState(defaultLang);
  const [error, setError] = useState("");

  const recognitionRef = useRef(null);
  const baseTextRef = useRef("");
  const cancelledRef = useRef(false);
  const onTranscriptRef = useRef(onTranscript);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  const stopListening = useCallback(() => {
    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.stop();
      } catch {}
    }
    setListening(false);
  }, []);

  const cancelListening = useCallback(() => {
    cancelledRef.current = true;
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      try {
        rec.abort();
      } catch {}
    }
    setListening(false);
  }, []);

  const startListening = useCallback(
    (currentText = "") => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setError("Voice input requires Chrome, Edge, or Safari.");
        return false;
      }

      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {}
      }

      setError("");
      cancelledRef.current = false;
      baseTextRef.current = String(currentText || "");

      try {
        const rec = new Ctor();
        rec.lang = lang;
        rec.interimResults = true;
        rec.continuous = true;
        rec.maxAlternatives = 1;

        rec.onresult = (event) => {
          if (cancelledRef.current) return;
          let spoken = "";
          for (let i = 0; i < event.results.length; i += 1) {
            const alt = event.results[i]?.[0]?.transcript;
            if (alt) spoken += (spoken ? " " : "") + alt.trim();
          }
          const combined = joinTranscript(baseTextRef.current, spoken);
          onTranscriptRef.current?.(combined);
        };

        rec.onerror = (event) => {
          const errCode = event?.error || "";
          if (errCode === "aborted" || cancelledRef.current) return;
          setError(mapSpeechError(errCode));
          setListening(false);
        };

        rec.onend = () => {
          if (recognitionRef.current === rec) {
            recognitionRef.current = null;
          }
          setListening(false);
        };

        recognitionRef.current = rec;
        rec.start();
        setListening(true);
        return true;
      } catch (err) {
        setError(err?.message || "Could not start voice input.");
        setListening(false);
        return false;
      }
    },
    [lang],
  );

  const toggleListening = useCallback(
    (currentText = "") => {
      if (listening) {
        stopListening();
      } else {
        startListening(currentText);
      }
    },
    [listening, startListening, stopListening],
  );

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {}
        recognitionRef.current = null;
      }
    };
  }, []);

  return {
    supported,
    listening,
    lang,
    setLang,
    error,
    clearError: () => setError(""),
    startListening,
    stopListening,
    cancelListening,
    toggleListening,
  };
}
