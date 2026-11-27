import React, { useState, useRef, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { MessageCircle, Send, X, Bot, User, Sparkles, RotateCcw, AlertCircle, Mic, MicOff, Volume2, VolumeX, ImagePlus } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { useUser } from '@clerk/clerk-react';
import { useForm } from 'react-hook-form';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Separator } from '@/components/ui/separator';
import DOMPurify from 'dompurify';
import { usePortalAccess } from '@/hooks/usePortalAccess';
import { portalPersona } from '@/lib/portals';
import { useVoiceChat } from '@/hooks/useVoiceChat';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
const CHAT_ENDPOINT = `${SUPABASE_URL}/functions/v1/ai-chatbot-with-search`;

// Sanitize message text to prevent XSS attacks
const sanitizeMessage = (text: string): string => {
  // Apply markdown-like transformations first
  let processed = text
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" class="text-primary underline hover:text-primary/80">$1</a>')
    .replace(/\n/g, '<br/>');
  
  // Sanitize with DOMPurify to prevent XSS
  return DOMPurify.sanitize(processed, {
    ALLOWED_TAGS: ['a', 'br', 'b', 'i', 'em', 'strong', 'p', 'span'],
    ALLOWED_ATTR: ['href', 'target', 'rel', 'class'],
    ALLOWED_URI_REGEXP: /^(?:https?|mailto):/i, // Block javascript: URLs
  });
};

interface Message {
  id: string;
  text: string;
  sender: 'user' | 'ai' | 'system';
  timestamp: Date;
  isBuiltIn?: boolean;
  imageUrl?: string;
}

interface RegistrationData {
  name: string;
  email: string;
  age: string;
  education: string;
}

const builtInQuestions = [
  "How can I improve my study habits?",
  "What are the best online learning resources?", 
  "How do I manage my time effectively as a student?",
  "Can you help me with career guidance?",
  "How can I build better study groups?",
  "What are effective note-taking techniques?"
];

const AIChatbot = () => {
  const { user, isSignedIn, isLoaded } = useUser();
  const [isOpen, setIsOpen] = useState(false);
  const [showRegistration, setShowRegistration] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [lastFailed, setLastFailed] = useState<string | null>(null);
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const { portalKey, config: portalConfig } = usePortalAccess();
  const voice = useVoiceChat((text) => setInput(text));

  const handleImagePick = async (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Unsupported file', description: 'Please attach a PNG, JPG or WEBP image.', variant: 'destructive' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: 'Image too large', description: 'Please attach an image under 5MB.', variant: 'destructive' });
      return;
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Could not read the image.'));
      reader.readAsDataURL(file);
    }).catch(() => null);
    if (dataUrl) setAttachedImage(dataUrl);
  };

  const form = useForm<RegistrationData>({
    defaultValues: {
      name: '',
      email: '',
      age: '',
      education: ''
    }
  });

  // Initialize messages based on user authentication status
  useEffect(() => {
    if (!isLoaded) return;

    if (isSignedIn && user) {
      const welcomeMessage: Message = {
        id: '1',
        text: `Hi ${user.firstName || user.fullName || 'there'}! 👋 Welcome to IdeaHub+ AI Assistant. I'm here to help you with your academic journey, study tips, career guidance, and much more!`,
        sender: 'ai',
        timestamp: new Date()
      };

      const suggestionsMessage: Message = {
        id: '2', 
        text: "Here are some popular questions you can ask me, or feel free to type your own:",
        sender: 'system',
        timestamp: new Date()
      };

      setMessages([welcomeMessage, suggestionsMessage]);
    } else {
      const guestMessage: Message = {
        id: '1',
        text: "Hello! I'm your IdeaHub+ AI Assistant. To provide you with personalized academic guidance and access all features, I'd like to know a bit about you. Please fill out the quick registration form below.",
        sender: 'ai',
        timestamp: new Date()
      };
      setMessages([guestMessage]);
      setShowRegistration(true);
    }
  }, [isSignedIn, user, isLoaded]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  type ChatResult =
    | { ok: true; message: string }
    | { ok: false; error: string; retryable: boolean };

  const callChatbot = async (
    textToSend: string,
    history: { role: 'user' | 'assistant'; content: string }[],
    imageDataUrl?: string | null,
  ): Promise<ChatResult> => {
    // The chatbot edge function is public (verify_jwt=false). Always send the
    // Supabase publishable key so the gateway accepts the request whether the
    // user is signed in or not. Clerk JWTs are not valid Supabase JWTs and
    // would cause 401 at the edge — do NOT send them here.
    const authToken = SUPABASE_PUBLISHABLE_KEY;

    const context = isSignedIn && user
      ? `Signed-in user. Name: ${user.firstName || user.fullName || 'User'}. Email: ${user.primaryEmailAddress?.emailAddress ?? ''}`
      : 'Guest user (not signed in).';

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);

    try {
      const response = await fetch(CHAT_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
          apikey: SUPABASE_PUBLISHABLE_KEY,
          'x-user-id': user?.id ?? 'anonymous',
        },
        body: JSON.stringify({
          message: textToSend,
          history,
          context,
          imageDataUrl: imageDataUrl ?? null,
          persona: portalPersona(portalKey),
        }),
        signal: controller.signal,
      });

      const raw = await response.text();
      let payload: { success?: boolean; message?: string; error?: string } = {};
      try {
        payload = raw ? JSON.parse(raw) : {};
      } catch (parseErr) {
        console.error('[AIchatbot] Non-JSON response', {
          status: response.status,
          body: raw.slice(0, 500),
          parseErr,
        });
        return {
          ok: false,
          error: 'AI server returned an invalid response.',
          retryable: true,
        };
      }

      if (!response.ok || payload.success === false) {
        console.error('[AIchatbot] Edge function error', {
          status: response.status,
          payload,
        });
        const message =
          payload.error ||
          (response.status === 401 || response.status === 403
            ? 'Authentication failed. Please sign in again.'
            : response.status === 429
              ? 'Rate limit exceeded. Please wait a moment.'
              : response.status === 402
                ? 'AI service quota exceeded.'
                : response.status >= 500
                  ? 'AI server is unavailable right now.'
                  : 'The AI assistant could not process your request.');
        const retryable = response.status === 0 || response.status >= 500 || response.status === 429;
        return { ok: false, error: message, retryable };
      }

      if (!payload.message) {
        return {
          ok: false,
          error: 'The AI returned an empty response.',
          retryable: true,
        };
      }

      return { ok: true, message: payload.message };
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      console.error('[AIchatbot] Network/fetch error', err);
      return {
        ok: false,
        error: isAbort
          ? 'The AI took too long to respond. Please try again.'
          : 'Network connection lost. Check your internet and try again.',
        retryable: true,
      };
    } finally {
      clearTimeout(timeout);
    }
  };

  const sendMessage = async (messageText?: string) => {
    const textToSend = messageText || input.trim();
    const image = attachedImage;
    if ((!textToSend && !image) || isLoading) return;
    if (voice.listening) voice.stopListening();

    const userMessage: Message = {
      id: Date.now().toString(),
      text: textToSend || 'Please look at this image.',
      sender: 'user',
      timestamp: new Date(),
      imageUrl: image ?? undefined,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setAttachedImage(null);
    setIsLoading(true);
    setLastFailed(null);

    // Build history from prior AI/user messages only (skip system/welcome).
    const history = messages
      .filter((m) => m.sender === 'user' || m.sender === 'ai')
      .slice(-10)
      .map((m) => ({
        role: (m.sender === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
        content: m.text,
      }));

    const firstAttempt = await callChatbot(textToSend, history, image);
    let result: ChatResult = firstAttempt;
    if (firstAttempt.ok === false && firstAttempt.retryable === true) {
      console.info('[AIchatbot] Retrying once after transient failure');
      await new Promise((r) => setTimeout(r, 800));
      result = await callChatbot(textToSend, history, image);
    }

    if (result.ok === true) {
      const aiMessage: Message = {
        id: (Date.now() + 1).toString(),
        text: result.message,
        sender: 'ai',
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, aiMessage]);
      if (voice.voiceReplies) voice.speak(result.message);
    } else {
      const errText = result.error;
      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        text: errText,
        sender: 'system',
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errorMessage]);
      setLastFailed(textToSend);
      toast({
        title: 'AI Assistant',
        description: errText,
        variant: 'destructive',
      });
    }

    setIsLoading(false);
  };

  const handleRetry = () => {
    if (!lastFailed || isLoading) return;
    const text = lastFailed;
    setLastFailed(null);
    // Remove the last error system message before retrying, if any.
    setMessages((prev) => {
      const idx = [...prev].reverse().findIndex((m) => m.sender === 'system');
      if (idx === -1) return prev;
      const realIdx = prev.length - 1 - idx;
      return prev.filter((_, i) => i !== realIdx);
    });
    sendMessage(text);
  };


  const handleBuiltInQuestion = (question: string) => {
    sendMessage(question);
  };

  const handleRegistrationSubmit = (data: RegistrationData) => {
    const registrationMessage: Message = {
      id: Date.now().toString(),
      text: `Thank you ${data.name}! I've noted your details. You can now ask me anything about your studies, career, or academic life. Here are some popular questions to get started:`,
      sender: 'ai',
      timestamp: new Date()
    };

    setMessages(prev => [...prev, registrationMessage]);
    setShowRegistration(false);
    toast({
      title: "Registration Complete",
      description: "Welcome to IdeaHub+! You can now chat with our AI assistant.",
    });
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <>
      {/* Floating Chat Button */}
      {!isOpen && (
        <Button
          onClick={() => setIsOpen(true)}
          className="fixed bottom-6 right-6 z-50 h-14 w-14 rounded-full bg-primary hover:bg-primary/90 shadow-xl animate-pulse"
          size="icon"
        >
          <MessageCircle className="h-6 w-6" />
        </Button>
      )}

      {/* Chat Window */}
      {isOpen && (
        <Card className="fixed bottom-6 right-6 z-50 w-96 h-[580px] shadow-2xl border-2">
          <CardHeader className="flex flex-row items-center justify-between pb-3 bg-gradient-to-r from-primary/5 to-primary/10">
            <CardTitle className="flex flex-col gap-0.5">
              <span className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-primary" />
                IdeaHub+ AI Assistant
              </span>
              <span className="text-xs font-normal text-muted-foreground">{portalConfig.name} mode</span>
            </CardTitle>
            <div className="flex items-center gap-1">
              {voice.ttsSupported && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  aria-label={voice.voiceReplies ? 'Turn off spoken replies' : 'Turn on spoken replies'}
                  onClick={() => {
                    if (voice.voiceReplies) voice.stopSpeaking();
                    voice.setVoiceReplies(!voice.voiceReplies);
                  }}
                >
                  {voice.voiceReplies ? <Volume2 className="h-4 w-4 text-primary" /> : <VolumeX className="h-4 w-4" />}
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setIsOpen(false)}
                className="h-8 w-8"
                aria-label="Close assistant"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </CardHeader>
          
          <CardContent className="p-0 flex flex-col h-[500px]">
            <ScrollArea className="flex-1 p-4">
              <div className="space-y-4">
                {/* Messages */}
                {messages.map((message) => (
                  <div
                    key={message.id}
                    className={`flex items-start gap-2 ${
                      message.sender === 'user' ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    {(message.sender === 'ai' || message.sender === 'system') && (
                      <Bot className="h-6 w-6 text-primary mt-1 flex-shrink-0" />
                    )}
                    <div
                      className={`max-w-[80%] p-3 rounded-lg ${
                        message.sender === 'user'
                          ? 'bg-primary text-primary-foreground ml-auto'
                          : message.sender === 'system'
                          ? 'bg-accent text-accent-foreground'
                          : 'bg-muted'
                      }`}
                    >
                      {message.imageUrl && (
                        <img
                          src={message.imageUrl}
                          alt="Attachment sent to the AI assistant"
                          className="mb-2 rounded-md max-h-40 w-auto object-cover"
                        />
                      )}
                      <div 
                        className="text-sm whitespace-pre-wrap prose prose-sm max-w-none dark:prose-invert"
                        dangerouslySetInnerHTML={{
                          __html: sanitizeMessage(message.text)
                        }}
                      />
                      <span className="text-xs opacity-70 mt-1 block">
                        {message.timestamp.toLocaleTimeString([], { 
                          hour: '2-digit', 
                          minute: '2-digit' 
                        })}
                      </span>
                    </div>
                    {message.sender === 'user' && (
                      <User className="h-6 w-6 text-muted-foreground mt-1 flex-shrink-0" />
                    )}
                  </div>
                ))}

                {/* Built-in Questions for signed-in users */}
                {isSignedIn && !showRegistration && (
                  <div className="space-y-2">
                    <div className="text-xs text-muted-foreground text-center">
                      Quick Questions:
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      {builtInQuestions.map((question, index) => (
                        <Button
                          key={index}
                          variant="outline"
                          size="sm"
                          className="text-xs p-2 h-auto text-left justify-start"
                          onClick={() => handleBuiltInQuestion(question)}
                          disabled={isLoading}
                        >
                          {question}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Registration Form for non-signed-in users */}
                {!isSignedIn && showRegistration && (
                  <div className="space-y-4 p-3 bg-muted/30 rounded-lg">
                    <div className="text-sm font-medium">Quick Registration</div>
                    <Form {...form}>
                      <form onSubmit={form.handleSubmit(handleRegistrationSubmit)} className="space-y-3">
                        <FormField
                          control={form.control}
                          name="name"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="text-xs">Full Name</FormLabel>
                              <FormControl>
                                <Input placeholder="Enter your name" {...field} className="h-8" />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        
                        <FormField
                          control={form.control}
                          name="email"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="text-xs">Email ID</FormLabel>
                              <FormControl>
                                <Input type="email" placeholder="Enter your email" {...field} className="h-8" />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        
                        <FormField
                          control={form.control}
                          name="age"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="text-xs">Age</FormLabel>
                              <FormControl>
                                <Input placeholder="Enter your age" {...field} className="h-8" />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        
                        <FormField
                          control={form.control}
                          name="education"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="text-xs">Current Education Background</FormLabel>
                              <FormControl>
                                <Input placeholder="e.g., High School, Bachelor's in CS" {...field} className="h-8" />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        
                        <Button type="submit" className="w-full h-8 text-xs">
                          Complete Registration
                        </Button>
                      </form>
                    </Form>
                  </div>
                )}

                {/* Typing indicator */}
                {isLoading && (
                  <div className="flex items-start gap-2">
                    <Bot className="h-6 w-6 text-primary mt-1 flex-shrink-0" />
                    <div className="bg-muted p-3 rounded-lg flex items-center gap-2">
                      <div className="flex gap-1">
                        <div className="w-2 h-2 bg-primary rounded-full animate-bounce"></div>
                        <div className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
                        <div className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
                      </div>
                      <span className="text-xs text-muted-foreground">Thinking...</span>
                    </div>
                  </div>
                )}

                {/* Retry button after a failed send */}
                {!isLoading && lastFailed && (
                  <div className="flex justify-center">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleRetry}
                      className="gap-2"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Retry last message
                    </Button>
                  </div>
                )}
              </div>
              <div ref={messagesEndRef} />
            </ScrollArea>
            
            {/* Input Section - Only show for signed-in users or after registration */}
            {(isSignedIn || !showRegistration) && (
              <>
                <Separator />
                <div className="p-4 space-y-2">
                  {attachedImage && (
                    <div className="relative inline-block">
                      <img src={attachedImage} alt="Selected attachment preview" className="h-16 rounded-md border border-border" />
                      <Button
                        variant="secondary"
                        size="icon"
                        className="absolute -top-2 -right-2 h-6 w-6"
                        onClick={() => setAttachedImage(null)}
                        aria-label="Remove attached image"
                      >
                        <X className="h-3 w-3" />
                      </Button>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        void handleImagePick(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isLoading}
                      aria-label="Attach an image"
                    >
                      <ImagePlus className="h-4 w-4" />
                    </Button>
                    {voice.sttSupported && (
                      <Button
                        variant={voice.listening ? 'default' : 'outline'}
                        size="icon"
                        onClick={voice.toggleListening}
                        disabled={isLoading}
                        aria-label={voice.listening ? 'Stop dictation' : 'Speak your question'}
                      >
                        {voice.listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                      </Button>
                    )}
                    <Input
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyPress={handleKeyPress}
                      placeholder={voice.listening ? 'Listening…' : 'Ask, speak, or attach a photo…'}
                      disabled={isLoading}
                      className="flex-1"
                    />
                    <Button
                      onClick={() => sendMessage()}
                      disabled={(!input.trim() && !attachedImage) || isLoading}
                      size="icon"
                      aria-label="Send message"
                    >
                      <Send className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
};

export default AIChatbot;