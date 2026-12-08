"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import Link from "next/link";
import { getImageUrl } from "@/lib/api";

export default function PromoBanner({ promoSlides = [] }) {
  const [currentSlide, setCurrentSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartX = useRef(0);
  const touchEndX = useRef(0);

  // Strictly use admin-managed banners from database (no hardcoded fallback)
  const banners = useMemo(() => {
    if (!Array.isArray(promoSlides) || promoSlides.length === 0) {
      return [];
    }

    return promoSlides
      .filter((s) => s && typeof s.image === "string" && s.image.trim().length > 0)
      .map((s, idx) => ({
        id: s._id || s.id || `admin-banner-${idx}`,
        title: s.title || "LIORA Campaign",
        image: getImageUrl(s.image.trim()),
        link: s.buttonLink || s.link || "/products",
      }));
  }, [promoSlides]);

  const total = banners.length;

  const nextSlide = useCallback(() => {
    setCurrentSlide((prev) => (prev + 1) % total);
  }, [total]);

  const prevSlide = useCallback(() => {
    setCurrentSlide((prev) => (prev === 0 ? total - 1 : prev - 1));
  }, [total]);

  // Smooth automatic slider: slides every 4.5 seconds, pauses when user hovers
  useEffect(() => {
    if (total <= 1 || isPaused) return;

    const timer = setInterval(() => {
      nextSlide();
    }, 4500);

    if (total === 0) {
    return null;
  }

  return () => clearInterval(timer);
  }, [total, isPaused, nextSlide]);

  // Safeguard index
  useEffect(() => {
    if (currentSlide >= total && total > 0) {
      setTimeout(() => setCurrentSlide(0), 0);
    }
  }, [total, currentSlide]);

  // Touch Swipe Handlers for mobile
  const handleTouchStart = (e) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchMove = (e) => {
    touchEndX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = () => {
    const diff = touchStartX.current - touchEndX.current;
    if (Math.abs(diff) > 40) {
      if (diff > 0) {
        nextSlide();
      } else {
        prevSlide();
      }
    }
    touchStartX.current = 0;
    touchEndX.current = 0;
  };

  if (total === 0) {
    return null;
  }

  return (
    <section
      className="jt-shajgoj-slider-section"
      style={{
        maxWidth: "1440px",
        margin: "8px auto 20px",
        padding: "0 16px",
      }}
      aria-label="Promotional Banners"
    >
      <style
        dangerouslySetInnerHTML={{
          __html: `
            .jt-slider-prev-btn, .jt-slider-next-btn {
              opacity: 0.35;
              transition: opacity 0.25s ease, transform 0.2s ease, background 0.2s ease !important;
            }
            .jt-shajgoj-slider-container:hover .jt-slider-prev-btn,
            .jt-shajgoj-slider-container:hover .jt-slider-next-btn {
              opacity: 0.95;
            }
            .jt-banner-slide-link {
              display: block;
              width: 100%;
              height: 100%;
              text-decoration: none;
              cursor: pointer;
            }
            .jt-banner-slide-img {
              width: 100%;
              height: 100%;
              object-fit: cover;
              object-position: center;
              display: block;
              user-select: none;
              transition: transform 0.4s ease;
            }
            .jt-shajgoj-slider-container:hover .jt-banner-slide-img {
              transform: scale(1.008);
            }
            @media (max-width: 768px) {
              .jt-shajgoj-slider-section {
                padding: 0 10px !important;
                margin: 6px auto 14px !important;
              }
              .jt-shajgoj-slider-container {
                aspect-ratio: 1024 / 426 !important;
                border-radius: 12px !important;
              }
              .jt-slider-prev-btn, .jt-slider-next-btn {
                display: none !important;
              }
            }
          `,
        }}
      />
      <div
        className="jt-shajgoj-slider-container"
        style={{
          position: "relative",
          width: "100%",
          borderRadius: "18px",
          overflow: "hidden",
          boxShadow: "0 10px 32px rgba(15, 23, 42, 0.08)",
          backgroundColor: "#fff0f3",
          aspectRatio: "1024 / 426",
        }}
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {/* TRUE HORIZONTAL CAROUSEL TRACK */}
        <div
          className="jt-shajgoj-slider-track"
          style={{
            display: "flex",
            width: "100%",
            height: "100%",
            transform: `translateX(-${currentSlide * 100}%)`,
            transition: "transform 0.65s cubic-bezier(0.22, 1, 0.36, 1)",
            willChange: "transform",
          }}
        >
          {banners.map((banner, index) => (
            <div
              key={banner.id || index}
              style={{
                minWidth: "100%",
                width: "100%",
                height: "100%",
                flexShrink: 0,
                position: "relative",
              }}
            >
              <Link
                href={banner.link || "/products"}
                className="jt-banner-slide-link"
                title={banner.title || "LIORA Promotion Banner"}
              >
                <img
                  src={banner.image}
                  alt={banner.title || "LIORA Promotion Banner"}
                  className="jt-banner-slide-img"
                  loading={index === 0 ? "eager" : "lazy"}
                  draggable={false}
                />
              </Link>
            </div>
          ))}
        </div>

        {/* FLOATING PREV ARROW */}
        {total > 1 && (
          <button
            type="button"
            className="jt-slider-prev-btn"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              prevSlide();
            }}
            aria-label="Previous Banner"
            style={{
              position: "absolute",
              left: "16px",
              top: "50%",
              transform: "translateY(-50%)",
              width: "42px",
              height: "42px",
              borderRadius: "50%",
              background: "rgba(255, 255, 255, 0.9)",
              backdropFilter: "blur(10px)",
              WebkitBackdropFilter: "blur(10px)",
              border: "1px solid rgba(255, 255, 255, 0.95)",
              color: "#881337",
              cursor: "pointer",
              fontSize: "16px",
              fontWeight: "900",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 6px 18px rgba(0, 0, 0, 0.2)",
              zIndex: 10,
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "#ffffff";
              e.currentTarget.style.transform = "translateY(-50%) scale(1.1)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "rgba(255, 255, 255, 0.9)";
              e.currentTarget.style.transform = "translateY(-50%) scale(1)";
            }}
          >
            ❮
          </button>
        )}

        {/* FLOATING NEXT ARROW */}
        {total > 1 && (
          <button
            type="button"
            className="jt-slider-next-btn"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              nextSlide();
            }}
            aria-label="Next Banner"
            style={{
              position: "absolute",
              right: "16px",
              top: "50%",
              transform: "translateY(-50%)",
              width: "42px",
              height: "42px",
              borderRadius: "50%",
              background: "rgba(255, 255, 255, 0.9)",
              backdropFilter: "blur(10px)",
              WebkitBackdropFilter: "blur(10px)",
              border: "1px solid rgba(255, 255, 255, 0.95)",
              color: "#881337",
              cursor: "pointer",
              fontSize: "16px",
              fontWeight: "900",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 6px 18px rgba(0, 0, 0, 0.2)",
              zIndex: 10,
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "#ffffff";
              e.currentTarget.style.transform = "translateY(-50%) scale(1.1)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "rgba(255, 255, 255, 0.9)";
              e.currentTarget.style.transform = "translateY(-50%) scale(1)";
            }}
          >
            ❯
          </button>
        )}

        {/* SHAJGOJ-STYLE BOTTOM DOTS INDICATOR */}
        {total > 1 && (
          <div
            style={{
              position: "absolute",
              bottom: "12px",
              left: "50%",
              transform: "translateX(-50%)",
              display: "flex",
              gap: "8px",
              alignItems: "center",
              background: "rgba(15, 23, 42, 0.4)",
              backdropFilter: "blur(8px)",
              WebkitBackdropFilter: "blur(8px)",
              padding: "5px 12px",
              borderRadius: "50px",
              zIndex: 10,
            }}
          >
            {banners.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setCurrentSlide(idx);
                }}
                aria-label={`Slide ${idx + 1}`}
                style={{
                  background: "transparent",
                  border: "none",
                  padding: "3px",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                }}
              >
                <span
                  style={{
                    display: "block",
                    width: currentSlide === idx ? "26px" : "8px",
                    height: "8px",
                    borderRadius: "10px",
                    background: currentSlide === idx ? "#ffffff" : "rgba(255, 255, 255, 0.5)",
                    transition: "all 0.35s cubic-bezier(0.22, 1, 0.36, 1)",
                    boxShadow: currentSlide === idx ? "0 2px 6px rgba(0,0,0,0.3)" : "none",
                  }}
                />
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
