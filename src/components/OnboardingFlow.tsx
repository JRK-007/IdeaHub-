import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useUser } from "@clerk/clerk-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronRight, ChevronLeft } from "lucide-react";

const OnboardingFlow = () => {
  const { user } = useUser();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState({
    language: "",
    location: "",
    username: "",
    userType: "",
    schoolClass: "",
    schoolName: "",
    schoolBranch: "",
    collegeBranch: "",
    collegeName: "",
    collegeYear: "",
    futurePlans: "",
    emotionalThoughts: "",
    companyName: "",
    jobType: "",
    interests: "",
  });

  const handleInputChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    
    // Change app language when language is selected
    if (field === "language" && value) {
      const langMap: { [key: string]: string } = {
        "English": "en",
        "Hindi": "hi",
        "Tamil": "ta",
        "Bengali": "bn",
        "Telugu": "te",
        "Marathi": "mr",
        "Gujarati": "gu",
        "Kannada": "kn",
        "Malayalam": "ml",
        "Punjabi": "pa",
        "Odia": "or",
        "Assamese": "as",
        "Urdu": "ur",
        "Sanskrit": "sa",
        "Kashmiri": "ks",
        "Nepali": "ne",
        "Konkani": "kok",
        "Sindhi": "sd",
        "Dogri": "doi",
        "Manipuri": "mni",
        "Maithili": "mai",
        "Santali": "sat",
        "Bodo": "brx"
      };
      const langCode = langMap[value] || "en";
      i18n.changeLanguage(langCode);
      localStorage.setItem('preferredLanguage', langCode);
    }
  };

  const handleNext = () => {
    if (step === 1 && (!formData.language || !formData.location || !formData.username)) {
      toast.error(t('onboarding.fillAllFields'));
      return;
    }
    if (step === 2 && !formData.userType) {
      toast.error(t('onboarding.selectStatusError'));
      return;
    }
    if (step === 3) {
      if (formData.userType === "school" && (!formData.schoolClass || !formData.schoolName)) {
        toast.error(t('onboarding.fillAllFields'));
        return;
      }
      if (formData.userType === "college" && (!formData.collegeBranch || !formData.collegeName || !formData.collegeYear)) {
        toast.error(t('onboarding.fillAllFields'));
        return;
      }
      if (formData.userType === "professional" && !formData.jobType) {
        toast.error(t('onboarding.fillJobType'));
        return;
      }
    }
    setStep(step + 1);
  };

  const handleBack = () => {
    if (step > 1) setStep(step - 1);
  };

  const handleSubmit = async () => {
    if (!formData.interests.trim()) {
      toast.error(t('onboarding.tellInterests'));
      return;
    }

    if (!user?.id) {
      toast.error("User authentication error. Please try logging in again.");
      return;
    }

    try {
      let background = "";
      let expertise: string[] = [];

      if (formData.userType === "school") {
        background = `School Student - Class ${formData.schoolClass} at ${formData.schoolName}`;
        if (formData.schoolBranch) {
          background += ` (${formData.schoolBranch})`;
          expertise.push(formData.schoolBranch);
        }
      } else if (formData.userType === "college") {
        background = `College Student - ${formData.collegeBranch}, Year ${formData.collegeYear} at ${formData.collegeName}. Future Plans: ${formData.futurePlans}. Thoughts: ${formData.emotionalThoughts}`;
        expertise.push(formData.collegeBranch);
      } else if (formData.userType === "professional") {
        background = `Working Professional - ${formData.jobType}`;
        if (formData.companyName) {
          background += ` at ${formData.companyName}`;
        }
        expertise.push(formData.jobType);
      }

      const interestsList = formData.interests.split(",").map((i) => i.trim()).filter(Boolean);
      expertise = [...expertise, ...interestsList];

      // Check if profile exists
      const { data: existingProfile, error: checkError } = await supabase
        .from("profiles")
        .select("id")
        .eq("user_id", user.id)
        .maybeSingle();

      if (checkError && checkError.code !== 'PGRST116') {
        throw checkError;
      }

      let saveError;
      
      if (existingProfile) {
        const result = await supabase
          .from("profiles")
          .update({
            display_name: formData.username,
            background: background,
            expertise: expertise,
          })
          .eq("user_id", user.id);
        saveError = result.error;
      } else {
        const result = await supabase.from("profiles").insert({
          user_id: user.id,
          display_name: formData.username,
          email: user.primaryEmailAddress?.emailAddress || '',
          avatar_url: user.imageUrl || '',
          background: background,
          expertise: expertise,
        });
        saveError = result.error;
      }

      if (saveError) {
        throw saveError;
      }

      toast.success(t('onboarding.profileComplete'));
      
      // Small delay before navigation to ensure toast is visible
      setTimeout(() => {
        navigate("/");
      }, 500);
    } catch (error: any) {
      toast.error(error.message || t('onboarding.saveFailed'));
    }
  };

  const renderStep = () => {
    switch (step) {
      case 1:
        return (
          <motion.div
            key="step1"
            initial={{ opacity: 0, x: 50 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -50 }}
            transition={{ duration: 0.15 }}
          >
            <CardHeader>
              <CardTitle>{t('onboarding.welcome')}</CardTitle>
              <CardDescription>{t('onboarding.tellUs')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="language">{t('onboarding.language')}</Label>
                <Select value={formData.language} onValueChange={(value) => handleInputChange("language", value)}>
                  <SelectTrigger>
                    <SelectValue placeholder={t('onboarding.selectLanguage')} />
                  </SelectTrigger>
                  <SelectContent className="max-h-[300px]">
                    <SelectItem value="English">English</SelectItem>
                    <SelectItem value="Hindi">हिन्दी (Hindi)</SelectItem>
                    <SelectItem value="Tamil">தமிழ் (Tamil)</SelectItem>
                    <SelectItem value="Bengali">বাংলা (Bengali)</SelectItem>
                    <SelectItem value="Telugu">తెలుగు (Telugu)</SelectItem>
                    <SelectItem value="Marathi">मराठी (Marathi)</SelectItem>
                    <SelectItem value="Gujarati">ગુજરાતી (Gujarati)</SelectItem>
                    <SelectItem value="Kannada">ಕನ್ನಡ (Kannada)</SelectItem>
                    <SelectItem value="Malayalam">മലയാളം (Malayalam)</SelectItem>
                    <SelectItem value="Punjabi">ਪੰਜਾਬੀ (Punjabi)</SelectItem>
                    <SelectItem value="Odia">ଓଡ଼ିଆ (Odia)</SelectItem>
                    <SelectItem value="Assamese">অসমীয়া (Assamese)</SelectItem>
                    <SelectItem value="Urdu">اردو (Urdu)</SelectItem>
                    <SelectItem value="Sanskrit">संस्कृतम् (Sanskrit)</SelectItem>
                    <SelectItem value="Kashmiri">کٲشُر (Kashmiri)</SelectItem>
                    <SelectItem value="Nepali">नेपाली (Nepali)</SelectItem>
                    <SelectItem value="Konkani">कोंकणी (Konkani)</SelectItem>
                    <SelectItem value="Sindhi">سنڌي (Sindhi)</SelectItem>
                    <SelectItem value="Dogri">डोगरी (Dogri)</SelectItem>
                    <SelectItem value="Manipuri">মৈতৈলোন্ (Manipuri)</SelectItem>
                    <SelectItem value="Maithili">मैथिली (Maithili)</SelectItem>
                    <SelectItem value="Santali">ᱥᱟᱱᱛᱟᱲᱤ (Santali)</SelectItem>
                    <SelectItem value="Bodo">बड़ो (Bodo)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="location">{t('onboarding.location')}</Label>
                <Input
                  id="location"
                  value={formData.location}
                  onChange={(e) => handleInputChange("location", e.target.value)}
                  placeholder={t('onboarding.locationPlaceholder')}
                />
              </div>
              <div>
                <Label htmlFor="username">{t('onboarding.username')}</Label>
                <Input
                  id="username"
                  value={formData.username}
                  onChange={(e) => handleInputChange("username", e.target.value)}
                  placeholder={t('onboarding.usernamePlaceholder')}
                />
              </div>
            </CardContent>
          </motion.div>
        );

      case 2:
        return (
          <motion.div
            key="step2"
            initial={{ opacity: 0, x: 50 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -50 }}
            transition={{ duration: 0.15 }}
          >
            <CardHeader>
              <CardTitle>{t('onboarding.whatAreYou')}</CardTitle>
              <CardDescription>{t('onboarding.currentStatus')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="userType">{t('onboarding.iAmA')}</Label>
                <Select value={formData.userType} onValueChange={(value) => handleInputChange("userType", value)}>
                  <SelectTrigger>
                    <SelectValue placeholder={t('onboarding.selectStatus')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="school">{t('onboarding.schoolStudent')}</SelectItem>
                    <SelectItem value="college">{t('onboarding.collegeStudent')}</SelectItem>
                    <SelectItem value="professional">{t('onboarding.workingProfessional')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </motion.div>
        );

      case 3:
        return (
          <motion.div
            key="step3"
            initial={{ opacity: 0, x: 50 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -50 }}
            transition={{ duration: 0.15 }}
          >
            <CardHeader>
              <CardTitle>{t('onboarding.tellMore')}</CardTitle>
              <CardDescription>{t('onboarding.additionalDetails')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {formData.userType === "school" && (
                <>
                  <div>
                    <Label htmlFor="schoolClass">{t('onboarding.whichClass')}</Label>
                    <Select value={formData.schoolClass} onValueChange={(value) => handleInputChange("schoolClass", value)}>
                      <SelectTrigger>
                        <SelectValue placeholder={t('onboarding.selectClass')} />
                      </SelectTrigger>
                      <SelectContent>
                        {[...Array(12)].map((_, i) => (
                          <SelectItem key={i + 1} value={`${i + 1}`}>
                            Class {i + 1}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="schoolName">{t('onboarding.schoolName')}</Label>
                    <Input
                      id="schoolName"
                      value={formData.schoolName}
                      onChange={(e) => handleInputChange("schoolName", e.target.value)}
                      placeholder={t('onboarding.schoolNamePlaceholder')}
                    />
                  </div>
                  {(formData.schoolClass === "11" || formData.schoolClass === "12") && (
                    <div>
                      <Label htmlFor="schoolBranch">{t('onboarding.whichStream')}</Label>
                      <Select value={formData.schoolBranch} onValueChange={(value) => handleInputChange("schoolBranch", value)}>
                        <SelectTrigger>
                          <SelectValue placeholder={t('onboarding.selectStream')} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Science">Science</SelectItem>
                          <SelectItem value="Commerce">Commerce</SelectItem>
                          <SelectItem value="Arts">Arts</SelectItem>
                          <SelectItem value="Vocational">Vocational</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </>
              )}

              {formData.userType === "college" && (
                <>
                  <div>
                    <Label htmlFor="collegeBranch">{t('onboarding.collegeBranch')}</Label>
                    <Select value={formData.collegeBranch} onValueChange={(value) => handleInputChange("collegeBranch", value)}>
                      <SelectTrigger>
                        <SelectValue placeholder={t('onboarding.selectBranch')} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Computer Science Engineering">Computer Science Engineering</SelectItem>
                        <SelectItem value="Information Technology">Information Technology</SelectItem>
                        <SelectItem value="Electronics and Communication">Electronics and Communication</SelectItem>
                        <SelectItem value="Electrical Engineering">Electrical Engineering</SelectItem>
                        <SelectItem value="Mechanical Engineering">Mechanical Engineering</SelectItem>
                        <SelectItem value="Civil Engineering">Civil Engineering</SelectItem>
                        <SelectItem value="Other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="collegeName">{t('onboarding.collegeName')}</Label>
                    <Input
                      id="collegeName"
                      value={formData.collegeName}
                      onChange={(e) => handleInputChange("collegeName", e.target.value)}
                      placeholder={t('onboarding.collegeNamePlaceholder')}
                    />
                  </div>
                  <div>
                    <Label htmlFor="collegeYear">{t('onboarding.whichYear')}</Label>
                    <Select value={formData.collegeYear} onValueChange={(value) => handleInputChange("collegeYear", value)}>
                      <SelectTrigger>
                        <SelectValue placeholder={t('onboarding.selectYear')} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1">1st Year</SelectItem>
                        <SelectItem value="2">2nd Year</SelectItem>
                        <SelectItem value="3">3rd Year</SelectItem>
                        <SelectItem value="4">4th Year</SelectItem>
                        <SelectItem value="5">5th Year</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="futurePlans">{t('onboarding.futurePlans')}</Label>
                    <Textarea
                      id="futurePlans"
                      value={formData.futurePlans}
                      onChange={(e) => handleInputChange("futurePlans", e.target.value)}
                      placeholder={t('onboarding.futurePlansPlaceholder')}
                      rows={3}
                    />
                  </div>
                  <div>
                    <Label htmlFor="emotionalThoughts">{t('onboarding.emotionalThoughts')}</Label>
                    <Textarea
                      id="emotionalThoughts"
                      value={formData.emotionalThoughts}
                      onChange={(e) => handleInputChange("emotionalThoughts", e.target.value)}
                      placeholder={t('onboarding.emotionalPlaceholder')}
                      rows={3}
                    />
                  </div>
                </>
              )}

              {formData.userType === "professional" && (
                <>
                  <div>
                    <Label htmlFor="companyName">{t('onboarding.companyName')}</Label>
                    <Input
                      id="companyName"
                      value={formData.companyName}
                      onChange={(e) => handleInputChange("companyName", e.target.value)}
                      placeholder={t('onboarding.companyPlaceholder')}
                    />
                  </div>
                  <div>
                    <Label htmlFor="jobType">{t('onboarding.jobType')}</Label>
                    <Select value={formData.jobType} onValueChange={(value) => handleInputChange("jobType", value)}>
                      <SelectTrigger>
                        <SelectValue placeholder={t('onboarding.selectJobType')} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Software Development">Software Development</SelectItem>
                        <SelectItem value="Data Science">Data Science</SelectItem>
                        <SelectItem value="Marketing">Marketing</SelectItem>
                        <SelectItem value="Sales">Sales</SelectItem>
                        <SelectItem value="Finance">Finance</SelectItem>
                        <SelectItem value="Other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </>
              )}
            </CardContent>
          </motion.div>
        );

      case 4:
        return (
          <motion.div
            key="step4"
            initial={{ opacity: 0, x: 50 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -50 }}
            transition={{ duration: 0.15 }}
          >
            <CardHeader>
              <CardTitle>{t('onboarding.interests')}</CardTitle>
              <CardDescription>{t('onboarding.interestsDescription')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="interests">{t('onboarding.yourInterests')}</Label>
                <Textarea
                  id="interests"
                  value={formData.interests}
                  onChange={(e) => handleInputChange("interests", e.target.value)}
                  placeholder={t('onboarding.interestsPlaceholder')}
                  rows={5}
                />
              </div>
            </CardContent>
          </motion.div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-hero">
      <Card className="w-full max-w-2xl">
        <AnimatePresence mode="wait">{renderStep()}</AnimatePresence>
        <div className="flex justify-between p-6 pt-0">
          <Button variant="outline" onClick={handleBack} disabled={step === 1}>
            <ChevronLeft className="w-4 h-4 mr-2" />
            {t('onboarding.back')}
          </Button>
          {step < 4 ? (
            <Button onClick={handleNext}>
              {t('onboarding.next')}
              <ChevronRight className="w-4 h-4 ml-2" />
            </Button>
          ) : (
            <Button onClick={handleSubmit}>{t('onboarding.completeSetup')}</Button>
          )}
        </div>
        <div className="flex justify-center gap-2 pb-6">
          {[1, 2, 3, 4].map((s) => (
            <div
              key={s}
              className={`h-2 w-2 rounded-full transition-all ${
                s === step ? "bg-primary w-8" : "bg-muted"
              }`}
            />
          ))}
        </div>
      </Card>
    </div>
  );
};

export default OnboardingFlow;
