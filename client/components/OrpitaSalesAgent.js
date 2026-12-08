"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useCart } from "@/context/CartContext";
import { useAuth } from "@/components/AuthProvider";
import { getImageUrl } from "@/lib/api";

const CALL_LIMIT_SECONDS = 240; // 4:00 minutes max per call
const GREETING_TEXT =
  "হ্যালো! আমি লিওরা বিউটি অ্যান্ড ওয়্যার থেকে অর্পিতা বলছি। আপনার ত্বক বা চুলের কী সমস্যা হচ্ছে, অথবা কোন প্রোডাক্ট খুঁজছেন আমাকে বলুন?";

const QUICK_VOICE_CHIPS = [
  "মুখে ব্রণ ও দাগ হচ্ছে কী করব?",
  "শীতের ড্রাই স্কিনের ময়েশ্চারাইজার",
  "ভালো সানস্ক্রিন দেখান",
];

export default function OrpitaSalesAgent() {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const { addToCart } = useCart();
  const { isAdmin, role } = useAuth();

  const [hasMounted, setHasMounted] = useState(false);

  // Call lifecycle: "idle" | "calling" | "active"
  const [callPhase, setCallPhase] = useState("idle");
  // Agent turn state: "ringing" | "speaking" | "listening" | "thinking" | "muted"
  const [agentState, setAgentState] = useState("ringing");
  const [secondsLeft, setSecondsLeft] = useState(CALL_LIMIT_SECONDS);
  const [isMinimized, setIsMinimized] = useState(false);
  const [showBubble, setShowBubble] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [micLang, setMicLang] = useState("bn-BD"); // "bn-BD" | "en-US"
  const [typedText, setTypedText] = useState("");

  // Dialogue & Co-browsing state
  const [subtitle, setSubtitle] = useState(GREETING_TEXT);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [history, setHistory] = useState([]);
  const [activeProduct, setActiveProduct] = useState(null);
  const [lastProducts, setLastProducts] = useState([]);

  // Lip-sync & blink animation states
  const [mouthFrame, setMouthFrame] = useState(0);
  const [isBlinking, setIsBlinking] = useState(false);

  // Mutable refs for async audio/recognition callbacks
  const callPhaseRef = useRef("idle");
  const isMutedRef = useRef(false);
  const micLangRef = useRef("bn-BD");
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
    setHasMounted(true);
  }, []);

  useEffect(() => {
    callPhaseRef.current = callPhase;
  }, [callPhase]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    micLangRef.current = micLang;
  }, [micLang]);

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

  const stopRingtone = useCallback(() => {
    if (ringIntervalRef.current) {
      clearInterval(ringIntervalRef.current);
      ringIntervalRef.current = null;
    }
  }, []);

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

  const startListeningRef = useRef(() => {});
  const sendCustomerTurnRef = useRef(async () => {});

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
            // Fall through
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
        player.playbackRate = 1.04;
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

  const executeCoBrowsingAction = useCallback(
    (action, targetProduct, targetUrl) => {
      if (!action || action === "none") return;

      if (action === "open_product" && targetProduct?._id) {
        router.push(`/products/${targetProduct._id}`);
      } else if (action === "checkout_product" && targetProduct?._id) {
        addToCart(targetProduct, 1);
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
          cache: "no-store",
          body: JSON.stringify({
            message: cleanMsg,
            history: updatedHistory,
            activeProduct: activeProductRef.current,
            lastProducts: lastProductsRef.current,
            currentPath: pathnameRef.current,
          }),
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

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

        if (data?.action && data.action !== "none") {
          executeCoBrowsingAction(data.action, data.targetProduct, data.targetUrl);
        }

        // Always prefer un-cached inline base64 MP3; append cache-buster if falling back to GET
        const audioUrl =
          data?.audioBase64 ||
          `/api/orpita?tts=${encodeURIComponent(replySpeech.slice(0, 280))}&cb=${Date.now()}`;
        playOrpitaVoice(replySpeech, audioUrl);
      } catch {
        if (callPhaseRef.current === "active") {
          const errSpeech = "নেটওয়ার্ক একটু ধীর আছে, অনুগ্রহ করে আরেকবার বলুন বা নিচে লিখুন।";
          playOrpitaVoice(
            errSpeech,
            `/api/orpita?tts=${encodeURIComponent(errSpeech)}&cb=${Date.now()}`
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
      setAgentState("listening");
      return;
    }

    stopRecognition();
    latestInterimRef.current = "";
    setLiveTranscript("");
    setAgentState("listening");

    try {
      const recognition = new SR();
      recognition.lang = micLangRef.current || "bn-BD";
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
          }, 1500);
        }
      };

      recognition.onerror = (event) => {
        const err = event?.error || "";
        if (err === "not-allowed" || err === "service-not-allowed") {
          setIsMuted(true);
          isMutedRef.current = true;
          setAgentState("muted");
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
      // Text bar is always available below
    }
  }, [stopRecognition]);

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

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

  useEffect(() => {
    return () => {
      stopRingtone();
      stopRecognition();
      stopAudioPlayback();
    };
  }, [stopAudioPlayback, stopRecognition, stopRingtone]);

  // ── STRICT ADMIN-ONLY ACCESS RESTRICTION ──
  // Orpita is strictly visible ONLY to logged-in Admins (both on /admin and storefront).
  // Regular customers cannot see or invoke Orpita.
  const isUserAdmin =
    hasMounted &&
    (isAdmin ||
      role === "admin" ||
      (pathname.startsWith("/admin") && pathname !== "/admin/login") ||
      (typeof window !== "undefined" &&
        (localStorage.getItem("jt_user_role") === "admin" ||
          localStorage.getItem("jt_admin_logged_in") === "true" ||
          Boolean(localStorage.getItem("jt_admin_token")))));

  if (!isUserAdmin || pathname.startsWith("/invoice")) {
    return null;
  }

  // Start Call when Admin clicks Orpita launcher
  const startCall = async () => {
    setShowBubble(false);
    setIsMinimized(false);
    setIsMuted(false);
    isMutedRef.current = false;
    setSecondsLeft(CALL_LIMIT_SECONDS);
    setHistory([{ role: "assistant", text: GREETING_TEXT }]);
    setSubtitle(GREETING_TEXT);
    setLiveTranscript("");
    setCallPhase("calling");
    callPhaseRef.current = "calling";
    setAgentState("ringing");

    // Pre-unlock HTML5 Audio & Mic permission during direct click gesture
    if (!audioRef.current && typeof window !== "undefined") {
      audioRef.current = new Audio();
    }
    if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((stream) => {
          stream.getTracks().forEach((t) => t.stop());
        })
        .catch(() => {
          // User denied mic; text box remains ready
        });
    }

    playPhoneRing();

    // Fetch un-cached greeting MP3 via POST in parallel with phone ring
    const greetingPromise = fetch("/api/orpita", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ isGreeting: true }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);

    setTimeout(async () => {
      if (callPhaseRef.current !== "calling") return;
      const greetData = await greetingPromise;
      if (callPhaseRef.current !== "calling") return;

      stopRingtone();
      setCallPhase("active");
      callPhaseRef.current = "active";

      const greetAudio =
        greetData?.audioBase64 ||
        `/api/orpita?tts=${encodeURIComponent(GREETING_TEXT)}&cb=${Date.now()}`;
      playOrpitaVoice(GREETING_TEXT, greetAudio);
    }, 1150);
  };

  const handleInterruptSpeech = () => {
    stopAudioPlayback();
    if (isMuted) {
      setIsMuted(false);
      isMutedRef.current = false;
    }
    setTimeout(() => startListeningRef.current(), 120);
  };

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

  const handleToggleMicLang = () => {
    const next = micLang === "bn-BD" ? "en-US" : "bn-BD";
    setMicLang(next);
    micLangRef.current = next;
    if (callPhaseRef.current === "active" && agentStateRef.current === "listening") {
      stopRecognition();
      setTimeout(() => startListeningRef.current(), 150);
    }
  };

  const handleTextSubmit = (e) => {
    e.preventDefault();
    if (!typedText.trim() || agentState === "thinking") return;
    const msg = typedText.trim();
    setTypedText("");
    sendCustomerTurn(msg);
  };

  const formatTimer = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  const isCheckoutOrAdmin = pathname === "/checkout" || pathname.startsWith("/admin");

  const statusLabel =
    callPhase === "calling"
      ? "Calling..."
      : agentState === "speaking"
      ? "Speaking..."
      : agentState === "thinking"
      ? "Solving & checking stock..."
      : agentState === "muted"
      ? "Mic muted"
      : "Listening...";

  return (
    <>
      {/* ── 1. IDLE FLOATING BEAUTY ADVISOR LAUNCHER (ADMIN ONLY) ── */}
      {callPhase === "idle" && (
        <div
          className={`liora-orpita-launcher-wrap ${
            isCheckoutOrAdmin ? "on-checkout" : ""
          }`}
        >
          {showBubble && pathname !== "/checkout" && (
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
                <span
                  style={{
                    display: "inline-block",
                    background: "#ffe4e6",
                    color: "#9f1239",
                    fontSize: "9.5px",
                    fontWeight: 800,
                    padding: "1px 6px",
                    borderRadius: "4px",
                    marginBottom: "3px",
                  }}
                >
                  🔒 ADMIN ONLY
                </span>
                <br />
                স্কিনকেয়ার সমাধান, দাম বা অর্ডার — এক কলেই অর্পিতাকে টেস্ট করুন!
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
              <svg viewBox="0 0 80 80" width="54" height="54">
                <defs>
                  <linearGradient id="orpitaBg" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#fff1f2" />
                    <stop offset="100%" stopColor="#fecdd3" />
                  </linearGradient>
                </defs>
                <circle cx="40" cy="40" r="38" fill="url(#orpitaBg)" />
                <path
                  d="M18 44 C16 20, 64 20, 62 44 C62 58, 56 66, 40 66 C24 66, 18 58, 18 44 Z"
                  fill="#2d1b24"
                />
                <path d="M16 74 C20 59, 60 59, 64 74 Z" fill="#be123c" />
                <path d="M33 61 L40 71 L47 61 Z" fill="#fff1f2" />
                <rect x="36" y="52" width="8" height="10" rx="3" fill="#f6c6ad" />
                <ellipse cx="40" cy="39" rx="15.5" ry="17" fill="#fbd3be" />
                <path
                  d="M24 36 C25 22, 55 22, 56 36 C51 29, 44 27, 37 29 C31 30, 27 33, 24 36 Z"
                  fill="#2d1b24"
                />
                <circle cx="30.5" cy="43" r="3" fill="#fb7185" opacity="0.45" />
                <circle cx="49.5" cy="43" r="3" fill="#fb7185" opacity="0.45" />
                <circle cx="34" cy="38.5" r="2.1" fill="#1e1b18" />
                <circle cx="46" cy="38.5" r="2.1" fill="#1e1b18" />
                <circle cx="34.7" cy="37.8" r="0.7" fill="#ffffff" />
                <circle cx="46.7" cy="37.8" r="0.7" fill="#ffffff" />
                <circle cx="40" cy="34.2" r="1" fill="#be123c" />
                <path
                  d="M35.5 46 Q40 50 44.5 46"
                  fill="none"
                  stroke="#be123c"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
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

      {/* ── 2. MINIMIZED ACTIVE CALL BAR ── */}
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

      {/* ── 3. FULL LIVE PHONE-CALL CARD ── */}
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
                  Orpita • অর্পিতা{" "}
                  <span
                    style={{
                      fontSize: "9.5px",
                      background: "rgba(0,0,0,0.25)",
                      padding: "1px 6px",
                      borderRadius: "6px",
                      fontWeight: 700,
                    }}
                  >
                    ADMIN
                  </span>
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
            <svg
              viewBox="0 0 340 190"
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

              <rect width="340" height="190" fill="url(#boutiqueWall)" />

              {/* Left Cosmetics Shelf */}
              <rect x="14" y="40" width="84" height="5" rx="2.5" fill="#f43f5e" opacity="0.35" />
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

              <rect
                x="118"
                y="8"
                width="104"
                height="19"
                rx="9.5"
                fill="#ffffff"
                opacity="0.84"
              />
              <text
                x="170"
                y="21"
                textAnchor="middle"
                fill="#9f1239"
                fontSize="9.5"
                fontWeight="900"
                letterSpacing="1.4"
              >
                LIORA BEAUTY
              </text>

              {/* Animated Orpita Character */}
              <g
                className={
                  agentState === "speaking" ? "liora-orpita-char-speaking" : "liora-orpita-char-idle"
                }
              >
                <path
                  d="M132 90 C128 43, 212 43, 208 90 C209 119, 200 139, 170 139 C140 139, 131 119, 132 90 Z"
                  fill="#23141c"
                />
                <rect x="162" y="109" width="16" height="20" rx="6" fill="#f3c1a8" />
                <path
                  d="M118 172 C123 129, 144 123, 170 123 C196 123, 217 129, 222 172 Z"
                  fill="#be123c"
                />
                <path d="M153 123 L170 151 L187 123 Z" fill="#fff1f2" />
                <path d="M146 124 L170 153 L158 159 L140 133 Z" fill="#9f1239" />
                <path d="M194 124 L170 153 L182 159 L200 133 Z" fill="#9f1239" />

                <rect
                  x="182"
                  y="143"
                  width="26"
                  height="10"
                  rx="3"
                  fill="#fef08a"
                  stroke="#ca8a04"
                  strokeWidth="0.8"
                />
                <text
                  x="195"
                  y="150"
                  textAnchor="middle"
                  fill="#881337"
                  fontSize="5.5"
                  fontWeight="900"
                >
                  অর্পিতা
                </text>

                <circle cx="141" cy="84" r="5" fill="#f5c6ae" />
                <circle cx="199" cy="84" r="5" fill="#f5c6ae" />
                <circle cx="141" cy="90" r="2.2" fill="#fff1f2" stroke="#f43f5e" strokeWidth="0.7" />
                <circle cx="199" cy="90" r="2.2" fill="#fff1f2" stroke="#f43f5e" strokeWidth="0.7" />

                <ellipse cx="170" cy="81" rx="28" ry="31" fill="#fbd2bc" />
                <path
                  d="M141 76 C142 48, 198 48, 199 76 C191 63, 179 59, 165 61 C153 63, 146 69, 141 76 Z"
                  fill="#23141c"
                />

                <ellipse cx="152" cy="89" rx="5.5" ry="3.4" fill="#fb7185" opacity="0.42" />
                <ellipse cx="188" cy="89" rx="5.5" ry="3.4" fill="#fb7185" opacity="0.42" />

                <path
                  d="M151 72 Q158 69 164 72"
                  fill="none"
                  stroke="#23141c"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
                <path
                  d="M176 72 Q182 69 189 72"
                  fill="none"
                  stroke="#23141c"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
                <circle cx="170" cy="73" r="1.6" fill="#be123c" />

                {isBlinking ? (
                  <>
                    <path
                      d="M152 80 Q158 83 164 80"
                      fill="none"
                      stroke="#23141c"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <path
                      d="M176 80 Q182 83 188 80"
                      fill="none"
                      stroke="#23141c"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  </>
                ) : (
                  <>
                    <ellipse cx="158" cy="80" rx="3.7" ry="4" fill="#1e1b18" />
                    <ellipse cx="182" cy="80" rx="3.7" ry="4" fill="#1e1b18" />
                    <circle cx="159.3" cy="78.6" r="1.3" fill="#ffffff" />
                    <circle cx="183.3" cy="78.6" r="1.3" fill="#ffffff" />
                  </>
                )}

                <path
                  d="M170 82 Q168 88 171 89"
                  fill="none"
                  stroke="#d99b7e"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />

                {mouthFrame === 0 && (
                  <path
                    d="M162 96 Q170 102 178 96"
                    fill="none"
                    stroke="#be123c"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                )}
                {mouthFrame === 1 && (
                  <ellipse
                    cx="170"
                    cy="98"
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
                    cy="98.5"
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
                    cy="98"
                    rx="4.2"
                    ry="2.5"
                    fill="#9f1239"
                    stroke="#e11d48"
                    strokeWidth="1.2"
                  />
                )}

                <path
                  d="M139 81 C139 44, 201 44, 201 81"
                  fill="none"
                  stroke="#881337"
                  strokeWidth="3.2"
                />
                <rect x="135" y="74" width="7" height="15" rx="3.5" fill="#e11d48" />
                <rect x="198" y="74" width="7" height="15" rx="3.5" fill="#e11d48" />
                <path
                  d="M201 86 Q197 101 181 100"
                  fill="none"
                  stroke="#881337"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <circle cx="179.5" cy="100" r="2.8" fill="#be123c" />
              </g>

              {/* Foreground Cosmetics Counter Desk */}
              <rect x="0" y="162" width="340" height="28" fill="url(#counterDesk)" />
              <line x1="0" y1="162" x2="340" y2="162" stroke="#f43f5e" strokeWidth="1.5" opacity="0.4" />
              <rect x="26" y="144" width="14" height="18" rx="3" fill="#fda4af" stroke="#be123c" strokeWidth="1" />
              <circle cx="33" cy="141" r="3" fill="#fbbf24" />
              <rect x="46" y="150" width="7" height="12" rx="1.5" fill="#be123c" />
            </svg>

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

          {/* Live Bangla Subtitle, Product Co-Browsing & Always-Ready Input */}
          <div className="liora-orpita-dialogue-box">
            <div className="liora-orpita-subtitle-text">{subtitle}</div>

            {callPhase === "active" && (
              <div className="liora-orpita-user-voice-bar">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "6px",
                  }}
                >
                  {agentState === "listening" ? (
                    <div className="liora-orpita-listening-indicator">
                      <span className="liora-mic-pulse" />
                      <span>
                        {liveTranscript ? (
                          <strong style={{ color: "#0f172a" }}>“{liveTranscript}”</strong>
                        ) : (
                          "বলুন, অর্পিতা শুনছেন..."
                        )}
                      </span>
                    </div>
                  ) : agentState === "thinking" ? (
                    <div className="liora-orpita-listening-indicator">
                      <span>✨ অর্পিতা সমাধান ও স্টক খুঁজছেন...</span>
                    </div>
                  ) : agentState === "muted" ? (
                    <div className="liora-orpita-listening-indicator" style={{ color: "#dc2626" }}>
                      <span>🔇 মাইক মিউট আছে (নিচে লিখে বা আনমিউট করে বলুন)</span>
                    </div>
                  ) : (
                    <div className="liora-orpita-listening-indicator" style={{ color: "#be123c" }}>
                      <span>🔊 অর্পিতা কথা বলছেন...</span>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleToggleMicLang}
                    className="liora-orpita-lang-pill"
                    title="ভয়েস রিকগনিশন ভাষা বদলান (বাংলা / English)"
                  >
                    {micLang === "bn-BD" ? "🇧🇩 বাংলা" : "🔤 EN"}
                  </button>
                </div>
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

            {/* Quick Voice Suggestion Chips */}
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

            {/* Always-Visible Quick Text Input (Works even if Mic is blocked or noisy!) */}
            {callPhase === "active" && (
              <form onSubmit={handleTextSubmit} className="liora-orpita-text-form">
                <input
                  type="text"
                  value={typedText}
                  onChange={(e) => setTypedText(e.target.value)}
                  placeholder="মুখে বলুন অথবা এখানে লিখুন (যেমন: মুখে ব্রণ)..."
                  className="liora-orpita-text-input"
                />
                <button
                  type="submit"
                  disabled={!typedText.trim() || agentState === "thinking"}
                  className="liora-orpita-text-send"
                  aria-label="Send"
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
                {isMuted ? "🎙️ আনমিউট করুন" : "🔇 মাইক মিউট"}
              </button>
            )}

            <button
              type="button"
              onClick={endCall}
              className="liora-orpita-end-btn"
            >
              📞 কল কাটুন
            </button>
          </div>

          <div className="liora-orpita-privacy">
            🔒 Admin Testing Mode (শুধুমাত্র অ্যাডমিন দেখতে পাচ্ছেন)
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
          padding: 9px 24px 9px 12px;
          font-size: 12px;
          line-height: 1.42;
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

        .liora-orpita-call-card {
          position: fixed;
          right: 20px;
          bottom: 20px;
          z-index: 10002;
          width: min(360px, calc(100vw - 24px));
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
          padding: 10px 13px;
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
          font-size: 13px;
          font-weight: 900;
          line-height: 1.15;
          display: flex;
          align-items: center;
          gap: 5px;
        }
        .liora-orpita-status {
          font-size: 11px;
          color: #ffe4e6;
          font-weight: 600;
          display: flex;
          align-items: center;
          gap: 5px;
          margin-top: 2px;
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

        .liora-orpita-stage {
          position: relative;
          width: 100%;
          height: 174px;
          background: #fff1f2;
          border-bottom: 1px solid #fecdd3;
          overflow: hidden;
        }
        .liora-orpita-char-idle {
          animation: orpitaBreathe 3.4s ease-in-out infinite;
          transform-origin: 170px 150px;
        }
        .liora-orpita-char-speaking {
          animation: orpitaTalkBob 0.65s ease-in-out infinite;
          transform-origin: 170px 150px;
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

        .liora-orpita-dialogue-box {
          padding: 10px 12px 8px;
          background: #fffafb;
          display: flex;
          flex-direction: column;
          gap: 7px;
        }
        .liora-orpita-subtitle-text {
          font-size: 12.8px;
          line-height: 1.5;
          color: #1e293b;
          font-weight: 600;
          background: #ffffff;
          border: 1px solid #ffe4e6;
          border-radius: 12px;
          padding: 8px 11px;
          max-height: 92px;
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
          gap: 6px;
          font-weight: 600;
          min-width: 0;
          flex: 1;
        }
        .liora-orpita-lang-pill {
          border: 1px solid #fda4af;
          background: #ffffff;
          color: #9f1239;
          font-size: 10px;
          font-weight: 800;
          padding: 2px 7px;
          border-radius: 999px;
          cursor: pointer;
          flex-shrink: 0;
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

        .liora-orpita-quick-chips {
          display: flex;
          flex-wrap: wrap;
          gap: 5px;
        }
        .liora-orpita-chip-btn {
          border: 1px solid #fecdd3;
          background: #ffffff;
          color: #9f1239;
          font-size: 10.8px;
          font-weight: 700;
          padding: 4px 8px;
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
          padding: 7px 12px;
          font-size: 12px;
          outline: none;
          color: #0f172a;
          background: #ffffff;
        }
        .liora-orpita-text-input:focus {
          border-color: #e11d48;
        }
        .liora-orpita-text-send {
          width: 34px;
          height: 34px;
          border-radius: 50%;
          border: none;
          background: linear-gradient(135deg, #e11d48, #be123c);
          color: #ffffff;
          font-size: 13px;
          cursor: pointer;
          flex-shrink: 0;
        }
        .liora-orpita-text-send:disabled {
          background: #cbd5e1;
          cursor: not-allowed;
        }

        .liora-orpita-controls {
          display: flex;
          align-items: center;
          gap: 7px;
          padding: 7px 12px 5px;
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
          color: #9f1239;
          font-weight: 700;
          padding: 0 12px 8px;
          background: #ffffff;
        }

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
            font-size: 11px;
            padding: 8px 20px 8px 10px;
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
            height: 158px;
          }
        }
      `}</style>
    </>
  );
}
