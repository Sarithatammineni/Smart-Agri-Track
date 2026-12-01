import { useEffect, useRef, useState } from "react";
import { sendChatMessage } from "../api";
import { useApp } from "../context/AppContext";
import { useI18n } from "../context/LanguageContext";

const STARTERS = [
  "How do I enter soil values?",
  "How does the crop model work?",
  "Irrigation planning advice",
  "Track my order",
];

export default function ChatBot() {
  const { lastAnalysis, lastWeather } = useApp();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([
    {
      from: "bot",
      text: "Hi. I can help with soil analysis, crop recommendations, weather, irrigation, products and orders. I won't guess at disease diagnoses or chemical doses - I'll point you to a local expert instead.",
    },
  ]);
  const [suggestions, setSuggestions] = useState(STARTERS);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef(null);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages, open]);

  const send = async (text) => {
    const message = (text ?? input).trim();
    if (!message || sending) return;

    setMessages((prev) => [...prev, { from: "user", text: message }]);
    setInput("");
    setSending(true);
    try {
      const context = {
        lastAnalysis: lastAnalysis
          ? {
              topCrop: lastAnalysis.candidates?.[0]?.crop,
              confidence: lastAnalysis.candidates?.[0]?.confidence,
              inputs: lastAnalysis.inputs,
            }
          : undefined,
        weather: lastWeather
          ? {
              temperatureC: lastWeather.current?.temperatureC,
              humidityPct: lastWeather.current?.humidityPct,
              description: lastWeather.current?.condition?.description,
              locationLabel: lastWeather.current?.location?.label,
            }
          : undefined,
      };
      const data = await sendChatMessage(message, context);
      setMessages((prev) => [...prev, { from: "bot", text: data.reply }]);
      setSuggestions(data.suggestions?.slice(0, 3) || []);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          from: "bot",
          text:
            err?.response?.data?.error ||
            "I couldn't reach the assistant. Check that the backend is running and try again.",
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className="chatbot-toggle"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? "Close farming assistant" : "Open farming assistant"}
        aria-expanded={open}
      >
        {open ? t("Close") : t("Help")}
      </button>

      {open && (
        <section className="chatbot-box" aria-label="Smart farming assistant">
          <header className="chat-header">
            <span>{t("Agri Assistant")}</span>
            <span className="chat-sub">{t("General guidance · not a diagnosis")}</span>
          </header>

          <div className="chat-messages" role="log" aria-live="polite">
            {messages.map((m, i) => (
              <div key={i} className={`chat-msg ${m.from}`}>
                <span className="chat-role">{m.from === "user" ? t("You") : t("Assistant")}</span>
                <p>{m.text}</p>
              </div>
            ))}
            {sending && <div className="chat-msg bot"><p className="muted">{t("Thinking…")}</p></div>}
            <div ref={endRef} />
          </div>

          {suggestions.length > 0 && (
            <div className="chat-suggestions">
              {suggestions.map((s) => (
                <button type="button" key={s} className="chat-suggestion" onClick={() => send(s)}>
                  {s}
                </button>
              ))}
            </div>
          )}

          <form
            className="chat-input"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t("Ask about soil, irrigation, orders…")}
              aria-label="Message"
              maxLength={600}
            />
            <button type="submit" disabled={sending || !input.trim()}>{t("Send")}</button>
          </form>
        </section>
      )}
    </>
  );
}
