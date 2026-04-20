import { FormEvent, useEffect, useRef, useState } from "react";
import { Send, Bot, Sparkles } from "lucide-react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface Message {
  id: number;
  role: "user" | "ai";
  text: string;
}

const initial: Message[] = [
  { id: 1, role: "ai", text: "Hi Anita 👋 I'm your AI health assistant. Tell me what you're feeling today — symptoms, duration, anything." },
];

const suggestions = [
  "I've had a fever for 2 days",
  "My child has a sore throat",
  "What does this rash mean?",
];

const aiReply = (input: string) => {
  const lower = input.toLowerCase();
  if (lower.includes("fever")) return "Thanks for sharing. Fever for more than 24 hours can have many causes. Are you also experiencing chills, body aches, or cough? Stay hydrated and rest. If your temperature crosses 102°F (39°C), I recommend booking a doctor consultation.";
  if (lower.includes("headache")) return "Headaches can stem from stress, dehydration, or eye strain. Try drinking water and resting in a quiet, dark room. If it's severe, sudden, or paired with vision issues, please see a doctor immediately.";
  if (lower.includes("cough")) return "A cough lasting under a week is often viral. Warm fluids and steam inhalation help. If it lasts longer than 10 days or you cough up blood, schedule a consultation.";
  return "Thanks for sharing that. Could you tell me how long you've felt this way and rate the discomfort from 1–10? I'll guide you to the right next step.";
};

const Chatbot = () => {
  const [messages, setMessages] = useState<Message[]>(initial);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, typing]);

  const send = (text: string) => {
    if (!text.trim()) return;
    const userMsg: Message = { id: Date.now(), role: "user", text };
    setMessages((m) => [...m, userMsg]);
    setInput("");
    setTyping(true);
    setTimeout(() => {
      setMessages((m) => [...m, { id: Date.now() + 1, role: "ai", text: aiReply(text) }]);
      setTyping(false);
    }, 1200);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    send(input);
  };

  return (
    <DashboardLayout>
      <div className="flex flex-col h-[calc(100vh-7rem)] bg-card rounded-2xl border border-border shadow-card overflow-hidden animate-fade-up">
        {/* Header */}
        <div className="px-6 py-4 border-b border-border flex items-center gap-3 bg-gradient-to-r from-primary-soft/50 to-accent-soft/50">
          <div className="relative">
            <div className="h-11 w-11 rounded-xl bg-gradient-primary flex items-center justify-center shadow-soft">
              <Bot className="h-6 w-6 text-primary-foreground" />
            </div>
            <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-accent border-2 border-card" />
          </div>
          <div>
            <h2 className="font-display font-bold text-lg">MediCare AI</h2>
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <Sparkles className="h-3 w-3" /> Always here to help
            </p>
          </div>
        </div>

        {/* Messages */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 md:px-6 py-6 space-y-4">
          {messages.map((m) => (
            <div key={m.id} className={`flex gap-3 animate-fade-up ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              {m.role === "ai" && (
                <div className="h-9 w-9 rounded-xl bg-primary-soft flex items-center justify-center shrink-0">
                  <Bot className="h-5 w-5 text-primary" />
                </div>
              )}
              <div
                className={`max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  m.role === "user"
                    ? "bg-gradient-primary text-primary-foreground rounded-br-sm shadow-soft"
                    : "bg-muted text-foreground rounded-bl-sm"
                }`}
              >
                {m.text}
              </div>
              {m.role === "user" && (
                <div className="h-9 w-9 rounded-xl bg-gradient-accent flex items-center justify-center shrink-0 text-primary-foreground font-bold text-sm">
                  A
                </div>
              )}
            </div>
          ))}

          {typing && (
            <div className="flex gap-3 animate-fade-up">
              <div className="h-9 w-9 rounded-xl bg-primary-soft flex items-center justify-center shrink-0">
                <Bot className="h-5 w-5 text-primary" />
              </div>
              <div className="bg-muted rounded-2xl rounded-bl-sm px-5 py-4 flex items-center gap-1.5">
                <span className="typing-dot h-2 w-2 rounded-full bg-primary inline-block" />
                <span className="typing-dot h-2 w-2 rounded-full bg-primary inline-block" />
                <span className="typing-dot h-2 w-2 rounded-full bg-primary inline-block" />
              </div>
            </div>
          )}
        </div>

        {/* Suggestions */}
        {messages.length <= 1 && (
          <div className="px-4 md:px-6 pb-3 flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button
                key={s}
                onClick={() => send(s)}
                className="text-xs px-3 py-1.5 rounded-full bg-muted hover:bg-primary-soft hover:text-primary border border-border transition-smooth"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {/* Input */}
        <form onSubmit={onSubmit} className="border-t border-border p-4 flex items-center gap-3 bg-background">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Describe how you're feeling…"
            className="h-12 rounded-xl flex-1"
          />
          <Button type="submit" variant="hero" size="icon" className="h-12 w-12 rounded-xl" disabled={!input.trim() || typing}>
            <Send className="h-5 w-5" />
          </Button>
        </form>
      </div>
    </DashboardLayout>
  );
};

export default Chatbot;
