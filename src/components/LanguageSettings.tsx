import { useTranslation } from 'react-i18next';
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Globe, Info } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";

// All 22 official Indian languages + English
export const SUPPORTED_LANGUAGES = [
  { code: "en", name: "English", nativeName: "English" },
  { code: "hi", name: "Hindi", nativeName: "हिन्दी" },
  { code: "ta", name: "Tamil", nativeName: "தமிழ்" },
  { code: "bn", name: "Bengali", nativeName: "বাংলা" },
  { code: "te", name: "Telugu", nativeName: "తెలుగు" },
  { code: "mr", name: "Marathi", nativeName: "मराठी" },
  { code: "gu", name: "Gujarati", nativeName: "ગુજરાતી" },
  { code: "kn", name: "Kannada", nativeName: "ಕನ್ನಡ" },
  { code: "ml", name: "Malayalam", nativeName: "മലയാളം" },
  { code: "pa", name: "Punjabi", nativeName: "ਪੰਜਾਬੀ" },
  { code: "or", name: "Odia", nativeName: "ଓଡ଼ିଆ" },
  { code: "as", name: "Assamese", nativeName: "অসমীয়া" },
  { code: "ur", name: "Urdu", nativeName: "اردو" },
  { code: "sa", name: "Sanskrit", nativeName: "संस्कृतम्" },
  { code: "ks", name: "Kashmiri", nativeName: "کٲشُر" },
  { code: "ne", name: "Nepali", nativeName: "नेपाली" },
  { code: "kok", name: "Konkani", nativeName: "कोंकणी" },
  { code: "sd", name: "Sindhi", nativeName: "سنڌي" },
  { code: "doi", name: "Dogri", nativeName: "डोगरी" },
  { code: "mni", name: "Manipuri", nativeName: "মৈতৈলোন্" },
  { code: "mai", name: "Maithili", nativeName: "मैथिली" },
  { code: "sat", name: "Santali", nativeName: "ᱥᱟᱱᱛᱟᱲᱤ" },
  { code: "brx", name: "Bodo", nativeName: "बड़ो" },
];

const LanguageSettings = () => {
  const { i18n } = useTranslation();
  
  const currentLanguage = SUPPORTED_LANGUAGES.find(lang => lang.code === i18n.language) 
    || SUPPORTED_LANGUAGES[0];

  const handleLanguageChange = (langCode: string) => {
    i18n.changeLanguage(langCode);
    localStorage.setItem('preferredLanguage', langCode);
    
    // Reload page to ensure all components re-render with new language
    setTimeout(() => {
      window.location.reload();
    }, 300);
  };

  return (
    <Card className="p-6 bg-card/50 backdrop-blur-sm border-border/50">
      <h2 className="text-xl font-semibold mb-4 flex items-center gap-2">
        <Globe className="w-5 h-5" />
        Language Preferences
      </h2>
      
      <Alert className="mb-4">
        <Info className="h-4 w-4" />
        <AlertDescription>
          Choose your preferred language. The entire app will be translated to your selected language.
          Currently, English, Hindi, and Tamil have full translations. Other languages use automatic translation.
        </AlertDescription>
      </Alert>

      <div className="space-y-3">
        <Label htmlFor="language">Select Language</Label>
        <Select value={currentLanguage.code} onValueChange={handleLanguageChange}>
          <SelectTrigger id="language" className="w-full">
            <SelectValue>
              {currentLanguage.nativeName} ({currentLanguage.name})
            </SelectValue>
          </SelectTrigger>
          <SelectContent className="max-h-[400px]">
            {SUPPORTED_LANGUAGES.map((lang) => (
              <SelectItem key={lang.code} value={lang.code}>
                {lang.nativeName} ({lang.name})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        
        <p className="text-sm text-muted-foreground mt-2">
          Current: <span className="font-medium">{currentLanguage.nativeName}</span>
        </p>
      </div>
    </Card>
  );
};

export default LanguageSettings;
