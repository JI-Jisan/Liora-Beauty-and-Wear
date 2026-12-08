"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useCart } from "@/context/CartContext";
import { getImageUrl } from "@/lib/api";

const CALL_LIMIT_SECONDS = 240; // 4:00 minutes max per call
const GREETING_TEXT =
  "হ্যালো! আমি লিওরা বিউটি অ্যান্ড ওয়্যার থেকে অর্পিতা বলছি। আপনার স্কিনকেয়ার বা মেকআপের জন্য কী খুঁজছেন বলুন?";

const QUICK_VOICE_CHIPS = [
  "শীতের সেরা ময়েশ্চারাইজার কোনটা?",
  "ভালো সানস্ক্রিন দেখান",
  "ডেলিভারি চার্জ কত?",
];

export default function OrpitaSalesAgent() {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const { addToCart } = useCart();

  // Call lifecycle: "idle" | "calling" | "active"
  const [callPhase, setCallPhase] = useState("idle");
  // Agent turn state: "ringing" | "speaking" | "listening" | "thinking" | "muted"
  const [agentState, setAgentState] = useState("ringing");
  const [secondsLeft, setSecondsLeft] = useState(CALL_LIMIT_SECONDS);
  const [isMinimized, setIsMinimized] = useState(false);
  const [showBubble, setShowBubble] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [showTextInput, setShowTextInput] = useState(false);
  const [typedText, setTypedText] = useState("");

  // Dialogue & Co-browsing state
  const [subtitle, setSubtitle] = useState(GREETING_TEXT);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [history, setHistory] = useState([]);
  const [activeProduct, setActiveProduct] = useState(null);
  const [lastProducts, setLastProducts] = useState([]);
  const [speechSupported, setSpeechSupported] = useState(true);

  // Lip-sync & blink animation states
  const [mouthFrame, setMouthFrame] = useState(0);
  const [isBlinking, setIsBlinking] = useState(false);

  // Mutable refs for async audio/recognition callbacks
  const callPhaseRef = useRef("idle");
  const isMutedRef = useRef(false);
  const agentStateRef = useRef("ringing");
  const historyRef = useRef([]);
  const activeProductRef = useRef(null);
  const lastProductsRef = useRef([]);
  const pathnameRef = useRef(pathname);

  const audioRef = useRef(null);
  const audioCtxRef = useRef(null);
  const ringIntervalRef = useRef(null);
  const recognitionRef = useRef(null);
  const restartListenTimeoutRef = useRef(null);
  const interimFlushTimeoutRef = useRef(null);
  const latestInterimRef = useRef("");
  const isProcessingTurnRef = useRef(false);

  useEffect(() => {
    callPhaseRef.current = callPhase;
  }, [callPhase]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    agentStateRef.current = agentState;
  }, [agentState]);

  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  useEffect(() => {
    activeProductRef.current = activeProduct;
  }, [activeProduct]);

  useEffect(() => {
    lastProductsRef.current = lastProducts;
  }, [lastProducts]);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  // Check browser SpeechRecognition support on mount
  useEffect(() => {
    if (typeof window !== "undefined") {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) {
        setSpeechSupported(false);
        setShowTextInput(true);
      }
    }
  }, []);

  // Natural eye-blinking loop while call is open
  useEffect(() => {
    if (callPhase !== "active") return;
    const blinkTimer = setInterval(() => {
      setIsBlinking(true);
      setTimeout(() => setIsBlinking(false), 150);
    }, 3600);
    return () => clearInterval(blinkTimer);
  }, [callPhase]);

  // Lip-sync mouth animation while Orpita is speaking
  useEffect(() => {
    if (callPhase !== "active" || agentState !== "speaking") {
      setMouthFrame(0);
      return;
    }
    const lipTimer = setInterval(() => {
      setMouthFrame((prev) => (prev + 1) % 4);
    }, 115);
    return () => clearInterval(lipTimer);
  }, [callPhase, agentState]);

  // Stop any playing ringtone
  const stopRingtone = useCallback(() => {
    if (ringIntervalRef.current) {
      clearInterval(ringIntervalRef.current);
      ringIntervalRef.current = null;
    }
  }, []);

  // Play realistic dual-tone phone ring via Web Audio API
  const playPhoneRing = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") {
        ctx.resume();
      }

      const triggerBurst = () => {
        if (callPhaseRef.current !== "calling") return;
        const now = ctx.currentTime;
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();

        osc1.type = "sine";
        osc2.type = "sine";
        osc1.frequency.setValueAtTime(440, now);
        osc2.frequency.setValueAtTime(480, now);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.07, now + 0.04);
        gain.gain.setValueAtTime(0.07, now + 0.38);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);

        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ctx.destination);

        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + 0.46);
        osc2.stop(now + 0.46);
      };

      triggerBurst();
      ringIntervalRef.current = setInterval(triggerBurst, 750);
    } catch {
      // Ignore WebAudio autoplay restrictions
    }
  }, []);

  // Stop any active speech recognition safely
  const stopRecognition = useCallback(() => {
    if (restartListenTimeoutRef.current) {
      clearTimeout(restartListenTimeoutRef.current);
      restartListenTimeoutRef.current = null;
    }
    if (interimFlushTimeoutRef.current) {
      clearTimeout(interimFlushTimeoutRef.current);
      interimFlushTimeoutRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore already stopped
      }
      recognitionRef.current = null;
    }
  }, []);

  // Stop Orpita's current audio / browser TTS immediately
  const stopAudioPlayback = useCallback(() => {
    if (audioRef.current) {
      try {
        audioRef.current.onended = null;
        audioRef.current.onerror = null;
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {
        // Ignore
      }
    }
    if (typeof window !== "undefined" && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }, []);

  // Forward declaration ref for starting mic listener after speech ends
  const startListeningRef = useRef(() => {});
  const sendCustomerTurnRef = useRef(async () => {});

  // Play Orpita's Bangla Female Voice (MP3 URL or data URI, with SpeechSynthesis fallback)
  const playOrpitaVoice = useCallback(
    (textToSpeak, audioSrcUrl) => {
      if (callPhaseRef.current !== "active") return;

      stopRecognition();
      stopAudioPlayback();
      setSubtitle(textToSpeak);
      setLiveTranscript("");
      setAgentState("speaking");

      const onSpeechFinished = () => {
        if (callPhaseRef.current !== "active") return;
        if (isMutedRef.current) {
          setAgentState("muted");
        } else {
          startListeningRef.current();
        }
      };

      const fallbackBrowserSpeak = () => {
        if (typeof window !== "undefined" && window.speechSynthesis) {
          try {
            const utter = new SpeechSynthesisUtterance(textToSpeak);
            utter.lang = "bn-BD";
            utter.rate = 1.02;
            utter.pitch = 1.12;
            utter.onend = onSpeechFinished;
            utter.onerror = onSpeechFinished;
            window.speechSynthesis.speak(utter);
            return;
          } catch {
            // Fall through to timed subtitle read
          }
        }
        setTimeout(onSpeechFinished, 2400);
      };

      if (!audioSrcUrl) {
        fallbackBrowserSpeak();
        return;
      }

      try {
        if (!audioRef.current) {
          audioRef.current = new Audio();
        }
        const player = audioRef.current;
        player.preload = "auto";
        player.src = audioSrcUrl;
        player.playbackRate = 1.04; // Brisk, cheerful salesgirl cadence
        player.onended = onSpeechFinished;
        player.onerror = () => fallbackBrowserSpeak();

        const playPromise = player.play();
        if (playPromise !== undefined) {
          playPromise.catch(() => fallbackBrowserSpeak());
        }
      } catch {
        fallbackBrowserSpeak();
      }
    },
    [stopAudioPlayback, stopRecognition]
  );

  // Execute Co-Browsing Website Actions (Open Product / Add to Cart + Checkout / Open Collection)
  const executeCoBrowsingAction = useCallback(
    (action, targetProduct, targetUrl) => {
      if (!action || action === "none") return;

      if (action === "open_product" && targetProduct?._id) {
        router.push(`/products/${targetProduct._id}`);
      } else if (action === "checkout_product" && targetProduct?._id) {
        addToCart(targetProduct, 1);
        // On narrow mobile screens, compact the call card after a moment so checkout inputs are unobstructed
        if (typeof window !== "undefined" && window.innerWidth <= 640) {
          setTimeout(() => {
            if (callPhaseRef.current === "active") {
              setIsMinimized(true);
            }
          }, 2600);
        }
        router.push("/checkout?orpitaGuide=1");
        setTimeout(() => {
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("orpitaHighlightCheckout"));
          }
        }, 450);
      } else if (action === "open_url" && targetUrl) {
        router.push(targetUrl);
      }
    },
    [addToCart, router]
  );

  // Send customer's spoken or typed message to /api/orpita
  const sendCustomerTurn = useCallback(
    async (rawText) => {
      const cleanMsg = String(rawText || "").trim();
      if (!cleanMsg || isProcessingTurnRef.current || callPhaseRef.current !== "active") {
        return;
      }

      isProcessingTurnRef.current = true;
      stopRecognition();
      stopAudioPlayback();
      setLiveTranscript(cleanMsg);
      setAgentState("thinking");

      const updatedHistory = [
        ...historyRef.current.slice(-7),
        { role: "user", text: cleanMsg },
      ];
      setHistory(updatedHistory);

      try {
        const res = await fetch("/api/orpita", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: cleanMsg,
            history: updatedHistory,
            activeProduct: activeProductRef.current,
            lastProducts: lastProductsRef.current,
            currentPath: pathnameRef.current,
          }),
        });

        const data = await res.json();
        if (callPhaseRef.current !== "active") return;

        const replySpeech =
          data?.speech ||
          "একটু নেটওয়ার্ক সমস্যা হয়েছে, অনুগ্রহ করে আরেকবার বলুন আমি শুনছি।";

        if (data?.activeProduct) {
          setActiveProduct(data.activeProduct);
        }
        if (Array.isArray(data?.products) && data.products.length > 0) {
          setLastProducts(data.products);
        }

        setHistory((prev) => [
          ...prev.slice(-7),
          { role: "assistant", text: replySpeech },
        ]);

        // Perform Co-Browsing Navigation right as Orpita starts explaining!
        if (data?.action && data.action !== "none") {
          executeCoBrowsingAction(data.action, data.targetProduct, data.targetUrl);
        }

        const audioUrl =
          data?.audioBase64 ||
          `/api/orpita?tts=${encodeURIComponent(replySpeech.slice(0, 280))}`;
        playOrpitaVoice(replySpeech, audioUrl);
      } catch {
        if (callPhaseRef.current === "active") {
          const errSpeech = "নেটওয়ার্ক একটু ধীর আছে, অনুগ্রহ করে আরেকবার বলুন?";
          playOrpitaVoice(
            errSpeech,
            `/api/orpita?tts=${encodeURIComponent(errSpeech)}`
          );
        }
      } finally {
        isProcessingTurnRef.current = false;
      }
    },
    [executeCoBrowsingAction, playOrpitaVoice, stopAudioPlayback, stopRecognition]
  );

  useEffect(() => {
    sendCustomerTurnRef.current = sendCustomerTurn;
  }, [sendCustomerTurn]);

  // Start browser SpeechRecognition for continuous hands-free conversation
  const startListening = useCallback(() => {
    if (
      typeof window === "undefined" ||
      callPhaseRef.current !== "active" ||
      isMutedRef.current ||
      isProcessingTurnRef.current
    ) {
      return;
    }

    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setSpeechSupported(false);
      setShowTextInput(true);
      setAgentState("listening");
      return;
    }

    stopRecognition();
    latestInterimRef.current = "";
    setLiveTranscript("");
    setAgentState("listening");

    try {
      const recognition = new SR();
      recognition.lang = "bn-BD";
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event) => {
        let interim = "";
        let finalTranscript = "";

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || "";
          if (event.results[i].isFinal) {
            finalTranscript += piece;
          } else {
            interim += piece;
          }
        }

        if (finalTranscript.trim()) {
          latestInterimRef.current = "";
          if (interimFlushTimeoutRef.current) {
            clearTimeout(interimFlushTimeoutRef.current);
          }
          sendCustomerTurnRef.current(finalTranscript.trim());
          return;
        }

        if (interim.trim()) {
          latestInterimRef.current = interim.trim();
          setLiveTranscript(interim.trim());

          // Safety flush if mobile browser pauses without emitting isFinal
          if (interimFlushTimeoutRef.current) {
            clearTimeout(interimFlushTimeoutRef.current);
          }
          interimFlushTimeoutRef.current = setTimeout(() => {
            if (
              latestInterimRef.current &&
              callPhaseRef.current === "active" &&
              !isProcessingTurnRef.current
            ) {
              const captured = latestInterimRef.current;
              latestInterimRef.current = "";
              sendCustomerTurnRef.current(captured);
            }
          }, 1600);
        }
      };

      recognition.onerror = (event) => {
        const err = event?.error || "";
        if (err === "not-allowed" || err === "service-not-allowed") {
          setIsMuted(true);
          setShowTextInput(true);
          setAgentState("muted");
          return;
        }
      };

      recognition.onend = () => {
        if (
          callPhaseRef.current === "active" &&
          !isMutedRef.current &&
          !isProcessingTurnRef.current &&
          agentStateRef.current === "listening"
        ) {
          if (latestInterimRef.current) {
            const captured = latestInterimRef.current;
            latestInterimRef.current = "";
            sendCustomerTurnRef.current(captured);
            return;
          }
          restartListenTimeoutRef.current = setTimeout(() => {
            if (
              callPhaseRef.current === "active" &&
              !isMutedRef.current &&
              !isProcessingTurnRef.current &&
              agentStateRef.current === "listening"
            ) {
              startListeningRef.current();
            }
          }, 350);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setShowTextInput(true);
    }
  }, [stopRecognition]);

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  // End call cleanly and release mic + audio
  const endCall = useCallback(() => {
    callPhaseRef.current = "idle";
    isProcessingTurnRef.current = false;
    stopRingtone();
    stopRecognition();
    stopAudioPlayback();
    setCallPhase("idle");
    setAgentState("ringing");
    setIsMinimized(false);
    setLiveTranscript("");
  }, [stopAudioPlayback, stopRecognition, stopRingtone]);

  // 4-minute Call Countdown Timer (3:59 -> 0:00)
  useEffect(() => {
    if (callPhase !== "active") return;

    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          endCall();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [callPhase, endCall]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopRingtone();
      stopRecognition();
      stopAudioPlayback();
    };
  }, [stopAudioPlayback, stopRecognition, stopRingtone]);

  // Start Call when customer clicks Orpita launcher
  const startCall = () => {
    setShowBubble(false);
    setIsMinimized(false);
    setIsMuted(false);
    setSecondsLeft(CALL_LIMIT_SECONDS);
    setHistory([{ role: "assistant", text: GREETING_TEXT }]);
    setSubtitle(GREETING_TEXT);
    setLiveTranscript("");
    setCallPhase("calling");
    callPhaseRef.current = "calling";
    setAgentState("ringing");

    // Pre-unlock HTML5 Audio element during user gesture
    if (!audioRef.current && typeof window !== "undefined") {
      audioRef.current = new Audio();
    }

    playPhoneRing();

    // Auto-pickup after 1.25s realistic ring!
    setTimeout(() => {
      if (callPhaseRef.current !== "calling") return;
      stopRingtone();
      setCallPhase("active");
      callPhaseRef.current = "active";

      const cachedGreetingUrl = `/api/orpita?tts=${encodeURIComponent(GREETING_TEXT)}`;
      playOrpitaVoice(GREETING_TEXT, cachedGreetingUrl);
    }, 1250);
  };

  // Interrupt Orpita ("Stop talking") so customer can speak immediately
  const handleInterruptSpeech = () => {
    stopAudioPlayback();
    if (isMuted) {
      setIsMuted(false);
      isMutedRef.current = false;
    }
    setTimeout(() => startListeningRef.current(), 120);
  };

  // Toggle Microphone Mute
  const handleToggleMute = () => {
    if (isMuted) {
      setIsMuted(false);
      isMutedRef.current = false;
      if (agentState !== "speaking" && agentState !== "thinking") {
        setTimeout(() => startListeningRef.current(), 120);
      }
    } else {
      setIsMuted(true);
      isMutedRef.current = true;
      stopRecognition();
      if (agentState === "listening") {
        setAgentState("muted");
      }
    }
  };

  const handleTextSubmit = (e) => {
    e.preventDefault();
    if (!typedText.trim()) return;
    const msg = typedText.trim();
    setTypedText("");
    sendCustomerTurn(msg);
  };

  const formatTimer = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  // Don't render on printable invoice routes
  if (pathname.startsWith("/invoice")) {
    return null;
  }

  const isCheckoutPage = pathname === "/checkout";

  const statusLabel =
    callPhase === "calling"
      ? "Calling..."
      : agentState === "speaking"
      ? "Speaking..."
      : agentState === "thinking"
      ? "Checking stock..."
      : agentState === "muted"
      ? "Mic muted"
      : "Listening...";

  return (
    <>
      {/* ── 1. IDLE FLOATING BEAUTY ADVISOR LAUNCHER (BOTTOM-RIGHT) ── */}
      {callPhase === "idle" && (
        <div
          className={`liora-orpita-launcher-wrap ${
            isCheckoutPage ? "on-checkout" : ""
          }`}
        >
          {showBubble && !isCheckoutPage && (
            <div className="liora-orpita-callout" role="status">
              <button
                type="button"
                className="liora-orpita-callout-close"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowBubble(false);
                }}
                aria-label="Close message"
              >
                ×
              </button>
              <div onClick={startCall} style={{ cursor: "pointer" }}>
                স্কিনকেয়ার, শেড, দাম বা ডেলিভারি — সব প্রশ্নের উত্তর এক কলেই!{" "}
                <strong style={{ color: "#be123c", textDecoration: "underline" }}>
                  কল করুন
                </strong>
              </div>
              <span className="liora-orpita-callout-tail" />
            </div>
          )}

          <button
            type="button"
            onClick={startCall}
            className="liora-orpita-avatar-btn"
            aria-label="লিওরা এআই সেলসগার্ল অর্পিতাকে কল করুন"
          >
            <span className="liora-orpita-pulse-ring" />
            <div className="liora-orpita-mini-face">
              {/* Cute Illustrated Mini Orpita SVG */}
              <svg viewBox="0 0 80 80" width="54" height="54">
                <defs>
                  <linearGradient id="orpitaBg" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#fff1f2" />
                    <stop offset="100%" stopColor="#fecdd3" />
                  </linearGradient>
                </defs>
                <circle cx="40" cy="40" r="38" fill="url(#orpitaBg)" />
                {/* Back Hair */}
                <path
                  d="M18 44 C16 20, 64 20, 62 44 C62 58, 56 66, 40 66 C24 66, 18 58, 18 44 Z"
                  fill="#2d1b24"
                />
                {/* Shoulders / LIORA Burgundy Blazer */}
                <path
                  d="M16 74 C20 59, 60 59, 64 74 Z"
                  fill="#be123c"
                />
                <path d="M33 61 L40 71 L47 61 Z" fill="#fff1f2" />
                {/* Neck & Face */}
                <rect x="36" y="52" width="8" height="10" rx="3" fill="#f6c6ad" />
                <ellipse cx="40" cy="39" rx="15.5" ry="17" fill="#fbd3be" />
                {/* Front Hair Bangs */}
                <path
                  d="M24 36 C25 22, 55 22, 56 36 C51 29, 44 27, 37 29 C31 30, 27 33, 24 36 Z"
                  fill="#2d1b24"
                />
                {/* Blush Cheeks */}
                <circle cx="30.5" cy="43" r="3" fill="#fb7185" opacity="0.45" />
                <circle cx="49.5" cy="43" r="3" fill="#fb7185" opacity="0.45" />
                {/* Eyes */}
                <circle cx="34" cy="38.5" r="2.1" fill="#1e1b18" />
                <circle cx="46" cy="38.5" r="2.1" fill="#1e1b18" />
                <circle cx="34.7" cy="37.8" r="0.7" fill="#ffffff" />
                <circle cx="46.7" cy="37.8" r="0.7" fill="#ffffff" />
                {/* Bindi */}
                <circle cx="40" cy="34.2" r="1" fill="#be123c" />
                {/* Sweet Smile */}
                <path
                  d="M35.5 46 Q40 50 44.5 46"
                  fill="none"
                  stroke="#be123c"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                {/* Headset Band & Mic */}
                <path
                  d="M23 39 C23 21, 57 21, 57 39"
                  fill="none"
                  stroke="#881337"
                  strokeWidth="2.4"
                />
                <rect x="20.5" y="35" width="4.5" height="9" rx="2" fill="#e11d48" />
                <rect x="55" y="35" width="4.5" height="9" rx="2" fill="#e11d48" />
                <path
                  d="M57 42 Q55 50 45 49"
                  fill="none"
                  stroke="#881337"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
                <circle cx="44.5" cy="49" r="2" fill="#be123c" />
              </svg>
            </div>
            <span className="liora-orpita-online-dot" />
            <span className="liora-orpita-pill-tag">📞 অর্পিতা AI</span>
          </button>
        </div>
      )}

      {/* ── 2. MINIMIZED ACTIVE CALL BAR (UNOBSTRUCTED BROWSING / CHECKOUT) ── */}
      {callPhase !== "idle" && isMinimized && (
        <div className="liora-orpita-minimized-bar">
          <button
            type="button"
            onClick={() => setIsMinimized(false)}
            className="liora-orpita-min-expand"
          >
            <span className="liora-orpita-min-dot" />
            <div style={{ textAlign: "left" }}>
              <div style={{ fontSize: "12.5px", fontWeight: 800, color: "#ffffff" }}>
                অর্পিতা • {statusLabel}
              </div>
              <div
                style={{
                  fontSize: "10.5px",
                  color: "#ffe4e6",
                  maxWidth: "185px",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {liveTranscript || subtitle}
              </div>
            </div>
            <span className="liora-orpita-min-timer">{formatTimer(secondsLeft)}</span>
          </button>

          <button
            type="button"
            onClick={endCall}
            className="liora-orpita-min-hangup"
            aria-label="End call"
            title="কল কাটুন"
          >
            ✕
          </button>
        </div>
      )}

      {/* ── 3. FULL LIVE PHONE-CALL CARD (GADGET GARDEN STYLE IN LIORA BLUSH THEME) ── */}
      {callPhase !== "idle" && !isMinimized && (
        <div className="liora-orpita-call-card" role="dialog" aria-label="LIORA AI Salesgirl Orpita">
          {/* Top Phone Call Bar */}
          <div className="liora-orpita-header">
            <div style={{ display: "flex", alignItems: "center", gap: "9px" }}>
              <div className="liora-orpita-header-avatar">
                <span>👩‍💼</span>
                <span className="liora-orpita-live-dot" />
              </div>
              <div>
                <div className="liora-orpita-title">
                  Orpita <span style={{ fontWeight: 600, opacity: 0.9 }}>• অর্পিতা</span>
                </div>
                <div className="liora-orpita-status">
                  {agentState === "listening" && callPhase === "active" && (
                    <span className="liora-orpita-wave-dot" />
                  )}
                  {statusLabel}
                </div>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              {callPhase === "active" && (
                <span className="liora-orpita-timer-badge">
                  {formatTimer(secondsLeft)}
                </span>
              )}
              <button
                type="button"
                onClick={() => setIsMinimized(true)}
                className="liora-orpita-icon-btn"
                title="মিনিমাইজ করে পেজ দেখুন"
                aria-label="Minimize call card"
              >
                —
              </button>
              <button
                type="button"
                onClick={endCall}
                className="liora-orpita-icon-btn"
                title="কল শেষ করুন"
                aria-label="Close call"
              >
                ✕
              </button>
            </div>
          </div>

          {/* Cosmetics Boutique Stage + Animated Lip-Syncing Orpita */}
          <div className="liora-orpita-stage">
            {/* Background Cosmetics Shelves */}
            <svg
              viewBox="0 0 340 205"
              width="100%"
              height="100%"
              preserveAspectRatio="xMidYMid slice"
              style={{ display: "block" }}
            >
              <defs>
                <linearGradient id="boutiqueWall" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#fff1f2" />
                  <stop offset="65%" stopColor="#ffe4e6" />
                  <stop offset="100%" stopColor="#fecdd3" />
                </linearGradient>
                <linearGradient id="counterDesk" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#fffbfc" />
                  <stop offset="100%" stopColor="#fbcfe8" />
                </linearGradient>
              </defs>

              {/* Soft Blush Boutique Wall */}
              <rect width="340" height="205" fill="url(#boutiqueWall)" />

              {/* Left Cosmetics Shelf */}
              <rect x="14" y="40" width="84" height="5" rx="2.5" fill="#f43f5e" opacity="0.35" />
              {/* Skincare Bottles on Left Shelf */}
              <rect x="22" y="18" width="13" height="22" rx="3" fill="#38bdf8" />
              <rect x="25" y="13" width="7" height="5" rx="1" fill="#ffffff" />
              <rect x="41" y="21" width="15" height="19" rx="4" fill="#fb7185" />
              <rect x="62" y="16" width="11" height="24" rx="3" fill="#a78bfa" />
              <rect x="78" y="24" width="12" height="16" rx="3" fill="#f472b6" />

              <rect x="14" y="88" width="84" height="5" rx="2.5" fill="#f43f5e" opacity="0.35" />
              <rect x="20" y="68" width="18" height="20" rx="4" fill="#ffffff" stroke="#3b82f6" strokeWidth="2" />
              <rect x="44" y="64" width="12" height="24" rx="3" fill="#34d399" />
              <rect x="62" y="70" width="16" height="18" rx="4" fill="#fda4af" />

              {/* Right Cosmetics Shelf */}
              <rect x="242" y="40" width="84" height="5" rx="2.5" fill="#f43f5e" opacity="0.35" />
              <rect x="250" y="19" width="14" height="21" rx="3" fill="#f59e0b" />
              <rect x="270" y="15" width="12" height="25" rx="3" fill="#ec4899" />
              <rect x="288" y="23" width="17" height="17" rx="4" fill="#fff1f2" stroke="#e11d48" strokeWidth="1.5" />
              <rect x="310" y="18" width="10" height="22" rx="3" fill="#818cf8" />

              <rect x="242" y="88" width="84" height="5" rx="2.5" fill="#f43f5e" opacity="0.35" />
              {/* Hanging OPEN Boutique Sign */}
              <line x1="284" y1="93" x2="270" y2="108" stroke="#be123c" strokeWidth="1.3" />
              <line x1="284" y1="93" x2="298" y2="108" stroke="#be123c" strokeWidth="1.3" />
              <rect x="260" y="108" width="48" height="20" rx="5" fill="#be123c" />
              <text
                x="284"
                y="121.5"
                textAnchor="middle"
                fill="#ffffff"
                fontSize="9.5"
                fontWeight="800"
                letterSpacing="1"
              >
                OPEN
              </text>

              {/* Center LIORA Brand Emblem on Wall */}
              <rect
                x="118"
                y="10"
                width="104"
                height="20"
                rx="10"
                fill="#ffffff"
                opacity="0.82"
              />
              <text
                x="170"
                y="23.5"
                textAnchor="middle"
                fill="#9f1239"
                fontSize="9.5"
                fontWeight="900"
                letterSpacing="1.4"
              >
                LIORA BEAUTY
              </text>

              {/* ── ANIMATED ORPITA CHARACTER ── */}
              <g
                className={
                  agentState === "speaking" ? "liora-orpita-char-speaking" : "liora-orpita-char-idle"
                }
              >
                {/* Long Flowing Dark Hair Behind Shoulders */}
                <path
                  d="M132 95 C128 48, 212 48, 208 95 C209 124, 200 144, 170 144 C140 144, 131 124, 132 95 Z"
                  fill="#23141c"
                />

                {/* Neck */}
                <rect x="162" y="114" width="16" height="20" rx="6" fill="#f3c1a8" />

                {/* LIORA Royal Burgundy & Blush Beauty Advisor Outfit */}
                <path
                  d="M118 178 C123 134, 144 128, 170 128 C196 128, 217 134, 222 178 Z"
                  fill="#be123c"
                />
                {/* Inner Soft Pink Blouse Collar */}
                <path d="M153 128 L170 156 L187 128 Z" fill="#fff1f2" />
                {/* Blazer Lapels */}
                <path d="M146 129 L170 158 L158 164 L140 138 Z" fill="#9f1239" />
                <path d="M194 129 L170 158 L182 164 L200 138 Z" fill="#9f1239" />

                {/* Gold Name Tag ("ORPITA") */}
                <rect
                  x="182"
                  y="148"
                  width="26"
                  height="10"
                  rx="3"
                  fill="#fef08a"
                  stroke="#ca8a04"
                  strokeWidth="0.8"
                />
                <text
                  x="195"
                  y="155"
                  textAnchor="middle"
                  fill="#881337"
                  fontSize="5.5"
                  fontWeight="900"
                >
                  অর্পিতা
                </text>

                {/* Ears & Pearl Earrings */}
                <circle cx="141" cy="89" r="5" fill="#f5c6ae" />
                <circle cx="199" cy="89" r="5" fill="#f5c6ae" />
                <circle cx="141" cy="95" r="2.2" fill="#fff1f2" stroke="#f43f5e" strokeWidth="0.7" />
                <circle cx="199" cy="95" r="2.2" fill="#fff1f2" stroke="#f43f5e" strokeWidth="0.7" />

                {/* Face */}
                <ellipse cx="170" cy="86" rx="28" ry="31" fill="#fbd2bc" />

                {/* Styled Front Hair & Side Swoop */}
                <path
                  d="M141 81 C142 53, 198 53, 199 81 C191 68, 179 64, 165 66 C153 68, 146 74, 141 81 Z"
                  fill="#23141c"
                />

                {/* Soft Rose Cheek Blush */}
                <ellipse cx="152" cy="94" rx="5.5" ry="3.4" fill="#fb7185" opacity="0.42" />
                <ellipse cx="188" cy="94" rx="5.5" ry="3.4" fill="#fb7185" opacity="0.42" />

                {/* Eyebrows */}
                <path
                  d="M151 77 Q158 74 164 77"
                  fill="none"
                  stroke="#23141c"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
                <path
                  d="M176 77 Q182 74 189 77"
                  fill="none"
                  stroke="#23141c"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />

                {/* Small Burgundy Bindi */}
                <circle cx="170" cy="78" r="1.6" fill="#be123c" />

                {/* Eyes (Natural Blinking!) */}
                {isBlinking ? (
                  <>
                    <path
                      d="M152 85 Q158 88 164 85"
                      fill="none"
                      stroke="#23141c"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <path
                      d="M176 85 Q182 88 188 85"
                      fill="none"
                      stroke="#23141c"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  </>
                ) : (
                  <>
                    <ellipse cx="158" cy="85" rx="3.7" ry="4" fill="#1e1b18" />
                    <ellipse cx="182" cy="85" rx="3.7" ry="4" fill="#1e1b18" />
                    <circle cx="159.3" cy="83.6" r="1.3" fill="#ffffff" />
                    <circle cx="183.3" cy="83.6" r="1.3" fill="#ffffff" />
                  </>
                )}

                {/* Delicate Nose */}
                <path
                  d="M170 87 Q168 93 171 94"
                  fill="none"
                  stroke="#d99b7e"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />

                {/* Real-Time Lip-Syncing Mouth */}
                {mouthFrame === 0 && (
                  <path
                    d="M162 101 Q170 107 178 101"
                    fill="none"
                    stroke="#be123c"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                )}
                {mouthFrame === 1 && (
                  <ellipse
                    cx="170"
                    cy="103"
                    rx="5.5"
                    ry="3.2"
                    fill="#9f1239"
                    stroke="#e11d48"
                    strokeWidth="1.2"
                  />
                )}
                {mouthFrame === 2 && (
                  <ellipse
                    cx="170"
                    cy="103.5"
                    rx="7"
                    ry="5"
                    fill="#881337"
                    stroke="#e11d48"
                    strokeWidth="1.2"
                  />
                )}
                {mouthFrame === 3 && (
                  <ellipse
                    cx="170"
                    cy="103"
                    rx="4.2"
                    ry="2.5"
                    fill="#9f1239"
                    stroke="#e11d48"
                    strokeWidth="1.2"
                  />
                )}

                {/* Advisor Headset & Mic Boom */}
                <path
                  d="M139 86 C139 49, 201 49, 201 86"
                  fill="none"
                  stroke="#881337"
                  strokeWidth="3.2"
                />
                <rect x="135" y="79" width="7" height="15" rx="3.5" fill="#e11d48" />
                <rect x="198" y="79" width="7" height="15" rx="3.5" fill="#e11d48" />
                <path
                  d="M201 91 Q197 106 181 105"
                  fill="none"
                  stroke="#881337"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <circle cx="179.5" cy="105" r="2.8" fill="#be123c" />
              </g>

              {/* Foreground Cosmetics Counter Desk */}
              <rect x="0" y="172" width="340" height="33" fill="url(#counterDesk)" />
              <line x1="0" y1="172" x2="340" y2="172" stroke="#f43f5e" strokeWidth="1.5" opacity="0.4" />
              {/* Display Perfume & Lipstick on Counter */}
              <rect x="26" y="154" width="14" height="18" rx="3" fill="#fda4af" stroke="#be123c" strokeWidth="1" />
              <circle cx="33" cy="151" r="3" fill="#fbbf24" />
              <rect x="46" y="160" width="7" height="12" rx="1.5" fill="#be123c" />
            </svg>

            {/* Rolling Boutique Shutter Overlay During "Calling..." Phase */}
            {callPhase === "calling" && (
              <div className="liora-orpita-shutter">
                <div className="liora-orpita-shutter-badge">
                  <div style={{ fontSize: "22px", marginBottom: "4px" }}>📞</div>
                  <div style={{ fontWeight: 900, fontSize: "14px", color: "#881337" }}>
                    লিওরা বিউটি কাউন্টারে কল যাচ্ছে...
                  </div>
                  <div style={{ fontSize: "11.5px", color: "#be123c", marginTop: "2px" }}>
                    অর্পিতা কল রিসিভ করছেন
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Live Bangla Subtitle & Voice Feedback Area */}
          <div className="liora-orpita-dialogue-box">
            <div className="liora-orpita-subtitle-text">{subtitle}</div>

            {/* Customer's Live Voice Transcript / Listening Prompt */}
            {callPhase === "active" && (
              <div className="liora-orpita-user-voice-bar">
                {agentState === "listening" ? (
                  <div className="liora-orpita-listening-indicator">
                    <span className="liora-mic-pulse" />
                    <span>
                      {liveTranscript ? (
                        <strong style={{ color: "#0f172a" }}>“{liveTranscript}”</strong>
                      ) : (
                        "বলুন, অর্পিতা শুনছেন... (যেমন: সানস্ক্রিন দেখান)"
                      )}
                    </span>
                  </div>
                ) : agentState === "thinking" ? (
                  <div className="liora-orpita-listening-indicator">
                    <span>✨ অর্পিতা স্টোরের আসল স্টক চেক করছেন...</span>
                  </div>
                ) : agentState === "muted" ? (
                  <div className="liora-orpita-listening-indicator" style={{ color: "#dc2626" }}>
                    <span>🔇 মাইক্রোফোন মিউট করা আছে (নিচে লিখে বা আনমিউট করে বলুন)</span>
                  </div>
                ) : (
                  <div className="liora-orpita-listening-indicator" style={{ color: "#be123c" }}>
                    <span>🔊 অর্পিতা কথা বলছেন...</span>
                  </div>
                )}
              </div>
            )}

            {/* Active Discussed Product Mini Co-Browsing Card */}
            {activeProduct && callPhase === "active" && (
              <div className="liora-orpita-product-chip">
                {activeProduct.image && (
                  <img
                    src={getImageUrl(activeProduct.image)}
                    alt={activeProduct.name}
                    className="liora-orpita-product-img"
                  />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="liora-orpita-product-name">{activeProduct.name}</div>
                  <div className="liora-orpita-product-price">
                    ৳{activeProduct.offerPrice}
                    {activeProduct.originalPrice > activeProduct.offerPrice && (
                      <span className="liora-orpita-product-old">
                        ৳{activeProduct.originalPrice}
                      </span>
                    )}
                  </div>
                </div>
                <div style={{ display: "flex", gap: "5px", flexShrink: 0 }}>
                  <button
                    type="button"
                    onClick={() =>
                      executeCoBrowsingAction("open_product", activeProduct, null)
                    }
                    className="liora-orpita-mini-btn-outline"
                  >
                    দেখুন
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      executeCoBrowsingAction("checkout_product", activeProduct, null)
                    }
                    className="liora-orpita-mini-btn-fill"
                  >
                    অর্ডার
                  </button>
                </div>
              </div>
            )}

            {/* Quick Voice Suggestion Chips (1-Tap Fallback) */}
            {callPhase === "active" && history.length <= 2 && !activeProduct && (
              <div className="liora-orpita-quick-chips">
                {QUICK_VOICE_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => sendCustomerTurn(chip)}
                    className="liora-orpita-chip-btn"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}

            {/* Optional Text Fallback Input */}
            {showTextInput && callPhase === "active" && (
              <form onSubmit={handleTextSubmit} className="liora-orpita-text-form">
                <input
                  type="text"
                  value={typedText}
                  onChange={(e) => setTypedText(e.target.value)}
                  placeholder="মুখে বলুন অথবা এখানে লিখুন..."
                  className="liora-orpita-text-input"
                />
                <button
                  type="submit"
                  disabled={!typedText.trim() || agentState === "thinking"}
                  className="liora-orpita-text-send"
                >
                  ➤
                </button>
              </form>
            )}
          </div>

          {/* Phone Call Action Buttons Footer */}
          <div className="liora-orpita-controls">
            {agentState === "speaking" ? (
              <button
                type="button"
                onClick={handleInterruptSpeech}
                className="liora-orpita-secondary-btn"
              >
                ✋ থামুন, আমি বলব
              </button>
            ) : (
              <button
                type="button"
                onClick={handleToggleMute}
                className={`liora-orpita-secondary-btn ${isMuted ? "is-muted" : ""}`}
              >
                {isMuted ? "🎙️ আনমিউট" : "🔇 মিউট"}
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowTextInput((v) => !v)}
              className="liora-orpita-kbd-btn"
              title="লিখে কথা বলুন"
              aria-label="Toggle keyboard input"
            >
              ⌨️
            </button>

            <button
              type="button"
              onClick={endCall}
              className="liora-orpita-end-btn"
            >
              📞 কল কাটুন
            </button>
          </div>

          <div className="liora-orpita-privacy">
            আপনার ভয়েস রেকর্ড করা হয় না • LIORA Live Beauty Advisor
          </div>
        </div>
      )}

      <style jsx global>{`
        .liora-orpita-launcher-wrap {
          position: fixed;
          right: 20px;
          bottom: 84px;
          z-index: 9995;
          display: flex;
          align-items: flex-end;
          gap: 10px;
        }
        .liora-orpita-launcher-wrap.on-checkout {
          bottom: 24px;
        }
        .liora-orpita-callout {
          position: relative;
          max-width: 228px;
          background: #ffffff;
          color: #1e293b;
          border: 1.5px solid #fda4af;
          border-radius: 16px;
          padding: 10px 24px 10px 13px;
          font-size: 12.5px;
          line-height: 1.45;
          font-weight: 600;
          box-shadow: 0 10px 28px rgba(190, 18, 60, 0.16);
          animation: orpitaFloatIn 0.35s ease-out;
        }
        .liora-orpita-callout-close {
          position: absolute;
          top: 4px;
          right: 6px;
          border: none;
          background: transparent;
          color: #94a3b8;
          font-size: 15px;
          font-weight: 800;
          cursor: pointer;
          line-height: 1;
          padding: 2px 4px;
        }
        .liora-orpita-callout-tail {
          position: absolute;
          right: -7px;
          bottom: 18px;
          width: 12px;
          height: 12px;
          background: #ffffff;
          border-right: 1.5px solid #fda4af;
          border-bottom: 1.5px solid #fda4af;
          transform: rotate(-45deg);
        }
        .liora-orpita-avatar-btn {
          position: relative;
          width: 64px;
          height: 64px;
          border-radius: 50%;
          border: 2.5px solid #fb7185;
          background: linear-gradient(135deg, #fff1f2, #ffe4e6);
          padding: 0;
          cursor: pointer;
          box-shadow: 0 10px 26px rgba(225, 29, 72, 0.32);
          display: flex;
          align-items: center;
          justify-content: center;
          transition: transform 0.22s ease, box-shadow 0.22s ease;
        }
        .liora-orpita-avatar-btn:hover {
          transform: translateY(-3px) scale(1.04);
          box-shadow: 0 14px 32px rgba(225, 29, 72, 0.44);
        }
        .liora-orpita-mini-face {
          width: 56px;
          height: 56px;
          border-radius: 50%;
          overflow: hidden;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .liora-orpita-pulse-ring {
          position: absolute;
          inset: -4px;
          border-radius: 50%;
          border: 2px solid rgba(225, 29, 72, 0.45);
          animation: orpitaRingPulse 2.2s infinite;
          pointer-events: none;
        }
        .liora-orpita-online-dot {
          position: absolute;
          top: 2px;
          right: 2px;
          width: 13px;
          height: 13px;
          border-radius: 50%;
          background: #10b981;
          border: 2px solid #ffffff;
          box-shadow: 0 0 8px rgba(16, 185, 129, 0.8);
        }
        .liora-orpita-pill-tag {
          position: absolute;
          bottom: -9px;
          left: 50%;
          transform: translateX(-50%);
          background: linear-gradient(135deg, #e11d48, #9f1239);
          color: #ffffff;
          font-size: 9.5px;
          font-weight: 800;
          white-space: nowrap;
          padding: 2px 8px;
          border-radius: 999px;
          border: 1.5px solid #ffffff;
          box-shadow: 0 3px 8px rgba(159, 18, 57, 0.3);
        }

        /* Active Call Card */
        .liora-orpita-call-card {
          position: fixed;
          right: 20px;
          bottom: 20px;
          z-index: 10002;
          width: min(355px, calc(100vw - 24px));
          background: #ffffff;
          border-radius: 22px;
          border: 1.5px solid #fecdd3;
          box-shadow: 0 24px 60px rgba(15, 23, 42, 0.28),
            0 6px 24px rgba(225, 29, 72, 0.2);
          overflow: hidden;
          display: flex;
          flex-direction: column;
          animation: orpitaFloatIn 0.28s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .liora-orpita-header {
          background: linear-gradient(135deg, #be123c 0%, #e11d48 55%, #f43f5e 100%);
          color: #ffffff;
          padding: 11px 13px;
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .liora-orpita-header-avatar {
          position: relative;
          width: 34px;
          height: 34px;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.2);
          border: 1.5px solid rgba(255, 255, 255, 0.7);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 17px;
        }
        .liora-orpita-live-dot {
          position: absolute;
          bottom: -1px;
          right: -1px;
          width: 10px;
          height: 10px;
          border-radius: 50%;
          background: #22c55e;
          border: 1.5px solid #ffffff;
        }
        .liora-orpita-title {
          font-size: 13.5px;
          font-weight: 900;
          line-height: 1.15;
        }
        .liora-orpita-status {
          font-size: 11px;
          color: #ffe4e6;
          font-weight: 600;
          display: flex;
          align-items: center;
          gap: 5px;
          margin-top: 1px;
        }
        .liora-orpita-wave-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #4ade80;
          box-shadow: 0 0 8px #4ade80;
          animation: orpitaBlinkDot 1s infinite;
        }
        .liora-orpita-timer-badge {
          background: rgba(136, 19, 55, 0.55);
          border: 1px solid rgba(255, 255, 255, 0.35);
          color: #ffffff;
          font-size: 11.5px;
          font-weight: 800;
          padding: 3px 8px;
          border-radius: 999px;
          font-variant-numeric: tabular-nums;
        }
        .liora-orpita-icon-btn {
          width: 27px;
          height: 27px;
          border-radius: 50%;
          border: none;
          background: rgba(255, 255, 255, 0.18);
          color: #ffffff;
          font-size: 12px;
          font-weight: 800;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .liora-orpita-icon-btn:hover {
          background: rgba(255, 255, 255, 0.3);
        }

        /* Boutique Stage */
        .liora-orpita-stage {
          position: relative;
          width: 100%;
          height: 192px;
          background: #fff1f2;
          border-bottom: 1px solid #fecdd3;
          overflow: hidden;
        }
        .liora-orpita-char-idle {
          animation: orpitaBreathe 3.4s ease-in-out infinite;
          transform-origin: 170px 160px;
        }
        .liora-orpita-char-speaking {
          animation: orpitaTalkBob 0.65s ease-in-out infinite;
          transform-origin: 170px 160px;
        }
        .liora-orpita-shutter {
          position: absolute;
          inset: 0;
          background: repeating-linear-gradient(
            180deg,
            #ffe4e6 0px,
            #ffe4e6 12px,
            #fecdd3 12px,
            #fecdd3 15px
          );
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
        }
        .liora-orpita-shutter-badge {
          background: rgba(255, 255, 255, 0.94);
          border: 1.5px solid #fda4af;
          border-radius: 16px;
          padding: 14px 18px;
          text-align: center;
          box-shadow: 0 8px 24px rgba(190, 18, 60, 0.15);
        }

        /* Dialogue & Co-browsing Section */
        .liora-orpita-dialogue-box {
          padding: 11px 13px 8px;
          background: #fffafb;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .liora-orpita-subtitle-text {
          font-size: 13px;
          line-height: 1.48;
          color: #1e293b;
          font-weight: 600;
          background: #ffffff;
          border: 1px solid #ffe4e6;
          border-radius: 12px;
          padding: 9px 11px;
          max-height: 86px;
          overflow-y: auto;
        }
        .liora-orpita-user-voice-bar {
          font-size: 11.5px;
          color: #475569;
          padding: 4px 8px;
          background: #fff1f2;
          border-radius: 8px;
        }
        .liora-orpita-listening-indicator {
          display: flex;
          align-items: center;
          gap: 7px;
          font-weight: 600;
        }
        .liora-mic-pulse {
          width: 9px;
          height: 9px;
          border-radius: 50%;
          background: #10b981;
          flex-shrink: 0;
          box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.7);
          animation: orpitaMicPulse 1.3s infinite;
        }

        /* Active Product Chip */
        .liora-orpita-product-chip {
          display: flex;
          align-items: center;
          gap: 8px;
          background: #ffffff;
          border: 1.5px solid #fecdd3;
          border-radius: 11px;
          padding: 6px 8px;
        }
        .liora-orpita-product-img {
          width: 36px;
          height: 36px;
          border-radius: 7px;
          object-fit: cover;
          border: 1px solid #ffe4e6;
          flex-shrink: 0;
        }
        .liora-orpita-product-name {
          font-size: 11.5px;
          font-weight: 700;
          color: #0f172a;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .liora-orpita-product-price {
          font-size: 12px;
          font-weight: 900;
          color: #be123c;
          display: flex;
          align-items: center;
          gap: 5px;
        }
        .liora-orpita-product-old {
          font-size: 10.5px;
          color: #94a3b8;
          text-decoration: line-through;
          font-weight: 500;
        }
        .liora-orpita-mini-btn-outline {
          border: 1px solid #fda4af;
          background: #fff1f2;
          color: #be123c;
          font-size: 11px;
          font-weight: 800;
          padding: 4px 8px;
          border-radius: 7px;
          cursor: pointer;
        }
        .liora-orpita-mini-btn-fill {
          border: none;
          background: linear-gradient(135deg, #e11d48, #be123c);
          color: #ffffff;
          font-size: 11px;
          font-weight: 800;
          padding: 4px 9px;
          border-radius: 7px;
          cursor: pointer;
        }

        /* Quick Chips & Text Fallback */
        .liora-orpita-quick-chips {
          display: flex;
          flex-wrap: wrap;
          gap: 5px;
        }
        .liora-orpita-chip-btn {
          border: 1px solid #fecdd3;
          background: #ffffff;
          color: #9f1239;
          font-size: 11px;
          font-weight: 700;
          padding: 4px 9px;
          border-radius: 999px;
          cursor: pointer;
        }
        .liora-orpita-chip-btn:hover {
          background: #ffe4e6;
        }
        .liora-orpita-text-form {
          display: flex;
          gap: 6px;
        }
        .liora-orpita-text-input {
          flex: 1;
          border: 1.5px solid #fda4af;
          border-radius: 999px;
          padding: 6px 12px;
          font-size: 12px;
          outline: none;
          color: #0f172a;
          background: #ffffff;
        }
        .liora-orpita-text-send {
          width: 32px;
          height: 32px;
          border-radius: 50%;
          border: none;
          background: #e11d48;
          color: #ffffff;
          font-size: 13px;
          cursor: pointer;
          flex-shrink: 0;
        }

        /* Controls Footer */
        .liora-orpita-controls {
          display: flex;
          align-items: center;
          gap: 7px;
          padding: 8px 13px 6px;
          background: #ffffff;
          border-top: 1px solid #ffe4e6;
        }
        .liora-orpita-secondary-btn {
          flex: 1;
          border: 1.5px solid #fecdd3;
          background: #fff1f2;
          color: #9f1239;
          font-size: 12px;
          font-weight: 800;
          padding: 8px 10px;
          border-radius: 11px;
          cursor: pointer;
        }
        .liora-orpita-secondary-btn.is-muted {
          background: #fef2f2;
          border-color: #fca5a5;
          color: #dc2626;
        }
        .liora-orpita-kbd-btn {
          width: 36px;
          height: 36px;
          border-radius: 10px;
          border: 1.5px solid #e2e8f0;
          background: #f8fafc;
          cursor: pointer;
          font-size: 15px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .liora-orpita-end-btn {
          flex: 1;
          border: none;
          background: linear-gradient(135deg, #ef4444, #dc2626);
          color: #ffffff;
          font-size: 12px;
          font-weight: 800;
          padding: 8px 12px;
          border-radius: 11px;
          cursor: pointer;
          box-shadow: 0 4px 12px rgba(220, 38, 38, 0.3);
        }
        .liora-orpita-privacy {
          text-align: center;
          font-size: 10px;
          color: #94a3b8;
          padding: 0 12px 9px;
          background: #ffffff;
        }

        /* Minimized Bar */
        .liora-orpita-minimized-bar {
          position: fixed;
          right: 16px;
          bottom: 82px;
          z-index: 10002;
          background: linear-gradient(135deg, #9f1239, #e11d48);
          border: 1.5px solid #fda4af;
          border-radius: 999px;
          padding: 6px 8px 6px 12px;
          display: flex;
          align-items: center;
          gap: 8px;
          box-shadow: 0 12px 28px rgba(190, 18, 60, 0.35);
        }
        .liora-orpita-min-expand {
          border: none;
          background: transparent;
          display: flex;
          align-items: center;
          gap: 8px;
          cursor: pointer;
          padding: 0;
        }
        .liora-orpita-min-dot {
          width: 10px;
          height: 10px;
          border-radius: 50%;
          background: #4ade80;
          box-shadow: 0 0 8px #4ade80;
          flex-shrink: 0;
        }
        .liora-orpita-min-timer {
          background: rgba(0, 0, 0, 0.25);
          color: #ffffff;
          font-size: 11px;
          font-weight: 800;
          padding: 2px 7px;
          border-radius: 999px;
        }
        .liora-orpita-min-hangup {
          width: 26px;
          height: 26px;
          border-radius: 50%;
          border: none;
          background: #ef4444;
          color: #ffffff;
          font-size: 12px;
          font-weight: 900;
          cursor: pointer;
        }

        @keyframes orpitaFloatIn {
          from {
            opacity: 0;
            transform: translateY(14px) scale(0.96);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
        @keyframes orpitaRingPulse {
          0% {
            transform: scale(0.95);
            opacity: 0.8;
          }
          70% {
            transform: scale(1.18);
            opacity: 0;
          }
          100% {
            transform: scale(1.18);
            opacity: 0;
          }
        }
        @keyframes orpitaMicPulse {
          0% {
            box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.65);
          }
          70% {
            box-shadow: 0 0 0 7px rgba(16, 185, 129, 0);
          }
          100% {
            box-shadow: 0 0 0 0 rgba(16, 185, 129, 0);
          }
        }
        @keyframes orpitaBreathe {
          0%,
          100% {
            transform: translateY(0px);
          }
          50% {
            transform: translateY(-2px);
          }
        }
        @keyframes orpitaTalkBob {
          0%,
          100% {
            transform: translateY(0px) rotate(0deg);
          }
          50% {
            transform: translateY(-1.8px) rotate(0.6deg);
          }
        }
        @keyframes orpitaBlinkDot {
          0%,
          100% {
            opacity: 1;
          }
          50% {
            opacity: 0.35;
          }
        }

        @media (max-width: 768px) {
          .liora-orpita-launcher-wrap {
            right: 14px;
            bottom: calc(76px + env(safe-area-inset-bottom, 8px));
          }
          .liora-orpita-launcher-wrap.on-checkout {
            bottom: calc(76px + env(safe-area-inset-bottom, 8px));
          }
          .liora-orpita-callout {
            max-width: 190px;
            font-size: 11.5px;
            padding: 8px 20px 8px 11px;
          }
          .liora-orpita-avatar-btn {
            width: 56px;
            height: 56px;
          }
          .liora-orpita-mini-face {
            width: 48px;
            height: 48px;
          }
          .liora-orpita-call-card {
            right: 12px;
            bottom: calc(68px + env(safe-area-inset-bottom, 6px));
            width: calc(100vw - 24px);
            max-width: 350px;
          }
          .liora-orpita-stage {
            height: 170px;
          }
        }
      `}</style>
    </>
  );
}
