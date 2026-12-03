import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Check, Globe, Search, X } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

// All 22 official Indian languages + English
export const SUPPORTED_LANGUAGES = [
  { code: "en", name: "English", nativeName: "English", fullSupport: true },
  { code: "hi", name: "Hindi", nativeName: "हिन्दी", fullSupport: true },
  { code: "ta", name: "Tamil", nativeName: "தமிழ்", fullSupport: true },
  { code: "bn", name: "Bengali", nativeName: "বাংলা", fullSupport: false },
  { code: "te", name: "Telugu", nativeName: "తెలుగు", fullSupport: false },
  { code: "mr", name: "Marathi", nativeName: "मराठी", fullSupport: false },
  { code: "gu", name: "Gujarati", nativeName: "ગુજરાતી", fullSupport: false },
  { code: "kn", name: "Kannada", nativeName: "ಕನ್ನಡ", fullSupport: false },
  { code: "ml", name: "Malayalam", nativeName: "മലയാളം", fullSupport: false },
  { code: "pa", name: "Punjabi", nativeName: "ਪੰਜਾਬੀ", fullSupport: false },
  { code: "or", name: "Odia", nativeName: "ଓଡ଼ିଆ", fullSupport: false },
  { code: "as", name: "Assamese", nativeName: "অসমীয়া", fullSupport: false },
  { code: "ur", name: "Urdu", nativeName: "اردو", fullSupport: false },
  { code: "sa", name: "Sanskrit", nativeName: "संस्कृतम्", fullSupport: false },
  { code: "ks", name: "Kashmiri", nativeName: "کٲشُر", fullSupport: false },
  { code: "ne", name: "Nepali", nativeName: "नेपाली", fullSupport: false },
  { code: "kok", name: "Konkani", nativeName: "कोंकणी", fullSupport: false },
  { code: "sd", name: "Sindhi", nativeName: "سنڌي", fullSupport: false },
  { code: "doi", name: "Dogri", nativeName: "डोगरी", fullSupport: false },
  { code: "mni", name: "Manipuri", nativeName: "মৈতৈলোন্", fullSupport: false },
  { code: "mai", name: "Maithili", nativeName: "मैथिली", fullSupport: false },
  { code: "sat", name: "Santali", nativeName: "ᱥᱟᱱᱛᱟᱲᱤ", fullSupport: false },
  { code: "brx", name: "Bodo", nativeName: "बड़ो", fullSupport: false },
];

const LanguageSettings = () => {
  const { i18n } = useTranslation();
  const { toast } = useToast();
  const [query, setQuery] = useState("");

  const currentLanguage =
    SUPPORTED_LANGUAGES.find((lang) => lang.code === i18n.language) ||
    SUPPORTED_LANGUAGES[0];

  const filteredLanguages = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(
      (lang) =>
        lang.name.toLowerCase().includes(q) ||
        lang.nativeName.toLowerCase().includes(q) ||
        lang.code.toLowerCase().includes(q),
    );
  }, [query]);

  const handleLanguageChange = (langCode: string) => {
    const picked = SUPPORTED_LANGUAGES.find((l) => l.code === langCode);
    void i18n.changeLanguage(langCode);
    try {
      localStorage.setItem("preferredLanguage", langCode);
      document.documentElement.lang = langCode;
    } catch {
      /* ignore */
    }
    toast({
      title: `Language set to ${picked?.nativeName ?? langCode}`,
      description: picked?.fullSupport
        ? `${picked.name} interface active.`
        : `${picked?.name ?? langCode} selected (fallback translations apply where needed).`,
    });
  };

  return (
    <Card className="p-6 border border-border bg-card space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold flex items-center gap-2">
            <Globe className="w-5 h-5 text-primary" />
            Language Preferences
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Active: <span className="font-medium text-foreground">{currentLanguage.nativeName} ({currentLanguage.name})</span>
          </p>
        </div>

        {/* Small Search Box */}
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search language..."
            aria-label="Search languages"
            className="pl-9 pr-8 h-9 text-sm"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear language search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {filteredLanguages.length === 0 ? (
        <p className="text-sm text-muted-foreground py-3">
          No language matched &ldquo;{query}&rdquo;.
        </p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-60 overflow-y-auto pr-1">
          {filteredLanguages.map((lang) => {
            const active = lang.code === currentLanguage.code;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => handleLanguageChange(lang.code)}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-left transition-colors ${
                  active
                    ? "border-primary bg-accent/60 text-foreground"
                    : "border-border bg-background hover:bg-muted/50 text-foreground"
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{lang.nativeName}</div>
                  <div className="text-[11px] text-muted-foreground truncate">{lang.name}</div>
                </div>
                {active && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </Card>
  );
};

export default LanguageSettings;
